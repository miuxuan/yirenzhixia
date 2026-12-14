import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const [cmd,...args]=process.argv.slice(2)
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
const vocab=[...new Set([...docs.values()].flatMap(d=>[d.title,...d.tags,d.group,d.version]).filter(x=>x&&x.length>1))].sort((a,b)=>b.length-a.length)
function ask(input,date=day()){
 let q=input.trim()
 const exact=query(q,date)
 if(exact.length||!q)return exact
 const unused=/没用过|未使用|没写过|还没用|未用|没拍过/.test(q)
 const stale=/待复核|过期|需要复核|需复查/.test(q)
 const type=unused||/名场面|的梗/.test(q)?'名场面与梗':/共同剧情|共同经历|同框|一起出现|共同出现/.test(q)?'剧情时间线':/选题|点子/.test(q)?'选题池':/脚本|稿件/.test(q)?'草稿':/攻略|教学|怎么练|怎么玩/.test(q)?'游戏攻略':/适合新手的角色|人物档案/.test(q)?'人物档案':''
 q=q.replace(/宝儿姐|宝儿|宝姐/g,'冯宝宝').replace(/老天师/g,'张之维').replace(/王道长/g,'王也').replace(/办公室|上班|工作群|打工/g,'职场').replace(/搞笑|幽默|好笑/g,'喜剧').replace(/小白|入门/g,'新手').replace(/防御反击/g,'防反')
 const terms=new Set()
 for(let word of vocab)if(q.includes(word)&&word!==type){terms.add(word);q=q.replaceAll(word,' ')}
 for(let w of ['防反','投技','闪避','垫步','体力','连招','防御','反击','雷法','炁'])if(q.includes(w))terms.add(w)
 if(!terms.size&&!type&&!stale)return []
 return query([...terms].join(' '),date).filter(d=>(!type||d.type===type)&&(!unused||!d.taken)&&(!stale||d.stale))
}
console.log(docs.size+' 篇，检查提示 '+warnings.length, warnings)
let semantic
if(['serve','build','ask','vector'].includes(cmd)){
 try{
 const engine=await import('./semantic.mjs')
 await engine.build(docs.values())
 semantic=engine
 }catch(err){console.warn('向量检索不可用，使用全文检索',err.message)}
}
async function search(input,vectorOnly=false){
 const q=input.trim(),base=ask(q)
 if(!semantic||!q||(!vectorOnly&&(q.length<4||/\s/.test(q)||query(q).length)))return base
 const directed=/没用过|没写过|还没用|未用|未使用|没拍过|复核|过期|复查|共同剧情|共同经历|同框|一起出现|共同出现|名场面|的梗|选题|点子|脚本|稿件|攻略|教学|人物档案/.test(q)
 const people=[...docs.values()].filter(d=>d.group&&q.includes(d.title))
 let pool=directed&&!vectorOnly?base:query()
 const biography=!directed&&!vectorOnly&&/是谁|哪个角色|哪位|什么人|的人[？?]?$|谁最|谁会/.test(q)
 if(biography)pool=pool.filter(d=>d.type==='人物档案')
 if(!vectorOnly)pool=pool.filter(d=>people.every(p=>d.title===p.title||d.links.includes(p.title)||d.body.includes(p.title)))
 if(!pool.length)return base
 const ranked=await semantic.rank(q,pool)
 if(vectorOnly||biography)return ranked.slice(0,10)
 const scores=new Map()
 for(const items of [ranked.slice(0,20),base.slice(0,20)])items.forEach((d,i)=>scores.set(d.title,(scores.get(d.title)||0)+1/(61+i)))
 const merged=[...new Map([...base,...ranked.slice(0,10)].map(d=>[d.title,d])).values()]
 return merged.sort((a,b)=>a.stale-b.stale||(scores.get(b.title)||0)-(scores.get(a.title)||0))
}
if(cmd==='test'){
 assert.deepEqual(warnings,[])
 assert(ask('王也和诸葛青有哪些共同剧情').some(d=>d.title==='北京篇'))
 assert(ask('哪些攻略需要复核','2026-12-17').length>=6)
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
if(cmd==='serve')createServer(async(req,res)=>{
 let u=new URL(req.url,'http://localhost')
 res.setHeader('Cache-Control','no-store')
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
 }catch(e){console.warn(e.message);res.setHeader('X-Semantic','off');return res.end(JSON.stringify(ask(q)))}
 }
 if(u.pathname==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(fs.readFileSync('web/index.html'))}
 res.writeHead(404);res.end()
}).listen(17826,'127.0.0.1',()=>console.log('http://127.0.0.1:17826'))
