"""Produce a portable offline practice copy for phones that cannot install APKs."""
import re,base64,json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
src=root/'app/src/main/assets'
def uri(filename,content):
    return 'data:'+content+';base64,'+base64.b64encode((src/filename).read_bytes()).decode()
page=(src/'index.html').read_text()
page=page.replace("script-src 'self'","script-src 'unsafe-inline'").replace("font-src 'self'","font-src 'self' data:")
css=(src/'main.css').read_text().replace('url(garden.svg)','url('+uri('garden.svg','image/svg+xml')+')').replace('url(font.woff2)','url('+uri('font.woff2','font/woff2')+')')
page=page.replace('<link rel="stylesheet" href="main.css">','<style>'+css+'</style>')
assets={f.name:f.read_text() for f in src.iterdir() if f.suffix in ('.json','.txt')}
images={f.stem:uri('modes/'+f.name,'image/svg+xml') for f in (src/'modes').glob('*.svg')}
app=(src/'app.js').read_text().replace('modes/${k}.svg','${localPictures[k]}')
app=app.replace("fetch(","getAsset(")
js='const localPictures='+json.dumps(images)+',localAssets='+json.dumps(assets)+';async function getAsset(name){return {json:()=>JSON.parse(localAssets[name]),text:()=>localAssets[name]}};\n'+app
js=js.replace('</script','<\\/script')
page=page.replace('<script src="app.js"></script>','<script>'+js+'</script>')
(root/'output/Ciye-offline.html').write_text(page)

# Keep the double-click entry point in sync with the portable browser build.
(root/'Ciye.html').write_text(page,encoding='utf-8')
