const S=require('./study.cjs')
const icons=ICONS
const $=selector=>document.querySelector(selector)
const m=$('#main'),nav=$('#nav'),shade=$('#shade'),native=window.Ciye
const escapeMap={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
const e=text=>String(text??'').replace(/[&<>"']/g,c=>escapeMap[c])
const ic=(name,size=20)=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[name]||''}</svg>`
const logo='<svg width="34" height="34" viewBox="0 0 40 40" fill="#10865f"><path d="M2 10Q11 9 18.5 16V36Q10 31 2 31Z"/><path d="M21.5 18Q28 13 38 13V32Q28 32 21.5 36Z"/><path fill="#88c743" d="M19 14Q20 2 37 2Q34 13 19 14"/></svg>'
const word=k=>S.get(db,dict,k)
const stats=k=>db.stats[k]||{hits:0,misses:0,level:0}
const logToday=()=>{const d=S.today();return db.history.filter(h=>h.day===d)}
const seen=()=>new Set(logToday().map(h=>h.k)).size
const modes={en:'英文选中文',cn:'中文选英文',cloze:'完形填空',order:'连词成句',mix:'混合练习'}
const Session=require('./session.cjs'),createReader=require('./reader.cjs'),Search=require('./search.cjs')
const tabs={home:['house','学习'],notes:['notebook-tabs','词本'],ai:['scan-line','AI 导入'],find:['search','词典'],stats:['circle-user-round','我的']}
const names={notes:'错题本',cet:'六级词库',stars:'收藏夹',mastered:'已掌握'}
let libraryKey='notes',reader,readingFrom,readingTop,searchTimer,lookupID=0,extra=[],waiting=false,failedLookup=false
let resultStart=0,typed='',snapshot=false,chartMode='time',starMin=1
const countStars=k=>db.stars[k]||0
const masteredKeys=()=>Object.keys(db.stats).filter(k=>db.stats[k].mastered)
const keySet=k=>k==='notes'?Object.keys(db.book):k==='cet'?dict.ids:k==='stars'?Object.keys(db.stars).sort((a,b)=>countStars(b)-countStars(a)):masteredKeys()
const timer=Session.timer({data:()=>db,learning:()=>['quiz','reader'].includes(view)||!!$('.sheet .definition'),question:()=>view==='quiz'?db.session?.q:null})
const sound=Session.audioEngine({native,voice:()=>db.voice,toast})
const speak=sound.speak,stopSpeech=sound.stop
function activeInput(){timer.touch()}
for(const type of ['pointerdown','touchstart','keydown','input','wheel'])document.addEventListener(type,activeInput,{capture:true,passive:true})
function syncTime(){if(timer.flush()&&db)save()}
setInterval(syncTime,10000)
function adjustStar(k,delta){const n=S.adjustStar(db,dict,k,delta);save();return n}
function starBar(k,refresh){
  const n=countStars(k)
  return `<div class="starBar ${n?'collected':''}">${btn(ic('minus',17),()=>{adjustStar(k,-1);refresh()},'','减少收藏次数',n?'':'disabled')}${btn(ic('star',17)+(n?' × '+n:' 收藏'),()=>{adjustStar(k,1);refresh()},'mark','收藏一次')}${btn(ic('plus',17),()=>{adjustStar(k,1);refresh()},'','增加收藏次数')}</div>`
}
function tags(k,w=word(k)){
  const badges=[[db.book[k],'错题本',''],[w.cet,'六级','cet'],[countStars(k),'收藏 × '+countStars(k),'star'],[stats(k).mastered,'已掌握','learned'],[w.photos?.length,'照片笔记',''],[w.source&&!w.photos?.length&&!['六级词库','词典','扩展词典','练习错题'].includes(w.source),w.source,''],[dict.all.has(k)||w.source==='词典'||w.source==='扩展词典','词典','lex']]
  return `<div class="tags">${badges.filter(a=>a[0]).map(([,name,cls])=>`<span class="${cls}">${e(name)}</span>`).join('')}</div>`
}
function changeOrder(value){
  const again=orderMode()==='shuffle'&&value==='shuffle'
  if(again)db.reader.shuffleSeed=Math.floor(Math.random()*2147483647)
  db.prefs.smart=value==='smart';db.prefs.random=value!=='sequence'
  save();render(true)
  if(again)toast('已重新打乱阅读顺序')
}
const orderMode=()=>db.prefs.smart?'smart':db.prefs.random?'shuffle':'sequence'
const orders={smart:'智能',shuffle:'乱序',sequence:'顺序'}
function orderToggle(){
  return `<div class="toggle sort">${Object.entries(orders).map(([k,v])=>btn(v,()=>changeOrder(k),k===orderMode()?'on':'')).join('')}</div>`
}
function sorted(keys,reading=false){
  if(db.prefs.smart)return S.smartOrder(db,keys)
  if(!db.prefs.random)return keys
  if(!reading)return S.shuffle(keys)
  const bookSeed=Number.isInteger(db.reader.shuffleSeed)?db.reader.shuffleSeed:1
  // Keep shuffled pages stable across visits and changes in screen size.
  const hash=k=>{let x=2166136261^bookSeed;for(let i=0;i<k.length;i++)x=Math.imul(x^k.charCodeAt(i),16777619);return ((x^(x>>>16))>>>0)}
  return keys.slice().sort((a,b)=>hash(a)-hash(b))
}
function readBook(fromList=false){
  const p=db.prefs,k=fromList?libraryKey:p.source,days=fromList?queryDays:p.days
  const keys=fromList?listKeys():S.pool(db,dict)
  if(!keys.length)return toast('没有可阅读的词，请调整词本或筛选条件')
  let id=[k,orderMode(),days.slice().sort().join(','),fromList?filter:'all',fromList?S.id(search):'',k==='stars'?fromList?starMin:p.minStar:''].join('|')
  timer.touch();readingFrom=view;readingTop=m.scrollTop
  close();nav.hidden=true;view='reader';m.className='reader';callbacks=[]
  reader=createReader({m,$,ic,e,btn,iconBtn,sheet,close,dismiss,toast,save,db,word,stats,detail,adjustStar,speak,stopSpeech,exit:exitReader,activity:activeInput,resetButtons:()=>{callbacks=[]}})
  reader.open(sorted(keys,true),names[k],id)
}
function exitReader(){
  timer.touch()
  go(readingFrom,false);m.scrollTop=readingTop
}
function openLibrary(k){libraryKey=k;go('notes')}
function showSearch(text=''){typed=text;go('find');$('#lookup').focus()}
function openOxford(term){
  if(native?.oxford)native.oxford(term)
  else window.open('https://www.oxfordlearnersdictionaries.com/search/english/?q='+encodeURIComponent(term),'_blank','noopener')
}
function remember(){
  const q=typed.trim()
  if(!q)return
  db.recent=[q,...db.recent.filter(t=>S.id(q)!==S.id(t))].slice(0,15);save()
}
function dictionaryPage(){
  return header('全局查词',iconBtn('info',credits,'词典来源'))+
    `<div class="search lookupBar"><div>${ic('search')}<input type="search" id="lookup" maxlength="90" aria-label="全局查词" placeholder="查英文、词组或中文释义" enterkeyhint="search" value="${e(typed)}"></div>${btn('搜索',()=>{remember();$('#lookup').blur();runSearch()},'smallSolid')}</div>
     <div id="matches"></div>`
}
function runSearch(){
  clearTimeout(searchTimer)
  const q=S.id(typed),id=++lookupID
  extra=[];failedLookup=false;pageCount=36
  waiting=!!(native?.lookup&&q)
  drawResults()
  if(waiting)native.lookup(Search.simplify(q),id)
}
function receiveLookup(data){
  const [i,rows]=JSON.parse(data)
  if(i!==lookupID||view!=='find')return
  waiting=false;failedLookup=!Array.isArray(rows);extra=rows||[]
  for(const [word,meaning,ipa] of extra){
    const k=S.id(word)
    if(S.acceptable(word)&&S.meaningOk(meaning)&&!dict.all.has(k))dict.all.set(k,{word,meaning,ipa,large:true})
  }
  drawResults()
}
function drawResults(){
  if(view!=='find')return
  const output=$('#matches'),q=S.id(typed)
  // A lookup may finish while the user is looking at a word. Never invalidate its buttons.
  if(!shade.hidden)return
  callbacks.length=resultStart
  const pick=t=>{typed=t;$('#lookup').value=t;remember();runSearch()}
  if(!q){
    const recent=db.recent
    output.innerHTML=`<p class="muted">同时查询错题本、六级词库、收藏夹、已掌握和${native?.lookup?'扩展':'常用'}英汉词典。</p>${recent.length?`<div class="sectionTitle"><h2>最近搜索</h2>${btn('清空',()=>{db.recent=[];save();drawResults()},'link')}</div><div class="popular">${recent.map(t=>btn(e(t),()=>pick(t),'surface')).join('')}</div>`:''}
      <h2 class="sectionTitle">常错词</h2><div class="group">${Object.keys(db.stats).filter(k=>db.stats[k].misses>0).sort((a,b)=>stats(b).misses-stats(a).misses).slice(0,7).map(k=>row('history',e(word(k).word),()=>pick(word(k).word),'错 '+stats(k).misses+' 次')).join('')||'<p class="empty">答错的词会出现在这里</p>'}</div>
      <div class="group">${row('library-big','大学英语六级',()=>openLibrary('cet'),dict.ids.length+' 词')}${row('book-open','我的错题',()=>openLibrary('notes'),Object.keys(db.book).length+' 词')}</div>`
    return
  }
  const items=Search.rank(q,dict,db,extra)
  let html='',suggest=false
  for(const {k,n} of items.slice(0,pageCount)){
    if(n===5&&!suggest){html+='<h3 class="suggest">相近拼写</h3>';suggest=true}
    const w=word(k)
    html+=`<div class="hit">${btn(`<strong>${e(w.word)}</strong>${n===1?'<em>原形</em>':''}${tags(k,w)}<div>${e(w.meaning)}</div>`,()=>{remember();detail(k)},'wordLine')}${db.book[k]?iconBtn('check',()=>detail(k),'已在错题本','positive'):iconBtn('plus',()=>{remember();addFromSearch(k);drawResults()},'加入错题本 '+w.word,'addHit')}</div>`
  }
  output.innerHTML=`<div class="listCaption"><span>${waiting?'正在查询扩展词典…':failedLookup?'扩展词典暂不可用，请检查存储空间':'本次匹配 '+items.length+' 条'}</span>${btn('手动添加',()=>editWord(null,null,typed),'link')}</div>
    ${html?'<div class="group">'+html+'</div>':waiting?'':'<p class="empty">没有找到这个词，试试查原形或短语。</p>'}
    ${items.length>pageCount?btn('加载更多',()=>{pageCount+=60;drawResults()},'soft full'):''}
    <div class="group external">${row('external-link','去牛津官网查词',()=>{remember();openOxford(typed)},'浏览器')}${row('sparkles','请 GPT 解释这个词',()=>{remember();draft='请解释“'+typed+'”的词性、中文意思和例句，并整理成可导入的词条。';go('ai')},'编辑后发送')}</div>`
}
function addFromSearch(k){
  const w=word(k)
  const ok=S.add(db,{...w,date:S.today()},w.cet?'六级词库':'扩展词典')
  if(ok){save();toast('已加入错题本 · '+w.word)}
  else toast('需要先补全词性或释义')
}

let db,dict,seed,view='home',callbacks=[],overlayClose,toastTimer,lastDay=S.today()
let search='',filter='all',pageCount=36,daysDraft=[],queryDays=[],hideMeaning=false,progressError=false
let reviewRows=[],sourceName,reviewReturn='ai',reviewStatus='all',backupCopy
let hasKey=false,picture='',pending=false,draft='',turns=[]
function btn(content,fn,cls='',label='',extra=''){
  let code=callbacks.push(fn)-1
  return `<button type="button" class="${cls}" data-act="${code}" ${label?'aria-label="'+e(label)+'"':''} ${extra}>${content}</button>`
}
const iconBtn=(name,fn,label,cls='')=>btn(ic(name,22),fn,'iconBtn '+cls,label)
const row=(name,title,fn,annotation='',cls='')=>btn(`${ic(name)}<b>${title}</b><span>${e(annotation)}</span>${ic('chevron-right',17)}`,fn,'row '+cls)
function toast(text){
  const t=$('#toast')
  clearTimeout(toastTimer);t.textContent=text;t.classList.add('show')
  toastTimer=setTimeout(()=>t.classList.remove('show'),3000)
}
document.addEventListener('click',ev=>{
  const target=ev.target.closest('[data-act]')
  if(target&&!target.disabled)callbacks[+target.dataset.act]?.(target)
  else if(ev.target===shade)dismiss()
})
function save(){
  try{
    const text=JSON.stringify(db)
    if(native){if(!native.save(text))throw Error('storage')}
    else localStorage.setItem('ciye',text)
    progressError=false
  }catch{progressError=true;toast('手机存储不足，进度暂未保存，请先导出备份')}
}
function close(){shade.hidden=true;shade.innerHTML='';overlayClose=null}
function dismiss(){timer.tick();const f=overlayClose;close();f?.()}
function sheet(title,body,footer='',onClose=null){
  overlayClose=onClose
  shade.hidden=false
  shade.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="${e(title)}"><header><h2>${e(title)}</h2>${iconBtn('x',dismiss,'关闭')}</header><div class="sheetBody">${body}</div>${footer?'<footer>'+footer+'</footer>':''}</div>`
}
function confirm(title,text,yes,action,back=null,danger=false){
  sheet(title,`<p>${e(text)}</p>`,`<div class="actions">${btn('取消',dismiss,'soft')}${btn(e(yes),()=>{close();action()},danger?'solid red':'solid')}</div>`,back)
}
function go(to,reset=true){
  timer.touch();syncTime()
  if(reader){reader.destroy();reader=null}
  clearTimeout(searchTimer);lookupID++
  stopSpeech()
  close()
  $('#toast').classList.remove('show')
  if(reset){search='';pageCount=36;filter='all';queryDays=[]}
  view=to; render()
}
function render(keep=false){
  if(view==='reader'){dismiss();reader?.refresh();return}
  if(['quiz','finish'].includes(view)&&!db.session)view='home'
  const top=keep?m.scrollTop:0
  callbacks=[]
  close()
  nav.hidden=!tabs[view]
  nav.innerHTML=nav.hidden?'':Object.entries(tabs).map(([key,[icon,text]])=>btn(ic(icon,24)+text,()=>{if(view!==key)go(key)},view===key?'active':'')).join('')
  m.className=view
  m.innerHTML=({home,notes:library,find:dictionaryPage,quiz,finish,ai,review,stats:activity})[view]()
  m.scrollTop=top
  if(view==='notes'||view==='cet'){
    $('#search').oninput=ev=>{search=ev.target.value;pageCount=36;updateList()}
    updateList();m.scrollTop=top
  }
  if(view==='find'){
    resultStart=callbacks.length
    $('#lookup').oninput=ev=>{
      typed=ev.target.value;lookupID++;clearTimeout(searchTimer)
      searchTimer=setTimeout(runSearch,170)
    }
    $('#lookup').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();remember();ev.target.blur();runSearch()}}
    runSearch()
  }
  if(view==='ai'){
    $('#draft').oninput=ev=>{draft=ev.target.value}
    if(turns.length)m.scrollTop=m.scrollHeight
  }
}
function header(title,extra='',back=null){return `<header>${back?iconBtn('chevron-left',back,'返回'):''}<h1>${title}</h1>${extra}</header>`}
function home(){
  const p=db.prefs,n=seen(),target=p.goal,percent=Math.min(n/target*100,100),count=S.pool(db,dict).length
  const now=new Date(),last=db.session
  const date=`${now.getMonth()+1}月${now.getDate()}日  周${'日一二三四五六'[now.getDay()]}`
  const source=names[p.source],due=S.dueMastered(db)
  const subtitle=p.days.length===1?S.showDate(p.days[0]):p.days.length?'已选 '+p.days.length+' 天':'全部日期'
  const startTitle=last?'继续练习  '+(last.i+1)+' / '+last.queue.length:(n>=target?'再练一组':'开始复习')
  return header(logo+'词页',btn(date,()=>go('stats'),'date')+iconBtn('search',()=>showSearch(),'全局查词')+iconBtn('settings',settings,'设置'))+
  `<section class="hero"><div class="goal">
    ${btn('今日已学 '+ic('pencil',14),goal,'editGoal','调整每日目标')}
    <div class="total"><strong>${n}</strong> / ${target} 词</div>
    <div class="bar"><div style="width:${percent}%"></div></div>
    </div><div class="startRow">${btn(startTitle+ic('arrow-right',18),()=>last?go('quiz'):start('mix'),'solid start')}${btn(ic('book-open-text',19)+'看单词',()=>readBook(),'white readStart')}</div>
  </section>
  <div class="plan surface">${btn(ic('book-marked')+'<b>'+source+'</b>'+ic('chevron-down',15),chooseSource,'','选择练习词库')}
    ${btn(ic('calendar-days')+'<b>'+subtitle+'</b>'+ic('chevron-down',15),()=>dates(false),'','选择日期')}</div>
  ${p.source==='stars'?btn('至少收藏 '+p.minStar+' 次'+ic('chevron-down',15),()=>pickMin(false),'link'):''}
  ${due.length?btn(ic('badge-check',18)+'已掌握 · '+due.length+' 词到期巩固'+ic('chevron-right',16),()=>practiceKeys(due),'link full'):''}
  <div class="sectionTitle"><h2>专项练习</h2>${orderToggle()}</div>
  <div class="modes">${['en','cn','cloze','order'].map(k=>btn(`<img alt="" src="modes/${k}.svg"><b>${modes[k]}</b>`,()=>start(k),k)).join('')}</div>
  ${btn(`<span class="cameraMark">${ic('camera',23)}</span><div><b>拍照导入错题</b><small>识别手写笔记，加入错题本</small></div>${ic('chevron-right')}`,()=>go('ai'),'importRow surface')}
  ${btn(ic('clock',16)+'今日学习 '+Session.duration(db.time[S.today()])+'　'+source+' · '+count+' 词'+ic('chevron-right',14),()=>go('stats'),'summaryLink')}
  ${progressError?'<p class="negative">存储空间不足，进度暂未保存。</p>':''}`
}
function goal(){
  const preset=[5,10,20,30,50,100]
  sheet('每日目标',`<div class="goalInput"><input aria-label="每日词数" type="number" id="goal" min="1" max="500" inputmode="numeric" value="${db.prefs.goal}"> 词 / 天</div>
  <div class="grid3">${preset.map(n=>btn(n,()=>{$('#goal').value=n},'soft')).join('')}</div><p class="muted">每天按不同单词计数。重复练习同一个词，只计入一次。</p>`,btn('保存目标',()=>{
    let n=Number($('#goal').value)
    if(!Number.isInteger(n)||n<1||n>500)return toast('请输入 1 到 500 的整数')
    db.prefs.goal=n;save();render()
  },'solid'))
}
function chooseSource(){
  const p=db.prefs
  sheet('练习词库',`<div class="group">${Object.entries(names).map(([k,t])=>btn(ic(({notes:'notebook-tabs',cet:'library-big',stars:'star',mastered:'badge-check'})[k])+'<b>'+(k==='cet'?'大学英语六级':t)+'</b><span>'+keySet(k).length+' 词</span>'+(p.source===k?ic('check'):''),()=>{if(p.source!==k)p.days=[];p.source=k;save();render()},'row')).join('')}</div>
    <p class="muted">错题本收录笔记和答错的词。智能模式优先复习到期词，并参考答错次数、收藏次数、遗忘间隔、近期错误和答题用时。已掌握的词按 3、7、15、30、60 天安排巩固。</p>`)
}
function dates(inList){
  const source=inList?libraryKey:db.prefs.source==='cet'?'notes':db.prefs.source
  const all={}
  for(const k of keySet(source))for(const d of word(k).dates||[])all[d]=(all[d]||0)+1
  const keys=Object.keys(all).sort((a,b)=>a==='undated'?1:b==='undated'?-1:b.length-a.length||a.localeCompare(b))
  daysDraft=[...(inList?queryDays:db.prefs.days)]
  const draw=()=>{
    const scroll=$('.sheetBody')?.scrollTop||0
    const datesList=keys.map(d=>btn(`<b>${S.showDate(d)}</b><small>${all[d]} 词</small>${daysDraft.includes(d)?ic('circle-check',18):''}`,()=>{
      daysDraft=daysDraft.includes(d)?daysDraft.filter(a=>a!==d):daysDraft.concat(d);draw()
    },'dateItem '+(daysDraft.includes(d)?'selected':''))).join('')
    sheet('按日期选择'+names[source],`<p class="muted">可多选，按笔记日期和答错日期筛选，重复词只练一次。六级词库按日期筛选时会切换到错题本。</p>${btn('全部日期'+(!daysDraft.length?ic('check',18):''),()=>{daysDraft=[];draw()},'soft full')}<div class="dateList">${datesList}</div>`,
      btn(daysDraft.length?'确认选择 · '+daysDraft.length+' 天':'确认全部日期',()=>{
        if(inList){queryDays=daysDraft;pageCount=36}
        else{db.prefs.days=daysDraft;db.prefs.source=source;save()}
        render()
      },'solid'))
    $('.sheetBody').scrollTop=scroll
  }
  draw()
}
function settings(){
  sheet('学习设置',`<div class="group">
    ${row('target','每日目标',goal,db.prefs.goal+' 词')}
    ${row('chart-no-axes-column','学习统计',()=>go('stats'))}
    ${row('volume-2','朗读设置',voicePanel,db.voice.auto?'自动朗读':'手动朗读')}
    ${row('key-round','OpenAI API 密钥',config,hasKey?'已保存':'未设置')}
    </div><div class="group">
    ${row('download','导出学习备份',backup)}${row('file-up','导入词包或恢复备份',()=>$('#file').click())}
    ${snapshot?row('history','恢复升级前的记录',()=>oldBackup(),'1.0 快照'):''}
    ${row('book-open','恢复初始笔记',()=>confirm('补回初始笔记','将补回已移除的照片词条并合并原始日期，保留已有释义与答题记录。','补回',()=>{seed.forEach(w=>S.add(db,w,'照片笔记'));save();render();toast('初始笔记已合并')}))}
    ${row('info','词库来源与许可',credits)}</div><p class="muted">词页 2.0 · 进度保存在本机。卸载前请导出备份。朗读使用手机的英语语音包。</p>`)
}
async function credits(){
  const files=await Promise.all(['CET-LICENSE.txt','OPENCC-LICENSE.txt','EXAMPLES-LICENSE.txt','CREDITS.txt'].map(f=>fetch(f).then(r=>r.text())))
  sheet('词库来源与许可',`<p>照片笔记收录 377 个词和短语，配有原创例句。六级词库采用 ECDICT 的 CET-6 标签，包含四、六级共用词。${native?.lookup?'离线扩展词典采用 ECDICT 的 566,408 个去重词条，含词组及词形。首次查词需约 51 MB 存储空间。':'浏览器版使用精简的常用词典。'}牛津官网通过浏览器访问，只有点击时才会发送查询词。</p><pre>${e(files.join('\n\n'))}</pre>`)
}
function backup(){
  timer.tick();const text=JSON.stringify({format:'ciye-backup-2',data:db})
  if(native)native.backup(text)
  else{
    const anchor=document.createElement('a');anchor.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));anchor.download='词页备份-'+S.today()+'.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),10000)
  }
  close()
}
function voicePanel(){
  const v=db.voice
  const choice=(title,key,items)=>`<div class="voiceLine"><b>${title}</b><div class="toggle">${items.map(([id,t])=>btn(t,()=>{v[key]=id;save();voicePanel()},v[key]===id?'on':'')).join('')}</div></div>`
  sheet('朗读设置',choice('答题后读正确单词','auto',[[true,'开启'],[false,'关闭']])+choice('英语口音','accent',[['US','美式'],['GB','英式']])+choice('单词重复','repeat',[[1,'1 次'],[2,'2 次'],[3,'3 次']])+choice('再读一遍例句','sentence',[[true,'开启'],[false,'关闭']])+`<label class="voiceLine">语速<input type="range" min="0.5" max="1.5" step="0.05" value="${v.speed}" id="rate"><b id="speed">${v.speed}×</b></label><p class="muted">口音和可用语言取决于手机的语音引擎。若听不到声音，请检查媒体音量及系统文字转语音设置。看单词时可另设连续朗读次数。</p>`,
  `<div class="actions">${btn(ic('volume-2')+'试听',()=>speak('hypothesis'),'soft')}${btn('完成',dismiss,'solid')}</div>`,stopSpeech)
  $('#rate').oninput=ev=>{v.speed=+ev.target.value;$('#speed').textContent=v.speed+'×'}
  $('#rate').onchange=save
}
function activity(){
  const day=S.today(),a=Session.totals(db),days=a.week
  const values=days.map(d=>chartMode==='time'?Math.round((db.time[d]||0)/1000):new Set(db.history.filter(h=>h.day===d).map(h=>h.k)).size)
  const max=Math.max(...values,1)
  const due=S.dueMastered(db)
  const metric=(v,l)=>`<div><strong>${v}</strong>${l}</div>`
  return header('我的学习',iconBtn('settings',settings,'设置'))+
    `<section class="surface overview"><small>今日学习时长</small><h2>${Session.duration(db.time[day])}</h2>
      <div class="timeGrid">${[['本周',a.thisWeek],['本月',a.month],['累计',a.total]].map(([k,v])=>`<div><small>${k}</small><b>${Session.duration(v)}</b></div>`).join('')}</div>
      <div class="metrics">${metric(a.count,'今日答题')}${metric(a.accuracy,'正确率')}${metric(a.avg==='—'?'—':a.avg+'s','平均用时')}</div>
      <div class="metrics">${metric(a.streak+' 天','连续学习')}${metric(Object.keys(db.stars).length,'已收藏')}${metric(masteredKeys().length,'已掌握')}</div>
    </section>
    <div class="sectionTitle"><h2>最近七天</h2><div class="toggle">${[['time','时长'],['words','词数']].map(([k,n])=>btn(n,()=>{chartMode=k;render(true)},chartMode===k?'on':'')).join('')}</div></div>
    <div class="surface chart">${days.map((d,i)=>`<div><b>${chartMode==='time'&&values[i]>=60?(values[i]/60).toFixed(1)+'分':values[i]+(chartMode==='time'?'秒':'')}</b><span style="height:${3+values[i]/max*92}px"></span>${Number(d.slice(-2))}日</div>`).join('')}</div>
    <p class="muted">练习、翻页阅读和查看释义时计时。锁屏、切到后台或闲置 60 秒后暂停。旧版练习保留答题记录，时长从本次升级开始统计。</p>
    <div class="group">${row('volume-2','朗读设置',voicePanel,db.voice.auto?'答题后自动读':'已关闭')}${row('star','收藏夹',()=>openLibrary('stars'),Object.keys(db.stars).length+' 词')}${row('badge-check','已掌握',()=>openLibrary('mastered'),'待巩固 '+due.length+' 词')}${row('download','导出学习备份',backup)}</div>
    <h2 class="sectionTitle">最近练习</h2><div class="group">${db.history.slice(-60).reverse().map(h=>btn(ic(h.correct?'circle-check':'circle-x')+'<b>'+e(word(h.k).word)+'</b><span>'+e(modes[h.mode])+' · '+h.day.slice(5)+'</span>',()=>detail(h.k),'row '+(h.correct?'positive':'negative'))).join('')||'<p class="empty">还没有答题记录</p>'}</div>`
}
function detail(k){
  timer.touch()
  reader?.pause()
  const w=word(k),s=stats(k),inBook=!!db.book[k],wrong=db.history.filter(h=>h.k===k&&!h.correct).reverse()
  const finish=()=>{
    syncTime();stopSpeech();close()
    if(reader)reader.refresh()
    else if(view==='find')drawResults()
    else render(true)
  }
  const change=()=>{
    if(!S.master(db,dict,k,!s.mastered))return toast('请检查词条的拼写和释义')
    save();finish();toast(stats(k).mastered?'已移入「已掌握」，3 天后巩固':'已移回错题本')
  }
  sheet('单词详情',`<div class="wordHeading"><h2>${e(w.word)}</h2>${say(w)}</div>
    ${w.ipa?'<small>/'+e(w.ipa)+'/</small>':''}${tags(k,w)}
    <p class="definition">${e(w.meaning)}</p>${w.note?'<p class="warn">'+e(w.note)+'</p>':''}${example(w)}
    ${w.dates?.length?`<div class="metadata">${e(w.photos?.length?'照片 '+w.photos.join('、'):w.source)} · ${e(w.dates.map(S.showDate).join(' · '))}</div>`:''}
    <div class="split detailActions">${starBar(k,()=>detail(k))}${btn(ic('badge-check',18)+(s.mastered?'移回错题本':'标为掌握'),change,'link')}</div>
    <p class="muted">答对 ${s.hits} 次 · 答错 ${s.misses} 次${s.due?'　'+(s.mastered?'巩固':'复习')+' · '+S.showDate(s.due):''}</p>
    ${wrong.length?'<h3>曾经选错的答案</h3>'+wrong.map(h=>`<div class="mistake"><small>${e(h.day)} · ${modes[h.mode]}</small><div class="negative">× ${e(h.chosen)}</div><div class="positive">✓ ${e(h.answer)}</div></div>`).join(''):''}
    ${btn('去牛津官网查词'+ic('external-link',15),()=>openOxford(w.word),'link')}`,
    inBook?`<div class="actions">${btn('移出错题本',()=>confirm('移出错题本','将移除“'+w.word+'”的错题本词条，保留历史记录。若已学会，建议在详情标为掌握。','移出',()=>{
      db.archived[k]=db.book[k];delete db.book[k]
      save();finish();toast('已移出错题本')
    },()=>detail(k),true),'soft')}${btn('编辑词条',()=>editWord(k),'solid')}</div>`:s.mastered?btn('巩固这个词',()=>{finish();practiceKeys([k])},'solid'):btn('加入错题本',()=>{addFromSearch(k);finish()},'solid'),finish)
}

