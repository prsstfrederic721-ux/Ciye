"""Verify the signed APK contains exactly the study assets used in testing."""
from pathlib import Path
from zipfile import ZipFile
import json, sys, gzip, sqlite3, tempfile

root = Path(__file__).resolve().parents[1]
assets = root / 'app/src/main/assets'
apk = Path(sys.argv[1]) if len(sys.argv)>1 else root / 'output/Ciye.apk'
with ZipFile(apk) as archive:
    assert not archive.testzip(), "CRC error in APK"
    for file in assets.rglob('*'):
        if file.is_file():
            name='assets/'+file.relative_to(assets).as_posix()
            assert archive.read(name)==file.read_bytes(), name+' missing or modified'
    assert not any(n.endswith(('.p12','.jks','.keystore','study.json')) for n in archive.namelist())
    assert len(json.loads(archive.read('assets/cet.json')))==5407
    rows=json.loads(archive.read('assets/notes.json'))['words']
    assert len({r['word'].lower() for r in rows})==377
    with tempfile.TemporaryDirectory(dir=root/'output') as d:
        db=Path(d)/'lex.db'
        db.write_bytes(gzip.decompress(archive.read('assets/large.pack')))
        with sqlite3.connect(str(db)) as conn:
            assert conn.execute('pragma quick_check').fetchone()==('ok',)
            assert conn.execute('select count(*) from entry').fetchone()[0]==566408
            assert conn.execute("select meaning from entry where word='petrichor'").fetchone()[0].startswith('n. ')
        conn.close()
print("APK verified: source assets match, offline dictionary, notebook, CET-6, ZIP integrity")
