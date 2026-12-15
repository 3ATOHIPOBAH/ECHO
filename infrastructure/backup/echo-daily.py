#!/usr/bin/python3
import datetime, hashlib, os, pathlib, sqlite3, tarfile, tempfile, shutil
os.umask(0o077)
root = pathlib.Path('/var/backups/echo-daily')
root.mkdir(mode=0o700, exist_ok=True)
assert root.resolve() == root and root.stat().st_mode & 0o077 == 0
if shutil.disk_usage(root).free < 1024**3:
    raise RuntimeError('Less than 1 GiB available')
day = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d')
with tempfile.TemporaryDirectory(dir=root) as tmp:
    db = pathlib.Path(tmp) / 'echo.db'
    src = sqlite3.connect('file:/var/lib/echo-api/echo.db?mode=ro', uri=True)
    dst = sqlite3.connect(db)
    src.backup(dst)
    if dst.execute('pragma integrity_check').fetchall() != [('ok',)]:
        raise RuntimeError('SQLite integrity check failed')
    dst.close()
    src.close()
    output = pathlib.Path(tmp) / 'snapshot.tar.gz'
    with tarfile.open(output, 'w:gz', compresslevel=3) as archive:
        archive.add(db, 'var/lib/echo-api/echo.db')
        for path in ['/var/www/echo','/opt/echo-api/echo-backend','/etc/echo-api/api.env',
                     '/etc/echo-livekit','/etc/nginx/sites-available/echo','/usr/local/bin/echo-livekit',
                     *pathlib.Path('/etc/systemd/system').glob('echo-*')]:
            archive.add(path, str(path).lstrip('/'))
    with tarfile.open(output) as archive:
        for member in archive:
            if member.isfile():
                with archive.extractfile(member) as f:
                    digest = hashlib.file_digest(f, 'sha256').digest()
                    if member.name == 'var/lib/echo-api/echo.db':
                        with db.open('rb') as original:
                            if digest != hashlib.file_digest(original, 'sha256').digest():
                                raise RuntimeError('Archive verification failed')
    output.replace(root / ('echo-' + day + '.tar.gz'))
for old in sorted(root.glob('echo-' + '[0-9]' * 8 + '.tar.gz'))[:-7]:
    if old.is_file() and not old.is_symlink():
        old.unlink()
print('ECHO daily backup verified', day)
