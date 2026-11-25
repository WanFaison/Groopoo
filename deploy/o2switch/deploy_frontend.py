#!/usr/bin/env python3
"""Deploy only Angular through explicit FTPS. Server secrets and PHP stay untouched."""
import argparse
from contextlib import contextmanager
import ftplib
import getpass
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import ssl
import subprocess
import sys
from datetime import datetime, timezone
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
BUILD = ROOT / 'front/dist/groopoo/browser'
BACKUPS = ROOT / 'dist/o2switch/sauvegardes-ftps'
ALLOWED_SUFFIXES = {'.html', '.js', '.css', '.json', '.ico', '.png', '.jpg', '.jpeg',
                    '.gif', '.svg', '.webp', '.avif', '.woff', '.woff2', '.ttf', '.txt'}


def tls_context():
    # macOS's system CA bundle also works with python.org Python installations.
    system_bundle = Path('/etc/ssl/cert.pem')
    context = ssl.create_default_context(cafile=str(system_bundle) if system_bundle.is_file() else None)
    # The FTP service currently omits its intermediates. Complete its chain using
    # public certificates downloaded from letsencrypt.org, without trusting the leaf.
    for certificate in sorted((HERE / 'certificates').glob('*.pem')):
        context.load_verify_locations(cafile=str(certificate))
    if hasattr(ssl, 'VERIFY_X509_PARTIAL_CHAIN'):
        context.verify_flags &= ~ssl.VERIFY_X509_PARTIAL_CHAIN
    # FTPS data sockets reuse the authenticated control session. Python's
    # SSLSession API does not support TLS 1.3 (see ssl's TLS 1.3 documentation).
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.maximum_version = ssl.TLSVersion.TLSv1_2
    return context


class DeploymentFTP_TLS(ftplib.FTP_TLS):
    """Explicit FTPS with the same verified TLS session on data connections."""

    def ntransfercmd(self, cmd, rest=None):
        if not self._prot_p:
            raise RuntimeError('Transfert refusé : le canal de données doit être chiffré.')
        with stage('ouverture du canal de données FTP'):
            conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        try:
            with stage('négociation TLS du canal de données (session réutilisée)'):
                conn = self.context.wrap_socket(
                    conn, server_hostname=self.host, session=self.sock.session)
        except BaseException:
            conn.close()
            raise
        return conn, size


@contextmanager
def stage(label):
    """Attach only a local stage label; never an FTP response or password."""
    try:
        yield
    except Exception as error:
        if not hasattr(error, 'deploy_stage'):
            error.deploy_stage = label
        raise


