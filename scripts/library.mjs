import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {loadTimeline} from './timeline.mjs'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const [cmd,...args]=process.argv.slice(2)
const port=Number(process.env.YIREN_PORT||17826)
const url='http://127.0.0.1:'+port
const identity=createHash('sha256').update(process.cwd()).digest('hex')
const launch=cmd==='serve'&&process.env.YIREN_OPEN==='1'
function openPage(){
 if(!launch||process.env.YIREN_NO_BROWSER==='1')return
 execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},err=>{
  if(err)console.warn('请手动打开',url)
 })
}
let reuse=false
if(launch){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('YIREN_PORT 应为 1–65535 的整数')
 console.log('正在检查本地资料库…')
 try{
  const response=await fetch(url+'/health',{signal:AbortSignal.timeout(2500),redirect:'manual'})
  if(response.headers.get('X-Yiren-Library')!==identity){
   console.error('端口已被其他服务占用，请更换 YIREN_PORT 或关闭旧服务。')
   process.exit(1)
  }
  console.log('复用当前服务，刷新资料索引。')
  reuse=true
 }catch(err){
  if(err.cause?.code!=='ECONNREFUSED')throw err
 }
}
const db=new DatabaseSync(cmd==='test'?':memory:':'database/library.sqlite')
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
const grams=s=>Array.from(s.normalize('NFKC').toLowerCase()).map(c=>'u'+c.codePointAt(0).toString(16)).join(' ')
const docs=new Map(),warnings=[]
const portraits=JSON.parse(fs.readFileSync('assets/portraits/index.json','utf8'))
function read(file){
 let raw=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').replaceAll('\r','')
 if(!raw.startsWith('---\n')){warnings.push('无元数据 '+file);return}
 let end=raw.indexOf('\n---\n',4)
 if(end<0)throw Error(file)
 let d={tags:[],links:[],sources:[],used:[],body:raw.slice(end+5).trim(),file,mtime:fs.statSync(file).mtimeMs}
 for(let line of raw.slice(4,end).split('\n')){
 let m=line.match(/^(\w+):\s*(.+)$/)
 if(!m||['file','body','mtime','__proto__'].includes(m[1]))throw Error(file+line)
 d[m[1]]=JSON.parse(m[2])
 }
 assert(d.title&&d.type&&d.kind,file)
 assert(!docs.has(d.title),'重名 '+d.title)
 if(d.type==='人物档案'&&Object.hasOwn(portraits,d.title)){
   const id=encodeURIComponent(d.title)
   if(!/[\\/]/.test(d.title)&&fs.existsSync('assets/portraits/'+d.title+'.png'))
     d.portrait={src:'/portraits/'+id+'.png',source:portraits[d.title].url}
 }
 docs.set(d.title,d)
}
const roots=['knowledge','sources',...(process.env.YIREN_PRIVATE==='1'?['creation','方案','assets','templates']:[])]
for(let root of roots.filter(p=>fs.existsSync(p)))
 for(let p of fs.readdirSync(root,{recursive:true}))if(p.endsWith('.md')&&(process.env.YIREN_PRIVATE==='1'||!p.startsWith('08-')))read(root+'/'+p.replaceAll('\\','/'))
