'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const S=require('../src/study.cjs')
const notes=require('../app/src/main/assets/notes.json')
const cet=require('../data/cet.json')
const lex=require('../data/lexicon.json')
const examples=require('../data/examples.json')
const dict=S.dictionary(cet,lex,examples,notes.words)
const day='2025-11-05'
const parse=input=>S.parseText(input,dict,day).rows
const at=d=>new Date(d+'T12:30:00')
const entries=rows=>rows.map(r=>[r.word,r.meaning,r.date])

function imports(){
  assert(S.validDate('02-29'))
  assert(!S.validDate('2025-02-29'))
  assert(!S.validDate('13-02'))
  assert(!S.validDate('02-30'))
  assert.equal(S.showDate('10-09'),'10月9日')
  assert.equal(S.showDate('undated'),'未注明日期')
  assert.equal(S.shift('2024-02-28',1),'2024-02-29')
  assert.equal(S.shift('2025-12-31',1),'2026-01-01')
  assert.deepEqual(entries(parse('10.9\n1. obey v 遵守\n2. graduate student n. 研究生\n2025.11.05\n- curious adj. 好奇的\n# 11月6日\n**try** v. 尝试')),[
    ['obey','v. 遵守','10-09'],['graduate student','n. 研究生','10-09'],['curious','adj. 好奇的',day],['try','v. 尝试','11-06']
  ])
  assert.deepEqual(entries(parse('| word | meaning | date |\n|:---|---|---:|\n| **art** | n. 艺术 | 10/9 |\n| bring | v 带来 | |')),[
    ['art','n. 艺术','10-09'],['bring','v. 带来',day]
  ])
  assert.deepEqual(entries(parse('日期,单词,词性,释义\n2025.11.05,blue,adj,"蓝色的，忧郁的"')),[['blue','adj. 蓝色的，忧郁的',day]])
  const [art]=parse('word,meaning,date,example,translation\nart,n. 艺术,2025-11-05,"Part of this, to me, is art.",我认为这一部分是艺术。')
  assert.equal(art.example,'Part of this, to me, is ___.')
  assert.equal(S.fill(art),'Part of this, to me, is art.')
  assert.equal(S.normalize({word:'art',example:'Part of this is false.',translation:'这里有错误。'},S.dictionary([]),day).example,'')
  assert.deepEqual(entries(parse('abundant\tadj. 丰富的\t2025.11.05')), [['abundant','adj. 丰富的',day]])
  assert.deepEqual(entries(parse('\x60\x60\x60json\n{"words":[{"word":"obey","meaning":"v. 听从"}]}\n\x60\x60\x60')), [['obey','v. 听从',day]])
  assert.deepEqual(entries(parse('已整理\n\x60\x60\x60text\n日期：10. 9\nobey v 听从\n\x60\x60\x60\n以上是你的词汇。')), [['obey','v. 听从','10-09']])
  assert.equal(parse('hypothesis\nHypothesis\nHYPOTHESIS').length,1)
  assert.equal(parse('hypothesis')[0].meaning,'n. 假设，假说')
  assert.throws(()=>parse('{"words":['))
  const scanned=S.scan('10.9\nPick up the pace phr.\nEl Niño\nel niño\n2025.11.05\nEl Niño',dict)
  assert.deepEqual(scanned.map(r=>[r.word,r.date]),[['pick up the pace','10-09'],['El Niño','10-09'],['El Niño',day]])
  assert(scanned.every(r=>S.meaningOk(r.meaning)))
  const db=S.basicData()
  assert.equal(S.add(db,{word:'__proto__',meaning:'n. 无效',date:day}),false)
  assert.equal(S.add(db,{word:'apple',meaning:'苹果',date:day}),false)
  assert.equal(S.add(db,{word:'apple',meaning:'n. 苹果',date:'2025-02-29'}),false)
  assert.equal(Object.keys(db.book).length,0)
}

