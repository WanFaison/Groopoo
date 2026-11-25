#!/usr/bin/env python3
"""Deploy PHP code in isolated releases through FTPS; reuse existing server secrets/vendor."""
import argparse
from datetime import datetime, timezone
import ftplib
import getpass
import json
from pathlib import Path, PurePosixPath
import re
import ssl
import subprocess
import sys
from uuid import uuid4

from deploy_frontend import ROOT, HERE, check_site, download, tls_context, upload, stage, connection_error_message, DeploymentFTP_TLS

SOURCE = ROOT / 'back'
RELEASES = '_groopoo_releases'
BACKUPS = ROOT / 'dist/o2switch/sauvegardes-backend'
PROTECTION = b'Require all denied\nErrorDocument 403 default\n'
DIRECTORIES = ('src', 'config', 'bin', 'templates', 'translations', 'assets', 'public', 'migrations')
FILES = ('composer.json', 'composer.lock', 'symfony.lock', 'importmap.php')


class DeploymentError(Exception):
    pass


def source_files(source=SOURCE):
    files = {}
    for directory in DIRECTORIES:
        for file in sorted((source / directory).rglob('*')):
            relative = file.relative_to(source)
            if 'jwt' in relative.parts or any(part.startswith('.') for part in relative.parts):
                continue
            if file.is_symlink():
                raise DeploymentError(f'Lien symbolique refusé : {relative}')
            if file.is_file():
                if file.suffix in {'.pem', '.sql'} or file.name.startswith('.env'):
                    raise DeploymentError(f'Fichier privé ou SQL refusé : {relative}')
                files[relative.as_posix()] = file.read_bytes()
    for name in FILES:
        files[name] = (source / name).read_bytes()
    jwt_name = 'config/packages/lexik_jwt_authentication.yaml'
    jwt = files[jwt_name].decode()
    for key in ('private', 'public'):
        original = f'%kernel.project_dir%/config/jwt/{key}.pem'
        if original not in jwt:
            raise DeploymentError('Configuration JWT personnalisée : vérifier ses chemins avant déploiement.')
        jwt = jwt.replace(original, f'%kernel.project_dir%/../../_groopoo_api/config/jwt/{key}.pem')
    files[jwt_name] = jwt.encode()
    return files


def active_release(entry):
    match = re.search(rb'^// GROOPOO_RELEASE: (_groopoo_releases/[a-zA-Z0-9-]+)$', entry, re.MULTILINE)
    if match:
        return match.group(1).decode()
    if b"'/_groopoo_api/vendor/autoload_runtime.php'" in entry:
        return '_groopoo_api'
    raise DeploymentError('Le point d’entrée API a été personnalisé. Ne pas le remplacer automatiquement.')


def migration_sql(content):
    """Requêtes de la méthode up() d'une migration Doctrine (sans exécuter de PHP)."""
    text = content.decode()
    up = text.split('function up(', 1)[-1].split('function down(', 1)[0]
    return [re.sub(r"\\(['\\])", r'\1', sql) for sql in re.findall(r"addSql\(\s*'((?:[^'\\]|\\.)*)'", up)]


def new_migrations(ftp, active, files):
    """Migrations locales absentes de la version active du serveur."""
    try:
        remote = {PurePosixPath(name).name for name in ftp.nlst(active + '/migrations')}
    except ftplib.all_errors as error:
        raise DeploymentError('Migrations du serveur illisibles : impossible de déterminer le SQL à appliquer.') from error
    local = {name.removeprefix('migrations/'): data for name, data in files.items()
             if name.startswith('migrations/') and name.endswith('.php')}
    if not remote & set(local):
        # Aucun point commun : on afficherait aussi la migration initiale, qui recrée toutes les tables.
        raise DeploymentError('Aucune migration commune avec le serveur : comparer le schéma manuellement.')
    return {name: migration_sql(data) for name, data in sorted(local.items()) if name not in remote}


def entity_changes(ftp, active, files):
    entities = {name.removeprefix('src/Entity/'): data for name, data in files.items() if name.startswith('src/Entity/')}
    remote_names = {PurePosixPath(name).name for name in ftp.nlst(active + '/src/Entity') if name.endswith('.php')}
    if set(entities) != remote_names:
        return ['Entités ajoutées ou supprimées : ' + ', '.join(sorted(set(entities) ^ remote_names))]
    return [f'Entité modifiée ({name})' for name, content in sorted(entities.items())
            if download(ftp, active + '/src/Entity/' + name) != content]


