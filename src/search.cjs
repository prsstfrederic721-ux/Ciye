const {id}=require('./study.cjs')
const t2s=require('../data/t2s.json')
const simplify=s=>s.replace(/[\u3400-\u9fff]/g,ch=>t2s[ch]||ch)
function glossIndex(meaning,q,raw=q,personal=false){
  const at=meaning.indexOf(q)
  if(at>=0)return at
  if(raw!==q&&meaning.includes(raw))return meaning.indexOf(raw)
  return personal?simplify(meaning).indexOf(q):-1
}
const irregular={went:'go',gone:'go',men:'man',women:'woman',feet:'foot',teeth:'tooth',mice:'mouse',children:'child',people:'person',ran:'run',swam:'swim',swum:'swim',wrote:'write',written:'write',gave:'give',given:'give',better:'good',best:'good',worse:'bad',worst:'bad',took:'take',taken:'take',led:'lead',saw:'see',seen:'see',was:'be',were:'be',is:'be',been:'be',did:'do',done:'do',had:'have',made:'make',ate:'eat',eaten:'eat',began:'begin',begun:'begin',bought:'buy',brought:'bring',knew:'know',known:'know',thought:'think',caught:'catch',taught:'teach',spoke:'speak',spoken:'speak',drove:'drive',driven:'drive',found:'find',left:'leave',lost:'lose',won:'win',kept:'keep'}
function stems(q){
  const set=new Set()
  if(Object.prototype.hasOwnProperty.call(irregular,q))set.add(irregular[q])
  if(/(?:ies|ied)$/.test(q))set.add(q.slice(0,-3)+'y')
  for(const suf of ['ing','ed','es','s','er','est']){
    if(!q.endsWith(suf)||q.length<suf.length+2)continue
    const stem=q.slice(0,-suf.length)
    set.add(stem)
    if(suf!=='s')set.add(stem+'e')
    if(/([b-df-hj-np-tv-z])\1$/.test(stem))set.add(stem.slice(0,-1))
  }
  return set
}
function near(q,k){
  if(Math.abs(q.length-k.length)>1)return false
  if(q.length<k.length)return near(k,q)
  let i=0
  while(i<k.length&&q[i]===k[i])i++
  if(k.length===q.length)return q.slice(i+1)===k.slice(i+1)||
    q[i]===k[i+1]&&q[i+1]===k[i]&&q.slice(i+2)===k.slice(i+2)
  return q.slice(i+1)===k.slice(i)
}
// Rank one row per headword. Supplementary dictionary hits never replace personal glosses.
function rank(query,dict,db,extra=[]){
  const raw=id(query),q=simplify(raw),english=/[a-z]/.test(q),roots=stems(q)
  const map=new Map(),fromLarge=new Set()
  for(const [w,,,base] of extra){if(base&&id(w)===q)roots.add(id(base));fromLarge.add(id(w))}
  const fuzzy=/^[a-z]{4,26}$/.test(q)
  function score(k,w){
    if(map.has(k)||!w?.meaning)return
    const pos=k.indexOf(q),cn=english?-1:glossIndex(w.meaning,q,raw,!!w.dates)
    let n=k===q?0:roots.has(k)?1:pos===0?2:cn>=0?3:pos>0?4:fromLarge.has(k)||fuzzy&&near(q,k)?5:6
    if(n>5)return
    map.set(k,{k,n,cn,local:!!(db.book[k]||db.stars[k]||db.stats[k]?.mastered),cet:w.cet})
  }
  for(const [k,w] of Object.entries(db.book))score(k,w)
  for(const [k,w] of Object.entries(db.archived))score(k,w)
  for(const [k,w] of dict.all)score(k,w)
  return [...map.values()].sort((a,b)=>a.n-b.n||b.local-a.local||!!b.cet-!!a.cet||a.cn-b.cn||a.k.length-b.k.length||a.k.localeCompare(b.k))
}
module.exports={rank,near,stems,simplify,glossIndex}