function notebook(){
  assert.equal(notes.words.length,407)
  const db=S.basicData()
  for(const r of notes.words)assert(S.add(db,r,'照片笔记'),r.word)
  assert.equal(Object.keys(db.book).length,377)
  assert.deepEqual(db.book.unappreciated.photos,[2,3])
  assert.deepEqual(db.book.barrel.dates,['11-04','11-12'])
  assert.deepEqual(db.book.confront.photos,[8,9])
  const imported=S.basicData()
  for(const r of parse(JSON.stringify(notes)))assert(S.add(imported,r,'照片笔记'))
  assert.deepEqual(imported,db)
  const tsv=S.basicData()
  for(const file of ['notes1.tsv','notes2.tsv']){
    const input=fs.readFileSync(path.join(__dirname,'..','data',file),'utf8')
    for(const r of parse(input))assert(S.add(tsv,r,'照片笔记'))
  }
  for(const [k,z] of Object.entries(db.book)){
    assert.deepEqual(tsv.book[k].dates,z.dates,k)
    assert.deepEqual(tsv.book[k].photos,z.photos,k)
    assert.equal(z.example.split('___').length,2,k)
    assert(z.translation.length>0,k)
  }
  assert.deepEqual(S.restore(db,dict),db)
  assert.equal(dict.ids.length,5407)
  assert(cet.every(([w,m])=>S.acceptable(w)&&S.meaningOk(m)))
  return db
}

function practice(){
  const db=notebook()
  db.prefs.days=['11-04','11-12']
  assert.equal(S.pool(db,dict).length,44)
  db.prefs.days=['10-09','10-13']
  db.prefs.random=false
  const sequential=S.schedule(db,dict,'mix',100,day)
  assert.equal(sequential.length,12)
  assert.deepEqual(sequential.map(q=>q.k),notes.words.slice(0,12).map(r=>S.id(r.word)))
  assert.deepEqual(sequential.slice(0,4).map(q=>q.mode),['en','cn','cloze','order'])
  db.prefs.random=true
  const randomized=S.schedule(db,dict,'mix',100,day)
  assert.notDeepEqual(randomized.map(q=>q.k),sequential.map(q=>q.k))
  assert.deepEqual(randomized.map(q=>q.k).sort(),sequential.map(q=>q.k).sort())
  db.prefs.days=[]
  const check=(k,mode)=>{
    const w=S.get(db,dict,k)
    const q=S.makeQuestion({k,mode},db,dict)
    if(mode==='order'){
      assert.deepEqual(q.tokens.slice().sort(),S.chunks(w).sort(),k)
      assert.equal(S.chunks(w).join(' '),S.fill(w),k)
      return
    }
    assert.equal(q.right,mode==='en'?w.meaning:w.word,k)
    assert.equal(q.choices.length,4,k)
    assert.equal(new Set(q.choices).size,4,k)
    assert(q.choices.includes(q.right),k)
    assert(q.choices.every(mode==='en'?S.meaningOk:S.acceptable),k)
  }
  for(const k of S.pool(db,dict))for(const mode of ['en','cn','cloze','order'])check(k,mode)
  db.prefs.source='cet'
  assert.equal(S.pool(db,dict).length,dict.ids.length)
  const sentenceSet=S.schedule(db,dict,'cloze',dict.ids.length,day)
  assert(sentenceSet.length>1900)
  for(const {k} of sentenceSet){
    assert(S.get(db,dict,k).example.includes('___'),k)
    check(k,'cloze');check(k,'order')
  }
  for(const k of dict.ids){check(k,'en');check(k,'cn')}
}

