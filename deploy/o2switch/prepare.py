#!/usr/bin/env python3
"""Package the built frontend and an independently installed production vendor."""
import argparse
import hashlib
import json
import shutil
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[2]
CONFIG = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--vendor', type=Path, required=True,
                    help='vendor from composer install --no-dev --no-scripts in a separate directory')
args = parser.parse_args()
installed = json.loads((args.vendor / 'composer/installed.json').read_text())
if installed.get('dev', True):
    raise SystemExit('Refus : les dépendances fournies contiennent le mode développement.')
browser = ROOT / 'front/dist/groopoo/browser'
if not (browser / 'index.html').is_file():
    raise SystemExit('Lancer npm run build avant la préparation.')
output = ROOT / 'dist/o2switch'
output.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='groopoo-release-') as temporary:
    release = Path(temporary) / 'groopoo-mise-a-jour'
    site = release / 'site'
    shutil.copytree(browser, site)
    backend = site / '_groopoo_api'
    backend.mkdir()
    for name in ['src', 'config', 'bin', 'templates', 'translations', 'migrations', 'assets']:
        shutil.copytree(ROOT / 'back' / name, backend / name,
                        ignore=shutil.ignore_patterns('jwt', '.DS_Store', '.gitignore', '*.pem'))
    for name in ['composer.json', 'composer.lock', 'symfony.lock', 'importmap.php']:
        shutil.copy2(ROOT / 'back' / name, backend / name)
    shutil.copytree(ROOT / 'back/public', backend / 'public')
    shutil.copytree(args.vendor, backend / 'vendor')
    (backend / 'config/jwt').mkdir()
    (backend / 'var/cache').mkdir(parents=True)
    (backend / 'var/log').mkdir()
    (backend / '.htaccess').write_text('Require all denied\n')
    shutil.copy2(CONFIG / 'production.env.example', backend / '.env')
    shutil.copy2(CONFIG / 'site.htaccess', site / '.htaccess')
    shutil.copy2(CONFIG / 'api.php', site / 'api.php')
    shutil.copy2(CONFIG / 'LIRE-AVANT-INSTALLATION.md', release / 'LIRE-AVANT-INSTALLATION.md')
    archive = output / 'groopoo-o2switch.zip'
    with ZipFile(archive, 'w', ZIP_DEFLATED) as zipped:
        for path in sorted(release.rglob('*')):
            zipped.write(path, path.relative_to(release.parent))
    with ZipFile(archive) as zipped:
        names = zipped.namelist()
        forbidden = [name for name in names if name.endswith(('.pem', '.sql', '.env.local', '.env.local.php')) or '/node_modules/' in name]
        if forbidden:
            raise SystemExit('Archive non conforme : ' + ', '.join(forbidden))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    (output / 'groopoo-o2switch.zip.sha256').write_text(f'{digest}  {archive.name}\n')
    print(f'{archive}\n{archive.stat().st_size / 1024 / 1024:.1f} Mo — {len(names)} fichiers')
