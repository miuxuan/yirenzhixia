import test from 'node:test'
import assert from 'node:assert/strict'
import {get,decode,timeline} from './index.mjs'
test('JSON and inert JSONP',()=>{
 assert.deepEqual(decode('[]'),[])
 assert.deepEqual(decode('getHomeData({"x":1});'),{x:1})
 assert.throws(()=>decode('cb({});evil()'))
})
test('reject invalid routes before fetch',async()=>{
 await assert.rejects(get('person','../1'),/ID/)
 await assert.rejects(get('signin'),/ROUTE/)
})
test('timeline conversion and duplicate guard',()=>{
 const row={sYear:'1927-1930',iSort:'1',sEventDesc:'x',sYrIds:[],sWordIds:[]}
 assert.deepEqual(timeline({list:[row]})[0].sYear,[1927,1930])
 assert.throws(()=>timeline({list:[row,row]}),/DUPLICATE/)
})
