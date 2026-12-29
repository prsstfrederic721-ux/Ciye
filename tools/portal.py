"""Build the private Android hand-off page. Run with one or more new word packs.
The first pack is the notebook, subsequent packs are retained in descending order.
Only the reviewed fields listed below cross into the private site.
"""
import gzip, base64, re, sys, shutil, json, html
from pathlib import Path
root=Path(__file__).resolve().parents[1]
dist=root/'sites/ciye-sync/dist'
dist.mkdir(exist_ok=True,parents=True)
shutil.copyfile(root/'src/garden.svg',dist/'garden.svg')
def put(src):
    obj=json.loads(src.read_text())
    assert re.fullmatch('[a-zA-Z0-9_-]+',src.stem)
    assert obj['format']=='ciye-words-1' and obj['words']
    rows=[{k:r[k] for k in ['word','meaning','example','translation','date','note','photo'] if k in r} for r in obj['words']]
    for r in rows:assert r.get('word') and r.get('meaning')
    data={'format':obj['format'],'title':obj.get('title','我的新词'),'words':rows}
    (dist/(src.stem+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
for f in (sys.argv[1:] or ['output/notes.json']):put(Path(f))
cards=[]
for pack in sorted(dist.glob('*.json'),key=lambda p:('' if p.stem=='notes' else p.stem),reverse=True):
    data=json.loads(pack.read_text())
    rows=data['words']
    unique=len(set(r['word'].lower() for r in rows))
    sample=' · '.join(r['word'] for r in rows[:3])
    compressed=base64.urlsafe_b64encode(gzip.compress(pack.read_bytes(),mtime=0)).decode().rstrip('=')
    assert len(compressed)<175000 and gzip.decompress(base64.urlsafe_b64decode(compressed+'==='))==pack.read_bytes()
    link='intent://import?p='+compressed+'#Intent;scheme=ciye;package=cn.ciye.words;end'
    title=html.escape(data['title'])
    cards.append(f'''<article><h2>{title}</h2><p><b>{unique} 词</b>　{html.escape(sample)}</p>
    <a class="cta" href="{link}">在词页中核对</a>
    <div class="links"><a href="{pack.name}" download="{pack.name}">下载词包</a><button data-id="{pack.name}">复制词单</button></div></article>''')
page='''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>词页 · 私人词包</title>
<style>
*{box-sizing:border-box}body{font:16px/1.6 system-ui,sans-serif;margin:auto;padding:24px 20px;max-width:520px;background:#f5faf6;color:#183c32}
header{border-radius:24px;background:#dff5e5 url(garden.svg) center/cover;aspect-ratio:1.75;padding:7% 6%}
h1,h2,p{margin:0}h1{font-size:28px}h2{font-size:20px}header span{color:#217755;font-weight:700;font-size:14px}
article{background:white;border:1px solid #e3ede6;border-radius:20px;margin:16px 0;padding:18px 18px 8px}
p{margin:8px 0 15px;color:#526b60;overflow-wrap:anywhere}a,button{font:inherit;color:#087c5a;display:block;text-decoration:none;text-align:center;cursor:pointer;border:0;background:transparent;padding:11px}
.cta{background:#087c5a;border-radius:14px;color:white;font-weight:bold}
.links{display:flex;margin-top:5px}.links>*{flex:1;font-size:15px}
footer{padding:4px;font-size:14px;color:#546a62}b{color:#107552}
</style></head><body>
<header><span>词页</span><h1>私人词包</h1></header>
<main>''' + ''.join(cards) + '''</main>
<footer>在安装词页的安卓手机上打开，核对后加入错题本。如果浏览器没有唤起应用，下载词包后到「AI 导入」选择「导入文件」。初始笔记已内置，重复导入会合并日期。</footer>
<script>for(const button of document.querySelectorAll('button'))button.addEventListener('click',async()=>{
 try{const res=await fetch('./'+button.dataset.id);if(!res.ok)throw Error();const pack=await res.json();await navigator.clipboard.writeText(JSON.stringify(pack));button.textContent='已复制词单'}catch{button.textContent='请下载词包'}
});</script></body></html>'''
(dist/'index.html').write_text(page)
print(len(cards),'word packs verified')

