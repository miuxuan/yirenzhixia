import {appendFileSync,mkdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const base='https://yirenzhixia.qq.com/act/a20240903ucdata/'
const routes={
 history:'history-data/history_list', people:'strange-data/strange_list',
 person:'strange-data/#', words:'word-data/word_list', word:'word-data/#',
 artifacts:'artifact-data/artifact-map', jade:'jade-data/jade-map',
 home:'home-data/home_page', versions:'version-data/version/version-list',
 character:'character-data/#'
}
export function decode(raw){
 const s=raw.trim()
 const m=/^([a-zA-Z_$][\w$]*)\s*\(([\s\S]*)\)\s*;?$/.exec(s)
 return JSON.parse(m?m[2]:s)
}
export async function get(name,id){
 if(!Object.hasOwn(routes,name)) throw Error('ROUTE')
 const route=routes[name]
 if(route.includes('#')?!/^[0-9]{1,12}$/.test(String(id))||!['string','number'].includes(typeof id):id!==undefined) throw Error('ID')
 const path=route.replace('#',String(id))+'.json'
 const start=Date.now()
 const log={time:new Date().toISOString(),request:randomUUID(),method:'GET',path,ok:false}
 const dir=new URL('./logs/',import.meta.url)
 mkdirSync(dir,{recursive:true})
 try{
  const res=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(12000)})
  log.status=res.status
  if(!res.ok) throw Error('HTTP')
  const raw=await res.text()
  log.format=raw.trim().match(/^([a-zA-Z_$][\w$]*)\s*\(/)?.[1]??'JSON'
  const data=decode(raw)
  log.phase='schema'
  log.count=(data?.list??data)?.length??(name==='jade'||name==='artifacts'?Object.keys(data??{}).length:1)
  validate(name,data,id)
  if(name==='history'){
   try{timeline(data);log.timeline='OK'}
   catch(e){log.timeline=e.message}
  }
  log.ok=true
  return data
 }catch(e){
  log.error=e.cause?.code??(e.name==='Error'?e.message:e.name)
  throw e
 }finally{
  log.ms=Date.now()-start
  appendFileSync(new URL('calls.jsonl',dir),JSON.stringify(log)+'\n')
 }
}
function check(ok){
 if(!ok) throw Error('SCHEMA')
}
export function timeline({list}){
 check(Array.isArray(list)&&list.length)
 const seen=new Set()
 return list.map(r=>{
  check(/^\d{4}(-\d{4})?$/.test(r.sYear)&&/^\d+$/.test(r.iSort))
  const y=r.sYear.split('-').map(Number), sort=Number(r.iSort)
  const key=y.join('-')+':'+sort
  if(seen.has(key)) throw Error("DUPLICATE "+key)
  check(Number.isSafeInteger(sort)&&y.at(-1)>=y[0]&&y.at(-1)-y[0]<500)
  seen.add(key)
  check(Array.isArray(r.sYrIds)&&Array.isArray(r.sWordIds)&&typeof r.sEventDesc==='string'&&r.sEventDesc.trim())
  return {...r,sYear:y,iSort:sort}
 })
}
function validate(name,d,id){
 if(name==='history') return check(Array.isArray(d?.list)&&d.list.length&&d.list.every(r=>typeof r.sYear==='string'&&typeof r.iSort==='string'&&typeof r.sEventDesc==='string'))
 if(name==='versions'){
  check(Array.isArray(d))
  throw Error(d.length?'VERSION_SCHEMA_PENDING':'EMPTY')
 }
 check(d&&typeof d==='object'&&!Array.isArray(d))
 if(name==='people'||name==='words'){
  check(Array.isArray(d.list)&&d.list.length)
  const field=name==='people'?'sYrId':'iKeywordId'
  return check(d.list.every(x=>/^\d+$/.test(x?.[field])&&x[name==='people'?'sYrTitle':'sTitle']))
 }
 if(name==='jade'||name==='artifacts'){
  const key=name==='jade'?'jadeId':'artifactId'
  return check(Object.keys(d).length&&Object.entries(d).every(([k,v])=>String(v?.[key])===k&&v.name))
 }
 if(name==='home') return check(d.sTitle&&typeof d.sCoverImg==='string')
 if(name==='word') return check(String(d.iKeywordId)===String(id)&&d.sTitle)
 if(name==='person') return check(String(d.sYrId)===String(id)&&d.sYrTitle&&d.sYrData&&typeof d.sYrData==='object')
 check(name==='character'&&String(d.characterId)===String(id)&&Array.isArray(d.data?.skills)&&d.data.skills.length)
}
