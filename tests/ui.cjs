// Scripted, headless tests of the identical assets served in the Android WebView.
// Local HTTP only. A mock of the Java bridge tests callback handling without sending any photos.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const http=require('node:http'),assets=path.resolve(__dirname,'../app/src/main/assets')
const out=path.resolve(__dirname,'../.tools/qa');fs.mkdirSync(out,{recursive:true})
const server=http.createServer((req,res)=>{
  if(req.url==='/offline'){
    res.writeHead(200,{'Content-Type':'text/html'})
    fs.createReadStream(path.resolve(__dirname,'../output/Ciye-offline.html')).pipe(res);return
  }
  let f=path.resolve(assets,'.'+(req.url==='/'?'/index.html':req.url))
  if(!f.startsWith(assets+'/')||!fs.existsSync(f)){res.writeHead(404);res.end();return}
  const map={html:'text/html',js:'text/javascript',svg:'image/svg+xml',css:'text/css',json:'application/json',woff2:'font/woff2'}
  res.writeHead(200,{'Content-Type':map[f.split('.').pop()]||'text/plain'});fs.createReadStream(f).pipe(res)
})
let browser,page
const errors=[]
const loc=s=>page.locator(s)
const click=name=>page.getByRole('button',{name,exact:true}).first().click()
const snap=async name=>{await page.waitForTimeout(240);await page.screenshot({path:path.join(out,name+'.png')})}
const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('ciye')))
async function run(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const url='http://127.0.0.1:'+server.address().port+'/'
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
  page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',deviceScaleFactor:1})
  page.setDefaultTimeout(6500)
  page.on('pageerror',err=>{console.error(err);errors.push(err.message)})
  if(fs.existsSync(path.resolve(__dirname,'../output/Ciye-offline.html'))){
    await page.goto(url+'offline')
    await loc('.hero').waitFor()
    assert(await loc('.modes img').first().evaluate(i=>i.naturalWidth>0))
    await loc('.start').click()
    assert.equal(await loc('.option').count(),4)
    await page.evaluate(()=>{window.backInApp();localStorage.clear()})
    console.log('Single-file practice OK')
  }
  await page.goto(url);await loc('.hero').waitFor();await page.evaluate(()=>document.fonts.ready)
  for (const [width,height] of [[320,650],[360,720],[390,844],[430,900],[540,920]]){
    await page.setViewportSize({width,height});await snap('home-'+width)
    assert(await page.evaluate(()=>[...document.querySelectorAll('.modes button, main, .plan')].every(t=>t.scrollWidth<=t.clientWidth+1)))
  }
  await page.setViewportSize({width:390,height:844})
  let db=await state()
  assert.equal(Object.keys(db.book).length,377)
  await click('选择日期');await snap('dates')
  await loc('.dateItem').filter({hasText:'10月9日'}).click();await loc('.dateItem').filter({hasText:'10月13日'}).click()
  await click('确认选择 · 2 天');await click('顺序')
  await click('调整每日目标');await loc('#goal').fill('1');await click('保存目标')
  for(const mode of ['英文选中文','中文选英文','完形填空','连词成句']){
    await click(mode)
    let q=(await state()).session.q
    assert.equal(q.k,'hypothesis')
    await snap(q.mode)
    if(mode==='连词成句'){
      let tokens=db.book[q.k].example.replace('___',db.book[q.k].word).split(' ')
      if(tokens.length>10){
        const size=Math.ceil(tokens.length/9),a=[]
        for(let i=0;i<tokens.length;i+=size)a.push(tokens.slice(i,i+size).join(' '))
        tokens=a
      }
      for(const token of tokens)await page.locator('.pieces button:enabled').filter({hasText:new RegExp('^'+token.replace(/[.]/g,'\\.')+'$')}).first().click()
      await click('检查答案')
      assert(await loc('.answerBox.right').count())
    }else{
      assert.equal(await loc('.option').count(),4)
      const index=q.choices.findIndex(c=>mode==='英文选中文'?c!==q.right:c===q.right)
      await loc('.option').nth(index).click()
      if(mode==='英文选中文'){
        await snap('wrong')
        assert.equal(await loc('.option.wrong').count(),1)
        await click('暂停练习');await page.reload();await loc('.start').click()
        assert.equal((await state()).history[0].chosen,q.choices[index])
        assert.equal(await loc('.option.wrong').count(),1)
      }
      assert.equal(await loc('.option.right').count(),1)
    }
    await click('查看结果')
    if(mode==='英文选中文'){
      await snap('finish');await click('再练 1 道错题')
      const q2=(await state()).session.q
      await loc('.option').nth(q2.choices.indexOf(q2.right)).click();await click('查看结果')
    }
    await click('回到学习页')
  }
  await click('词本');await click('错题本');await snap('notes');await click('答错过');await loc('.wordLine').first().click();await snap('detail')
  assert((await loc('.mistake').innerText()).includes((await state()).history[0].chosen))
  await click('关闭');await click('六级词库');await snap('cet');await loc('#search').fill('abandon');await loc('.wordLine').first().click();await click('加入错题本')
  assert((await state()).book.abandon)
  await click('AI 导入');await snap('ai');await click('粘贴词单')
  await loc('#text').fill('2025.11.05\nresilient adj 有弹性的\nhypothesis\nelaborate');await click('预览词单');await snap('review')
  await loc('.nextBar button').click();await click('关闭')
  assert((await state()).book.resilient.dates.includes('2025-11-05'))
  await click('学习');await click('设置');await click('导出学习备份')
  await click('选择练习词库');await loc('.row').filter({hasText:'大学英语六级'}).click()
  await loc('.start').click()
  const first=(await state()).session.q
  await click('我不认识')
  assert((await state()).book[first.k])
  await click('暂停练习');await click('AI 导入')
  await loc('#file').setInputFiles(path.resolve(assets,'notes.json'))
  await loc('.review').waitFor()
  await loc('.nextBar button').click();await click('关闭')
  await page.evaluate(()=>{window.backInApp();localStorage.clear()})
  await page.addInitScript(()=>{
    window.Ciye={boot(){},hasKey(){return true},load(){return localStorage.getItem('ciye')},save(d){localStorage.setItem('ciye',d);return true},
      gpt(h,p,img){window.lastImage=img;window.fromPhone('gpt',JSON.stringify({reply:'模拟识图结果',words:[{date:'10-25',word:'optimize',meaning:'v. 优化',example:'We need to ___ the system.',translation:'我们需要优化这个系统。'}]}))},
      ocr(data){window.fromPhone('ocr','river\nhypothesis\nnotebook')}}
  })
  await page.reload();await click('AI 导入')
  await loc('#album').setInputFiles(path.join(out,'home-390.png'))
  await click('旋转照片');await click('本机识别');await loc('.nextBar button').click();await click('关闭')
  assert((await state()).book.river)
  await click('AI 导入')
  await loc('#album').setInputFiles(path.join(out,'home-390.png'));await click('GPT 识图')
  await loc('.nextBar button').click();await click('关闭')
  assert(await page.evaluate(()=>window.lastImage.startsWith('data:image/jpeg')))
  assert.equal((await state()).book.optimize.meaning,'v. 优化')
  assert.deepEqual(errors,[])
  console.log('Passed: 5 widths, notebook, CET-6, dates, four quiz modes, incorrect choices, retry, resume, file and text imports, mock OCR & GPT')
}
run().catch(async err=>{console.error(err);if(page){console.error((await loc('body').innerText()).slice(0,500));await snap('error')}process.exitCode=1}).finally(async()=>{await browser?.close();server.close()})
