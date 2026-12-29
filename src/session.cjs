const {today,shift}=require('./study.cjs')

// Keep the wall clock for local dates, the monotonic clock for elapsed time.
// No periodic timer is assumed to fire exactly on time (WebView may be suspended).
function timer({data,learning,question,now=()=>performance.now(),wall=()=>Date.now()}){
  let start=now(),last=start,active=true,changed=false
  function tick(){
    const end=now(),stop=Math.min(end,last+60000),ms=Math.round(stop)-Math.round(start)
    start=end
    if(!active||!learning()||!data()?.time||ms<=0)return
    const db=data(),q=question()
    const until=wall()-Math.round(end-stop)
    let at=until-ms
    while(at<until){
      const d=new Date(at),day=today(d)
      d.setHours(24,0,0,0)
      const next=Math.min(until,d.getTime())
      db.time[day]=(db.time[day]||0)+next-at
      at=next
    }
    if(q&&!q.result)q.ms=(q.ms||0)+ms
    changed=true
  }
  function touch(){tick();last=start}
  function focus(value){if(value===active)return;touch();active=value}
  function flush(){tick();const dirty=changed;changed=false;return dirty}
  return {tick,touch,focus,flush}
}
function duration(ms){
  const s=Math.floor((ms||0)/1000)
  if(s<60)return s+' 秒'
  if(s<3600)return Math.floor(s/60)+' 分 '+s%60+' 秒'
  return Math.floor(s/3600)+' 小时 '+Math.floor(s%3600/60)+' 分'
}
function totals(db,day=today()){
  const time=db.time,weekStart=shift(day,-((new Date(day+'T12:00:00').getDay()+6)%7))
  const week=Array.from({length:7},(_,i)=>shift(day,i-6))
  let total=0,month=0,thisWeek=0,streak=0
  const days=new Set(db.history.map(h=>h.day))
  for(const [d,value] of Object.entries(time)){
    if(value>0)days.add(d)
    total+=value
    if(d.slice(0,7)===day.slice(0,7))month+=value
    if(d>=weekStart&&d<=day)thisWeek+=value
  }
  for(let d=days.has(day)?day:shift(day,-1);days.has(d);d=shift(d,-1))streak++
  const logs=db.history.filter(h=>h.day===day),hits=logs.filter(h=>h.correct).length
  const timed=logs.filter(h=>h.ms>0)
  const avg=timed.length?(timed.reduce((s,h)=>s+h.ms,0)/timed.length/1000).toFixed(1):'—'
  const accuracy=logs.length?Math.round(hits/logs.length*100)+'%':'—'
  return {week,streak,total,month,thisWeek,avg,accuracy,count:logs.length}
}

function audioEngine({native,voice,toast}){
  let serial=0,cb=null,timeout=0,lastFailure=-Infinity
  function stop(){
    serial++;cb=null;clearTimeout(timeout)
    if(native?.quiet)native.quiet()
    else if(window.speechSynthesis)window.speechSynthesis.cancel()
  }
  function done(id,ok){
    if(Number(id)!==serial||!cb)return
    clearTimeout(timeout)
    const finish=cb
    cb=null
    if(!ok&&Date.now()-lastFailure>15000){
      toast('朗读不可用，请检查系统文字转语音设置和相应语音包')
      lastFailure=Date.now()
    }
    finish(ok)
  }
  function speak(text,lang='en',onDone=()=>{}){
    stop()
    const id=serial,v=voice(),code=lang==='zh'?'zh':v.accent
    cb=onDone
    timeout=setTimeout(()=>done(id,false),Math.max(12000,text.length*650))
    try{
      if(native?.pronounce)native.pronounce(text,code,v.speed,String(id))
      else if(window.speechSynthesis){
        const u=new SpeechSynthesisUtterance(text)
        u.lang=code==='zh'?'zh-CN':'en-'+code
        u.rate=v.speed
        u.onend=()=>done(id,true)
        u.onerror=()=>done(id,false)
        window.speechSynthesis.speak(u)
      }else done(id,false)
    }catch{done(id,false)}
  }
  function afterAnswer(w,sentence){
    const v=voice()
    if(!v.auto)return
    const queue=Array(v.repeat).fill(w.word)
    if(v.sentence&&sentence)queue.push(sentence)
    const next=ok=>{if(ok&&queue.length)speak(queue.shift(),'en',next)}
    next(true)
  }
  return {stop,speak,done,afterAnswer}
}
module.exports={timer,duration,totals,audioEngine}
