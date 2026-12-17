import {get,timeline} from './index.mjs'
for(const [name,id] of [['history'],['people'],['person',9010],['words'],['word',21],['artifacts'],['jade'],['home'],['character',9098],['versions']]){
 try{const data=await get(name,id);console.log(name,'OK');if(name==='history')timeline(data)}
 catch(e){console.error(name,e.cause?.code??e.message.slice(0,45));process.exitCode=1}
}