function results(){
  const db=notebook()
  db.prefs.source='cet'
  const k='abandon'
  assert(!db.book[k])
  const question=()=>S.makeQuestion({k,mode:'en'},db,dict)
  const q=question()
  const selected=q.choices.find(item=>item!==q.right)
  assert.equal(S.record(db,dict,q,selected,at(day)),false)
  S.record(db,dict,q,q.right,at(day))
  assert.equal(db.history.length,1)
  assert.equal(db.history[0].chosen,selected)
  assert.equal(db.history[0].answer,q.right)
  assert.deepEqual(db.book[k].dates,[day])
  assert.equal(db.stats[k].misses,1)
  db.prefs.source='notes'
  assert.equal(S.schedule(db,dict,'cn',10,day)[0].k,k)
  const correct=d=>{const next=question();assert(S.record(db,dict,next,next.right,at(d)))}
  correct(day);correct(day)
  assert.equal(db.stats[k].level,1)
  assert.equal(db.stats[k].due,'2025-11-06')
  correct('2025-11-06');assert.equal(db.stats[k].due,'2025-11-09')
  correct('2025-11-09');assert.equal(db.stats[k].due,'2025-11-16')
  correct('2025-11-16');assert.equal(db.stats[k].mastered,true)
  assert.equal(S.record(db,dict,question(),selected,at('2025-11-17')),false)
  assert.equal(db.stats[k].mastered,false)
  assert.equal(db.stats[k].misses,2)
  assert.deepEqual(db.book[k].dates,[day,'2025-11-17'])
  const order=S.makeQuestion({k:'hypothesis',mode:'order'},db,dict)
  assert.equal(S.record(db,dict,order,'Wrong word order.',at(day)),false)
  assert.equal(db.history.at(-1).answer,S.fill(db.book.hypothesis))
  const saved=JSON.stringify({format:'ciye-backup-1',data:db})
  const {backup}=S.parseText(saved,dict)
  assert.deepEqual(S.restore(backup,dict),db)
  assert.throws(()=>S.restore({},dict))
}

function progress(){
  let db=notebook()
  db.prefs.random=false
  db.prefs.days=['10-09','10-13']
  const batch=(limit,mode='en')=>S.schedule(db,dict,mode,limit,day)
  const ordered=S.pool(db,dict)
  const first=batch(5)
  assert.deepEqual(batch(5),first,'opening the next set must not change progress')
  const wrong=entry=>S.record(db,dict,S.makeQuestion(entry,db,dict),'未作答',at(day))
  first.forEach(wrong)
  assert.deepEqual(batch(5).map(z=>z.k),ordered.slice(5,10))
  // A deliberate retry should not move the position backwards.
  wrong({k:first[0].k,mode:first[0].mode})
  db=S.restore(JSON.parse(JSON.stringify(db)),dict)
  db.prefs.days.reverse()
  assert.equal(batch(1)[0].k,ordered[5])
  assert.equal(batch(1,'cn')[0].k,ordered[0])
  batch(5).forEach(wrong)
  assert.deepEqual(batch(4).map(z=>z.k),[...ordered.slice(10),...ordered.slice(0,2)])
  db.prefs.source='cet'
  batch(3).forEach(wrong)
  assert.equal(batch(1)[0].k,dict.ids[3])
  db.prefs.source='notes'
  assert.equal(batch(1)[0].k,ordered[10])
  const k='garden finch'
  assert.equal(dict.all.has(k),false)
  assert(S.add(db,{word:k,meaning:'n. 花园中的雀鸟',date:day}))
  wrong({k,mode:'en'})
  db.archived[k]=db.book[k]
  delete db.book[k]
  db.prefs.days=[]
  db=S.restore(JSON.parse(JSON.stringify(db)),dict)
  assert.equal(S.pool(db,dict).includes(k),false)
  assert.equal(S.get(db,dict,k).word,k)
  assert.equal(db.stats[k].misses,1)
  assert.equal(db.history.at(-1).k,k)
  S.add(db,{...S.get(db,dict,k),date:day})
  assert(!db.archived[k])
  assert(S.pool(db,dict).includes(k))
  delete db.archived;delete db.positions
  assert.deepEqual(S.restore(db,dict).positions,{})
}

const roundTrip=db=>{
  const pack=JSON.stringify({format:'ciye-backup-2',data:db})
  return S.restore(S.parseText(pack,dict).backup,dict)
}

