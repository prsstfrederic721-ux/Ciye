// A page is a range of complete entries. Positions and bookmarks use the
// actual word key, so changing fonts, orientation or filters won't skip words.
const {fill}=require('./study.cjs')
const papers={
  ruled:['横线本','#fffdf6','#213737','#b1cdd6','#e7efe8'],
  cream:['米黄色','#fbf1d8','#413a30','#cdad76','#eee4cd'],
  mint:['浅豆绿','#e2f1de','#173e31','#92bda5','#d6e8dc'],
  white:['纯白纸','#ffffff','#1f2b33','#e1e8ee','#edf1f4'],
  kraft:['复古纸','#ead6b5','#49352a','#b39064','#ddcab1'],
  night:['夜读','#242e30','#f1ebda','#516567','#162122'],
  grid:['方格本','#f5faff','#213748','#bbdaeb','#e4eef5'],
  custom:['自定义','#fffef6','#193933','#bbd0dc','#e7efe8']
}
const faces={
  round:['圆体','Nunito, sans-serif'],
  sans:['黑体','sans-serif'],
  serif:['衬线','Georgia, "Noto Serif CJK SC", serif'],
  mono:['等宽','monospace']
}
const options={
  layout:{note:'笔记',pair:'双栏',compact:'紧凑',card:'单词卡'},
  motion:{paper:'翻页',slide:'滑动',fade:'淡入',none:'无动画'},
  lang:{en:'英文',zh:'中文',both:'英文 + 中文'},
  mask:{none:'中英对照',zh:'遮中文',en:'遮英文'},
  paper:Object.fromEntries(Object.entries(papers).map(([k,v])=>[k,v[0]]))
}
for(const x of ['en','zh','ipa'])options[x+'Face']=Object.fromEntries(Object.entries(faces).map(([k,v])=>[k,v[0]]))
const bounds={en:[14,38],zh:[12,32],ipa:[11,25],gap:[0,22],margin:[6,32],cap:[0,20],interval:[1,10],times:[1,5],timer:[0,120]}
const defaults={paper:'ruled',fg:'#193933',bg:'#fffef6',line:'#bbd0dc',motion:'paper',layout:'note',
  en:22,zh:16,ipa:14,enFace:'round',zhFace:'sans',ipaFace:'sans',enBold:true,zhBold:false,ipaBold:false,
  gap:8,margin:12,cap:0,showIPA:true,examples:false,stars:true,mask:'none',
  lang:'en',times:1,interval:2,turn:true,loop:false,timer:0}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const validRecord=x=>x&&typeof x==='object'&&!Array.isArray(x)
