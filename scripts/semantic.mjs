import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {Tokenizer} from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-node'
const hash=x=>createHash('sha256').update(x).digest('hex')
const read=f=>fs.readFileSync('onnx/'+f)
const tokenizer=new Tokenizer(JSON.parse(read('tokenizer.json')),JSON.parse(read('tokenizer_config.json')))
const model=read('model_quantized.onnx')
const fingerprint=hash(Buffer.concat([model,read('tokenizer.json'),read('tokenizer_config.json')]))
const session=await ort.InferenceSession.create(model,{intraOpNumThreads:3})
async function encode(text){
 const {ids}=tokenizer.encode(text)
 if(ids.length>512)ids.splice(511,ids.length-512)
 const tensor=a=>new ort.Tensor('int64',BigInt64Array.from(a,BigInt),[1,a.length])
 const result=await session.run({input_ids:tensor(ids),attention_mask:tensor(ids.map(()=>1)),token_type_ids:tensor(ids.map(()=>0))})
 const output=result.last_hidden_state
 if(output.dims.at(-1)!==512)throw Error('维度不匹配')
 const v=output.data.slice(0,512),norm=Math.hypot(...v)
 if(!Number.isFinite(norm)||!norm)throw Error('无有效向量')
 return v.map(x=>x/norm)
}
const db=new DatabaseSync('database/semantic.sqlite')
db.exec('PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS chunks(id TEXT PRIMARY KEY,title TEXT,content TEXT,embedding BLOB)')
const rows=db.prepare('select * from chunks')
const decode=row=>({...row,v:new Float32Array(Uint8Array.from(row.embedding).buffer)})
export async function build(docs){
 const cache=new Map(rows.all().map(r=>[r.id,r])),next=new Map()
 for(const d of docs){
 if(['来源','模板'].includes(d.type))continue
 const body=d.body.replace(/^# .*\n/,'').trim()
 const pieces=body.split(/\n(?=## )/)
 if(d.group)pieces.push(...body.split('## 表演建议').at(-1).split('##')[0].split('。').filter(x=>x.length>=6&&!x.includes('演出建议')))
 for(const part of pieces){
 for(let i=0;i<part.length;i+=340){
 const content=[d.title,d.type,d.tags.join(' '),part.slice(i,i+390)].join(' ')
 const id=hash(fingerprint+content)
 next.set(id,cache.get(id)||{id,title:d.title,content,embedding:Buffer.from((await encode(content)).buffer)})
 if(i+390>=part.length)break
 }
 }
 }
 const put=db.prepare('insert or replace into chunks values(?,?,?,?)')
 db.exec('begin immediate')
 try{
 for(const [id,r] of next)if(!cache.has(id))put.run(id,r.title,r.content,r.embedding)
 for(const id of cache.keys())if(!next.has(id))db.prepare('delete from chunks where id=?').run(id)
 db.exec('commit')
 }catch(e){db.exec('rollback');throw e}
 console.log('BGE 本地索引',next.size,'段，新增',Array.from(next.keys()).filter(k=>!cache.has(k)).length)
}
export async function rank(q,docs){
 const v=await encode('为这个句子生成表示以用于检索相关文章：'+q)
 const scores=new Map()
 const pairs=new Set(Array.from(q.slice(1),(_,i)=>q.slice(i,i+2)).filter(s=>/^[\p{Script=Han}]{2}$/u.test(s)))
 for(const row of rows.iterate()){
 const a=decode(row).v
 let score=0
 for(let i=0;i<512;i++)score+=a[i]*v[i]
 scores.set(row.title,Math.max(scores.get(row.title)||0,score))
 }
 for(const d of docs)if(scores.has(d.title)){
 const overlap=[...pairs].filter(p=>d.body.includes(p)).length
 scores.set(d.title,scores.get(d.title)+Math.min(4,overlap)*0.045)
 }
 return docs.filter(d=>scores.has(d.title)).sort((a,b)=>scores.get(b.title)-scores.get(a.title))
}