loadTimeline(docs)
const updated=Math.max(...[...docs.values()].map(d=>d.mtime))
console.log('内容最近更新（北京时间）',new Date(updated).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}))
db.exec('BEGIN;DROP TABLE IF EXISTS docs;DROP TABLE IF EXISTS idx;DROP TABLE IF EXISTS edges;DROP TABLE IF EXISTS tags;CREATE TABLE docs(title TEXT PRIMARY KEY,type TEXT,version TEXT,kind TEXT,data TEXT);CREATE VIRTUAL TABLE idx USING fts5(title UNINDEXED,words);CREATE TABLE edges(a TEXT,b TEXT,rel TEXT);CREATE INDEX target ON edges(b);CREATE TABLE tags(title TEXT,tag TEXT);')
let put=db.prepare('insert into docs values(?,?,?,?,?)'),index=db.prepare('insert into idx values(?,?)'),edge=db.prepare('insert into edges values(?,?,?)')
for(let d of docs.values()){
 let {title:t,type,version,kind}=d
 if(type==='来源'&&!/^https?:\/\/[^ /]+/.test(d.url))warnings.push('来源网址错误 '+t)
 if((d.file.startsWith('knowledge/')&&kind!=='团队原创'||type==='草稿'&&version)&&!d.sources.length)warnings.push('缺来源 '+t)
 if(type==='游戏攻略'&&['version','platform','published','checked','review'].some(k=>!d[k]))warnings.push('缺版本信息 '+t)
 put.run(t,type,version||'',kind,JSON.stringify(d))
 index.run(t,grams([t,type,kind,version,d.group,...d.tags,...d.links,d.body].join(' ')))
 for(let tag of d.tags)db.prepare('insert into tags values(?,?)').run(t,tag)
 for(let rel of ['links','sources','used'])for(let b of d[rel]){
 if(!docs.has(b)||rel==='sources'&&docs.get(b).type!=='来源')warnings.push('坏引用 '+t+' → '+b)
 edge.run(t,b,rel)
 }
}
db.exec('COMMIT')
function query(q='',date=day()){
 let terms=q.trim().split(/\s+/).filter(Boolean)
 let results=(terms.length?db.prepare('select data from docs join idx using(title) where idx match ? order by rank').all(terms.map(w=>'"'+grams(w)+'"').join(' AND ')):db.prepare('select data from docs').all()).map(x=>JSON.parse(x.data))
 return results.map(d=>({...d,stale:!!d.review&&d.review<=date,taken:!!db.prepare("select 1 from edges where b=? and rel='used'").get(d.title)})).sort((a,b)=>a.stale-b.stale)
}
console.log(docs.size+' 篇，检查提示 '+warnings.length, warnings)
let semantic
if(['serve','build','ask','vector','bench'].includes(cmd)){
 try{
 const engine=await import('./semantic.mjs')
 await engine.build(docs.values())
 semantic=engine
 }catch(err){console.warn('向量检索不可用，使用全文检索',err.message)}
}
// Hard constraints apply to lexical and semantic results alike.
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[·（）()、？?，,]/g,'')
const aliases=[[/宝儿姐|宝姐|宝儿/g,'冯宝宝'],[/王道长/g,'王也'],[/老天师/g,'张之维'],[/雷岚/g,'张楚岚绛宫雷'],[/手机|安卓端/g,'移动端'],[/电脑/g,'pc'],[/硬盘|容量/g,'空间'],[/防御反击/g,'防反'],[/连段/g,'连招'],[/大招/g,'绝技'],[/小白/g,'新手']]
let reranker
async function search(input,vectorOnly=false){
 const raw=input.trim()
 if(!raw)return query()
 if(vectorOnly&&semantic)return (await semantic.rank(raw,query())).slice(0,10)
 let q=aliases.reduce((s,[r,w])=>s.replace(r,w),normalize(raw))
 const official=/官方|官网/.test(q)
 const year=q.match(/(?:19|20)\d{2}/)?.[0]
 const videoOnly=/视频年表|视频时间线|视频纪年/.test(q)
 const timeline=videoOnly||/年表|时间线|时间轴|大事记/.test(q)||!!year
 if(timeline)q=q.replace(/视频纪年|视频年表|视频时间线|官网|时间线|时间轴|年表|大事记|年/g,'').trim()
 const safe=/无剧透|不要剧透|不剧透|避免剧透|排除剧透/.test(q)
 const stale=/待复核|过期|需要复核|需复查/.test(q)
 const without=[]
 q=q.replace(/(?:不含|不要|排除|去掉|不看|除了)([^ 之外]+)/g,(_,t)=>{without.push(t);return ' '})
 q=q.replace(/只看官方|仅官方|只要官方|官方资料|仅看官方|官方公告|官方|无剧透|不剧透|避免剧透|待复核|过期|需要复核|需复查/g,' ')
 const all=query()
 const has=(d,t)=>normalize([d.title,d.type,d.group,d.version,...d.tags,...d.links,d.body].join(' ')).includes(t)
 const names=[...new Set(all.flatMap(d=>d.group?[d.title]:d.form?[d.tags[0]]:[]))]
 const people=names.filter(t=>q.includes(t)&&(t.length>1||q.trim()===t||q.startsWith(t+'的')||q.startsWith(t+'技能')))
 const move=all.flatMap(d=>d.moves||[]).map(normalize).find(t=>t!=='反击'&&q.includes(t))
 const moves=!!move||/技能|招式|绝技|投技叫|常技|普通攻击叫|形态对比/.test(q)
 const biography=!moves&&/是谁|哪个角色|哪位|什么人|的人$|谁最|谁会|人物档案|适合新手的角色/.test(q)
 const type=timeline?'剧情时间线':official&&/攻略|教学|指南|视频/.test(q)?'来源':/共同剧情|共同经历|同框|一起出现|共同出现|时间线/.test(q)?'剧情时间线':/攻略|教学|怎么练|怎么玩/.test(q)?'游戏攻略':moves?'角色招式':biography?'人物档案':''
 const special=['绛宫雷','入世','心魔','双头蛇','火器'].find(t=>q.includes(t))
 const terms=q.trim().split(/\s+/).filter(Boolean)
 const strict=terms.length>1&&!official&&!safe&&!stale&&!without.length&&!moves&&!type
 const facets=timeline?[...new Set(all.flatMap(d=>(d.eventKey||d.videoId)?[...d.people,...d.topics]:[]))].filter(t=>q.includes(t)):[]
 let pool=all.filter(d=>(!videoOnly||d.videoId)&&(!year||d.years?.includes(year))&&(!timeline||facets.every(t=>d.videoId?normalize([d.title,...d.people,d.body].join(" ")).includes(t):has(d,t)))&&(!official||d.kind==='游戏官方')&&(!stale||d.stale)&&(!type||d.type===type)
 &&(!safe||['游戏攻略','版本与活动','角色招式','基础资料'].includes(d.type))
 &&!without.some(t=>has(d,t))&&people.every(t=>d.form?d.tags[0]===t:has(d,t))
 &&(!move||d.moves?.some(m=>normalize(m)===move))
 &&(!special||!moves||d.form?.includes(special))
 &&(!strict||terms.every(t=>has(d,t))))
 if(official&&type==='来源'){
 const topic=q.replace(/有哪些|哪里|怎么|查看|的|攻略|教学|指南|视频|切磋|新手必看|\s/g,'').replace('防反','反击')
 pool=pool.filter(d=>d.title.startsWith('官方')&&(!topic||normalize(d.title).includes(topic)))
 }
 if(!pool.length)return []
 if(timeline&&(facets.length||!q||q===year))return pool.sort((a,b)=>Number(!a.eventKey)-Number(!b.eventKey)||a.order-b.order)
 const lexical=new Set(query(raw).map(d=>d.title))
 const keys=[...new Set(all.flatMap(d=>[d.title,...d.tags,d.group,d.version]).concat(['体力','防御','险招','闪避','防反','脱出','取消','投技','反击','连招','开服','下载','空间','互通','安装','预下载','账号','pc','移动端','平招','怎么练']).filter(Boolean).map(normalize).filter(t=>t.length>1&&q.includes(t)))]
 const semanticHits=new Map()
 if(semantic&&!strict&&q.trim().length>=4&&!move){
 try{(await semantic.rank(q,pool)).slice(0,10).forEach((d,i)=>semanticHits.set(d.title,10-i))}
 catch(err){console.warn('语义检索回退',err.message)}
 }
 let scored=pool.map(d=>{
 const title=normalize(d.title),matched=keys.filter(t=>has(d,t))
 const direct=title===q.trim(),inTitle=title.length>=2&&q.includes(title)
 const why=direct?'标题精确匹配':move?'招式 · '+move:matched.length?'命中 · '+matched.slice(0,4).join(' / '):lexical.has(d.title)?'原文匹配':semanticHits.has(d.title)?'语义相似':'筛选匹配'
 let score=(direct?200:inTitle?33:0)+(lexical.has(d.title)?14:0)+(semanticHits.get(d.title)||0)
 for(const t of matched)score+=title.includes(t)?9:d.tags.includes(t)?5:2
 if(d.type==='来源'&&!official&&!/出处|来源/.test(q))score-=6
 if(d.form&&/普通形态|基础形态/.test(q)&&!d.form.includes('('))score+=40
 if(d.form&&people.length&&!moves)score-=5
 if(type==='剧情时间线'&&!timeline&&!d.eventKey&&!d.videoId&&people.length>1&&people.every(t=>d.links.includes(t)))score+=30
 if(d.type==='游戏攻略'&&/怎么|防反|脱出|险招/.test(q))score+=8
 if(d.type==='版本与活动'&&/开服|互通|下载|空间/.test(q))score+=6
 return {d:{...d,why},score,match:direct||inTitle||matched.length||lexical.has(d.title)}
 })
 const constrained=type||stale||safe||without.length||official&&!q.trim()
 if(!constrained||official&&q.trim()&&!type||safe&&keys.length)scored=scored.filter(x=>x.match||(!official&&!keys.length&&semanticHits.has(x.d.title)))
 const order=(a,b)=>a.d.stale-b.d.stale||b.score-a.score
 scored.sort(order)
 if(semanticHits.size&&scored.length>1&&!lexical.size&&process.env.YIREN_RERANK!=='0'&&fs.existsSync('models/bge-reranker-base/model_quantized.onnx')){
  try{
   reranker??=import('./rerank.mjs')
   await (await reranker).refine(q,scored)
  }catch(e){console.warn('精排不可用，保留原排序',e.message)}
 }
 return scored.sort(order).map(x=>x.d)
}
if(cmd==='bench'){
 let hits=0
 const cases=JSON.parse(fs.readFileSync('scripts/queries.json','utf8'))
 for(const [question,title] of cases){
 const a=await search(question)
 if(a.slice(0,3).some(d=>d.title===title))hits++
 else console.log('未进前三',question,a[0]?.title)
 }
 console.log('前三命中',hits,'/',cases.length,semantic?'BGE':'全文')
 if(semantic)assert.equal(hits,cases.length)
}
if(cmd==='test'){
 assert(query().filter(d=>d.moves).reduce((n,d)=>n+d.moves.length,0)>=136)
 assert((await search('只看官方预下载')).every(d=>d.kind==='游戏官方'))
 assert.equal((await search('只看官方资料，冯宝宝的防反怎么练')).length,0)
 assert((await search('冯宝宝官方教学'))[0]?.title==='官方切磋指南·冯宝宝')
 assert.equal((await search('王也和诸葛青的共同经历，不要剧透')).length,0)
 assert((await search('排除王也 诸葛青')).every(d=>!d.links.includes('王也')&&!d.body.includes('王也')))
 assert((await search('张楚岚技能')).length>=2)
 assert((await search('宝儿姐投技叫什么'))[0]?.form==='冯宝宝')
 assert.deepEqual(warnings,[])
 const clips=await search('视频年表')
 assert.equal(clips.length,33)
 assert(clips.every(d=>d.videoId&&d.timecode&&d.kind==='社区观点'))
 assert((await search('吕欢死因'))[0].body.includes('吕欢自杀身亡'))
 assert((await search('官网时间线')).every(d=>!d.videoId))
 assert((await search('1922年李慕玄')).some(d=>d.title.includes('拜王耀祖')))
 const events=query().filter(d=>d.eventKey)
 assert.equal(events.length,JSON.parse(fs.readFileSync('data/异人档案时间线原数据.json')).length)
 assert((await search('1929年')).some(d=>d.eventKey==='1927-1930:1'))
 assert((await search('2014年吕良')).some(d=>d.eventKey==='2013-2014:1'))
 assert.equal((await search('官方反击教学')).length,1)
 assert((await search('王也和诸葛青有哪些共同剧情')).some(d=>d.title==='北京篇'))
 assert(query('', '2026-12-17').filter(d=>d.stale&&d.type==='游戏攻略').length>=6)
 for(let [type,n] of Object.entries({人物档案:20,世界观:15,门派势力:10,游戏攻略:6,来源:14}))assert(query().filter(d=>d.type===type).length>=n)
 for(let q of ['冯宝宝 哪都通','王也 诸葛青 北京篇','冯宝宝 新手','炁'])assert(query(q).length,q)
 assert(query().filter(d=>d.used.length).every(d=>d.used.every(t=>query().some(x=>x.title===t&&x.taken))))
 assert(query('防反与投技','2026-12-17').find(d=>d.type==='游戏攻略').stale)
 for(let d of query().filter(x=>x.tags.includes('样稿'))){
 let end=0
 for(let l of d.body.split('\n').filter(l=>/^\|\d/.test(l))){let [,s,e]=l.match(/^\|(\d+)–(\d+)/);assert.equal(+s,end);assert.equal(l.split('|').length,9);end=+e}
 assert.equal(end,60);assert.equal(d.kind,'团队原创')
 }
 console.log('PASS')
}
if(cmd==='find')for(let d of query(args.join(' ')))console.log(d.stale?'复核':'',d.kind,d.file)
if(cmd==='ask'||cmd==='vector')for(let d of await search(args.join(' '),cmd==='vector'))console.log(d.stale?'复核':'',d.kind,d.file)
if(cmd==='check')await Promise.all(query().filter(d=>d.url).map(async d=>{
 try{let r=await fetch(d.url,{signal:AbortSignal.timeout(12000)});console.log(d.title,r.status);await r.body?.cancel()}catch(e){console.log(d.title,'未判定',e.cause?.code||e.message)}
}))
if(reuse){console.log(url);openPage()}
async function handleRequest(req,res){
 let u=new URL(req.url,'http://localhost')
 res.setHeader('Cache-Control','no-store')
 if(u.pathname==='/health'){
  res.setHeader('X-Yiren-Library',identity)
  return res.end('ready')
 }
 if(u.pathname==='/cli'){
  res.setHeader('Content-Type','text/plain;charset=utf-8')
  return res.end(fs.readFileSync('docs/CLI使用手册.md'))
 }
 if(u.pathname==='/tailwind.css'){
   res.setHeader('Content-Type','text/css;charset=utf-8')
   return res.end(fs.readFileSync('web/tailwind.css'))
 }
 if(u.pathname.startsWith('/portraits/')){
   const d=[...docs.values()].find(d=>d.portrait?.src===u.pathname)
   if(d){res.setHeader('Content-Type','image/png');res.setHeader('Cache-Control','private, max-age=3600');return res.end(fs.readFileSync('assets/portraits/'+d.title+'.png'))}
 }
 if(u.pathname==='/api'){
 res.setHeader('Content-Type','application/json;charset=utf-8')
 const q=(u.searchParams.get('q')||'').slice(0,128)
 try{
 const data=u.searchParams.has('ask')?await search(q):query(q)
 res.setHeader('X-Semantic',semantic?'ready':'off')
 return res.end(JSON.stringify(data))
 }catch(e){console.warn(e.message);res.setHeader('X-Semantic','off');return res.end(JSON.stringify([]))}
 }
 if(u.pathname==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(fs.readFileSync('web/index.html'))}
 res.writeHead(404);res.end()
}
const ipv4=()=>Object.values(networkInterfaces()).flat().filter(a=>a.family==='IPv4')
function allowed(peer,destination,interfaces){
 if(peer.startsWith('127.')||interfaces.some(a=>a.address===peer))return true
 const nic=interfaces.find(a=>a.address===destination&&!a.internal)
 if(!nic||nic.netmask==='0.0.0.0')return false
 const ip=destination.split('.'),client=peer.split('.')
 return nic.netmask.split('.').every((mask,i)=>(ip[i]&mask)===(client[i]&mask))
}
if(cmd==='serve'&&!reuse)createServer((req,res)=>{
 if(!allowed(req.socket.remoteAddress,req.socket.localAddress,ipv4())){
  res.writeHead(403);return res.end('LAN access only')
 }
 return handleRequest(req,res)
}).listen(port,'0.0.0.0',()=>{
 for(const {address,internal} of ipv4())if(!internal)console.log('本机 IP 地址 http://'+address+':'+port)
 console.log(url,'\n保持本窗口运行，按 Ctrl+C 停止服务。')
 openPage()
})