function upgrade(){
  const {book}=notebook()
  const k='unappreciated',other='confront'
  const v1={
    version:1,book,archived:{'local phrase':{word:'local phrase',meaning:'n. 本地短语',source:'粘贴导入',dates:['undated'],photos:[]}},
    positions:{'notes:en:10-09':'hypothesis','cet:mix:':'abandon'},
    stats:{
      [k]:{hits:3,misses:1,level:4,mastered:true,last:day,lastOK:true,due:''},
      [other]:{hits:1,misses:2,level:0,mastered:false,last:day,lastOK:false,due:day}
    },
    history:[{k:other,mode:'cn',chosen:'imitate',answer:other,day,at:at(day).getTime(),correct:false}],
    prefs:{goal:27,source:'notes',days:['10-09','undated'],random:false}
  }
  const queue=[{k:other,mode:'cn'},{k,mode:'order'}]
  const q=S.makeQuestion(queue[0],v1,dict)
  q.result={correct:false,chosen:'未作答',answer:q.right}
  v1.session={mode:'mix',queue,i:0,q,bad:[queue[0]]}
  const before=JSON.stringify(v1)
  const db=S.restore(v1,dict)
  assert.equal(JSON.stringify(v1),before,'migration must never mutate the old copy')
  assert.equal(db.version,2)
  assert.equal(Object.keys(db.book).length,376)
  assert.deepEqual(db.archived[k],v1.book[k])
  assert.equal(db.archived['local phrase'].meaning,'n. 本地短语')
  assert.equal(db.stats[k].due,S.shift(day,3))
  assert.deepEqual(db.positions,v1.positions)
  assert.deepEqual(db.history,v1.history)
  assert.deepEqual(db.session,v1.session)
  assert.deepEqual(db.prefs,{...v1.prefs,smart:false,minStar:1})
  assert.deepEqual(Object.keys(db.stars),[])
  assert.deepEqual(db.time,{})
  assert.deepEqual(db.voice,{auto:true,accent:'US',speed:1,repeat:1,sentence:false})
  assert.deepEqual(roundTrip(db),db)
  // Preserve in-progress token selections and active time across shutdown.
  const order=S.makeQuestion(queue[1],db,dict)
  order.chosen=[1,0];order.ms=1834
  db.session={mode:'mix',queue,i:1,q:order,bad:[queue[0]]}
  assert.deepEqual(roundTrip(db),db)
  order.chosen=[0,0]
  const safe=roundTrip(db)
  assert.equal(safe.session,null)
  assert.deepEqual(safe.history,db.history)
  const bad=JSON.parse(before)
  bad.book[k].dates=['garbage']
  assert.throws(()=>S.restore(bad,dict))
  assert.equal(JSON.stringify(v1),before)
}

