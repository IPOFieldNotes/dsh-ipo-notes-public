// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=mkdtempSync(join(tmpdir(),'ipo-offline-'))
process.env.IPO_PUBLIC_DATA_DIR=dir
process.env.IPO_CALENDAR_SYNC='0'
delete process.env.IPO_PUBLIC_BASELINE
const RealDate=Date
const fixed=Date.parse('2026-12-27T13:00:00Z')
globalThis.Date=class extends RealDate {
 constructor(...args){super(...(args.length?args:[fixed]))}
 static now(){return fixed}
}
const original=globalThis.fetch
globalThis.fetch=async()=>{throw Error('offline')}
test.after(()=>{globalThis.Date=RealDate;globalThis.fetch=original;rmSync(dir,{recursive:true,force:true})})
const {baseline:b,save}=await import('./state.js')
const {predict}=await import('./estimate.js')
const {query}=await import('./index.js')
const {calendar}=await import('./calendar.js')
const ask=()=>predict({stock:'宇隆科技'})
test('新安装离线估算与完整版同期结果一致',()=>{
 assert.equal(new Set([...b.history,...b.recent,...b.market.rows].map(x=>x.stock)).size,1358)
 assert.equal(b.cal.length,1099)
 assert.match(ask(),/38\.34 元.*28\.41～56\.60 元/)
 assert.match(ask(),/双窗口多因素/)
 assert.match(ask(),/106 只创业板同行业/)
 assert.match(calendar({stock:'宇隆科技'}),/2026-12-22 申购/)
 assert.match(query({stock:'江波龙',shares:500}),/收益优先/)
})
test('旧版部分缓存和损坏缓存均不替代只读样本',()=>{
 const before=ask()
 const rows=b.recent.slice(-19).map(r=>({...r,open:r.issue*(1+r.gain/100)})).concat(b.market.rows)
 save('mood-cache.json',{rows,at:new Date().toISOString()})
 assert.equal(ask(),before)
 writeFileSync(join(dir,'cache','mood-cache.json'),'{')
 assert.equal(ask(),before)
})