function readSettings(data){
  const p={...defaults}
  for(const [k,v] of Object.entries(defaults)){
    const x=data?.[k]
    if(typeof x!==typeof v)continue
    if(typeof v==='boolean')p[k]=x
    else if(bounds[k]&&Number.isFinite(x))p[k]=clamp(Math.round(x),...bounds[k])
    else if(options[k]?Object.prototype.hasOwnProperty.call(options[k],x):/^#[0-9a-f]{6}$/i.test(x))p[k]=x
  }
  return p
}
function variables(p){
  const [,paper,ink,line,desktop]=papers[p.paper]
  const custom=p.paper==='custom',bg=custom?p.bg:paper,fg=custom?p.fg:ink
  const dark=parseInt(bg.slice(1,3),16)*.3+parseInt(bg.slice(3,5),16)*.59+parseInt(bg.slice(5),16)*.11<128
  const variables={bg,fg,line:custom?p.line:line,desktop:custom?bg:desktop,
    accent:dark?'#95e3c3':p.paper==='kraft'?'#7a4929':'#087153',tint:dark?'#c3e8de20':'#20533a0d',
    gap:p.gap+'px',margin:p.margin+'px'}
  for(const x of ['en','zh','ipa']){
    variables[x]=p[x]+'px'
    variables[x+'font']=faces[p[x+'Face']][1]
    variables[x+'weight']=p[x+'Bold']?800:400
  }
  return Object.entries(variables).map(([x,v])=>'--rd-'+x+':'+v).join(';')
}
module.exports=function createReader(ctx){
  const {m,$,e,ic,btn,sheet,close,toast,db,word,detail,adjustStar,speak,stopSpeech,save,exit,activity}=ctx
  let store,p,keys,name,id,marks,alive=false
  let pages=[],page=0,ready=false,cover=false,coverY=.33,coverHeight=.23,seen=new Set()
  let stage,probe,host,shown,measureTask,resizeTask,saveTask,shape='',pendingResize=false
  let playing=false,cursor=0,generation=0,delay,stopTimer,gesture,noClick=0
  const contains=(a,v)=>a&&v>=a[0]&&v<a[1]
  const contextVisible=()=>alive&&$('#shade').hidden
  const start=()=>pages[page]?.[0]??cursor
  const end=()=>pages[page]?.[1]||0
  const current=()=>keys.slice(start(),end())
  const remember=()=>{
    if(!end())return
    store.positions[id]=keys[start()]
    clearTimeout(saveTask)
    saveTask=setTimeout(save,450)
  }
  const button=(action,html,label,style='')=>`<button class="${style}" type="button" data-r="${action}" aria-label="${e(label)}">${html}</button>`
  function open(input,title,contextId){
    if(!input?.length){exit();toast('当前没有可读的单词');return}
    alive=true;keys=input.slice();name=title;id='book:'+String(contextId)
    store=db.reader=validRecord(db.reader)?db.reader:{}
    for(const k of ['positions','bookmarks'])if(!validRecord(store[k]))store[k]={}
    marks=store.bookmarks[id]=Array.isArray(store.bookmarks[id])?store.bookmarks[id].filter(k=>typeof k==='string'):[]
    p=store.settings=readSettings(store.settings)
    ctx.resetButtons()
    $('#app').classList.add('ciyeReading')
    m.innerHTML=`<div class="rdBook">
      <div class="rdHead">
        ${button('exit',ic('chevron-left',23),'返回')}
        <div class="rdTitle"><b>${e(name)}</b><small></small></div>
        ${button('all',ic('eye'),'显示整页')}${button('bookmark',ic('bookmark'),'添加书签')}
        ${button('settings','Aa','阅读设置','rdAa')}
      </div>
      <section class="rdPaper">
        <div class="rdStage">
          <div class="rdShown"></div><div class="rdProbe" aria-hidden="true"></div>
          <div class="rdCover" hidden><div>${ic('grip-horizontal',24)} 上下拖动</div><span>拖动底边调节高度</span></div>
        </div>
      </section>
      <div class="rdPager">
        ${button('prev',ic('chevron-left',20)+'上一页','上一页')}
        ${button('jump','<span></span><i><b></b></i>','跳转页码或查看书签')}
        ${button('next','下一页'+ic('chevron-right',20),'下一页')}
      </div>
      <div class="rdToolbar">
        ${button('mask',ic('eye-off')+'<span>背诵</span>','遮挡设置')}
        ${button('cover',ic('panel-top')+'遮挡板','遮挡板')}
        ${button('play','','连续朗读','rdRead')}
        ${button('voice',ic('headphones')+'听读设置','听读设置')}
      </div></div>`
    host=$('.rdBook');stage=$('.rdStage');shown=$('.rdShown');probe=$('.rdProbe')
    host.addEventListener('click',onClick)
    host.addEventListener('pointerdown',pointerDown)
    host.addEventListener('pointermove',pointerMove)
    host.addEventListener('pointerup',pointerUp)
    host.addEventListener('pointercancel',pointerUp)
    stage.addEventListener('touchstart',touchStart,{passive:true})
    stage.addEventListener('touchmove',touchMove,{passive:false})
    stage.addEventListener('touchend',touchEnd,{passive:false})
    stage.addEventListener('touchcancel',()=>{gesture=null})
    window.addEventListener('resize',onResize)
    document.addEventListener('keydown',keyEvent)
    layout(Math.max(0,keys.indexOf(store.positions[id])))
    if(document.fonts?.status==='loading')document.fonts.ready.then(()=>{if(alive)onResize(true)})
  }
  function action(a){return host.querySelector('[data-r="'+a+'"]')}
  function starHTML(k){
    const n=db.stars?.[k]||0
    return ic('star',18)+(n?'<span>'+e(n)+'</span>':'')
  }
  function maskClass(part,i){return p.mask===part&&!seen.has(i)?' rdHide':''}
  function entry(i,measure=false){
    const k=keys[i],w=word(k)
    const en=maskClass('en',i),zh=maskClass('zh',i)
    const text=`<span class="rdLead"><span class="rdEnglish${en}">${e(w.word)}</span>${p.showIPA&&w.ipa?`<span class="rdIPA${en}">/${e(w.ipa)}/</span>`:''}</span>
      <span class="rdChinese${zh}">${e(w.meaning)}</span>`+
      (p.examples&&w.example?`<span class="rdExample${en}">${e(fill(w))}</span><span class="rdTranslated${zh}">${e(w.translation)}</span>`:'')
    const star=p.stars?button('star',measure?'':starHTML(k),'收藏标记','rdStar'+(db.stars?.[k]?' set':'')):''
    return `<div class="rdEntry" data-i="${i}">
      ${star}${button('entry',text,p.mask==='none'?'查看 '+w.word+' 详情':seen.has(i)?'重新遮挡':'显示答案','rdText')}
      ${button('speak',measure?'':ic('volume-2',18),'朗读当前单词','rdSound')}
    </div>`
  }
  function onResize(force){
    clearTimeout(resizeTask)
    resizeTask=setTimeout(()=>{
      if(!alive||(!pendingResize&&force!==true&&shape===size()))return
      if(!contextVisible()){pendingResize=true;return}
      pendingResize=false;pause()
      layout(start())
    },135)
  }
  function size(){return stage.clientWidth+'x'+stage.clientHeight}
  function layout(anchor){
    clearTimeout(measureTask)
    host.setAttribute('style',variables(p))
    host.className='rdBook rd-'+p.layout+' rd-paper-'+p.paper+(p.stars?' rd-stars':'')
    action('mask').querySelector('span').textContent=p.mask==='none'?'背诵':options.mask[p.mask]
    action('mask').classList.toggle('set',p.mask!=='none')
    action('all').hidden=p.mask==='none'
    setPlayer()
    shape=size()
    ready=false;pages=[];page=-1;cursor=anchor;seen.clear()
    // Don't measure through an unfinished transition when resizing a page.
    shown.className='rdShown'
    shown.innerHTML='<div class="rdWait">正在排版…</div>'
    controls()
    positionCover()
    if(p.layout==='card'||p.cap===1){
      pages=keys.map((_,i)=>[i,i+1]);ready=true;show(anchor);return
    }
    // Measure off screen using the same CSS and real line wrapping. Yield
    // between batches so a long CET list doesn't freeze gestures or audio.
    const room=Math.max(1,stage.clientHeight-1)
    let first=0,used=0,n=0,found=false
    const batch=()=>{
      if(!alive)return
      const limit=Math.min(keys.length,n+(n===0?40:100))
      let markup=''
      for(let i=n;i<limit;i++)markup+=entry(i,true)
      probe.innerHTML=markup
      for(const el of probe.children){
        const h=el.getBoundingClientRect().height
        if(n>first&&(used+h>room||p.cap&&n-first>=p.cap)){
          pages.push([first,n]);first=n;used=0
        }
        used+=h;n++
      }
      probe.textContent=''
      if(n===keys.length){pages.push([first,n]);ready=true}
      if(!found&&pages.length&&anchor<pages[pages.length-1][1]){
        found=true;show(pages.findIndex(x=>contains(x,anchor)))
      }else if(ready)controls()
      if(!ready)measureTask=setTimeout(batch,0)
    }
    batch()
  }
  function controls(){
    const total=ready?pages.length:'…',hasPage=!!end()
    const mark=hasPage&&current().some(k=>marks.includes(k))
    const bookmark=action('bookmark')
    bookmark.innerHTML=ic(mark?'bookmark-check':'bookmark',21)
    bookmark.classList.toggle('set',!!mark)
    bookmark.setAttribute('aria-label',mark?'移除本页书签':'添加书签')
    bookmark.disabled=!hasPage
    action('jump').querySelector('span').textContent='第 '+(hasPage?page+1:'…')+' / '+total+' 页'
    action('jump').querySelector('b').style.width=(end()/keys.length*100)+'%'
    action('prev').disabled=page<=0
    action('next').disabled=!hasPage||ready&&page>=pages.length-1
    host.querySelector('.rdTitle small').textContent=(hasPage?(start()+1)+'–'+end()+' / ':'')+keys.length+' 词'
    const all=hasPage&&current().every((_,j)=>seen.has(start()+j))
    action('all').innerHTML=ic(all?'eye-off':'eye',20)
    action('all').setAttribute('aria-label',all?'整页遮挡':'显示整页')
  }
  function show(index,direction=0){
    if(!pages[index])return
    page=index;seen.clear();cursor=start()
    shown.innerHTML=current().map((_,j)=>entry(start()+j)).join('')
    shown.scrollTop=0
    shown.className='rdShown'
    if(direction&&p.motion!=='none'){
      void shown.offsetWidth
      shown.classList.add('rd-'+p.motion,direction>0?'rdForward':'rdBack')
    }
    controls();remember()
  }
  function flip(direction){
    if(!end())return
    if(!ready&&!pages[page+direction])return toast('正在排版，请稍候')
    if(!pages[page+direction])return
    pause();show(page+direction,direction)
  }
  function refresh(){
    if(!alive)return
    pause()
    if(contextVisible()&&!pendingResize&&shape===size())updateStars()
    else if(contextVisible()){pendingResize=false;layout(start())}
    else pendingResize=true
  }
  function maskEntry(i){
    const row=shown.querySelector('[data-i="'+i+'"]')
    if(!row)return
    for(const el of row.querySelectorAll('.rdEnglish,.rdIPA,.rdExample,.rdChinese,.rdTranslated')){
      const part=el.matches('.rdEnglish,.rdIPA,.rdExample')?'en':'zh'
      const hide=p.mask===part&&!seen.has(i)
      el.classList.toggle('rdHide',hide)
      el.setAttribute('aria-hidden',String(hide))
    }
    row.querySelector('.rdText').setAttribute('aria-label',seen.has(i)?'重新遮挡':'显示答案')
  }
  function revealAll(){
    if(p.mask==='none')return
    const reveal=current().some((_,j)=>!seen.has(start()+j))
    for(let i=start();i<end();i++){
      if(reveal)seen.add(i);else seen.delete(i)
      maskEntry(i)
    }
    controls()
  }
  function updateStars(){
    for(const row of shown.querySelectorAll('.rdEntry')){
      const k=keys[+row.dataset.i],star=row.querySelector('.rdStar')
      if(!star)continue
      star.innerHTML=starHTML(k)
      star.classList.toggle('set',!!db.stars?.[k])
    }
  }
  function markWord(i){
    const k=keys[i]
    if(!db.stars?.[k]){adjustStar(k,1);updateStars();return}
    const apply=n=>{
      adjustStar(k,n)
      updateStars()
      $('.rdMarkCount strong').textContent=db.stars?.[k]||0
      $('.rdMarkCount button').disabled=!db.stars?.[k]
    }
    sheet('收藏标记',`<div class="rdMarkCount"><h2>${e(word(k).word)}</h2><div>
      ${btn(ic('minus'),()=>apply(-1),'soft','减少标记')}<strong>${db.stars[k]}</strong>
      ${btn(ic('plus'),()=>apply(1),'soft','增加标记')}</div><small>减到 0 取消收藏，答错记录会保留。</small></div>`,btn('完成',ctx.dismiss,'solid'),afterSheet)
  }
  function toggleBookmark(){
    if(!end())return
    const list=current()
    if(list.some(k=>marks.includes(k))){
      marks=store.bookmarks[id]=marks.filter(k=>!list.includes(k))
      toast('已移除本页书签')
    }else{
      marks.push(keys[start()]);toast('已添加书签，点页码查看')
    }
    controls();save()
  }
  function afterSheet(){
    if(pendingResize||shape!==size())onResize(true)
  }
  function jump(){
    if(!ready)return toast('正在排版，请稍候')
    pause()
    const bookmarks=marks.map(k=>keys.indexOf(k)).filter(i=>i>=0).sort((a,b)=>a-b)
    function goto(n){
      if(!Number.isInteger(n)||n<0||n>=pages.length)return toast('请输入 1 到 '+pages.length+' 的页码')
      close();show(n,Math.sign(n-page));afterSheet()
    }
    const list=bookmarks.map(i=>{
      const n=pages.findIndex(x=>contains(x,i))
      return btn(ic('bookmark',16)+'<b>'+e(p.mask==='en'?'第 '+(i+1)+' 词':word(keys[i]).word)+'</b><span>第 '+(n+1)+' 页</span>',()=>goto(n),'row')
    }).join('')
    sheet('页码与书签',`<div class="rdJump">
      <div><input class="field" type="number" aria-label="页码" inputmode="numeric" min="1" max="${pages.length}" value="${page+1}"> / ${pages.length} 页
      ${btn('跳转',()=>goto(+$('.rdJump input').value-1),'smallSolid')}</div>
      ${range('page','页码',page+1,1,pages.length)}</div><h3>我的书签</h3>
      <div class="group">${list||'<p class="empty">点击右上角书签，可以标记当前页。</p>'}</div>`,'',afterSheet)
    const input=$('.rdJump input'),bar=$('.rdJump input[type=range]')
    bar.oninput=()=>{input.value=bar.value;$('.rdJump output').textContent=bar.value}
    input.oninput=()=>{bar.value=input.value;$('.rdJump output').textContent=bar.value}
    input.onkeydown=ev=>{if(ev.key==='Enter')goto(+input.value-1)}
  }
  function setPlayer(){
    const play=action('play')
    play.innerHTML=ic(playing?'pause':'play',20)+(playing?'暂停':'连读')
    play.setAttribute('aria-label',playing?'暂停朗读':'连续朗读')
    play.classList.toggle('set',playing)
  }
  function highlight(i){
    shown.querySelector('.rdCurrent')?.classList.remove('rdCurrent')
    const row=shown.querySelector('[data-i="'+i+'"]')
    if(!row)return
    row.classList.add('rdCurrent')
    if(row.offsetTop+row.offsetHeight>shown.scrollTop+shown.clientHeight||row.offsetTop<shown.scrollTop)shown.scrollTop=row.offsetTop
  }
  function pause(){
    generation++;clearTimeout(delay);clearTimeout(stopTimer)
    stopSpeech();playing=false
    if(host&&alive){
      shown.querySelector('.rdCurrent')?.classList.remove('rdCurrent')
      setPlayer()
    }
  }
  function play(){
    if(playing)return pause()
    if(!end())return
    pause();playing=true;setPlayer()
    const run=generation
    if(p.timer)stopTimer=setTimeout(()=>{pause();toast('已定时停止朗读')},p.timer*60000)
    function read(i,round=0,zh=p.lang==='zh'){
      if(generation!==run)return
      if(!contextVisible()||document.hidden)return pause()
      if(i>=keys.length||(!p.turn&&i>=end())){
        if(!p.loop){pause();cursor=start();return}
        i=p.turn?0:start()
      }
      if(!contains(pages[page],i)){
        const target=i===0?0:page+1
        if(!pages[target]){delay=setTimeout(()=>read(i),100);return}
        show(target,target?1:-1)
      }
      cursor=i;highlight(i);activity()
      const w=word(keys[i])
      const text=zh?w.meaning.replace(/\b[a-z]{1,7}\.\s*/gi,''):w.word
      speak(text,zh?'zh':'en',ok=>{
        if(generation!==run)return
        if(ok===false)return pause()
        if(p.lang==='both'&&!zh)delay=setTimeout(()=>read(i,round,true),350)
        else if(round+1<p.times)delay=setTimeout(()=>read(i,round+1),450)
        else delay=setTimeout(()=>read(i+1),p.interval*1000)
      })
    }
    read(cursor)
  }
  function pronounce(i){
    pause();cursor=i
    const token=generation
    highlight(i)
    speak(word(keys[i]).word,'en',()=>{if(token===generation)shown.querySelector('.rdCurrent')?.classList.remove('rdCurrent')})
  }
  function range(k,label,value,min=bounds[k][0],max=bounds[k][1]){
    return `<label class="rdRange">${label}<output>${k==='cap'&&!value?'自动':value}</output>
      <input type="range" aria-label="${label}" data-key="${k}" value="${value}" min="${min}" max="${max}"></label>`
  }
  function choices(k,label,data,values=options[k]){
    return `<div class="rdChoices">${label?'<h3>'+label+'</h3>':''}<div>`+Object.entries(values).map(([val,title])=>{
      let theme=''
      if(k==='paper'){
        const [,bg,fg,line]=papers[val]
        theme=`<i style="background-color:${bg};color:${fg};border-color:${line}">Aa</i>`
      }
      return `<button type="button" data-key="${k}" data-value="${val}" aria-pressed="${String(data[k])===val}">${theme}${title}</button>`
    }).join('')+'</div></div>'
  }
  function toggle(k,label,data){
    return `<button type="button" class="rdToggle" role="switch" aria-checked="${data[k]}" data-key="${k}">${label}<i></i></button>`
  }
  function maskMenu(){
    pause()
    sheet('遮挡背诵',`<div class="rdPrefs">${choices('mask','',p)}<small>点单词可以逐个揭晓，点顶部眼睛可以整页显示。左右滑动翻页，新的一页会自动遮挡。</small></div>`,'',afterSheet)
    $('.rdPrefs').onclick=ev=>{
      const target=ev.target.closest('[data-value]')
      if(!target)return
      p.mask=target.dataset.value;save();close()
      seen.clear();action('all').hidden=p.mask==='none'
      action('mask').querySelector('span').textContent=p.mask==='none'?'背诵':options.mask[p.mask]
      action('mask').classList.toggle('set',p.mask!=='none')
      show(page);afterSheet()
    }
  }
  function configure(voice=false){
    pause()
    const data={...p}
    const themes=()=>choices('paper','纸张',data)+`<div class="rdColors">
      ${[['bg','背景'],['fg','文字'],['line','线条']].map(([k,t])=>`<label>${t}<input type="color" aria-label="${t}颜色" data-key="${k}" value="${data[k]}"></label>`).join('')}</div>`+choices('motion','翻页动画',data)
    const layoutPanel=()=>choices('layout','显示样式',data)+
      range('cap','每页最多词数',data.cap)+
      '<small>实际词数随字号和屏幕调整，每个词条完整呈现。单词卡每页只显示一个词。</small>'+
      range('gap','条目间距',data.gap)+range('margin','左右留白',data.margin)+
      toggle('showIPA','显示音标',data)+toggle('examples','显示双语例句',data)+toggle('stars','显示收藏标记',data)
    const sizes=()=>[['en','英文'],['zh','中文'],['ipa','音标']].map(([k,label])=>
      '<div class="rdTypeBlock">'+range(k,label+'字号',data[k])+choices(k+'Face','',data)+toggle(k+'Bold',label+'加粗',data)+'</div>').join('')
    const speech=()=>choices('lang','朗读内容',data)+range('times','每词朗读次数',data.times)+
      range('interval','词间停顿（秒）',data.interval)+toggle('turn','自动翻页',data)+toggle('loop','循环朗读',data)+
      choices('timer','定时停止',{...data,timer:String(data.timer)},{0:'关闭',5:'5 分',10:'10 分',15:'15 分',30:'30 分',60:'60 分'})+
      '<small>关闭自动翻页时，仅朗读当前页。退出或切到后台会停止朗读。</small>'
    const apply=()=>{
      p=store.settings=readSettings(data)
      save();close()
      if(!voice)layout(start())
      afterSheet()
    }
    const tabs=['纸张','排版','字体']
    sheet(voice?'听读设置':'阅读设置',`<div class="rdPrefs">
      ${voice?'':`<div class="rdTabRow">${tabs.map((t,i)=>`<button type="button" data-tab="${i}">${t}</button>`).join('')}</div><div class="rdSample"></div>`}
      <div class="rdSettingsBody"></div></div>`,
      '<div class="actions">'+btn('恢复默认',reset,'soft')+btn('应用',apply,'solid')+'</div>',afterSheet)
    let tab=0
    const prefs=$('.rdPrefs')
    function reset(){
      if(voice){
        for(const k of ['times','lang','interval','loop','turn','timer'])data[k]=defaults[k]
      }else{
        for(const k of Object.keys(data))if(!['times','lang','interval','loop','turn','timer','mask'].includes(k))data[k]=defaults[k]
      }
      draw()
    }
    function sample(){
      if(voice)return
      const preview=$('.rdSample')
      preview.setAttribute('style',variables(data))
      preview.className='rdSample rd-paper-'+data.paper
      preview.innerHTML='<span class="rdEnglish">memory</span>'+(data.showIPA?'<span class="rdIPA">/ˈmeməri/</span>':'')+'<div class="rdChinese">n. 记忆力，回忆</div>'
    }
    function draw(){
      for(const btn of prefs.querySelectorAll('[data-tab]'))btn.setAttribute('aria-pressed',String(+btn.dataset.tab===tab))
      $('.rdSettingsBody').innerHTML=(voice?speech:[themes,layoutPanel,sizes][tab])()
      sample()
    }
    draw()
    prefs.onclick=ev=>{
      const target=ev.target.closest('button')
      if(!target)return
      const {key:k,value,tab:t}=target.dataset
      if(t){tab=+t;draw();$('.sheetBody').scrollTop=0;return}
      if(!k)return
      if(value!==undefined){
        data[k]=k==='timer'?+value:value
        for(const btn of target.parentNode.children)btn.setAttribute('aria-pressed',btn===target?'true':'false')
        if(k==='paper'&&value!=='custom'){
          const [,bg,fg,line]=papers[value]
          Object.assign(data,{bg,fg,line})
          for(const input of prefs.querySelectorAll('input[type=color]'))input.value=data[input.dataset.key]
        }
      }else{
        data[k]=!data[k]
        target.setAttribute('aria-checked',String(data[k]))
      }
      sample()
    }
    prefs.oninput=ev=>{
      const input=ev.target,k=input.dataset.key
      if(!k)return
      if(input.type==='range'){
        data[k]=+input.value
        input.parentElement.querySelector('output').textContent=k==='cap'&&!data[k]?'自动':data[k]
      }else if(input.type==='color'){
        data[k]=input.value;data.paper='custom'
        for(const btn of prefs.querySelectorAll('button[data-key=paper]'))btn.setAttribute('aria-pressed',String(btn.dataset.value==='custom'))
      }
      sample()
    }
  }
  function positionCover(){
    const card=$('.rdCover')
    card.hidden=!cover
    card.style.top=(coverY*100)+'%'
    card.style.height=(coverHeight*100)+'%'
    action('cover').classList.toggle('set',cover)
  }
  let moving
  function pointerDown(ev){
    const card=ev.target.closest('.rdCover')
    if(!card)return
    const rect=card.getBoundingClientRect()
    moving={id:ev.pointerId,y:ev.clientY,top:coverY,height:coverHeight,resize:rect.bottom-ev.clientY<26}
    card.setPointerCapture(ev.pointerId)
  }
  function pointerMove(ev){
    if(!moving||ev.pointerId!==moving.id)return
    const dy=(ev.clientY-moving.y)/stage.clientHeight
    if(moving.resize)coverHeight=clamp(moving.height+dy,Math.min(.24,66/stage.clientHeight),1-coverY)
    else coverY=clamp(moving.top+dy,0,1-coverHeight)
    positionCover()
  }
  function pointerUp(ev){
    if(moving&&ev.pointerId===moving.id)moving=null
  }
  const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY)
  function touchStart(ev){
    if(ev.target.closest('.rdCover'))return
    if(ev.touches.length===2)gesture={span:distance(ev.touches),zoom:1}
    else if(ev.touches.length===1)gesture={x:ev.touches[0].clientX,y:ev.touches[0].clientY}
    else gesture=null
  }
  function touchMove(ev){
    if(!gesture?.span||ev.touches.length!==2)return
    if(ev.cancelable)ev.preventDefault()
    gesture.zoom=distance(ev.touches)/gesture.span
    const size=clamp(Math.round(p.en*gesture.zoom),...bounds.en)
    toast('英文字号 '+size)
  }
  function touchEnd(ev){
    if(!gesture)return
    const g=gesture
    gesture=null
    if(g.span){
      if(ev.cancelable)ev.preventDefault()
      if(Math.abs(g.zoom-1)>.04){
        pause();noClick=Date.now()+300
        for(const k of ['en','zh','ipa'])p[k]=clamp(Math.round(p[k]*g.zoom),...bounds[k])
        save();layout(start())
      }
      return
    }
    const dx=ev.changedTouches[0].clientX-g.x,dy=ev.changedTouches[0].clientY-g.y
    if(Math.abs(dx)>45&&Math.abs(dx)>1.4*Math.abs(dy)){
      if(ev.cancelable)ev.preventDefault()
      noClick=Date.now()+225;flip(dx<0?1:-1)
    }
  }
  function keyEvent(ev){
    if(!contextVisible())return
    if(ev.key==='ArrowRight')flip(1)
    else if(ev.key==='ArrowLeft')flip(-1)
  }
  function onClick(ev){
    const target=ev.target.closest('[data-r]')
    if(Date.now()<noClick)return
    if(!target){
      // The blank page margins also turn the page without intercepting the
      // star, speaker or answer buttons. Keep the draggable card independent.
      const paper=ev.target.closest('.rdPaper')
      if(!paper||ev.target.closest('.rdCover'))return
      const rect=paper.getBoundingClientRect(),ratio=(ev.clientX-rect.left)/rect.width
      if(ratio<.22||ratio>.78)flip(ratio<.22?-1:1)
      return
    }
    if(target.disabled)return
    activity()
    // Reader controls use data-r. Reclaim handlers from the previous sheet.
    if(contextVisible())ctx.resetButtons()
    const i=+target.closest('[data-i]')?.dataset.i
    switch(target.dataset.r){
      case 'exit':return exit()
      case 'all':return revealAll()
      case 'bookmark':return toggleBookmark()
      case 'settings':return configure()
      case 'voice':return configure(true)
      case 'entry':
        pause();cursor=i
        if(p.mask==='none')return detail(keys[i])
        if(seen.has(i))seen.delete(i);else seen.add(i)
        maskEntry(i);controls();return
      case 'star':pause();return markWord(i)
      case 'speak':return pronounce(i)
      case 'prev':return flip(-1)
      case 'next':return flip(1)
      case 'jump':return jump()
      case 'mask':return maskMenu()
      case 'play':return play()
      case 'cover':cover=!cover;positionCover();return
    }
  }
  function destroy(){
    if(!alive)return
    alive=false
    clearTimeout(resizeTask);clearTimeout(measureTask);clearTimeout(saveTask)
    window.removeEventListener('resize',onResize);document.removeEventListener('keydown',keyEvent)
    $('#app').classList.remove('ciyeReading')
    pause();save()
  }
  return {open,pause,destroy,refresh}
}
