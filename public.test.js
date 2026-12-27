// SPDX-License-Identifier: MIT
import test from 'node:test'
process.env.IPO_PUBLIC_BASELINE='0'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
function run(t,args,files={}){
 const dir=mkdtempSync(join(tmpdir(),'ipo-public-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 for(const [name,rows] of Object.entries(files))writeFileSync(join(dir,name+'.json'),JSON.stringify(rows))
 return execFileSync(process.execPath,['index.js',JSON.stringify(args)],{encoding:'utf8',env:{...process.env,IPO_PUBLIC_DATA_DIR:dir}})
}
test('无数据试算',t=>assert.match(run(t,{issue:20,open:25,shares:500}),/2500\.00 元/))
test('假设亏损',t=>assert.match(run(t,{issue:20,gains:[-10],shares:100}),/-200\.00 元/))
test('空日历',t=>assert.match(run(t,{action:'calendar'}),/请导入 issues/))
test('日历导入',t=>assert.match(run(t,{action:'calendar',stock:'DEMO'},{issues:[{stock:'DEMO',name:'示例',apply:'2025-01-02'}]}),/2025-01-02 申购/))
test('无复盘数据',t=>assert.match(run(t,{}),/暂无完整开收盘/))
const history=Array.from({length:10},(_,i)=>({stock:'DEMO-'+i,name:'示例'+i,issue:10,open:10+i,date:'2024-01-01'}))
test('导入分档',t=>assert.match(run(t,{issue:20},{history}),/参考价约 29.00 元/))
test('排除同日样本',t=>assert.match(run(t,{issue:20,date:'2024-01-01'},{history}),/不足 10/))
test('重复代码',t=>assert.match(run(t,{issue:20},{history:[...history,history[0]]}),/不可用/))
