import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
export const dir=resolve(process.env.IPO_PUBLIC_DATA_DIR||join(homedir(),'.dsh','ipo-notes-public'))
export function input(file,fallback){
 try{return JSON.parse(readFileSync(join(dir,file+'.json'),'utf8'))}
 catch(e){if(e.code==='ENOENT')return fallback;throw Error(file+'.json 无法读取，请检查文件权限和 JSON 格式。')}
}
export function rows(file){
 const list=input(file,[])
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
