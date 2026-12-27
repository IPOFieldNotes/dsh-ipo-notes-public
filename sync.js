// SPDX-License-Identifier: MIT
import {complete,positive,shanghaiDay} from './facts.js'
import {enrich} from './announcements.js'
import {updateMarket} from './market.js'
import {load,save,lock} from './state.js'
import {pathToFileURL} from 'node:url'
const columns='SECUCODE,SECURITY_NAME,APPLY_DATE,BALLOT_NUM_DATE,BALLOT_PAY_DATE,LISTING_DATE,ISSUE_PRICE,AFTER_ISSUE_PE,INDUSTRY_PE_RATIO,INDUSTRY_PE_NEW,INDUSTRY_NAME,ISSUE_NUM,TOTAL_RAISE_FUNDS,NETSUMFINA,ONLINE_ISSUE_LWR'
export function parse(rows){
 if(!rows?.length)throw Error('空响应')
 const date=v=>{
  if(v===null)return null
  const d=String(v).slice(0,10)
  if(!/^\d{4}-\d\d-\d\d$/.test(d)||new Date(d).toISOString().slice(0,10)!==d)throw Error('日期异常')
  return d
 }
 const out=[]
 for(const r of rows){
  if(!columns.split(',').every(k=>Object.hasOwn(r,k)))throw Error('字段发生变化')
  if(!/^(60[0135]|688|30[01]|00[0123])\d{3}\.(SH|SZ)$/.test(r.SECUCODE))continue
  if(!r.SECURITY_NAME||r.ISSUE_PRICE!=null&&!(Number.isFinite(r.ISSUE_PRICE)&&r.ISSUE_PRICE>0))throw Error('名称或价格异常')
  const pe=r.AFTER_ISSUE_PE,sectorPE=r.INDUSTRY_PE_RATIO||r.INDUSTRY_PE_NEW
  const extras={}
  for(const [k,v] of Object.entries({volume:positive(r.ISSUE_NUM)?Math.round(r.ISSUE_NUM*10000):null,raiseAmount:r.TOTAL_RAISE_FUNDS,net:r.NETSUMFINA,win:r.ONLINE_ISSUE_LWR}))if(positive(v))extras[k]=v
  out.push({...extras,pe:Number.isFinite(pe)&&pe>0?pe:null,sectorPE:Number.isFinite(sectorPE)&&sectorPE>0?sectorPE:null,industry:r.INDUSTRY_NAME||null,stock:r.SECUCODE,name:r.SECURITY_NAME,apply:date(r.APPLY_DATE),ballot:date(r.BALLOT_NUM_DATE),pay:date(r.BALLOT_PAY_DATE),date:date(r.LISTING_DATE),issue:r.ISSUE_PRICE,source:'https://data.eastmoney.com/xg/xg/detail/'+r.SECUCODE.slice(0,6)+'.html'})
 }
 if(!out.length)throw Error('没有可识别的沪深记录')
 return out
}
export function merge(old,rows,at){
 const map=new Map(old.rows.map(r=>[r.stock,r]))
 for(const row of rows)map.set(row.stock,row)
 return {at,rows:[...map.values()]}
}
let running
export function sync(signal){
 if(!running)running=refresh(signal).finally(()=>{running=undefined})
 return running
}
async function refresh(signal){
 const release=lock()
 try{
  const params=new URLSearchParams({reportName:'RPTA_APP_IPOAPPLY',columns,filter:'(IS_BEIJING=0)',sortColumns:'APPLY_DATE,SECURITY_CODE',sortTypes:'-1,1',pageSize:'400',pageNumber:'1'})
  const resp=await fetch('https://datacenter-web.eastmoney.com/api/data/v1/get?'+params,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)})
  if(!resp.ok)throw Error('HTTP '+resp.status)
  const result=(await resp.json()).result
  const rows=parse(result?.data)
  if((result.count>result.data.length||!result.count)&&result.data.length<400)throw Error('分页不完整')
  const old=load('watch.json',true)
  if(new Set(rows.map(r=>r.stock)).size!==rows.length)throw Error('发行列表存在重复代码')
  let initialFailure
  if(!old.rows.length){
   const initial=merge(old,rows.map(r=>complete({...r})),new Date().toISOString())
   save('watch.json',{...initial,warning:'正在补齐首日行情和公告。',pending:true})
   try{await updateMarket(initial.rows,signal)}catch(e){signal?.throwIfAborted();initialFailure=e}
  }
  let failures=await enrich(rows,old,signal)
  try{await capital(rows,signal)}catch{failures++}
  // A partial upstream refresh must not erase verified quantities for the same issue.
  const previous=new Map(old.rows.map(r=>[r.stock,r]))
  for(const row of rows){
   const prev=previous.get(row.stock)
   if(!prev||prev.conflict||prev.apply!==row.apply||prev.issue!==row.issue)continue
   for(const k of ['pe','sectorPE','win','net','volume','totalShares','freeShares','cap','floatCap','raiseAmount','industry']){
    if(row[k]==null&&prev[k]!=null){
     if(k==='volume'&&prev.volumeDerived)continue
     row[k]=prev[k]
    }
   }
  }
  signal?.throwIfAborted()
  const next=merge(old,rows.map(complete),new Date().toISOString())
  if(failures)next.warning=' 公告或规模数据未完全更新，保留已解析记录。'
  save('watch.json',{...next,pending:true})
  try{if(initialFailure)throw initialFailure;await updateMarket(next.rows,signal)}catch(e){
   save('watch.json',{...next,pending:true,warning:'首日行情未完全更新。'})
   return next.at+'（首日行情未完全更新，'+e.message+'）'
  }
  save('watch.json',{...next,pending:!!failures})
  return next.at+(next.warning||'')
 }finally{release()}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(await sync())}catch(e){console.error('更新失败，旧快照保留',e.cause?.code||e.message);process.exitCode=1}
}