function library(){
  const isNotes=libraryKey==='notes',count=keySet(libraryKey).length
  const filters=isNotes?{all:'全部',wrong:'答错过',due:'待复习',review:'待核对'}:libraryKey==='mastered'?{all:'全部',due:'到期巩固',wrong:'答错过'}:{all:'全部',new:'未学',done:'已学',marked:'已掌握',wrong:'答错过'}
  return header('我的词本',iconBtn('search',()=>showSearch(),'全局查词')+iconBtn('plus',()=>editWord(),'添加单词')+iconBtn('camera',()=>go('ai'),'拍照导入'))+
    `<div class="books">${Object.entries(names).map(([k,t])=>btn(`<b>${t}</b><small>${keySet(k).length}</small>`,()=>openLibrary(k),k===libraryKey?'chosen':'',t)).join('')}</div>
    <div class="libraryBanner ${isNotes?'':'blue'}">
      <div class="split">${ic('book-open-text',23)}<b>${libraryKey==='cet'?'大学英语六级':names[libraryKey]}</b><span>${count} 词</span></div>
      <div class="actions">${btn(ic('book-open',18)+'看单词',()=>readBook(true),'smallSolid')}${btn(ic('play',17)+'练习本页',practiceList,'white')}</div>
    </div>
    <div class="search"><div>${ic('list-filter',18)}<input type="search" placeholder="筛选本词本" aria-label="筛选本词本" id="search" value="${e(search)}"></div>
    ${iconBtn(hideMeaning?'eye-off':'eye',()=>{hideMeaning=!hideMeaning;render(true)},hideMeaning?'显示释义':'隐藏释义')}
    ${libraryKey!=='cet'?iconBtn('calendar-days',()=>dates(true),'筛选日期',queryDays.length?'positive':''):''}</div>
    ${libraryKey==='stars'?btn('收藏至少 '+starMin+' 次'+ic('chevron-down',15),()=>pickMin(true),'link'):''}
    ${queryDays.length?btn('已选 '+queryDays.length+' 天'+ic('x',14),()=>{queryDays=[];render()},'link'):''}
    <div class="chips">${Object.entries(filters).map(([k,v])=>btn(v,()=>{filter=k;pageCount=36;render()},filter===k?'selected':'')).join('')}</div>
    <div class="listCaption"><span id="resultSize"></span>${orderToggle()}</div>
    <div id="entries"></div>`
}
function listKeys(){
  const raw=S.id(search),q=Search.simplify(raw),day=S.today()
  let keys=keySet(libraryKey).filter(k=>{
    const w=word(k),s=stats(k)
    if(queryDays.length&&!w.dates?.some(d=>queryDays.includes(d)))return false
    if(libraryKey==='stars'&&countStars(k)<starMin)return false
    if(q&&!k.includes(q)&&Search.glossIndex(w.meaning,q,raw,!!w.dates)<0)return false
    return filter==='all'||filter==='wrong'&&s.misses>0||filter==='due'&&(!s.due||s.due<=day)||filter==='marked'&&s.mastered||filter==='done'&&!!s.last||filter==='new'&&!s.last||filter==='review'&&w.note?.includes('待核对')
  })
  if(filter==='wrong')keys.sort((a,b)=>stats(b).misses-stats(a).misses)
  if(q)keys.sort((a,b)=>Number(b===q)-Number(a===q)||Number(b.startsWith(q))-Number(a.startsWith(q)))
  return keys
}
function updateList(){
  const keys=listKeys()
  $('#resultSize').textContent='共 '+keys.length+' 词'
  $('#entries').innerHTML=`<div class="group wordlist">${keys.slice(0,pageCount).map(k=>{
    const w=word(k),s=stats(k)
    const badge=w.note?.includes('待核对')?'待核对':s.mastered?(s.due<=S.today()?'到期巩固':'已掌握'):s.misses?'错 '+s.misses+' 次':libraryKey==='notes'?S.showDate(w.dates[w.dates.length-1]):db.book[k]?'已收录':''
    return btn(`<div class="split"><strong>${e(w.word)}</strong><small class="${s.mastered?'positive':s.misses?'negative':''}">${countStars(k)?'<em>★ '+countStars(k)+'</em> ':''}${e(badge)}</small></div>${hideMeaning?'':'<div>'+e(w.meaning)+'</div>'}`,()=>detail(k),'wordLine')
  }).join('')||'<p class="empty">'+(search?'本词本无匹配':'暂时没有符合条件的词')+'</p>'}</div>
  ${search?btn('在所有词库中搜索「'+e(search)+'」',()=>showSearch(search),'link full'):''}
  ${pageCount<keys.length?btn('加载更多',()=>{pageCount+=60;updateList()},'soft full'):''}`
}
function practiceList(){
  const keys=listKeys()
  if(!keys.length)return toast('当前没有可练习的词')
  practiceKeys(sorted(keys))
}
function practiceKeys(keys){
  start('mix',keys.map((k,i)=>({k,mode:word(k).example?['en','cn','cloze','order'][i%4]:i%2?'cn':'en'})))
}
function pickMin(inList){
  sheet('按收藏次数筛选',`<label>至少收藏几次<input id="starMin" class="field" type="number" min="1" value="${inList?starMin:db.prefs.minStar}"></label><p class="muted">手动收藏次数和实际答错次数分别统计。减到 0 即取消收藏。</p>`,btn('应用筛选',()=>{
    const n=Number($('#starMin').value)
    if(!Number.isSafeInteger(n)||n<1)return toast('请输入正整数')
    if(inList)starMin=n
    else{db.prefs.minStar=n;save()}
    render(true)
  },'solid'))
}
function say(w){return iconBtn('volume-2',()=>speak(w.word),'朗读 '+w.word,'sound')}
function example(w){
  if(!w.example)return ''
  const [left,right]=w.example.split('___')
  return `<div class="example"><div>${e(left)}<b>${e(left?w.word:w.word.charAt(0).toUpperCase()+w.word.slice(1))}</b>${e(right)}</div><small>${e(w.translation)}</small></div>`
}
function editWord(k=null,index=null,initial=''){
  const importing=index!==null
  const w=importing?reviewRows[index]:k?word(k):{date:S.today(),word:S.acceptable(initial)?initial:''}
  const fields=[['word','英文单词或词组','如 hypothesis'],['meaning','中文释义及词性','如 n. 假设，假说'],['dates',k?'日期（多个日期用逗号分隔）':'日期','YYYY-MM-DD 或 MM-DD'],['example','英文例句（选填，用 ___ 留空）','The study tests the ___.'],['translation','例句译文（选填）','这项研究检验了这一假说。']]
  sheet(k||importing?'编辑词条':'添加单词',fields.map(([key,title,hint])=>`<label>${title}<input class="field" autocomplete="off" id="field-${key}" placeholder="${e(hint)}" value="${e(key==='dates'?w.dates?.join(', ')||w.date:w[key])}"></label>`).join('')+`<p class="muted">输入英文后可自动补全释义。无日期可填 undated。填写例句和译文即可用于句子练习。</p>`,
  btn('保存词条',()=>{
    const v=name=>$('#field-'+name).value.trim()
    const days=[...new Set(v('dates').replace(/，/g,',').split(',').map(d=>d.trim()))]
    if(!days.every(S.validDate)||(!k&&days.length!==1))return toast('请检查日期，例如 10-09 或 2025-10-09')
    const row=S.normalize({word:v('word'),meaning:v('meaning'),date:days[0],example:v('example'),translation:v('translation')},dict)
    if(!S.acceptable(row.word)||!S.meaningOk(row.meaning))return toast('请填写英文和带词性的中文释义')
    if((v('example')||v('translation'))&&(!v('translation')||!v('example')||!row.example))return toast('请检查例句、留空符号和译文')
    const key=S.id(row.word)
    if(importing){
      reviewRows[index]={...reviewRows[index],...row,photo:w.photo,checked:true};render(true);return
    }
    if(db.book[key]&&k!==key)return toast('该词已在错题本里，请从详情编辑')
    if(k){
      if(k!==key){
        if(db.archived[key]||db.stats[key])return toast('该拼写已有练习记录，请单独添加')
        if(db.stats[k]){db.stats[key]=db.stats[k];delete db.stats[k]}
        db.history.forEach(h=>{if(h.k===k)h.k=key})
        if(db.stars[k]){db.stars[key]=db.stars[k];delete db.stars[k]}
        for(const name of Object.keys(db.positions))if(db.positions[name]===k)db.positions[name]=key
        for(const name of Object.keys(db.reader.positions||{}))if(db.reader.positions[name]===k)db.reader.positions[name]=key
        for(const [name,marks] of Object.entries(db.reader.bookmarks||{}))if(Array.isArray(marks))db.reader.bookmarks[name]=marks.map(z=>z===k?key:z)
        delete db.book[k]
      }
      if(db.session?.queue.some(q=>q.k===k))db.session=null
      db.book[key]={...w,...row,note:w.note||'',dates:days,photos:w.photos};if(k!==key){delete db.book[key].ipa;delete db.book[key].cet;delete db.book[key].large}
    }else S.add(db,row,'手动添加',true)
    save();if(reader)exitReader();else render(true);toast('词条已保存')
  },'solid'),k?()=>detail(k):null)
  $('#field-word').onchange=ev=>{
    const match=dict.all.get(S.id(ev.target.value))
    if(match && (!$('#field-meaning').value.trim()||!w.meaning||w.meaning===$('#field-meaning').value)){
      $('#field-meaning').value=match.meaning
      $('#field-example').value=match.example||''
      $('#field-translation').value=match.translation||''
    }
  }
}

