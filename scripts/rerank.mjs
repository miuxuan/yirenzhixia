import fs from 'node:fs'
import * as ort from 'onnxruntime-node'
import {Tokenizer} from '@huggingface/tokenizers'

const root='models/bge-reranker-base/'
const read=name=>JSON.parse(fs.readFileSync(root+name+'.json','utf8'))
const tokenizer=new Tokenizer(read('tokenizer'),read('tokenizer_config'))
const session=await ort.InferenceSession.create(root+'model_quantized.onnx',{intraOpNumThreads:3})
const tensor=ids=>new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length])

export async function refine(q,items){
 const top=items.slice(0,5)
 for(const item of top){
  const {title,body}=item.d
  const {ids}=tokenizer.encode(q.slice(0,96),{text_pair:title+' '+body.slice(0,260)})
  if(ids.length>320)ids.splice(319,ids.length-320)
  const {logits}=await session.run({input_ids:tensor(ids),attention_mask:tensor(ids.map(()=>1))})
  item.logit=logits.data[0]
  if(!Number.isFinite(item.logit))throw Error('无效精排分数')
 }
 top.sort((a,b)=>b.logit-a.logit).forEach((x,i)=>{
  x.score+=2*(top.length-i)
  x.d.why+=' · 精排'
 })
}
