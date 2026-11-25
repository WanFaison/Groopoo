import ftplib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import deploy_backend as deploy
from test_deploy_frontend import FakeFTP


class BackendFTP(FakeFTP):
    def __init__(self):
        super().__init__()
        self.files.update({
            'api.php': b"<?php require_once __DIR__.'/_groopoo_api/vendor/autoload_runtime.php';",
            '_groopoo_api/composer.json': b'{"require":{}}',
            '_groopoo_api/composer.lock': b'{"packages":[]}',
            '_groopoo_api/src/Entity/User.php': b'<?php class User {}',
        })
        self.removed = []
        self.fail_source = False

    def nlst(self, directory=None):
        if directory:
            return [name for name in self.files if name.startswith(directory + '/')]
        return super().nlst()

    def rmd(self, directory): self.removed.append(directory)


class BackendDeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.backup = Path(self.temp.name) / 'backup'
        self.ftp = BackendFTP()
        self.original_entry = self.ftp.files['api.php']
        self.files = {
            'composer.json': b'{"require":{}}',
            'composer.lock': b'{"packages":[]}',
            'src/Entity/User.php': b'<?php class User {}',
            'src/Controller/TestController.php': b'<?php class TestController {}',
        }

    def publish(self, **kwargs):
        return deploy.publish(self.ftp, self.files, self.backup, **kwargs)

    def test_dependency_changes_abort_before_writing(self):
        self.files['composer.lock'] = b'{"packages":["new"]}'
        with self.assertRaisesRegex(deploy.DeploymentError, 'Dépendances'): self.publish()
        self.assertEqual(self.ftp.writes, [])

    def test_schema_entity_changes_abort_before_writing(self):
        self.files['src/Entity/User.php'] += b'// changed'
        with self.assertRaisesRegex(deploy.DeploymentError, 'Entité modifiée'): self.publish()
        self.assertEqual(self.ftp.writes, [])

    def test_deleted_entity_aborts_before_writing(self):
        self.files.pop('src/Entity/User.php')
        with self.assertRaisesRegex(deploy.DeploymentError, 'Entités ajoutées ou supprimées'): self.publish()
        self.assertEqual(self.ftp.writes, [])

    def add_migration(self):
        self.ftp.files['_groopoo_api/migrations/Version1.php'] = b'<?php // initiale'
        self.files['migrations/Version1.php'] = b'<?php // initiale'
        self.files['migrations/Version2.php'] = (b"<?php final class Version2 { public function up(): void {"
            b" $this->addSql('ALTER TABLE user ADD permissions JSON DEFAULT NULL'); }"
            b" public function down(): void { $this->addSql('ALTER TABLE user DROP permissions'); } }")
        self.files['src/Entity/User.php'] += b'// changed'

    def test_schema_flag_requires_confirmation_before_writing(self):
        self.add_migration()
        asked = []
        with self.assertRaisesRegex(deploy.DeploymentError, 'annulé'):
            self.publish(schema_applied=True, confirm=lambda message: asked.append(message) or False)
        self.assertEqual(len(asked), 1)
        self.assertEqual(self.ftp.writes, [])

    def test_schema_flag_publishes_after_confirmation_and_shows_only_new_sql(self):
        self.add_migration()
        with patch('builtins.print') as output:
            self.publish(schema_applied=True, confirm=lambda message: True)
        printed = '\n'.join(str(call.args[0]) for call in output.call_args_list if call.args)
        self.assertIn('ALTER TABLE user ADD permissions JSON DEFAULT NULL;', printed)
        self.assertNotIn('DROP permissions', printed)
        self.assertNotIn('initiale', printed)
        self.assertEqual(self.ftp.renamed[-1], 'api.php')

    def test_schema_flag_without_new_migration_aborts(self):
        self.files['src/Entity/User.php'] += b'// changed'
        self.ftp.files['_groopoo_api/migrations/Version1.php'] = b'<?php'
        self.files['migrations/Version1.php'] = b'<?php'
        with self.assertRaisesRegex(deploy.DeploymentError, 'sans nouvelle migration'):
            self.publish(schema_applied=True, confirm=lambda message: True)
        self.assertEqual(self.ftp.writes, [])

    def test_schema_flag_refuses_when_server_migrations_are_unknown(self):
        self.files['src/Entity/User.php'] += b'// changed'
        self.files['migrations/Version2.php'] = b"<?php function up() { $this->addSql('CREATE TABLE x'); }"
        with self.assertRaisesRegex(deploy.DeploymentError, 'Aucune migration commune'):
            self.publish(schema_applied=True, confirm=lambda message: True)
        self.assertEqual(self.ftp.writes, [])

    def test_schema_preview_does_not_ask_or_write(self):
        self.add_migration()
        self.publish(dry_run=True, schema_applied=True, confirm=lambda message: self.fail('confirmation demandée'))
        self.assertEqual(self.ftp.writes, [])

    def test_migration_sql_unescapes_quotes(self):
        sql = deploy.migration_sql(b"function up() { $this->addSql('UPDATE t SET a = \\'x\\''); } function down() {}")
        self.assertEqual(sql, ["UPDATE t SET a = 'x'"])

    def test_preview_does_not_write(self):
        self.publish(dry_run=True)
        self.assertEqual(self.ftp.writes, [])
        self.assertFalse(self.backup.exists())

    def test_only_entry_is_switched_after_private_release_complete(self):
        self.publish()
        self.assertEqual(self.ftp.renamed[0], '_groopoo_releases/.htaccess')
        self.assertEqual(self.ftp.renamed[-1], 'api.php')
        self.assertEqual((self.backup / 'api.php').read_bytes(), self.original_entry)
        self.assertNotEqual(self.ftp.files['api.php'], self.original_entry)
        self.assertTrue(all(name == 'api.php' or name.startswith('_groopoo_releases/') for name in self.ftp.renamed))
        self.assertEqual(self.ftp.files['_groopoo_api/composer.json'], b'{"require":{}}')
        self.assertEqual(self.ftp.removed, ['_groopoo_releases/.deploy-lock'])

    def test_failed_upload_keeps_active_entry(self):
        upload = deploy.upload
        def fail_controller(ftp, name, content):
            if name.endswith('TestController.php'): raise OSError('network failure')
            upload(ftp, name, content)
        with patch.object(deploy, 'upload', side_effect=fail_controller):
            with self.assertRaises(OSError): self.publish()
        self.assertEqual(self.ftp.files['api.php'], self.original_entry)
        self.assertEqual(self.ftp.removed, ['_groopoo_releases/.deploy-lock'])

    def test_unrecognized_entry_is_not_overwritten(self):
        self.ftp.files['api.php'] = b'custom entry'
        with self.assertRaisesRegex(deploy.DeploymentError, 'personnalisé'): self.publish()
        self.assertEqual(self.ftp.writes, [])

    def test_no_env_or_keys_or_vendor_in_release(self):
        files = deploy.source_files()
        self.assertFalse(any('.env' in name or 'jwt/' in name or name.startswith('vendor/') for name in files))
        self.assertTrue(all(not name.endswith(('.pem', '.sql')) for name in files))
        jwt = files['config/packages/lexik_jwt_authentication.yaml']
        self.assertIn(b'../../_groopoo_api/config/jwt/private.pem', jwt)

    def test_entry_supports_identifying_next_release_and_shared_configuration(self):
        release = '_groopoo_releases/20261110-abc'
        entry = deploy.entry_for(release)
        self.assertEqual(deploy.active_release(entry), release)
        self.assertIn(b"$sharedDir.'/.env'", entry)
        self.assertIn(b"$sharedDir.'/vendor/autoload.php'", entry)
        self.assertNotIn(b'autoload_runtime.php', entry)
        with self.assertRaises(deploy.DeploymentError): deploy.entry_for('../outside')

    def test_rollback_reactivates_saved_entry(self):
        self.publish()
        with patch.object(deploy, 'BACKUPS', Path(self.temp.name)):
            deploy.rollback(self.ftp, self.backup)
        self.assertEqual(self.ftp.files['api.php'], self.original_entry)

    def test_rollback_does_not_replace_a_newer_deployment(self):
        self.publish()
        newer = deploy.entry_for('_groopoo_releases/newer-version')
        self.ftp.files['api.php'] = newer
        with patch.object(deploy, 'BACKUPS', Path(self.temp.name)):
            with self.assertRaisesRegex(deploy.DeploymentError, 'autre version'):
                deploy.rollback(self.ftp, self.backup)
        self.assertEqual(self.ftp.files['api.php'], newer)


if __name__ == '__main__': unittest.main()