// Practice sessions persist at each answer, including the exact option chosen.
function start(mode,explicit=null){
  const p=db.prefs,remaining=p.goal-seen()
  const queue=explicit||S.schedule(db,dict,mode,remaining>0?remaining:p.goal)
  if(!queue.length)return toast(['cloze','order'].includes(mode)?'所选范围还没有例句，请调整日期或补全例句':'所选范围没有单词，请调整词库或日期')
  const init=()=>{
    db.session={mode,queue,i:0,bad:[],q:S.makeQuestion(queue[0],db,dict)};save();go('quiz')
  }
  if(db.session&&view!=='finish'){
    confirm('开始新一组','当前还有未完成的练习。新练习会替换这组题，已答记录会保留。','开始新练习',init)
  }else init()
}
function submit(chosen){
  const s=db.session,q=s.q
  if(q.result)return
  timer.tick()
  if(!S.record(db,dict,q,chosen))s.bad.push(s.queue[s.i])
  save();render(true)
  const w=word(q.k)
  sound.afterAnswer(w,S.fill(w))
  requestAnimationFrame(()=>$('.feedback')?.scrollIntoView({block:'nearest'}))
}
function next(){
  const s=db.session
  if(!s.q.result)return
  stopSpeech();timer.touch()
  if(s.i===s.queue.length-1){go('finish');return}
  s.i++;s.q=S.makeQuestion(s.queue[s.i],db,dict);save();render()
}
function quiz(){
  const {q,i,queue}=db.session
  const {k,mode,result:r}=q,w=word(k)
  let title='',body=''
  if(mode==='order'){
    const chosen=q.chosen.map(n=>q.tokens[n]).join(' ')
    title=`<div class="sentenceCn">${e(w.translation)}</div><small>依次选择下方词块，再点一次可撤回</small>`
    body=`<div class="answerBox ${r?(r.correct?'right':'wrong'):''}">${q.chosen.map((n,j)=>btn(e(q.tokens[n]),()=>{if(!r){q.chosen.splice(j,1);render(true)}},'piece')).join('')||'<span>在这里组成英文句子</span>'}</div>
      <div class="pieces">${q.tokens.map((t,n)=>btn(e(t),()=>{q.chosen.push(n);render(true)},'piece','',q.chosen.includes(n)||r?'disabled':'')).join('')}</div>${r?'':btn('检查答案',()=>submit(chosen),'solid full','',q.tokens.length===q.chosen.length?'':'disabled')}`
  }else{
    if(mode==='en')title=`<h2>${e(w.word)}</h2><div class="audio">${w.ipa?'/'+e(w.ipa)+'/':''}${say(w)}</div>`
    if(mode==='cn')title=`<div class="sentenceCn">${e(w.meaning)}</div>`
    if(mode==='cloze')title=`<div class="sentence">${e(w.example).replace('___','<u>　　　 </u>')}</div><details><summary>查看译文</summary><small>${e(w.translation)}</small></details>`
    body=`<div class="options">${q.choices.map((opt,n)=>{
      const style=r?(opt===r.answer?'right':opt===r.chosen?'wrong':''):''
      return btn(`<i>${'ABCD'[n]}</i><span>${e(opt)}</span>${style?ic(style==='right'?'circle-check':'circle-x',22):''}`,()=>submit(opt),'option '+style,'',r?'disabled':'')
    }).join('')}</div>`
  }
  return `<header>${iconBtn('x',()=>{save();go('home')},'暂停练习')}<h1>${modes[mode]}</h1>${iconBtn('volume-2',voicePanel,'朗读设置')}<b>${i+1} / ${queue.length}</b></header>
  <div class="bar"><div style="width:${(i+Number(!!r))/queue.length*100}%"></div></div>
  <div class="question ${mode}">${title}</div>${body}
  ${r?`<section class="feedback surface"><h3 class="${r.correct?'positive':'negative'}">${ic(r.correct?'circle-check':'circle-x')}${r.correct?'回答正确':'答错了，已记入错题本'}</h3>
  <div class="wordHeading"><strong>${e(w.word)}</strong>${say(w)}</div>${e(w.meaning)}${example(w)}
  <div class="split detailActions">${starBar(k,()=>render(true))}${btn('单词详情'+ic('chevron-right',16),()=>detail(k),'link')}</div>
  ${stats(k).misses?'<p class="muted">这个词累计答错 '+stats(k).misses+' 次</p>':''}</section><div class="nextBar">${btn(i+1===queue.length?'查看结果':'下一题',next,'solid')}</div>`:btn('我不认识',()=>submit('未作答'),'skip')}`
}
function finish(){
  const s=db.session,n=s.queue.length,b=s.bad.length
  return header('本组完成','',endSession)+`<section class="surface finishBox">${ic('trophy',54)}<h2>${b===0?'全部答对！':'练习完成'}</h2>
    <div class="score">${Math.round((n-b)*100/n)}%</div><p>共 ${n} 题　答对 ${n-b} 题　答错 ${b} 题</p>
    ${b?btn('再练 '+b+' 道错题',()=>start(s.mode,s.bad.map(({k,mode})=>({k,mode}))),'solid full'):''}${btn('回到学习页',endSession,b?'soft full':'solid full')}</section>
    ${b?'<h2 class="sectionTitle">这次答错的词</h2><div class="group">'+s.bad.map(z=>btn('<b>'+e(word(z.k).word)+'</b><span>'+modes[z.mode]+'</span>'+ic('chevron-right'),()=>detail(z.k),'row')).join('')+'</div>':''}`
}
function endSession(){db.session=null;save();go('home')}

