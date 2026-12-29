'use strict'
const assert=require('node:assert/strict')
const Study=require('../src/study.cjs')
const Session=require('../src/session.cjs')
const Search=require('../src/search.cjs')

function measure(){
  const db=Study.basicData(),q={}
  let elapsed=0,active=false
  const midnight=new Date('2026-01-01T00:00:00').getTime()
  const clock=Session.timer({
    data:()=>db,learning:()=>active,question:()=>q,
    now:()=>elapsed,wall:()=>midnight-9000+elapsed
  })
  elapsed+=5000
  clock.touch()
  active=true
  elapsed+=8300
  assert(clock.flush())
  assert(!clock.flush())
  assert.deepEqual(db.time,{'2025-12-31':4000,'2026-01-01':4300})
  assert.equal(q.ms,8300)
  elapsed+=70000
  clock.tick()
  assert.equal(q.ms,60000,'a delayed tick must stop at the last activity + 60 s')
  assert.equal(db.time['2026-01-01'],56000)
  elapsed+=90000
  clock.touch()
  assert.equal(q.ms,60000)
  elapsed+=3000
  clock.focus(false)
  elapsed+=120000
  clock.touch()
  elapsed+=10000
  clock.focus(true)
  assert.equal(q.ms,63000,'background time and touches are ignored')
  elapsed+=500
  clock.tick()
  q.result={correct:true}
  elapsed+=2800
  clock.touch()
  active=false
  elapsed+=10000
  clock.flush()
  assert.equal(q.ms,63500,'feedback time must not affect the answer speed')
  assert.equal(db.time['2026-01-01'],62300)
  assert.equal(Session.duration(900),'0 秒')
  assert.equal(Session.duration(62300),'1 分 2 秒')
  assert.equal(Session.duration(3840000),'1 小时 4 分')
}

function statistics(){
  const db=Study.basicData()
  db.time={'2025-12-01':24000,'2025-12-28':10000,'2025-12-29':20000,'2025-12-31':58000,'2026-01-01':30000}
  db.history=[{day:'2025-12-30',correct:true},{day:'2026-01-01',correct:true,ms:2200},
    {day:'2026-01-01',correct:false,ms:8300},{day:'2026-01-01',correct:true}]
  const stats=Session.totals(db,'2026-01-01')
  assert.deepEqual(stats.week,['2025-12-26','2025-12-27','2025-12-28','2025-12-29','2025-12-30','2025-12-31','2026-01-01'])
  assert.equal(stats.thisWeek,108000,'week starts on Monday, even at New Year')
  assert.equal(stats.month,30000)
  assert.equal(stats.total,142000)
  assert.equal(stats.avg,'5.3','legacy answers do not count towards average speed')
  assert.equal(stats.accuracy,'67%')
  assert.equal(stats.count,3)
  assert.equal(stats.streak,5)
  const tomorrow=Session.totals(db,'2026-01-02')
  assert.equal(tomorrow.streak,5)
  assert.equal(tomorrow.avg,'—')
  assert.equal(tomorrow.accuracy,'—')
  assert.equal(Session.totals(db,'2026-01-03').streak,0)
}

function playback(){
  const v={auto:true,repeat:3,sentence:true,speed:1.2,accent:'GB'}
  const heard=[],toasts=[]
  let stopped=0
  const native={
    pronounce:(text,code,speed,id)=>heard.push({text,code,speed,id}),
    quiet:()=>stopped++
  }
  const audio=Session.audioEngine({native,voice:()=>v,toast:msg=>toasts.push(msg)})
  const done=(ok=true)=>audio.done(heard.at(-1).id,ok)
  const answer=()=>audio.afterAnswer({word:'listen'},'Please listen.')
  try{
    answer()
    assert.equal(heard.length,1)
    assert.deepEqual(heard[0],{text:'listen',code:'GB',speed:1.2,id:'1'})
    done();done();done();done();done()
    assert.deepEqual(heard.map(r=>r.text),['listen','listen','listen','Please listen.'])
    v.auto=false
    answer()
    assert.equal(heard.length,4)
    v.auto=true;v.accent='US';v.sentence=false
    answer()
    assert.equal(heard.at(-1).code,'US')
    audio.stop()
    done()
    assert.equal(heard.length,5,'a delayed completion after stop cannot restart playback')
    let callback=[]
    audio.speak('first','en',ok=>callback.push('first'+ok))
    const old=heard.at(-1).id
    audio.speak('聆听','zh',ok=>callback.push('second'+ok))
    assert.equal(heard.at(-1).code,'zh')
    audio.done(old,true)
    done(false)
    assert.deepEqual(callback,['secondfalse'])
    assert.equal(toasts.length,1)
    answer()
    const n=heard.length
    done(false)
    assert.equal(heard.length,n,'an unavailable voice must not retry endlessly')
    assert.equal(toasts.length,1,'voice warning is rate limited')
    assert(stopped>0)
  }finally{audio.stop()}
}

function search(){
  const dict=Study.dictionary([
    ['run','v. 奔跑'],['go','v. 去'],['study','v. 学习'],
    ['learn','v. 学习'],['tutor','n. 导师'],['hypothesis','n. 假说']
  ],[['pick up the pace','phr. 加快脚步'],['crystal','n. 水晶']])
  const db=Study.basicData()
  Study.add(db,{word:'Study',meaning:'v. 研究，学习',date:'01-21'})
  Study.add(db,{word:'local term',meaning:'n. 地方术语',date:'undated'})
  Study.adjustStar(db,dict,'study',3)
  Study.master(db,dict,'local term',true)
  const found=(q,extra)=>Search.rank(q,dict,db,extra)
  assert.deepEqual(found('  StUdy ').map(r=>r.k),['study'],'deduplicate all memberships')
  assert.equal(found('研究')[0].k,'study')
  assert.deepEqual(found('学习').map(r=>r.k),['study','learn'])
  assert.equal(found('术语')[0].k,'local term')
  assert.equal(found('UP   the')[0].k,'pick up the pace')
  for(const [q,base] of [['studies','study'],['running','run'],['went','go']]){
    assert.equal(found(q)[0].k,base)
    assert.equal(found(q)[0].n,1)
  }
  for(const q of ['hypothess','hypothessis','hypothisis','hypohtesis']){
    assert.equal(found(q)[0].k,'hypothesis')
    assert.equal(found(q)[0].n,5)
  }
  const large=[['tutees','n. 学生们','','tutee'],['tutee','n. 学生','','']]
  for(const [word,meaning] of large)dict.all.set(word,{word,meaning})
  assert.deepEqual(found('tutees',large).slice(0,2).map(r=>r.k),['tutees','tutee'])
  assert.deepEqual(found('zzzzzz'),[])
}
measure();statistics();playback();search()
console.log('Session checks passed: active time, idle, day rollover, streaks, accuracy, speech queue, stems, global search and typo suggestions')
