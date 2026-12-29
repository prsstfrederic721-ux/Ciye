"""Rebuild the embedded data and human-readable import pack."""
from pathlib import Path
import csv, json, shutil
base=Path(__file__).resolve().parents[1]
assets=base/'app/src/main/assets'
data=base/'data'
out=base/'output'
out.mkdir(exist_ok=True)
assets.mkdir(parents=True,exist_ok=True)
for f in ('cet.json','lexicon.json','examples.json','CET-LICENSE.txt','EXAMPLES-LICENSE.txt','OPENCC-LICENSE.txt'):
    shutil.copyfile(data/f,assets/f)
rows=[]
for src in sorted(data.glob('notes*.tsv')):
    for day,pic,w,m,e,t in csv.reader(src.read_text().splitlines(),delimiter='\t',quoting=csv.QUOTE_NONE):
        assert e.count('___')==1 and '.' in m and w.strip()
        note={'fluence':'待核对 · 第 7 张字迹较模糊，若原意是“流动”，常用 flow。','postpone':'笔记中的 postphone 已更正为 postpone。','stem from':'笔记为 stemmed from，这里采用动词原形。','ingenuous':'注意和 ingenious（有独创性的）区分。'}.get(w,'')
        rows.append(dict(word=w,meaning=m,example=e,translation=t,date=day,photo=int(pic),note=note))
words={r['word'].lower() for r in rows}
pack=dict(format="ciye-words-1",title="我的手写错题 · 9 张照片",words=rows)
(assets/'notes.json').write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':')))
shutil.copyfile(assets/'notes.json',out/'notes.json')
print(len(rows),'rows', len(words),'words')
