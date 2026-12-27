// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
export const dir=resolve(process.env.IPO_PUBLIC_DATA_DIR||join(homedir(),'.dsh','ipo-notes-public'))
// Read-only package snapshot. Keep imports and runtime state outside the installation.
export const baseline=process.env.IPO_PUBLIC_BASELINE==='0'?{}:
 JSON.parse(readFileSync(new URL('./baseline.json',import.meta.url),'utf8'))
export const customHistory=existsSync(join(dir,'history.json'))
export function input(file,fallback){
 try{return JSON.parse(readFileSync(join(dir,file+'.json'),'utf8'))}
 catch(e){if(e.code==='ENOENT')return baseline[file]??fallback;throw Error(file+'.json 无法读取，请检查文件权限和 JSON 格式。')}
}
export function rows(file){
 const list=input(file,[])
 if(file==='history'&&list===baseline.history)return list.concat(baseline.recent)
 if(list===baseline.issues)return list
 if(!Array.isArray(list))throw Error(file+'.json 需要 JSON 数组。')
 const seen=new Set()
 for(const x of list){
  if(!x||typeof x.stock!=='string'||!x.stock.trim()||typeof x.name!=='string'||!x.name.trim()||seen.has(x.stock))throw Error(file+'.json 缺少代码、名称或代码重复。')
  seen.add(x.stock)
  for(const k of ['date','apply','pay','ballot'])if(x[k]!=null&&(!/^\d{4}-\d\d-\d\d$/.test(x[k])||!Number.isFinite(Date.parse(x[k]))||new Date(x[k]).toISOString().slice(0,10)!==x[k]))throw Error(file+'.json 日期无效。')
  if(x.issue!=null&&(!Number.isFinite(x.issue)||x.issue<=0))throw Error('发行价无效。')
  if(file==='history'){
   if(!x.date||!x.issue||!Number.isFinite(x.open)||x.open<=0)throw Error('历史数据需要上市日、发行价和开盘价。')
   x.gain=100*(x.open/x.issue-1)
  }
 }
 return list.sort((a,b)=>String(a.date).localeCompare(String(b.date)))
}

// Downloaded snapshots stay outside the plugin and never overwrite user imports.
import {mkdirSync,writeFileSync,renameSync,unlinkSync,existsSync,statSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const cache=join(dir,'cache')
function withSeed(name,data){
 const seed=name==='watch.json'?baseline.watch:baseline.market
 if(!seed)return data
 const map=new Map(seed.rows.map(r=>[r.stock,r]))
 const fresh=Date.parse(data.at)>=Date.parse(seed.at)
 for(const r of data.rows)if(fresh||!map.has(r.stock)||r.close&&!map.get(r.stock).close&&r.date===map.get(r.stock).date&&r.issue===map.get(r.stock).issue)map.set(r.stock,r)
 return {...data,at:fresh?data.at:seed.at,rows:[...map.values()].sort((a,b)=>String(a.date).localeCompare(String(b.date))||a.stock.localeCompare(b.stock))}
}
export function load(name,strict=false){
 try{
  const data=JSON.parse(readFileSync(join(cache,name),'utf8'))
  if(!Array.isArray(data.rows)||!Number.isFinite(Date.parse(data.at))||data.rows.some(r=>!r?.stock))throw Error('同步缓存格式异常')
  return withSeed(name,data)
 }catch(e){
  if(e.code!=='ENOENT'&&strict)throw e
  return withSeed(name,{rows:[],at:null,warning:e.code==='ENOENT'?'':'缓存读取失败。'})
 }
}
export function save(name,value){
 mkdirSync(cache,{recursive:true,mode:0o700})
 const target=join(cache,name),tmp=target+'.'+randomUUID()+'.tmp'
 try{
  writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600})
  renameSync(tmp,target)
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}
export function lock(){
 mkdirSync(cache,{recursive:true,mode:0o700})
 const file=join(cache,'.sync-lock')
 const token=JSON.stringify({pid:process.pid,id:randomUUID()})
 try{writeFileSync(file,token,{flag:'wx',mode:0o600})}
 catch(e){
  if(e.code!=='EEXIST')throw e
  throw Error(Date.now()-statSync(file).mtimeMs>300000?'同步锁超时，请确认无同步进程后移除 '+file:'已有同步任务运行中')
 }
 return ()=>{if(readFileSync(file,'utf8')===token)unlinkSync(file)}
}