function starsAndMastery(){
  const db=notebook(),k='unappreciated',other='confront'
  const mark=n=>S.adjustStar(db,dict,k,n)
  assert.equal(mark(-1),0)
  assert.equal(mark(1),1)
  assert.equal(mark(1),2)
  assert.equal(mark(10),12)
  assert.equal(mark(-2),10)
  assert.equal(S.adjustStar(db,dict,other,1),1)
  assert.equal(db.history.length,0)
  assert.equal(db.stats[k],undefined)
  db.prefs.source='stars'
  assert.deepEqual(S.pool(db,dict),[k,other])
  S.adjustStar(db,dict,other,13)
  assert.deepEqual(S.pool(db,dict),[other,k],'favorites are sorted by mark count')
  S.adjustStar(db,dict,other,-13)
  db.prefs.minStar=2
  assert.deepEqual(S.pool(db,dict),[k])
  db.prefs.days=['10-20']
  assert.deepEqual(S.pool(db,dict),[k])
  db.prefs.days=[]
  const question=()=>S.makeQuestion({k,mode:'cn'},db,dict)
  const q=question()
  const selected=q.choices.find(t=>t!==q.right)
  q.ms=4368
  assert.equal(S.record(db,dict,q,selected,at(day)),false)
  assert.equal(db.history[0].ms,4368)
  assert.equal(db.stars[k],10)
  assert.equal(db.stats[k].misses,1)
  assert(question().choices.includes(selected),'repeat a known distractor')
  const reversed=S.makeQuestion({k,mode:'en'},db,dict)
  assert(reversed.choices.includes(S.get(db,dict,S.id(selected)).meaning))
  const saved=JSON.parse(JSON.stringify(db.book[k]))
  assert(S.master(db,dict,k,true,day))
  assert(!db.book[k])
  assert.deepEqual(db.archived[k],saved)
  assert.deepEqual(S.pool(db,dict),[k],'mastering does not remove favorites')
  db.prefs.source='notes'
  assert(!S.pool(db,dict).includes(k))
  db.prefs.source='mastered'
  assert.deepEqual(S.pool(db,dict),[k])
  assert.deepEqual(S.dueMastered(db,day),[])
  assert.deepEqual(roundTrip(db),db)
  assert(S.master(db,dict,k,false,day))
  assert.deepEqual(db.book[k],saved)
  assert(!db.archived[k])
  assert.equal(db.stats[k].level,0)
  assert.equal(db.stats[k].misses,1)
  assert(S.master(db,dict,k,true,day))
  let current=day
  for(const n of [3,7,15,30,60,60]){
    const due=S.shift(current,n)
    const early=question()
    S.record(db,dict,early,early.right,at(current))
    assert.equal(db.stats[k].due,due,'extra drills do not postpone review')
    assert.deepEqual(S.dueMastered(db,S.shift(due,-1)),[])
    assert.deepEqual(S.dueMastered(db,due),[k])
    const next=question()
    S.record(db,dict,next,next.right,at(due))
    assert(db.stats[k].mastered)
    assert(!db.book[k])
    current=due
  }
  const missed=S.shift(current,1)
  assert.equal(S.record(db,dict,question(),selected,at(missed)),false)
  assert.deepEqual(db.book[k].dates,[...saved.dates,missed])
  assert.deepEqual(db.book[k].photos,saved.photos)
  assert.equal(db.book[k].source,saved.source)
  assert.equal(db.stats[k].misses,2)
  assert.equal(db.stats[k].mastered,false)
  assert.equal(db.history[0].chosen,selected)
  assert.equal(db.stars[k],10)
  assert.deepEqual(S.pool(db,dict),[])
  assert.equal(mark(-10),0)
  assert(!Object.hasOwn(db.stars,k))
  S.master(db,dict,k,true,day)
  assert(S.add(db,{word:k,meaning:'adj. 不被赏识的',date:'2026-12-31'}))
  assert(!db.stats[k].mastered)
  assert(!db.archived[k])
  assert.deepEqual(db.book[k].dates,[...saved.dates,missed,'2026-12-31'])
  assert.deepEqual(roundTrip(db),db)
}

function restoredToday(){
  const db=notebook(),k='hypothesis'
  const answer=()=>{
    const q=S.makeQuestion({k,mode:'en'},db,dict)
    assert(S.record(db,dict,q,q.right,at(day)))
  }
  answer()
  S.master(db,dict,k,true,day)
  S.master(db,dict,k,false,day)
  assert.equal(db.stats[k].level,0)
  assert.equal(db.stats[k].lastOK,true)
  assert.equal(S.schedule(db,dict,'en',1,day)[0].k,k)
  answer()
  assert.equal(db.stats[k].level,1)
  assert.equal(db.stats[k].due,S.shift(day,1))
  answer()
  assert.equal(db.stats[k].level,1)
  assert.equal(db.history.length,3)
}