def ask_confirmation(message):
    return input(message).strip() == 'OUI'


def check_compatibility(ftp, files, schema_applied=False, confirm=ask_confirmation, dry_run=False):
    check_site(ftp)
    previous_entry = download(ftp, 'api.php')
    active = active_release(previous_entry)
    # Always compare against the vendor that is actually shared on the server.
    if download(ftp, '_groopoo_api/composer.lock') != files['composer.lock']:
        raise DeploymentError('Dépendances PHP modifiées : installation Composer de production nécessaire avant déploiement.')
    if download(ftp, '_groopoo_api/composer.json') != files['composer.json']:
        raise DeploymentError('composer.json modifié : vérifier la compatibilité des dépendances sur le serveur.')
    changes = entity_changes(ftp, active, files)
    if not changes:
        return previous_entry
    if not schema_applied:
        raise DeploymentError(changes[0] + ' : vérifier la migration de base avant déploiement. '
                              'Après avoir exécuté son SQL dans phpMyAdmin, relancer avec --schema-applique.')
    migrations = new_migrations(ftp, active, files)
    if not migrations:
        raise DeploymentError('Entités modifiées sans nouvelle migration : schéma de base impossible à vérifier.')
    print('Changements de base détectés : ' + '; '.join(changes))
    print('SQL attendu en production (phpMyAdmin > onglet SQL), dans cet ordre :')
    for name, queries in migrations.items():
        print(f'  -- {name}')
        for sql in queries:
            print(f'  {sql};')
    if dry_run:
        print('Aperçu : la confirmation sera demandée lors du déploiement réel.')
        return previous_entry
    if not confirm('Ce SQL a-t-il été exécuté sur la base de production, après sauvegarde ? Taper OUI pour continuer : '):
        raise DeploymentError('Déploiement annulé : appliquer d’abord le SQL en production.')
    return previous_entry


def entry_for(release):
    if not re.fullmatch(r'_groopoo_releases/[a-zA-Z0-9-]+', release):
        raise DeploymentError('Nom de version invalide.')
    return (HERE / 'backend-entry.php').read_bytes().replace(b'__RELEASE_PATH__', release.encode())


def mkdir(ftp, directory):
    try:
        ftp.mkd(directory)
    except ftplib.error_perm:
        current = ftp.pwd()
        try:
            ftp.cwd(directory)
        finally:
            ftp.cwd(current)


def publish(ftp, files, backup, dry_run=False, schema_applied=False, confirm=ask_confirmation):
    previous_entry = check_compatibility(ftp, files, schema_applied, confirm, dry_run)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-') + uuid4().hex[:8]
    release = RELEASES + '/' + stamp
    if dry_run:
        print(f'Compatibilité vérifiée. {len(files)} fichiers PHP/configuration prévus dans {release}.')
        print('Configuration, clés JWT, dépendances et base conservées. Aucun fichier distant modifié.')
        return
    mkdir(ftp, RELEASES)
    upload(ftp, RELEASES + '/.htaccess', PROTECTION)
    lock = RELEASES + '/.deploy-lock'
    try:
        ftp.mkd(lock)
    except ftplib.error_perm as error:
        raise DeploymentError('Déploiement déjà en cours ou verrou résiduel : vérifier _groopoo_releases/.deploy-lock dans cPanel.') from error
    try:
        # A unique empty release is mandatory: never overwrite code currently serving requests.
        ftp.mkd(release)
        upload(ftp, release + '/.htaccess', PROTECTION)
        backup.mkdir(parents=True, exist_ok=False)
        (backup / 'api.php').write_bytes(previous_entry)
        print('Sauvegarde du point d’entrée : ' + str(backup), flush=True)
        for index, (name, content) in enumerate(sorted(files.items()), 1):
            upload(ftp, release + '/' + name, content)
            print(f'Préparation {index}/{len(files)} : {name}', flush=True)
        for directory in ('var', 'var/cache', 'var/log'):
            mkdir(ftp, release + '/' + directory)
        # Check the active entry again before switching, even when another tool ignores our lock.
        if download(ftp, 'api.php') != previous_entry:
            raise DeploymentError('Le point d’entrée a changé pendant le transfert. Bascule annulée.')
        next_entry = entry_for(release)
        (backup / 'new-api.php').write_bytes(next_entry)
        try:
            upload(ftp, 'api.php', next_entry)
        except BaseException:
            # A lost FTP acknowledgement may occur after rename; restore our previous entry.
            try:
                upload(ftp, 'api.php', previous_entry)
            except Exception:
                print('Connexion interrompue : restaurer api.php depuis ' + str(backup), file=sys.stderr)
            raise
        (backup / 'release.txt').write_text(release + '\n')
        print('API basculée vers ' + release + '.', flush=True)
        print('Son cache sera construit au premier appel. Vérifier connexion, listes et export dans le navigateur.')
    finally:
        try:
            ftp.rmd(lock)
        except ftplib.all_errors:
            print('Verrou à vérifier dans cPanel : ' + lock, file=sys.stderr)