def connection_error_message(error):
    phase = getattr(error, 'deploy_stage', 'connexion ou fermeture FTPS')
    if isinstance(error, ssl.SSLCertVerificationError):
        return f'Certificat FTPS non validé — étape : {phase}. Vérification TLS maintenue.'
    if isinstance(error, ssl.SSLError):
        reason = getattr(error, 'reason', None) or 'SSL_ERROR'
        # OpenSSL reason codes are useful; raw exception messages can contain server text.
        if not isinstance(reason, str) or not all(char in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_' for char in reason):
            reason = 'SSL_ERROR'
        return f'Échec TLS — étape : {phase}. Code SSL : {reason}. Ce message ne signifie pas que le mot de passe est incorrect.'
    if isinstance(error, ftplib.error_perm) and str(error).startswith('530'):
        return f'Identifiant ou mot de passe FTP refusé (530) — étape : {phase}.'
    return f'Échec ({type(error).__name__}) — étape : {phase}. Vérifier connexion et droits FTP.'


def safe_path(name):
    path = PurePosixPath(name)
    return (not path.is_absolute() and bool(path.parts)
            and all(not part.startswith('.') and part not in {'back', '_groopoo_api'} for part in path.parts)
            and path.suffix.lower() in ALLOWED_SUFFIXES)


def local_files(directory):
    files = {}
    for file in sorted(directory.rglob('*')):
        if file.is_symlink():
            raise ValueError(f'Lien symbolique refusé : {file.name}')
        if file.is_file():
            name = file.relative_to(directory).as_posix()
            if not safe_path(name):
                raise ValueError(f'Fichier extérieur au frontend refusé : {name}')
            files[name] = file.read_bytes()
    if b'<app-root' not in files.get('index.html', b''):
        raise ValueError('Build Angular introuvable ou invalide. Relancer npm run build.')
    return files


def download(ftp, name):
    buffer = io.BytesIO()
    ftp.retrbinary('RETR ' + name, buffer.write)
    return buffer.getvalue()


def exists(ftp, name):
    """Distinguish an absent file from a 550 read-permission failure before overwriting."""
    original = ftp.pwd()
    try:
        parts = PurePosixPath(name).parts
        for index, part in enumerate(parts):
            entries = {PurePosixPath(entry.rstrip('/')).name for entry in ftp.nlst()}
            if part not in entries:
                return False
            if index < len(parts) - 1:
                ftp.cwd(part)
        return True
    finally:
        ftp.cwd(original)


def ensure_directory(ftp, name):
    parts = PurePosixPath(name).parent.parts
    for index in range(1, len(parts) + 1):
        directory = '/'.join(parts[:index])
        try:
            ftp.mkd(directory)
        except ftplib.error_perm:
            original = ftp.pwd()
            ftp.cwd(directory)  # An existing directory is fine; a permission error is not.
            ftp.cwd(original)


def upload(ftp, name, content):
    ensure_directory(ftp, name)
    path = PurePosixPath(name)
    temporary = str(path.with_name('.groopoo-upload-' + uuid4().hex))
    try:
        ftp.storbinary('STOR ' + temporary, io.BytesIO(content))
        if hashlib.sha256(download(ftp, temporary)).digest() != hashlib.sha256(content).digest():
            raise RuntimeError(f'Transfert incomplet : {name}')
        ftp.rename(temporary, name)
    finally:
        try:
            ftp.delete(temporary)  # Only our own temporary upload, never existing site files.
        except ftplib.all_errors:
            pass


def check_site(ftp):
    previous = download(ftp, 'index.html')
    if b'<app-root' not in previous:
        raise ValueError('Le compte FTP ne pointe pas sur la racine de Groopoo.')
    # Existence checks only: never download PHP configuration or JWT keys.
    original = ftp.pwd()
    try:
        ftp.cwd('_groopoo_api')
    finally:
        ftp.cwd(original)
    return previous


def publish(ftp, files, backup, dry_run=False):
    previous_index = check_site(ftp)
    changed = []
    originals = {}
    for name, content in files.items():
        if not safe_path(name):
            raise ValueError(f'Fichier interdit : {name}')
        try:
            previous = previous_index if name == 'index.html' else download(ftp, name)
        except ftplib.error_perm as error:
            if not str(error).startswith('550') or exists(ftp, name):
                raise
            previous = None
        if previous != content:
            changed.append(name)
            if previous is not None:
                originals[name] = previous
    # All referenced assets are transferred and verified before switching index.html.
    changed.sort(key=lambda name: (name == 'index.html', name))
    for name in changed:
        print(('Prévu : ' if dry_run else 'Transfert : ') + name, flush=True)
    if dry_run or not changed:
        return len(changed)
    backup.mkdir(parents=True, exist_ok=False)
    for name, content in originals.items():
        target = backup / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    (backup / 'manifest.json').write_text(json.dumps({'restore': list(originals)}, indent=2))
    print('Sauvegarde locale : ' + str(backup), flush=True)
    completed = []
    try:
        for name in changed:
            if name == 'index.html' and download(ftp, name) != previous_index:
                raise RuntimeError('Une autre mise à jour a changé index.html. Bascule annulée.')
            completed.append(name)
            upload(ftp, name, files[name])
    except BaseException:
        # Restore overwritten public files; leave new unreferenced assets in place.
        failed = []
        for name in reversed(completed):
            if name in originals:
                try:
                    upload(ftp, name, originals[name])
                except Exception:
                    failed.append(name)
        if failed:
            print('Restauration à terminer depuis la sauvegarde : ' + ', '.join(failed), file=sys.stderr)
        raise
    return len(changed)


def restore(ftp, directory):
    directory = directory.resolve()
    if not directory.is_relative_to(BACKUPS.resolve()):
        raise ValueError('Choisir une sauvegarde dans dist/o2switch/sauvegardes-ftps/.')
    check_site(ftp)
    manifest = json.loads((directory / 'manifest.json').read_text())
    names = manifest['restore']
    if not isinstance(names, list) or any(not safe_path(name) for name in names):
        raise ValueError('Sauvegarde invalide.')
    files = {name: (directory / name).read_bytes() for name in names}
    for name in sorted(files, key=lambda name: (name == 'index.html', name)):
        upload(ftp, name, files[name])
    print('Sauvegarde du frontend restaurée.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='Vérifier la connexion sans écrire sur le serveur')
    mode.add_argument('--dry-run', action='store_true', help='Compiler et montrer les transferts sans écrire sur le serveur')
    mode.add_argument('--rollback', type=Path, help='Restaurer une sauvegarde locale de frontend')
    args = parser.parse_args()
    config = json.loads((HERE / 'ftps.json').read_text())
    files = None
    if not args.check and not args.rollback:
        subprocess.run(['npm', '--prefix', 'front', 'run', 'build'], cwd=ROOT, check=True)
        files = local_files(BUILD)
    if not sys.stdin.isatty():
        raise ValueError('Lancer cette commande dans votre Terminal pour saisir le mot de passe FTP.')
    print(f"FTPS explicite : {config['host']}:{config['port']} — {config['username']}", flush=True)
    password = getpass.getpass('Mot de passe du compte FTP (saisie masquée) : ')
    if not password:
        raise ValueError('Mot de passe vide.')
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
        if args.check:
            with stage('lecture chiffrée du site (aucune écriture)'):
                check_site(ftp)
            print('Connexion FTPS, transfert chiffré et dossier Groopoo : OK. Aucun fichier modifié.')
        elif args.rollback:
            with stage('restauration du frontend'):
                restore(ftp, args.rollback)
        else:
            stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-') + uuid4().hex[:6]
            with stage('lecture et transfert du frontend'):
                count = publish(ftp, files, BACKUPS / stamp, args.dry_run)
            print(f'{count} fichier(s) ' + ('prévu(s). Aucun fichier modifié.' if args.dry_run else 'mis à jour.'))
            if not args.dry_run:
                print('Frontend transféré et vérifié par FTPS. Vérifier le site dans le navigateur.')


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\nOpération interrompue.', file=sys.stderr)
        sys.exit(130)
    except Exception as error:
        print(connection_error_message(error), file=sys.stderr)
        print('Consulter la sauvegarde locale si un transfert a commencé.', file=sys.stderr)
        sys.exit(1)