function customDictionary(){
  const db=S.basicData(),k='alpine glimmer'
  assert(!dict.all.has(k))
  const w={word:k,meaning:'n. 高山微光',ipa:'ɡlɪmə'}
  const transient=S.dictionary([[k,w.meaning,w.ipa]])
  transient.all.get(k).cet=false
  assert.equal(S.adjustStar(db,transient,k,1),1)
  assert(!db.book[k])
  assert.deepEqual(db.archived[k].dates,[])
  db.prefs={...db.prefs,source:'stars',minStar:1,smart:true}
  db.voice={auto:false,accent:'GB',speed:1.4,repeat:3,sentence:true}
  db.time[day]=190309
  db.recent=['alpine','微光']
  db.reader={orientation:'landscape',pages:{stars:k},bookmarks:[k]}
  const reopened=roundTrip(db)
  assert.deepEqual(reopened,db)
  assert.equal(S.get(reopened,dict,k).ipa,w.ipa)
  const edited=roundTrip(reopened)
  S.add(edited,{word:k,date:day,meaning:'n. 山间微光',note:'第一张笔记',photo:1},'照片笔记')
  assert.equal(edited.book[k].meaning,'n. 山间微光','a star alone must not block the first personal definition')
  assert.equal(edited.book[k].note,'第一张笔记')
  assert.equal(edited.book[k].ipa,w.ipa)
  assert.equal(edited.book[k].source,'照片笔记')
  assert.equal(edited.stars[k],1)
  S.add(edited,{...w,date:S.shift(day,1)},'其他词单')
  assert.equal(edited.book[k].meaning,'n. 山间微光','later imports respect the existing personal gloss')
  assert.deepEqual(roundTrip(edited),edited)
  assert.equal(S.schedule(reopened,dict,'cn',4,day)[0].k,k)
  S.master(reopened,dict,k,true,day)
  const restored=roundTrip(reopened)
  assert.equal(S.get(restored,dict,k).meaning,w.meaning)
  S.master(restored,dict,k,false,day)
  assert.deepEqual(restored.book[k].dates,[day])
  assert.equal(S.adjustStar(restored,dict,k,-1),0)
  assert.equal(S.get(restored,dict,k).ipa,w.ipa)
  const hostile=JSON.parse('{"__proto__":{"unsafe":true},"nested":{"constructor":{"prototype":{"unsafe":true}}}}')
  db.reader=hostile;db.stars=hostile
  const clean=roundTrip(db)
  assert.deepEqual(clean.reader,{nested:{}})
  assert.deepEqual(Object.keys(clean.stars),[])
  assert.equal({}.unsafe,undefined)
}

function rankings(){
  const db=notebook()
  const [a,b,c,d]=Object.keys(db.book)
  const answer=(k,ok,ms)=>{
    const q=S.makeQuestion({k,mode:'en'},db,dict)
    S.record(db,dict,q,ok?q.right:q.choices.find(z=>z!==q.right),at(day),ms)
    return q
  }
  S.adjustStar(db,dict,b,4)
  const wrong=answer(c,false,7000)
  assert(S.makeQuestion({k:c,mode:'en'},db,dict).choices.includes(wrong.result.chosen))
  answer(d,true,13000)
  db.prefs.smart=true
  assert.deepEqual(S.smartOrder(db,[a,b,c,d],day),[c,b,a,d])
  assert.equal(S.schedule(db,dict,'mix',1,day)[0].k,c)
  answer(a,true,1000)
  assert.deepEqual(S.smartOrder(db,[a,d],S.shift(day,1)),[d,a])
  // Consecutive words leaving the active pool must not reset the user's place.
  db.prefs.smart=false;db.prefs.random=false
  db.positions['notes:mix:']=c
  S.master(db,dict,c,true,day)
  S.master(db,dict,b,true,day)
  assert.equal(S.schedule(db,dict,'mix',1,day)[0].k,d)
  S.master(db,dict,c,false,day)
  S.master(db,dict,b,false,day)
  assert.equal(S.schedule(db,dict,'mix',1,day)[0].k,d)
}

// Reproducible random draws, without changing the application's RNG.
const random=Math.random
let seed=572
try{
  Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const edge=S.basicData()
  S.add(edge,{word:'constructor',meaning:'n. 建造者',date:day})
  assert.equal(S.adjustStar(edge,dict,'constructor',1),1)
  assert.equal(S.restore(JSON.parse(JSON.stringify(edge)),dict).book.constructor.meaning,'n. 建造者')
  assert.equal(S.acceptable('__proto__'),false)
  imports();practice();results();progress();upgrade();starsAndMastery();customDictionary();rankings();restoredToday()
  console.log('Study checks passed: imports, OCR text, 377 notebook words, 5407 CET-6 words, choices, scheduling, history, backup, v1 upgrade, session recovery, stars, mastery, reinforcement, smart ranking')
}finally{ Math.random=random }