def rollback(ftp, directory):
    directory = directory.resolve()
    if not directory.is_relative_to(BACKUPS.resolve()):
        raise DeploymentError('Choisir une sauvegarde dans dist/o2switch/sauvegardes-backend/.')
    previous = (directory / 'api.php').read_bytes()
    activated = (directory / 'new-api.php').read_bytes()
    active_release(previous)
    if download(ftp, 'api.php') != activated:
        raise DeploymentError('Une autre version est maintenant active : vérifier la sauvegarde avant restauration.')
    upload(ftp, 'api.php', previous)
    print('Version précédente du backend réactivée. Aucune donnée SQL modifiée.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--rollback', type=Path)
    parser.add_argument('--schema-applique', action='store_true',
                        help='Autoriser des entités modifiées après exécution manuelle du SQL des nouvelles migrations.')
    args = parser.parse_args()
    if args.rollback and args.schema_applique:
        parser.error('--schema-applique ne s’utilise pas avec --rollback.')
    files = None
    if not args.rollback:
        files = source_files()
        for name in files:
            if name.endswith('.php') or name == 'bin/console':
                result = subprocess.run(['php', '-l', str(SOURCE / name)], capture_output=True)
                if result.returncode:
                    raise DeploymentError('Erreur de syntaxe PHP : ' + name)
        for command in [('lint:yaml', 'config'), ('lint:container',)]:
            result = subprocess.run(['php', '-d', 'display_errors=0', 'bin/console', *command,
                                     '--env=prod', '--no-debug'], cwd=SOURCE, capture_output=True)
            if result.returncode:
                raise DeploymentError(f'Validation locale échouée : {command[0]}. Corriger avant le transfert.')
    if not sys.stdin.isatty():
        raise DeploymentError('Lancer cette commande dans le Terminal du Mac.')
    config = json.loads((HERE / 'ftps.json').read_text())
    print(f"Backend par FTPS : {config['host']} — {config['username']}", flush=True)
    password = getpass.getpass('Mot de passe du compte FTP (saisie masquée) : ')
    if not password:
        raise DeploymentError('Mot de passe vide.')
    with DeploymentFTP_TLS(context=tls_context(), timeout=30) as ftp:
        with stage('connexion au serveur FTP'):
            ftp.connect(config['host'], config['port'])
        with stage('négociation TLS avant envoi des identifiants'):
            ftp.auth()
        with stage('authentification FTP'):
            ftp.login(config['username'], password)
        password = None
        print('Authentification FTP réussie.', flush=True)
        with stage('activation du transfert chiffré'):
            ftp.prot_p()
        with stage('sélection du dossier Groopoo'):
            ftp.cwd(config['directory'])
        if args.rollback:
            with stage('restauration du backend'):
                rollback(ftp, args.rollback)
        else:
            stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-') + uuid4().hex[:6]
            with stage('vérification et transfert du backend'):
                publish(ftp, files, BACKUPS / stamp, args.dry_run, args.schema_applique)


if __name__ == '__main__':
    try:
        main()
    except DeploymentError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print('\nOpération interrompue.', file=sys.stderr)
        sys.exit(130)
    except Exception as error:
        print(connection_error_message(error), file=sys.stderr)
        print('Les sauvegardes sont dans dist/o2switch/sauvegardes-backend/.', file=sys.stderr)
        sys.exit(1)
