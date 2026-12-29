// All dates use the phone's local calendar. The notebook omits years.
const pad=n=>String(n).padStart(2,'0')
function today(d=new Date()){return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')}
function shift(day,n){const d=new Date(day+'T12:00:00'); d.setDate(d.getDate()+n);return today(d)}
function validDate(a){
  if(a==='undated')return true
  if(typeof a!=='string'|| !/^(?:\d{4}-)?\d\d-\d\d$/.test(a))return false
  const d=a.length===5?'2000-'+a:a
  return today(new Date(d+'T12:00:00'))===d
}
// A handwritten month and day have no implied year. Keep them separate from
// calendar dates recorded by this phone, including during backup restoration.
function dateValue(value){
  if(value==='undated'||value==='未注明日期')return 'undated'
  const d=clean(value).match(/^(?:日期\s*:\s*)?(?:(\d{4})\s*[-./年]\s*)?(\d{1,2})\s*[-./月]\s*(\d{1,2})日?$/)
  if(!d)return ''
  const day=(d[1]?d[1]+'-':'')+pad(d[2])+'-'+pad(d[3])
  return validDate(day)?day:''
}
function showDate(d){
  if(!d || d==='undated')return '未注明日期'
  const [m,n,y]=d.split('-').reverse()
  return (y?y+'年':'')+Number(n)+'月'+Number(m)+'日'
}
const tidy=s=>String(s||'').trim().replace(/\s+/g,' ')
const clean=s=>tidy(s).normalize('NFKC').replace(/[’‘]/g,"'")
const id=s=>clean(s).toLowerCase()
const acceptable=w=>typeof w==='string'&&w.length>0&&w.length<92&&/^[a-zA-Z][a-zA-ZÀ-ſ0-9 ./'-]*$/.test(w)
const parts='n|v|vt|vi|adj|adv|prep|pron|conj|num|phr|aux|int|art|det|abbr|interj|modal|pl|excl|pref|suf'
const pos=new RegExp('^(?:'+parts+')\\.','i')
const posPrefix=new RegExp('^('+parts+')(?:[.。．]\\s*|\\s+(?=[\\u3400-\\u9fff])|(?=[\\u3400-\\u9fff]))','i')
const meaningOk=m=>typeof m==='string'&&pos.test(m)&&/[\u3400-\u9fff]/.test(m)
function shuffle(arr){
  let a=arr.slice()
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]}
  return a
}
function fill(w){
  if(!w.example)return ''
  const first=w.example.startsWith('___')
  return w.example.replace('___',first?w.word[0].toUpperCase()+w.word.slice(1):w.word)
}
function chunks(w){
  let a=fill(w).split(/\s+/).filter(Boolean)
  if(a.length>10){
    const parts=[],size=Math.ceil(a.length/9)
    for(let i=0;i<a.length;i+=size)parts.push(a.slice(i,i+size).join(' '))
    a=parts
  }
  return a
}
// Dictionary words such as "constructor" must be regular keys with no inherited value.
const wordMap=()=>Object.create(null)
function basicData(){
  return {
    version:2,book:wordMap(),archived:wordMap(),positions:{},stats:wordMap(),history:[],session:null,
    stars:wordMap(),reader:{},time:{},recent:[],
    voice:{auto:true,accent:'US',speed:1,repeat:1,sentence:false},
    prefs:{goal:20,source:'notes',days:[],random:true,smart:false,minStar:1}
  }
}
function dictionary(cet,lex=[],examples={},notes=[]){
  const all=new Map(),ids=[]
  for(const rows of [cet,lex]){
    for(const [word,meaning,ipa] of rows){
      const k=id(word)
      if(all.has(k))continue
      const [example,translation]=Object.prototype.hasOwnProperty.call(examples,k)?examples[k]:[]
      all.set(k,{word,meaning,ipa,example,translation,cet:rows===cet})
      if(rows===cet)ids.push(k)
    }
  }
  const added=new Set()
  for(const {word,meaning,example,translation} of notes){
    const k=id(word)
    if(added.has(k)||!acceptable(word)||!meaningOk(meaning))continue
    const base=all.get(k)
    all.set(k,{...base,word,meaning,example,translation,cet:!!base?.cet})
    added.add(k)
  }
  return {all,ids}
}
function normalize(raw,dict,day=today()){
  const word=clean(raw.word).slice(0,90),base=dict.all.get(id(word))||{}
  let meaning=tidy(raw.meaning).slice(0,360).replace(posPrefix,'$1. ')
  let note=tidy(raw.note).slice(0,250)
  if(!meaningOk(meaning)&&base.meaning){
    if(meaning && meaning!==base.meaning)note=note||'已按本地词典补全词性和释义'
    meaning=base.meaning
  }
  let example=tidy(raw.example).slice(0,320),translation=tidy(raw.translation).slice(0,320)
  if(!example.includes('___') && acceptable(word)){
    // Avoid blanking "art" in "Part" and match literal periods in abbreviations.
    const target=word.replace(/\./g,'\\.').replace(/'/g,"['’]")
    const boundary='[^a-zA-ZÀ-ſ0-9-]'
    example=example.replace(new RegExp('(^|'+boundary+')'+target+'(?=$|'+boundary+')','i'),'$1___')
  }
  if(example.split('___').length!==2||!translation||!example.includes(' ')||/____/.test(example)){example=base.example||'';translation=base.translation||''}
  const photo=Number(raw.photo)
  return {word,meaning,example,translation,note,date:dateValue(raw.date)||day,photo:Number.isSafeInteger(photo)&&photo>0?photo:0}
}
// Recognize the standard pack, notebook TSV and tables pasted from chat.
const columns={
  word:/^(?:word|term|单词|英文|英文单词|词组|词汇|单词或词组)$/i,
  meaning:/^(?:meaning|definition|释义|中文|中文释义|中文意思|含义|词义|词性和释义|词性及释义)$/i,
  pos:/^(?:pos|词性|part of speech)$/i,
  date:/^(?:date|日期)$/i,
  photo:/^(?:photo|照片|照片号)$/i,
  example:/^(?:example|sentence|例句|英文例句|完形例句)$/i,
  translation:/^(?:translation|译文|翻译|例句翻译|中文译文)$/i,
  note:/^(?:note|备注)$/i
}
function csvFields(line){
  let cells=[],value='',quoted=false
  for(let i=0;i<line.length;i++){
    const c=line[i]
    if(c==='"'){
      if(quoted&&line[i+1]==='"'){value+='"';i++}
      else quoted=!quoted
    }else if(c===','&&!quoted){cells.push(value.trim());value=''}
    else value+=c
  }
  cells.push(value.trim())
  return cells
}
const plainRow=new RegExp('^(.+?)(?:\\s+[-–—]\\s+|\\s*[:：,，]\\s*|\\s+(?=(?:'+parts+')(?:[.。．]|\\s*[\\u3400-\\u9fff])|[\\u3400-\\u9fff]))(.+)$','i')
function parseLines(s,day){
  const rows=[]
  let headers=null
  for(let line of s.split(/\r?\n/)){
    if(rows.length>=6000)break
    line=line.trim().replace(/^#{1,6}\s*/,'').replace(/^[-•*]\s+/,'').replace(/\*\*|\x60/g,'')
    if(!line || /^[-|:\s]+$/.test(line))continue
    const d=dateValue(line.replace(/[:：]$/,''))
    if(d){day=d;continue}
    line=line.replace(/^\d+(?:[)）、]|\.(?!\d))\s*/,'')
    let fields
    if(/[|\t]/.test(line))fields=line.replace(/^\||\|$/g,'').split(/[|\t]/).map(s=>s.trim())
    else if(line.includes(',')&&(headers||line.startsWith('"')||/^(?:word|英文|单词|日期|date)\s*,/i.test(line)||line.split(',').some(s=>dateValue(s))))fields=csvFields(line)
    if(fields?.length>=2){
      const map=fields.map(f=>Object.keys(columns).find(k=>columns[k].test(f)))
      if(map.includes('word')&&map.filter(Boolean).length>1){headers=map;continue}
      if(headers){
        const row={date:day}
        headers.forEach((key,i)=>{if(key&&fields[i])row[key]=fields[i]})
        if(row.pos&&row.meaning&&!meaningOk(row.meaning))row.meaning=row.pos+' '+row.meaning
        rows.push(row)
      }else if(dateValue(fields[0])){
        const date=dateValue(fields.shift())
        const photo=/^\d+$/.test(fields[0])?Number(fields.shift()):0
        const [word,meaning,example,translation]=fields
        rows.push({date,photo,word,meaning,example,translation})
      }else{
        const [word,meaning]=fields
        const hasDate=!fields[2]||dateValue(fields[2])
        const [example,translation]=fields.slice(hasDate?3:2)
        rows.push({word,meaning,date:dateValue(fields[2])||day,example,translation})
      }
      continue
    }
    line=tidy(line)
    const match=line.match(plainRow)
    rows.push({word:match?match[1]:line,meaning:match?match[2]:'',date:day})
  }
  return rows
}
function parseText(input,dict,day=today()){
  const text=input.trim()
  const block=!/^[\[{]/.test(text)&&text.match(/\x60{3}(?:json|csv|tsv|txt|text|markdown)?\s*([\s\S]*?)\x60{3}/i)
  const s=block?block[1].trim():text
  let rows=[]
  if(/^[\[{]/.test(s)){
    let obj
    try{obj=JSON.parse(s)}catch{throw Error('词包格式不完整，请检查是否复制了全部内容')}
    if(obj.format==='ciye-backup-1'||obj.format==='ciye-backup-2')return {backup:obj.data}
    const arr=Array.isArray(obj)?obj:obj.words||[obj]
    if(!Array.isArray(arr))throw Error('词包缺少单词列表')
    rows=arr.map(a=>typeof a==='string'?{word:a}:Array.isArray(a)?{word:a[0],meaning:a[1],date:a[2],example:a[3],translation:a[4]}:a)
  }else rows=parseLines(s,day)
  const found=new Map()
  for(const raw of rows.slice(0,6000)){
    if(typeof raw?.word!=='string')continue
    const r=normalize(raw,dict,day)
    if(!r.word)continue
    const key=id(r.word)+'|'+r.date+'|'+r.photo
    const prev=found.get(key)
    if(!prev){found.set(key,r);continue}
    if(!meaningOk(prev.meaning)&&meaningOk(r.meaning))prev.meaning=r.meaning
    if(!prev.example&&r.example)Object.assign(prev,{example:r.example,translation:r.translation})
    if(!prev.note&&r.note)prev.note=r.note
  }
  return {rows:[...found.values()]}
}
function scan(input,dict,day=today()){
  const found=new Map()
  for(const line of input.split(/\n/)){
    const heading=dateValue(line)
    if(heading){day=heading;continue}
    const tokens=clean(line).replace(/\b(?:n|adj|adv|vt|vi|phr|prep|v|pron|conj|int)\b\.?/gi,' ').match(/[A-Za-z][A-Za-zÀ-ſ'-]+/g)||[]
    for(let i=0;i<tokens.length;i++){
      let word=tokens[i]
      for(let l=Math.min(5,tokens.length-i);l>=2;l--){
        const group=tokens.slice(i,i+l).join(' ')
        if(dict.all.has(id(group))){word=group;i+=l-1;break}
      }
      const key=id(word)
      if(key.length<3 || /^(the|that|are|was|this|and|for|with|from|have|has|their|they|not|our|what|she|you|but|can|will|your|its|all|his|her|how|than|into|about|does|were|had)$/.test(key))continue
      if(!dict.all.has(key)&&/^[A-Z]+$/.test(word)&&word.length<4)continue
      const rowId=day+'|'+key
      if(!found.has(rowId))found.set(rowId,normalize({word:dict.all.get(key)?.word||word},dict,day))
      if(found.size>=300)return [...found.values()]
    }
  }
  return [...found.values()]
}
// Store personal data separately from dictionary metadata. This also snapshots
// external dictionary hits that may not be in the in-memory dictionary later.
function snapshot(row,source){
  const {word,meaning,example='',translation='',note=''}=row
  const entry={word,meaning,example,translation,note,dates:[],photos:[],source}
  if(row.ipa)entry.ipa=tidy(row.ipa)
  return entry
}
function add(data,row,source='手动添加',replace=false){
  const k=id(row.word)
  if(!acceptable(row.word)||!meaningOk(row.meaning)||!validDate(row.date))return false
  const own=map=>map&&Object.prototype.hasOwnProperty.call(map,k)?map[k]:undefined
  const existing=own(data.book)||own(data.archived)||snapshot(row,source)
  data.book[k]=existing
  if(data.archived)delete data.archived[k]
  // An archived result with no dates was only starred or marked as learned.
  // The first actual import can carry a more precise handwritten definition.
  const firstImport=!existing.dates.length
  if(firstImport)existing.source=source
  if(replace){
    const {word,meaning,example='',translation='',note=''}=row
    Object.assign(existing,{word,meaning,example,translation,note})
  }else if(firstImport){
    existing.word=row.word;existing.meaning=row.meaning
    if(row.note)existing.note=row.note
    if(row.example)Object.assign(existing,{example:row.example,translation:row.translation||''})
  }
  if(!existing.ipa&&row.ipa)existing.ipa=tidy(row.ipa)
  if(!existing.example&&row.example)Object.assign(existing,{example:row.example,translation:row.translation||''})
  if(!existing.dates.includes(row.date))existing.dates.push(row.date)
  if(Number.isSafeInteger(row.photo)&&row.photo>0&&!existing.photos.includes(row.photo))existing.photos.push(row.photo)
  const s=data.stats?.[k]
  if(s?.mastered){
    s.mastered=false;s.level=0;s.due=today()
    delete s.stage
  }
  return true
}
const get=(db,dict,k)=>({...dict.all.get(k),...db.archived?.[k],...db.book[k]})
const freshStats=()=>({hits:0,misses:0,level:0,due:'',last:'',lastOK:false,mastered:false})
const intervals=[3,7,15,30,60]
function pin(db,dict,k){
  if(!acceptable(k)||id(k)!==k)return false
  if(db.book[k]||db.archived?.[k])return true
  const w=dict.all.get(k)
  if(!w||!acceptable(w.word)||id(w.word)!==k||!meaningOk(w.meaning))return false
  if(!db.archived)db.archived=wordMap()
  db.archived[k]=snapshot(w,w.cet?'六级词库':'词典')
  return true
}
// A manual mark is a preference, not another attempt at a question.
function adjustStar(db,dict,k,delta){
  if(!db.stars)db.stars=wordMap()
  if(!acceptable(k)||k!==id(k))return 0
  const old=db.stars[k]||0
  if(!Number.isSafeInteger(delta))return old
  const next=Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,old+delta))
  if(next<old)keepPosition(db,dict,'stars',k,next)
  if(!next)delete db.stars[k]
  else if(pin(db,dict,k))db.stars[k]=next
  return db.stars[k]||0
}
function master(db,dict,k,value,day=today()){
  if(!pin(db,dict,k))return false
  const s=db.stats[k]||(db.stats[k]=freshStats())
  if(value){
    if(db.book[k]){
      keepPosition(db,dict,'notes',k)
      if(!db.archived)db.archived=wordMap()
      db.archived[k]=db.book[k]
      delete db.book[k]
    }
    if(!s.mastered){
      s.stage=0
      s.due=shift(day,intervals[0])
    }
    s.mastered=true;s.level=4
  }else{
    keepPosition(db,dict,'mastered',k)
    const row=get(db,dict,k)
    // Returning manually is not a new wrong answer. Reuse original dates.
    if(!add(db,{...row,date:row.dates?.[0]||day},row.source||'手动添加'))return false
    s.mastered=false;s.level=0;s.due=day
    delete s.stage
  }
  return true
}
function dueMastered(db,day=today()){
  return Object.keys(db.stats).filter(k=>db.stats[k].mastered&&db.stats[k].due<=day)
    .sort((a,b)=>db.stats[a].due.localeCompare(db.stats[b].due))
}
function pool(db,dict){
  const {source,days,minStar}=db.prefs
  if(source==='cet')return dict.ids
  const keys=source==='mastered'?Object.keys(db.stats).filter(k=>db.stats[k].mastered)
    :source==='stars'?Object.keys(db.stars).filter(k=>db.stars[k]>=(minStar||1)).sort((a,b)=>db.stars[b]-db.stars[a])
    :Object.keys(db.book)
  return days.length?keys.filter(k=>(db.book[k]||db.archived?.[k])?.dates.some(d=>days.includes(d))):keys
}
function eligible(db,dict,mode){
  const keys=pool(db,dict)
  return ['cloze','order'].includes(mode)?keys.filter(k=>!!get(db,dict,k).example):keys
}
// When the last answered item leaves a list, resume at its successor rather
// than starting the entire list over. Positions are independent per filter.
function keepPosition(db,dict,source,k,nextStars=0){
  for(const [name,key] of Object.entries(db.positions||{})){
    if(key!==k||!name.startsWith(source+':'))continue
    const [,mode,dates,threshold]=name.split(':')
    const minStar=Number(threshold)||1
    if(source==='stars'&&nextStars>=minStar)continue
    const prefs={source,days:dates?dates.split(','):[],minStar}
    const keys=eligible({...db,prefs},dict,mode)
    const i=keys.indexOf(k)
    if(i>0)db.positions[name]=keys[i-1]
    else if(i===0)delete db.positions[name]
  }
}
const calendarDay=d=>typeof d==='string'&&d.length===10&&validDate(d)
const elapsedDays=(a,b)=>Math.max(0,(Date.parse(b)-Date.parse(a))/86400000)
function smartOrder(db,keys,day=today()){
  // One pass over attempts keeps ranking linear in history size, even for
  // all 5,407 CET words. Legacy attempts have no response-time measurement.
  const recent=new Map()
  for(const h of db.history){
    const r=recent.get(h.k)||{sum:0,n:0}
    if(!h.correct)r.wrong=h.day
    if(Number.isFinite(h.ms)&&h.ms>=0){r.sum+=h.ms;r.n++}
    recent.set(h.k,r)
  }
  const score=k=>{
    const s=db.stats[k]||freshStats(),r=recent.get(k)
    const marks=db.stars[k]||0,age=s.last?elapsedDays(s.last,day):0
    const interval=s.last&&s.due?Math.max(1,elapsedDays(s.last,s.due)):1
    const forgetting=s.due&&s.due<=day?1:s.last?Math.min(1,age/interval):0
    const wrong=r?.wrong||(!s.lastOK&&s.misses?s.last:'')
    const recency=wrong?7/(7+elapsedDays(wrong,day)):0
    const latency=r?.n?Math.min(1,r.sum/r.n/15000):0
    // Each component in [0,1]. Preserve weaker factors even after many
    // mistakes or a large number of manual marks.
    return 30*s.misses/(s.misses+3)+25*marks/(marks+2)+20*forgetting+15*recency+10*latency
  }
  return keys.map(k=>({k,score:score(k),later:Number(db.stats[k]?.due>day)}))
    .sort((a,b)=>a.later-b.later||b.score-a.score).map(item=>item.k)
}
function schedule(db,dict,mode,count,day=today()){
  const keys=eligible(db,dict,mode),prefs=db.prefs
  const plan=ordered=>ordered.slice(0,count).map((k,i)=>({k,mode:mode==='mix'?mixMode(get(db,dict,k),i):mode}))
  if(prefs.smart)return plan(smartOrder(db,shuffle(keys),day))
  // Advance only after an answer. Opening/cancelling a set must not skip it.
  if(!prefs.random){
    const days=prefs.source==='cet'?'':prefs.days.slice().sort().join(',')
    const position=prefs.source+':'+mode+':'+days+(prefs.source==='stars'?':'+(prefs.minStar||1):'')
    const offset=keys.indexOf(db.positions?.[position])+1
    const loop=keys.slice(offset).concat(keys.slice(0,offset))
    return plan(loop).map(item=>({...item,position}))
  }
  const priority=k=>{
    const s=db.stats[k]
    if(!s)return 2
    if(s.mastered)return s.due<=day?1:5
    if(s.level>0&&s.last===day&&s.lastOK)return 4
    if(s.due>day)return 3
    return s.misses>0&&!s.lastOK?0:1
  }
  const batches=[[],[],[],[],[],[]]
  for(const k of shuffle(keys))batches[priority(k)].push(k)
  return plan(batches.flat())
}
function mixMode(w,i){return w.example?['en','cn','cloze','order'][i%4]:['en','cn'][i%2]}
function makeQuestion(entry,db,dict){
  const {k,mode}=entry,w=get(db,dict,k)
  const question=entry.position?{k,mode,position:entry.position}:{k,mode}
  if(mode==='order'){
    const solution=chunks(w),tokens=shuffle(solution)
    if(tokens.join(' ')===solution.join(' '))tokens.push(tokens.shift())
    return {...question,tokens,chosen:[]}
  }
  const label=z=>mode==='en'?z.meaning:z.word
  const right=label(w),choices=[right],similar=[],other=[]
  const gloss=z=>z.meaning.replace(/\b[a-z]+\.\s*/gi,'').split(/[；;，、,]/).map(t=>t.trim()).filter(Boolean)
  const meanings=gloss(w)
  const tryChoice=(n,early=false)=>{
    if(n===k)return
    const z=get(db,dict,n)
    if(!z.meaning||!z.word||gloss(z).some(t=>meanings.includes(t)))return
    let v=label(z)
    if(choices.includes(v)||similar.includes(v)||other.includes(v))return
    if(early)choices.push(v)
    else if(z.meaning.split('.')[0]===w.meaning.split('.')[0])similar.push(v)
    else other.push(v)
  }
  // Reserve one distractor for a previous confusion, even when switching
  // direction. Validate against today's definitions so an edited synonym
  // never gets deliberately reintroduced as a wrong option.
  if(db.stats[k]?.misses){
    let candidates
    for(let i=db.history.length-1;i>=0&&choices.length<2;i--){
      const h=db.history[i]
      if(h.k!==k||h.correct||h.mode==='order'||h.chosen==='未作答')continue
      if(h.mode==='en'){
        if(!candidates)candidates=[...Object.keys(db.book),...Object.keys(db.archived||{}),...dict.ids]
        const match=candidates.find(n=>n!==k&&(db.book[n]||db.archived?.[n]||dict.all.get(n))?.meaning===h.chosen)
        if(match)tryChoice(match,true)
      }else if(acceptable(h.chosen))tryChoice(id(h.chosen),true)
    }
  }
  for(const n of shuffle(Object.keys(db.book)).slice(0,50))tryChoice(n)
  for(let i=0;i<Math.min(100,dict.ids.length)&&similar.length<8;i++)tryChoice(dict.ids[Math.floor(Math.random()*dict.ids.length)])
  for(const v of [...shuffle(similar),...shuffle(other)])if(choices.length<4)choices.push(v)
  if(choices.length<4)for(const n of dict.ids){if(choices.length===4)break;tryChoice(n,true)}
  return {...question,choices:shuffle(choices),right}
}
function record(db,dict,q,chosen,now=new Date(),ms=q.ms){
  if(q.result)return
  const {k,mode}=q,day=today(now),w=get(db,dict,k)
  const answer=mode==='order'?fill(w):q.right
  const correct=chosen===answer
  q.result={correct,chosen,answer}
  if(q.position){
    if(!db.positions)db.positions={}
    db.positions[q.position]=k
  }
  const attempt={k,mode,chosen,answer,correct,day,at:now.getTime()}
  if(Number.isFinite(ms)&&ms>=0)attempt.ms=ms
  db.history.push(attempt)
  const s=db.stats[k]||(db.stats[k]=freshStats())
  if(correct){
    s.hits++
    if(s.mastered){
      // Extra drills before the scheduled review don't postpone it.
      if(!s.due||s.due<=day){
        s.stage=Math.min((s.stage||0)+1,intervals.length-1)
        s.due=shift(day,intervals[s.stage])
      }
    }else{
      // Reopening a learned word resets its review cycle without erasing
      // the previous answer, even if that answer was from the same day.
      if(!s.level||s.last!==day||!s.lastOK)s.level=Math.min(s.level+1,4)
      if(s.level===4)master(db,dict,k,true,day)
      else s.due=shift(day,[0,1,3,7][s.level])
    }
  }else{
    if(s.mastered)keepPosition(db,dict,'mastered',k)
    add(db,{...w,date:day},'练习错题')
    s.misses++;s.level=0;s.mastered=false;s.due=day
    delete s.stage
  }
  s.last=day;s.lastOK=correct
  return correct
}
const validPosition=name=>typeof name==='string'&&/^(?:notes|cet|stars|mastered):(?:en|cn|mix|cloze|order):[0-9,undate\-]*(?::\d+)?$/.test(name)
const questionMode=m=>['en','cn','cloze','order'].includes(m)
const timed=n=>Number.isFinite(n)&&n>=0
const plain=z=>!!z&&typeof z==='object'&&!Array.isArray(z)
function readSession(raw,known,lookup){
  // Never execute imported callbacks or blindly copy a session's position
  // into a dictionary key. An incomplete practice set may be discarded; the
  // attempt log and completed counters are stored separately.
  if(!plain(raw)||!Array.isArray(raw.queue)||!Array.isArray(raw.bad)||!Number.isInteger(raw.i))return null
  if(raw.mode!=='mix'&&!questionMode(raw.mode))return null
  const valid=z=>plain(z)&&known(z.k)&&questionMode(z.mode)&&
    (!['cloze','order'].includes(z.mode)||!!lookup(z.k).example)
  const pick=z=>validPosition(z.position)?{k:z.k,mode:z.mode,position:z.position}:{k:z.k,mode:z.mode}
  const current=raw.queue[raw.i],o=raw.q
  if(!current||!valid(o)||o.k!==current.k||o.mode!==current.mode||!raw.queue.every(valid)||!raw.bad.every(valid))return null
  const q=pick(o)
  if(q.mode==='order'){
    if(!Array.isArray(o.tokens)||!o.tokens.every(t=>typeof t==='string')||!Array.isArray(o.chosen))return null
    if(!o.chosen.every(n=>Number.isInteger(n)&&n>=0&&n<o.tokens.length)||new Set(o.chosen).size!==o.chosen.length)return null
    if(o.tokens.slice().sort().join(' ')!==chunks(lookup(o.k)).sort().join(' '))return null
    q.tokens=o.tokens.slice();q.chosen=o.chosen.slice()
  }else{
    if(!Array.isArray(o.choices)||o.choices.length!==4||!o.choices.every(t=>typeof t==='string')||!o.choices.includes(o.right))return null
    q.choices=o.choices.slice();q.right=o.right
  }
  if(o.result){
    const {chosen,answer}=o.result
    if(typeof chosen!=='string'||typeof answer!=='string')return null
    q.result={correct:chosen===answer,chosen,answer}
  }
  const session={mode:raw.mode,i:raw.i,queue:raw.queue.map(pick),bad:raw.bad.map(pick),q}
  if(timed(raw.ms))session.ms=raw.ms
  if(timed(o.ms))q.ms=o.ms
  return session
}
function restore(raw,dict){
  // Validate an entirely new object before replacing any local data. Reading
  // a v1 file twice is safe and does not mutate either the input or the seed.
  if(!raw||![1,2].includes(raw.version)||!plain(raw.book)||!plain(raw.stats)||!Array.isArray(raw.history)||!plain(raw.prefs))throw Error('备份格式错误')
  const db=basicData()
  function readBook(input,archive=false){
    const book=wordMap()
    if(!plain(input))throw Error('词本格式错误')
    for(const [k,z] of Object.entries(input)){
      if(!plain(z)||!acceptable(z.word)||id(z.word)!==k||!Array.isArray(z.dates)||(!archive&&!z.dates.length)||!meaningOk(z.meaning))throw Error('备份中有无效词条')
      if(!z.dates.every(validDate))throw Error('词条日期有误')
      const row=snapshot(z,tidy(z.source))
      row.dates=[...new Set(z.dates)]
      row.photos=Array.isArray(z.photos)?z.photos.filter(n=>Number.isSafeInteger(n)&&n>0):[]
      row.note=tidy(z.note)
      // Personal spellings, full definitions and intentionally empty examples
      // take precedence over updated dictionary entries on every upgrade.
      if(typeof z.example!=='string'||typeof z.translation!=='string'||!z.translation||z.example.split('___').length!==2){
        row.example='';row.translation=''
      }
      book[k]=row
    }
    return book
  }
  db.book=readBook(raw.book)
  db.archived=readBook(raw.archived||{},true)
  const known=k=>acceptable(k)&&id(k)===k&&!!(db.book[k]||dict.all.has(k)||db.archived[k])
  for(const [name,k] of Object.entries(raw.positions||{})){
    if(known(k)&&validPosition(name))db.positions[name]=k
  }
  for(const [k,n] of Object.entries(raw.stars||{})){
    if(known(k)&&Number.isSafeInteger(n)&&n>0){
      db.stars[k]=n
      pin(db,dict,k)
    }
  }
  for(const [k,s] of Object.entries(raw.stats)){
    if(!known(k))continue
    if(!plain(s)||![s.hits,s.misses,s.level].every(n=>Number.isSafeInteger(n)&&n>=0)||s.level>4)throw Error('复习进度有误')
    const item=db.stats[k]={hits:s.hits,misses:s.misses,level:s.level,due:calendarDay(s.due)?s.due:'',last:calendarDay(s.last)?s.last:'',lastOK:!!s.lastOK,mastered:!!s.mastered}
    if(item.mastered){
      item.stage=Number.isInteger(s.stage)&&s.stage>=0&&s.stage<intervals.length?s.stage:0
      if(!item.due)item.due=shift(item.last||today(),intervals[item.stage])
      master(db,dict,k,true)
    }
  }
  for(const h of raw.history){
    if(!plain(h)||!known(h.k)||!calendarDay(h.day)||typeof h.chosen!=='string'||typeof h.answer!=='string'||!Number.isFinite(h.at)||!questionMode(h.mode))continue
    const {k,mode,chosen,answer,correct,day,at,ms}=h
    const attempt={k,mode,chosen,answer,correct:!!correct,day,at}
    if(timed(ms))attempt.ms=ms
    db.history.push(attempt)
  }
  const p=raw.prefs
  db.prefs={
    days:Array.isArray(p.days)?p.days.filter(validDate):[],source:['notes','cet','stars','mastered'].includes(p.source)?p.source:'notes',
    goal:Math.max(1,Math.min(500,Math.floor(Number(p.goal)||20))),random:!!p.random,smart:!!p.smart,
    minStar:Number.isSafeInteger(p.minStar)&&p.minStar>=1?p.minStar:1
  }
  for(const [date,ms] of Object.entries(raw.time||{}))if(calendarDay(date)&&timed(ms))db.time[date]=ms
  if(Array.isArray(raw.recent))db.recent=raw.recent.filter(s=>typeof s==='string'&&s.trim())
  if(plain(raw.reader)){
    db.reader=JSON.parse(JSON.stringify(raw.reader),(k,v)=>['__proto__','prototype','constructor'].includes(k)?undefined:v)
  }
  const v=raw.voice||{}
  db.voice={
    auto:v.auto!==false,accent:['UK','GB'].includes(v.accent)?v.accent:'US',speed:Number.isFinite(v.speed)?Math.max(.5,Math.min(1.5,v.speed)):1,
    repeat:Number.isInteger(v.repeat)?Math.max(1,Math.min(3,v.repeat)):1,sentence:!!v.sentence
  }
  db.session=readSession(raw.session,known,k=>get(db,dict,k))
  return db
}
module.exports={today,shift,showDate,validDate,clean,id,acceptable,meaningOk,fill,chunks,basicData,dictionary,normalize,parseText,scan,add,get,pool,schedule,makeQuestion,record,restore,shuffle,adjustStar,master,dueMastered,smartOrder}
