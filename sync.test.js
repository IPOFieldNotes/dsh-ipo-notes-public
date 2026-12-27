// SPDX-License-Identifier: MIT
import test from 'node:test'
process.env.IPO_PUBLIC_BASELINE='0'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const dir=mkdtempSync(join(tmpdir(),'ipo-init-'))
process.env.IPO_PUBLIC_DATA_DIR=dir
const {sync}=await import('./sync.js')
const {load}=await import('./state.js')
const {calendar}=await import('./calendar.js')
const {predict}=await import('./estimate.js')
const {dailyReplay,extract,eligible}=await import('./market.js')
const {due}=await import('./schedule.js')
const original=globalThis.fetch
test.after(()=>{globalThis.fetch=original;rmSync(dir,{recursive:true,force:true})})
const rows=Array.from({length:42},(_,i)=>({
 SECUCODE:'301'+String(i).padStart(3,'0')+'.SZ',SECURITY_NAME:'虚拟样本'+i,
 APPLY_DATE:'2024-01-02',BALLOT_NUM_DATE:null,BALLOT_PAY_DATE:null,
 LISTING_DATE:'2024-01-12',ISSUE_PRICE:10,AFTER_ISSUE_PE:15,INDUSTRY_PE_RATIO:20,
 INDUSTRY_PE_NEW:null,INDUSTRY_NAME:'测试行业',ISSUE_NUM:100,TOTAL_RAISE_FUNDS:0.1,NETSUMFINA:null,ONLINE_ISSUE_LWR:0.02
}))
let calls=0,fail=false
globalThis.fetch=async raw=>{
 const url=new URL(raw)
 if(url.hostname==='datacenter-web.eastmoney.com')return Response.json({result:{count:rows.length,data:rows}})
 assert.equal(url.hostname,'q.stock.sohu.com')
 calls++
 if(fail&&calls>1)throw Error('断网')
 return Response.json(url.searchParams.get('code').split(',').map(code=>({
  code,status:0,hq:[['2024-01-12',11+Number(code.slice(-2))/10,13,0,0,9,20]]
 })))
}
test('首次同步分批落盘，网络中断仍可估算，恢复后补齐且去重',async()=>{
 fail=true
 const first=sync()
 assert.equal(first,sync())
 assert.match(await first,/未完全更新/)
 assert.equal(load('mood-cache.json').rows.length,20)
 assert.match(predict({issue:10}),/历史开盘价格分档/)
 assert.match(calendar({stock:'虚拟样本1'}),/2024-01-12 上市/)
 fail=false
 await sync()
 assert.equal(load('mood-cache.json').rows.length,42)
 assert.equal(load('watch.json').pending,false)
 const before=calls
 await sync()
 assert.equal(calls,before)
 assert.match(dailyReplay({stock:'301000',shares:500}),/开盘差额 1000.00 元/)
 assert.match(dailyReplay({stock:'301000',batches:2}),/分钟/)
 assert.match(predict({stock:'301000'}),/不足 10/)
 assert.match(predict({issue:20}),/42 只/)
})
test('发行源异常保留已核数据，手工导入冲突不覆盖', async()=>{
 const file=join(dir,'cache','watch.json'),before=readFileSync(file)
 const saved=globalThis.fetch
 try{
  globalThis.fetch=async()=>Response.json({result:{data:[]}})
  await assert.rejects(sync(),/空响应/)
  assert.deepEqual(readFileSync(file),before)
  writeFileSync(join(dir,'issues.json'),JSON.stringify([{stock:'301000.SZ',name:'虚拟样本0',issue:88}]))
  assert.match(predict({stock:'301000'}),/冲突/)
 }finally{globalThis.fetch=saved}
})
test('只用已收盘的注册制首日行情，拒绝错误价和代码',()=>{
 const r={date:'2024-01-12',stock:'301000.SZ',issue:10}
 assert.equal(eligible([r],new Date('2024-01-12T07:59:00Z')).length,0)
 assert.equal(eligible([r],new Date('2024-01-12T08:00:00Z')).length,1)
 assert.equal(extract(r,[{code:'cn_301000',status:0,hq:[[r.date,100,10,0,0,9,12]]}]),null)
 assert.equal(extract(r,[{code:'cn_301001',status:0,hq:[[r.date,10,10,0,0,9,12]]}]),null)
})
test('北京时间按时更新，已更新的时段不重复拉取',()=>{
 assert(due(new Date('2025-02-01T01:05:00Z'),'2025-02-01T01:04:00Z'))
 assert(!due(new Date('2025-02-01T01:07:00Z'),'2025-02-01T01:05:00Z'))
})
test('滚动校准仅用上市前记录，忽略同日和未来行情',async()=>{
 const {localForecast}=await import('./liveModel.js')
 const series=Array.from({length:140},(_,i)=>({stock:'DEMO'+i,date:new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10),issue:10,board:'创业板',industry:'示例',gain:i%12}))
 const x={stock:'TEST',date:'2025-01-01',board:'创业板',issue:15}
 const f=localForecast(series,x)
 assert(f.band.every(Number.isFinite))
 assert.deepEqual(localForecast([...series,{...x,stock:'OTHER',gain:888},{...x,date:'2026-01-01',gain:888}],x),f)
 assert.equal(localForecast(series.slice(0,120),x),null)
})
test('宿主生命周期启动同步，关闭开关时不注册定时器',async()=>{
 const {execFileSync}=await import('node:child_process')
 for(const flag of ['1','0']){
  execFileSync(process.execPath,['--input-type=module','-e',`
   import {apply} from './host.js'
   import assert from 'node:assert/strict'
   let requests=0,stop
   globalThis.fetch=async()=>{requests++;return Response.json({result:{data:[]}})}
   await apply({effect(fn){stop=fn()}})
   assert.equal(requests,Number(process.env.IPO_CALENDAR_SYNC))
   stop?.()
  `],{cwd:new URL('.',import.meta.url),env:{...process.env,HOME:dir,USERPROFILE:dir,IPO_CALENDAR_SYNC:flag,IPO_PUBLIC_DATA_DIR:join(dir,'lifecycle'+flag)}})
 }
})