// RPT_IPO_COMPARE reports yuan, not the 亿元 used by the IPO calendar.
export async function capital(rows,signal){
 const since=new Date(Date.parse(shanghaiDay())-45*86400000).toISOString().slice(0,10)
 const missing=rows.filter(r=>r.issue&&(!r.date||r.date>=since)&&(!r.cap||!r.floatCap))
 if(!missing.length)return
 const codes=missing.map(r=>'"'+r.stock.slice(0,6)+'"').join(',')
 const params=new URLSearchParams({reportName:'RPT_IPO_COMPARE',columns:'SECUCODE,INDUSTRY,INDUSTRY_PE_RATIO,TOTAL_MARKET_CAP,FREE_MARKET_CAP,PE_RATIO_AFTER',filter:'(SECURITY_CODE in ('+codes+'))',pageSize:'400',pageNumber:'1'})
 const timeout=AbortSignal.timeout(8000)
 const resp=await fetch('https://datacenter-web.eastmoney.com/api/data/v1/get?'+params,{signal:signal?AbortSignal.any([signal,timeout]):timeout})
 if(!resp.ok)throw Error('规模补录 HTTP '+resp.status)
 const records=(await resp.json()).result?.data
 if(!Array.isArray(records))return
 for(const r of missing){
  const matches=records.filter(v=>v.SECUCODE===r.stock)
  if(!matches.length)continue
  for(const [key,col] of [['cap','TOTAL_MARKET_CAP'],['floatCap','FREE_MARKET_CAP'],['pe','PE_RATIO_AFTER'],['sectorPE','INDUSTRY_PE_RATIO']]){
   const values=[...new Set(matches.map(v=>v[col]).filter(positive))]
   if(values.length!==1)continue
   const value=values[0]/(['cap','floatCap'].includes(key)?1e8:1)
   if(key==='cap'&&r.raiseAmount>value||key==='floatCap'&&value>r.cap)continue
   if(positive(r[key])){
    if(['cap','floatCap'].includes(key)&&Math.abs(r[key]-value)>.00001)r.conflict=true
    continue
   }
   r[key]=value
   r.supplemented??=[]
   r.supplemented.push(key)
  }
  r.industry ||= matches[0].INDUSTRY||null
 }
}
