import ftplib
import importlib.util
import io
from pathlib import Path
import ssl
import tempfile
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('deploy_frontend', Path(__file__).with_name('deploy_frontend.py'))
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class FakeFTP:
    def __init__(self):
        self.files = {'index.html': b'<app-root>old</app-root>', 'styles.css': b'old-style'}
        self.directory = '/'
        self.renamed = []
        self.writes = []
        self.fail_index = False
        self.deny_read = None
        self.corrupt = False

    def pwd(self): return self.directory
    def cwd(self, directory): self.directory = directory
    def nlst(self): return list(self.files) + ['_groopoo_api']
    def mkd(self, directory): pass

    def retrbinary(self, command, callback):
        name = command.removeprefix('RETR ')
        if name == self.deny_read or name not in self.files:
            raise ftplib.error_perm('550 unavailable')
        callback(self.files[name])

    def storbinary(self, command, source):
        name = command.removeprefix('STOR ')
        self.writes.append(name)
        self.files[name] = b'corrupted' if self.corrupt else source.read()

    def rename(self, source, destination):
        if self.fail_index and destination == 'index.html':
            self.fail_index = False
            raise OSError('connection lost')
        self.renamed.append(destination)
        self.files[destination] = self.files.pop(source)

    def delete(self, name): self.files.pop(name, None)


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.backup = Path(self.temp.name) / 'backup'
        self.ftp = FakeFTP()
        self.new = {'index.html': b'<app-root>new</app-root>', 'styles.css': b'new-style', 'main-NEW.js': b'new-code'}

    def publish(self, **options):
        return deploy.publish(self.ftp, self.new, self.backup, **options)

    def test_check_does_not_write(self):
        deploy.check_site(self.ftp)
        self.assertEqual(self.ftp.writes, [])

    def test_dry_run_does_not_write_or_create_backup(self):
        self.assertEqual(self.publish(dry_run=True), 3)
        self.assertEqual(self.ftp.writes, [])
        self.assertFalse(self.backup.exists())

    def test_index_activated_last_and_originals_saved(self):
        self.publish()
        self.assertEqual(self.ftp.renamed[-1], 'index.html')
        self.assertEqual((self.backup / 'index.html').read_bytes(), b'<app-root>old</app-root>')
        self.assertEqual(self.ftp.files['index.html'], self.new['index.html'])
        self.assertTrue(all(name.startswith('.groopoo-upload-') for name in self.ftp.writes))

    def test_failed_activation_restores_overwritten_assets_and_old_index(self):
        self.ftp.fail_index = True
        with self.assertRaises(OSError): self.publish()
        self.assertEqual(self.ftp.files['index.html'], b'<app-root>old</app-root>')
        self.assertEqual(self.ftp.files['styles.css'], b'old-style')

    def test_corrupted_transfer_does_not_activate_index(self):
        self.ftp.corrupt = True
        with self.assertRaises(RuntimeError): self.publish()
        self.assertEqual(self.ftp.files['index.html'], b'<app-root>old</app-root>')

    def test_unreadable_existing_file_is_not_overwritten_without_backup(self):
        self.ftp.deny_read = 'styles.css'
        with self.assertRaises(ftplib.error_perm): self.publish()
        self.assertEqual(self.ftp.writes, [])

    def test_protected_paths_refused_before_any_write(self):
        for name in ['.env', '.htaccess', '_groopoo_api/src/secret.json', 'back/file.txt', 'private.pem', 'api.php', '../index.html']:
            with self.subTest(name=name):
                self.new[name] = b'forbidden'
                with self.assertRaises(ValueError): self.publish()
                self.new.pop(name)
                self.assertEqual(self.ftp.writes, [])

    def test_tls_requires_certificate_and_hostname_validation(self):
        context = deploy.tls_context()
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.minimum_version, ssl.TLSVersion.TLSv1_2)
        self.assertEqual(context.maximum_version, ssl.TLSVersion.TLSv1_2)


class DataConnectionTest(unittest.TestCase):
    def setUp(self):
        self.ftp = deploy.DeploymentFTP_TLS(context=deploy.tls_context())
        self.ftp.host = 'tasse.o2switch.net'
        self.ftp.sock = Mock()
        self.ftp._prot_p = True
        self.ftp.context = Mock()

    def test_all_transfer_types_reuse_authenticated_session(self):
        for command in ['RETR index.html', 'NLST', 'STOR temporary.js']:
            with self.subTest(command=command):
                raw = Mock()
                with patch.object(ftplib.FTP, 'ntransfercmd', return_value=(raw, 123)) as transfer:
                    result, size = self.ftp.ntransfercmd(command)
                transfer.assert_called_once_with(self.ftp, command, None)
                self.ftp.context.wrap_socket.assert_called_with(
                    raw, server_hostname=self.ftp.host, session=self.ftp.sock.session)
                self.assertIs(result, self.ftp.context.wrap_socket.return_value)
                self.assertEqual(size, 123)

    def test_tls_failure_closes_socket_and_propagates_without_fallback(self):
        raw = Mock()
        error = ssl.SSLError('handshake failed')
        self.ftp.context.wrap_socket.side_effect = error
        with patch.object(ftplib.FTP, 'ntransfercmd', return_value=(raw, None)):
            with self.assertRaises(ssl.SSLError) as caught:
                self.ftp.ntransfercmd('RETR index.html')
        self.assertIs(caught.exception, error)
        raw.close.assert_called_once()
        self.assertIn('canal de données', error.deploy_stage)
        self.ftp.context.wrap_socket.assert_called_once()

    def test_unencrypted_data_channel_is_refused_before_opening_socket(self):
        self.ftp._prot_p = False
        with patch.object(ftplib.FTP, 'ntransfercmd') as transfer:
            with self.assertRaises(RuntimeError):
                self.ftp.ntransfercmd('RETR index.html')
        transfer.assert_not_called()


class ConnectionDiagnosticsTest(unittest.TestCase):
    def test_nested_stages_keep_the_precise_stage(self):
        error = ssl.SSLError('hidden server response')
        try:
            with deploy.stage('transfert global'):
                with deploy.stage('lecture protégée'):
                    raise error
        except ssl.SSLError:
            pass
        self.assertIn('lecture protégée', deploy.connection_error_message(error))
        self.assertNotIn('hidden server response', deploy.connection_error_message(error))

    def test_tls_error_does_not_claim_that_password_is_wrong(self):
        error = ssl.SSLError('do not print password-like server replies')
        with self.assertRaises(ssl.SSLError):
            with deploy.stage('négociation TLS'):
                raise error
        message = deploy.connection_error_message(error)
        self.assertIn('SSL_ERROR', message)
        self.assertIn('ne signifie pas', message)
        self.assertNotIn('password-like', message)

    def test_authentication_rejection_is_distinct_from_tls(self):
        error = ftplib.error_perm('530 secret server details')
        message = deploy.connection_error_message(error)
        self.assertIn('refusé (530)', message)
        self.assertNotIn('secret server details', message)


if __name__ == '__main__':
    unittest.main()