// Photo input, in-app GPT conversations, local OCR and file exchange.
const externalPrompt='请把我照片里的英语错题按原顺序提取，核对拼写、词性和释义。跳过划掉的词，不猜试卷正误。按照片日期分组，没写年份用 MM-DD。只返回 JSON，格式为 {"words":[{"word":"英文词或词组","meaning":"n. 带词性的中文释义","date":"MM-DD 或空字符串","example":"原创英文句子，用 ___ 替换目标词","translation":"完整句子的中文译文","note":"纠错说明或空字符串"}]}。'
function config(){
  if(native)native.configure()
  else toast('请在安卓应用内连接 OpenAI')
}
function ai(){
  const image=picture?`<div class="picked"><img src="${picture}" alt="待识别的笔记"><div>${iconBtn('rotate-cw',()=>prepareImage(picture,true),'旋转照片')}${iconBtn('x',()=>{picture='';render()},'移除照片')}</div></div>
    <div class="actions">${btn(ic('scan-line')+'本机识别',ocr,'soft','','data-ocr')}${btn(ic('sparkles')+'GPT 识图',()=>ask(),'solid')}</div>
    <p class="muted">本机识别适合正向、清晰的英文。手写字和词组请逐条核对。</p>`:
    `<div class="capture"><div class="focusCorners">${ic('camera',37)}</div><h2>把笔记变成错题本</h2><p>拍下单词或试卷，识别后核对入库</p><div class="actions">${btn(ic('camera')+'拍照',()=>$('#camera').click(),'solid')}${btn(ic('image')+'相册',()=>$('#album').click(),'white')}</div></div>`
  return header('AI 导入',iconBtn('key-round',config,'设置 OpenAI 密钥'))+
    (pending?`<div class="pending"><div class="spinner"></div>${pending==='ocr'?'正在本机识别…':'GPT 正在处理，请稍候…'}</div>`:image)+
    `<div class="sectionTitle"><h2>${ic('sparkles',20)} GPT 对话</h2>${turns.length?btn('清空',()=>{if(!pending){turns=[];render()}},'link'):btn(hasKey?'管理密钥':'连接 API',config,'link')}</div>
     <section class="chat surface">
      ${turns.length?turns.map(t=>`<div class="message ${t.role}">${e(t.content)}${t.rows?.length?btn('核对 '+t.rows.length+' 条词汇',()=>beginReview(t.rows,'GPT 识图'),'soft full'):''}</div>`).join(''):
      `<p>${hasKey?'可直接提问、上传照片，或告诉我哪些词需要加入错题本。':'应用内对话需要个人 OpenAI API 密钥。没有密钥也可以本机识别，或用 ChatGPT 整理后粘贴词单。'}</p>`}
      <div class="composer">${iconBtn('image',()=>$('#album').click(),'附上照片')}<textarea rows="2" placeholder="问 GPT，或说明照片上的日期…" id="draft">${e(draft)}</textarea>${iconBtn('arrow-up',()=>ask(),'发送给 GPT','send')}</div>
      ${btn('用 ChatGPT 打开'+ic('message-circle',16),share,'externalChat')}
    </section>
    <h2 class="sectionTitle">导入已有词单</h2><div class="group">${row('cloud-download','同步 Codex 词包',portal,'私人词包页')}${row('clipboard-paste','粘贴词单',paste)}${row('file-up','导入文件',()=>$('#file').click(),'JSON / 文本')}</div>
    <p class="muted">本机识别在手机上完成。选择 GPT 后，照片和本轮对话会发给 OpenAI，API 单独计费。学习备份不含密钥、照片和聊天内容。</p>`
}
function portal(){
  if(native)native.portal()
  else window.open('https://ciye-notes-m7k2.gildedwalnut128.chatgpt.site/','_blank','noopener')
}
function ask(){
  if(pending)return
  if(!native||!hasKey){
    sheet('使用 GPT',`<p>应用内识图和对话需要个人 OpenAI API 密钥，费用由 API 账户承担。也可以在 ChatGPT 或 Codex 中发送照片，把整理好的词单带回这里。</p><div class="group">${row('key-round','设置 API 密钥',config)}${row('message-circle','用 ChatGPT 打开',share)}${picture?row('scan-line','本机离线识别',ocr):''}${row('clipboard-paste','粘贴返回的词单',paste)}</div>`);return
  }
  const msg=draft.trim()||(picture?'识别照片中的英文单词和短语，校对后生成错题词单。':'')
  if(!msg)return toast('请先写下问题或选择照片')
  const history=turns.slice(-12).map(t=>({role:t.role,content:t.content+(t.rows?.length?'\n整理的词条：'+t.rows.map(r=>r.word+' '+r.meaning).join('；'):'')}))
  turns.push({role:'user',content:(picture?'[照片] ':'')+msg});pending='gpt'
  render()
  native.gpt(JSON.stringify(history),msg,picture)
}
function share(){
  if(!native)return toast('请在安卓应用中使用分享功能')
  confirm('转到 ChatGPT','将复制提取词汇的提示词，并尝试用 ChatGPT 打开。若照片没有随附，请手动上传。收到结果后回来点“粘贴词单”。','继续',()=>native.share((picture||!draft?externalPrompt+'\n':'')+draft,picture))
}
function ocr(){
  if(!picture||pending)return
  if(!native)return toast('本机识别需要安卓应用')
  pending='ocr';render();native.ocr(picture)
}
function prepareImage(data,rotate=false){
  const img=new Image()
  img.onload=()=>{
    try{
      const scale=Math.min(1,2300/Math.max(img.width,img.height)),w=Math.round(img.width*scale),h=Math.round(img.height*scale)
      const c=document.createElement('canvas');c.width=rotate?h:w;c.height=rotate?w:h
      const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
      if(rotate){ctx.translate(h,0);ctx.rotate(Math.PI/2)}
      ctx.drawImage(img,0,0,w,h)
      picture=c.toDataURL('image/jpeg',.91)
      if(!picture.startsWith('data:image/jpeg'))throw Error()
      go('ai')
    }catch{picture='';toast('图片处理失败，请换一张照片')}
    if(data.startsWith('blob:'))URL.revokeObjectURL(data)
  }
  img.onerror=()=>{toast('无法读取照片，请选择 JPG 或 PNG 格式');if(data.startsWith('blob:'))URL.revokeObjectURL(data)}
  img.src=data
}
for(const input of [$('#camera'),$('#album')])input.onchange=()=>{
  const file=input.files[0];input.value=''
  if(!file)return
  if(file.size>24000000)return toast('照片超过 24 MB，请先裁剪')
  prepareImage(URL.createObjectURL(file))
}
$('#file').onchange=async ev=>{
  const file=ev.target.files[0];ev.target.value=''
  if(!file)return
  if(file.size>32000000)return toast('文件超过 32 MB，请分批导入')
  try{importText(await file.text(),'文件导入')}catch{toast('文件读取失败')}
}
function paste(){
  sheet('粘贴词单',`<p class="muted">粘贴 GPT 返回的 JSON、表格或每行一个单词。只有英文时，自动匹配本地词典。</p><textarea class="field" id="text" rows="8" placeholder="10-09&#10;hypothesis  n. 假说，假设&#10;pick up the pace"></textarea>`,btn('预览词单',()=>importText($('#text').value,'粘贴导入'),'solid'))
}
function importText(s,source){
  if(!s.trim())return toast('请先输入词单')
  try{
    const parsed=S.parseText(s,dict)
    if(parsed.backup){
      backupCopy=S.restore(parsed.backup,dict)
      confirm('恢复学习备份','包含 '+Object.keys(backupCopy.book).length+' 个错题词和 '+backupCopy.history.length+' 条答题记录。恢复后将替换当前词库和进度。','替换并恢复',()=>{
        if(reader)exitReader()
        const before=db
        db=backupCopy;backupCopy=null;save()
        if(progressError){db=before;return toast('恢复失败，原记录已保留')}
        go('home');toast('备份已恢复')
      },null,true)
    }else beginReview(parsed.rows,source)
  }catch(err){toast(err.message||'请检查词单格式')}
}
const readyRow=r=>S.acceptable(r.word)&&S.meaningOk(r.meaning)&&S.validDate(r.date)
function beginReview(rows,source){
  if(!rows.length)return toast('未找到可导入的英文词条，请检查内容')
  reviewRows=rows.map(r=>({...r,checked:readyRow(r)}))
  sourceName=source;reviewStatus='all'
  reviewReturn=['notes','home','ai','cet'].includes(view)?view:'ai'
  go('review')
}
function review(){
  const valid=reviewRows.filter(readyRow),selected=valid.filter(r=>r.checked)
  const added=new Set(selected.map(r=>S.id(r.word)).filter(k=>!db.book[k])).size
  return header('核对词单',btn('统一日期',changeDates,'link'),()=>go(reviewReturn))+
    `<p class="muted">${e(sourceName)} · 共 ${reviewRows.length} 条。相同单词合并日期，保留已有释义。点击铅笔修改。</p>
    <div class="split reviewTools">${btn(selected.length===valid.length?'取消全选':'全选有效词',()=>{const check=selected.length!==valid.length;reviewRows.forEach(r=>r.checked=check&&readyRow(r));render(true)},'link')}
    ${btn(reviewStatus==='all'?'需补全 '+(reviewRows.length-valid.length)+' 条':'显示全部',()=>{reviewStatus=reviewStatus==='all'?'incomplete':'all';render()},'link')}</div>
    <div class="group">${reviewRows.map((r,i)=>{
      const ok=readyRow(r)
      if(reviewStatus==='incomplete'&&ok)return ''
      return `<div class="reviewItem">${btn(ic(r.checked?'circle-check':'circle-plus',23)+`<div><strong>${e(r.word)}</strong><small>${e(r.meaning||'点击铅笔填写词性和释义')}</small><small>${S.showDate(r.date)}${db.book[S.id(r.word)]?' · 已收录':''}${r.note?' · '+e(r.note):''}</small></div>`,()=>{if(!ok)return editWord(null,i);r.checked=!r.checked;render(true)},r.checked?'positive':ok?'':'negative')}${iconBtn('pencil',()=>editWord(null,i),'编辑 '+r.word)}</div>`
    }).join('')||'<p class="empty">所有词都已补全</p>'}</div>
    <div class="nextBar">${btn('加入错题本 · '+selected.length+' 条（新增 '+added+' 词）',()=>{
      selected.forEach(r=>S.add(db,r,sourceName));db.prefs.source='notes';db.prefs.days=[]
      const keys=[...new Set(selected.map(r=>S.id(r.word)))]
      save();picture='';reviewRows=[];openLibrary('notes')
      sheet('已加入错题本',`<p>共 ${keys.length} 词，其中新增 ${added} 词。可直接练习本次导入的词。</p>`,btn('练习本次词单',()=>{
        const list=sorted(keys)
        start('mix',list.map((k,i)=>({k,mode:word(k).example?['en','cn','cloze','order'][i%4]:i%2?'cn':'en'})))
      },'solid'))
    },'solid','',!selected.length?'disabled':'')}</div>`
}
function changeDates(){
  sheet('统一日期',`<label>更改所有勾选词条的日期<input id="assign" class="field" type="date" value="${S.today()}"></label>`,btn('应用日期',()=>{
    const d=$('#assign').value;if(!S.validDate(d))return toast('请选择日期')
    reviewRows.forEach(r=>{if(r.checked)r.date=d});render(true)
  },'solid'))
}
window.fromPhone=(type,data)=>{
  try{
    if(type==='spoken'||type==='speechError')return sound.done(data,type==='spoken')
    if(type==='lookup')return receiveLookup(data)
    if(type==='notice')return toast(data)
    if(type==='key'){hasKey=!!data;render(true);toast(hasKey?'密钥已保存':'已清除密钥');return}
    if(type==='photo')return prepareImage(data)
    if(type==='pack')return importText(data,'共享词包')
    if(type==='error'){
      if(pending==='gpt')turns.push({role:'assistant',content:data,error:true})
      pending=false
      if(view==='ai')render(true)
      toast(data);return
    }
    if(type==='ocr'){
      pending=false
      const rows=S.scan(data,dict)
      if(view==='ai')render()
      if(!rows.length)return toast('没有识别到英文，请旋转照片或使用 GPT 识图')
      return beginReview(rows,'本机识别')
    }
    if(type==='gpt'){
      const output=JSON.parse(data),rows=output.words.map(r=>S.normalize(r,dict))
      turns.push({role:'assistant',content:output.reply,rows})
      draft='';picture='';pending=false
      if(view==='ai'){render();if(rows.length)beginReview(rows,'GPT 识图')}
      else toast('GPT 已回复，请到 AI 导入查看')
    }
  }catch{pending=false;if(view==='ai')render(true);toast('处理失败，请检查内容后重试')}
}
window.backInApp=()=>{
  if(!shade.hidden){dismiss();return true}
  if(view==='reader'){exitReader();return true}
  if(view==='home')return false
  if(view==='finish')endSession()
  else {if(view==='quiz')save();go(view==='review'?reviewReturn:'home')}
  return true
}
document.addEventListener('keydown',ev=>{if(ev.key==='Escape')window.backInApp()})
let phoneVisible=true
function setFocus(){
  const on=phoneVisible&&!document.hidden
  timer.focus(on)
  if(!db)return
  if(!on){reader?.pause();stopSpeech();syncTime();return}
  if(lastDay!==S.today()&&['home','stats'].includes(view)){lastDay=S.today();render()}
}
window.phoneActive=value=>{phoneVisible=value;setFocus()}
document.addEventListener('visibilitychange',setFocus)
window.addEventListener('pagehide',syncTime)
function oldBackup(){
  try{
    const raw=native?native.oldData():localStorage.getItem('ciye-v1')
    if(!raw)throw new Error()
    importText(JSON.stringify({format:'ciye-backup-1',data:JSON.parse(raw)}),'升级前的备份')
  }catch{toast('无法读取升级前的记录')}
}
async function boot(){
  const [cet,lex,examples,notes]=await Promise.all(['cet','lexicon','examples','notes'].map(k=>fetch(k+'.json').then(r=>r.json())))
  seed=notes.words
  dict=S.dictionary(cet,lex,examples,seed)
  const raw=native?native.load():localStorage.getItem('ciye')
  snapshot=native?!!native.hasSnapshot?.():!!localStorage.getItem('ciye-v1')
  if(raw){
    const source=JSON.parse(raw)
    db=S.restore(source,dict)
    if(source.version===1){
      if(native){
        if(!native.snapshot?.())throw Error('未能备份旧进度')
      }else localStorage.setItem('ciye-v1',raw)
      snapshot=true
      if(db.history.length!==source.history.length||source.session&&!db.session)throw Error('未能完整迁移旧记录')
      save()
      if(progressError)throw Error('无法保存')
    }
  }else{
    db=S.basicData()
    for(const row of seed)S.add(db,row,'照片笔记')
    save()
  }
  hasKey=!!native?.hasKey()
  render()
  if(native)native.boot()
}
boot().catch(error=>{
  db=null
  m.innerHTML='<h2>暂时无法读取学习数据</h2><p>请重新打开应用。为保护进度，原有数据未被覆盖。</p>'+btn('重新加载',()=>location.reload(),'solid full')
  if(snapshot)m.innerHTML+=btn('从升级前快照恢复',oldBackup,'soft full')
  console.error(error)
})
