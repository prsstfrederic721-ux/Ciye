const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),esbuild=require('esbuild')
fs.mkdirSync('.tools',{recursive:true})
const read=p=>fs.readFileSync(p,'utf8')
const body=read('src/index.html').split('<body>')[1].split('<script')[0]
const css=read('src/main.css').replace('url(font.woff2)','url(data:font/woff2;base64,'+fs.readFileSync('app/src/main/assets/font.woff2').toString('base64')+')')+'\n'+read('src/v2.css')+'\n'+read('src/reader.css')
const ids='chevron-left chevron-right eye bookmark bookmark-check x grip-horizontal eye-off panel-top headphones volume-2 star plus minus pause play'.split(' ')
const icons=Object.fromEntries(ids.map(k=>[k,read('node_modules/lucide-static/icons/'+k+'.svg').split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()]))
const script=read('src/app.js')
const source=script.slice(0,script.indexOf('const Session='))+
'const timer={tick(){}};let callbacks=[],overlayClose,toastTimer,db,dict;'+script.slice(script.indexOf('function btn('),script.indexOf('function save('))+
script.slice(script.indexOf('function close('),script.indexOf('function confirm('))+
'const createReader=require("./reader.cjs");'+
'const sample='+read('app/src/main/assets/notes.json')+';const cet='+read('app/src/main/assets/cet.json')+';'+
"nav.hidden=true;m.className='reader';db=window.db=S.basicData();dict=S.dictionary(cet,[],{},sample.words);for(const r of sample.words)S.add(db,r,'照片笔记');"+
"const speaking=window.speaking=[];let reading;window.start=(o={},large=false)=>{if(reading)reading.destroy();db.reader.settings=o;reading=createReader({m,$,ic,e,btn,sheet,close,dismiss,toast,save(){},db,word,stats,detail(k){window.lastKey=k},adjustStar(k,n){S.adjustStar(db,dict,k,n)},speak(text,lang,done){speaking.push([text,lang]);setTimeout(()=>done(true),5)},stopSpeech(){},exit(){},activity(){},resetButtons:()=>{callbacks=[]}});reading.open(large?dict.ids:Object.keys(db.book),'错题本',large?'cet':'test')};window.start();"
const bundled=esbuild.buildSync({stdin:{contents:source,resolveDir:process.cwd()+'/src'},write:false,bundle:true,target:'chrome74',define:{ICONS:JSON.stringify(icons)}}).outputFiles[0].text
let page,browser
const loc=s=>page.locator(s)
const click=s=>loc(s).first().click()
const wait=n=>page.waitForTimeout(n)
const shot=name=>page.screenshot({path:'.tools/rd-'+name+'.png'})
const info=()=>page.evaluate(()=>[document.querySelector('.rdTitle small').textContent,document.querySelector('[data-r="jump"] span').textContent])
async function run(){
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',deviceScaleFactor:1})
 page.setDefaultTimeout(10000)
 const errs=[];page.on('pageerror',err=>{console.log(err);errs.push(err.message)})
 await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body>'+body+'</body></html>')
 await page.addScriptTag({content:bundled})
 await page.evaluate(()=>document.fonts.ready)
 await wait(400)
 for(const [width,height] of [[390,844],[320,600],[580,920],[740,360],[912,420]]){
   await page.setViewportSize({width,height});await wait(300)
   await shot(width);console.log(width,await info())
   assert(await page.evaluate(()=>[...document.querySelectorAll('.rdBook, .rdStage, .rdShown, .rdShown .rdEntry, .rdToolbar')].every(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1)))
 }
 await page.setViewportSize({width:390,height:844});await wait(250)
 await click('[data-r=next]');await wait(300)
 const first=await loc('.rdShown .rdEnglish').first().innerText()
 await click('[data-r=bookmark]');await click('[data-r=prev]')
 await click('[data-r=jump]');await wait(250);await shot('jump')
 await click('.sheet .row');await wait(250)
 assert.equal(await loc('.rdShown .rdEnglish').first().innerText(),first)
 await click('.rdShown .rdStar');await click('.rdShown .rdStar');await click('.rdMarkCount button:nth-of-type(2)')
 assert.equal(await loc('.rdMarkCount strong').innerText(),'2')
 await click('.sheet footer .solid')
 await click('[data-r=settings]');await wait(260);await shot('settings')
 await click('[data-value=night]');await click('[data-tab="1"]');await click('[data-value=pair]');await wait(100);await shot('layout')
 await click('[data-tab="2"]');await wait(100);await shot('font');await click('.sheet footer .solid');await wait(250)
 await shot('night')
 await click('[data-r=mask]');await click('[data-value=zh]')
 assert(await loc('.rdShown .rdChinese.rdHide').count())
 await click('.rdShown .rdText');await wait(180);await shot('hidden')
 assert.equal(await loc('.rdShown .rdEntry:first-child .rdHide').count(),0)
 await click('[data-r=all]');assert.equal(await loc('.rdShown .rdHide').count(),0)
 await click('[data-r=cover]');await wait(150);await shot('cover')
 await click('[data-r=voice]');await click('[data-value=both]');await wait(220);await shot('speech');await click('.sheet footer .solid')
 await click('[data-r=play]');await wait(500);await click('[data-r=play]')
 assert.deepEqual(await page.evaluate(()=>speaking.map(i=>i[1])),['en','zh'])
 await page.evaluate(()=>window.start({layout:'card',examples:true,paper:'grid'}))
 await wait(220);await shot('card')
 await page.evaluate(()=>window.start({layout:'compact',paper:'mint'}))
 await wait(220);await shot('compact')
 const t=Date.now()
 await page.evaluate(()=>window.start({layout:'note'},true))
 await page.waitForFunction(()=>!document.querySelector('[data-r=jump] span').textContent.includes('…'),null,{timeout:15000})
 console.log('5407 keys ms',Date.now()-t,await info())
 for(const [width,height] of [[320,600],[390,844],[844,390]]){
   await page.setViewportSize({width,height});await wait(250)
   for(const layout of ['note','compact','pair','card']){
     await page.evaluate(()=>window.db.reader.positions={});await page.evaluate(layout=>window.start({layout,examples:true,motion:'none',mask:'en'}),layout)
     await page.waitForFunction(()=>!document.querySelector('[data-r=jump] span').textContent.includes('…'),null,{timeout:15000})
     const result=await page.evaluate(()=>{
       const b=document.querySelector('[data-r=next]'),shown=document.querySelector('.rdShown')
       const words=[],errors=[]
       do{
         const entries=[...shown.querySelectorAll('.rdEntry')]
         if(entries.length>1 && shown.scrollHeight>shown.clientHeight+1)errors.push('vert '+entries[0].dataset.i)
         if(shown.scrollWidth>shown.clientWidth+1 || entries.some(row=>row.scrollWidth>row.clientWidth+1))errors.push('horiz '+entries[0].dataset.i)
         words.push(...entries.map(row=>+row.dataset.i))
         if(b.disabled)break
         b.click()
       }while(words.length<380)
       return {words:words.length,all:words.every((value,i)=>words[i]===i),errors:errors.slice(0,2)}
     })
     console.log(width,layout,result)
     assert.deepEqual(result,{words:377,all:true,errors:[]})
   }
 }
 assert.deepEqual(errs,[])
}
run().catch(async e=>{console.error(e);if(page)await shot('error');process.exitCode=1}).finally(()=>browser?.close())
