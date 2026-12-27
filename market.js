// SPDX-License-Identifier: MIT
import {load,save as write,baseline,customHistory} from './state.js'
export function marketRows(){
 return load('mood-cache.json').rows.filter(r=>r.issue>0&&r.open>0&&Number.isFinite(r.gain)&&
   Math.abs(100*(r.open/r.issue-1)-r.gain)<1e-6)
}
export function eligible(rows,now){
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(now)
 return rows.filter(r=>/^((60[0135]|688)\d{3}\.SH|(00[0123]|30[01])\d{3}\.SZ)$/.test(r.stock)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&
  r.date>=(r.stock.startsWith('688')?'2019-07-22':r.stock.startsWith('30')?'2020-08-24':'2023-04-10')&&r.date+' 16:00'<=day&&r.issue>0)
}
export function extract(r,response){
 const code='cn_'+r.stock.slice(0,6)
 const data=response.filter(x=>x.code===code&&x.status===0)
 if(data.length!==1)return null
 if(!Array.isArray(data[0].hq))return null
 const days=data[0].hq.filter(d=>d[0]===r.date)
 if(days.length!==1)return null
 const d=days[0],open=+d[1]
 if(!(Number.isFinite(+d[6])&&Number.isFinite(open)&&open>0&&open>=+d[5]&&open<=+d[6]))return null
 return {...(+d[2]>0&&+d[2]>=+d[5]&&+d[2]<=+d[6]?{close:+d[2]}:{}),stock:r.stock,name:r.name,date:r.date,issue:r.issue,open,gain:100*(open/r.issue-1),industry:r.industry,board:r.stock.startsWith('688')?'科创板':r.stock.startsWith('30')?'创业板':r.stock.startsWith('6')?'沪主板':'深主板'}
}
export async function updateMarket(rows,signal){
 load('mood-cache.json',true)
 const pool=eligible(rows.filter(r=>!r.conflict),new Date()).sort((a,b)=>b.date.localeCompare(a.date))
 const byCode=new Map(rows.map(r=>[r.stock,r]))
 const accepted=marketRows().filter(p=>{
  const row=byCode.get(p.stock)
  return !row||(!row.conflict&&row.date===p.date&&row.issue===p.issue)
 })
 const known=new Set(accepted.filter(r=>r.close>0).map(r=>r.stock))
 // A partial cache from 0.5.0 must never replace or retrain the frozen history.
 const cutoff=customHistory?null:baseline.recent?.at(-1)?.date
 const pending=pool.filter(r=>!known.has(r.stock)&&(!cutoff||r.date>cutoff))
 const save=()=>write('mood-cache.json',{at:new Date().toISOString(),
  rows:accepted.sort((a,b)=>a.date.localeCompare(b.date)||a.stock.localeCompare(b.stock))})
 const timeout=AbortSignal.timeout(60000)
 const stop=signal?AbortSignal.any([signal,timeout]):timeout
 let missed=0
 // Newest listings first. Persist each batch so a query needn't wait for the full backfill.
 for(let i=0;i<pending.length;){
  stop.throwIfAborted()
  const batch=pending.slice(i,i+20).filter(r=>Date.parse(pending[i].date)-Date.parse(r.date)<=35*86400000)
  if(!batch.length)throw Error('上市日期异常')
  i+=batch.length
  const date=r=>r.date.replaceAll('-','')
  const url='https://q.stock.sohu.com/hisHq?code='+batch.map(x=>'cn_'+x.stock.slice(0,6)).join(',')+
    '&start='+date(batch.at(-1))+'&end='+date(batch[0])
  const resp=await fetch(url,{signal:AbortSignal.any([stop,AbortSignal.timeout(12000)])})
  if(!resp.ok)throw Error('行情 HTTP '+resp.status)
  const data=await resp.json()
  if(!Array.isArray(data))throw Error('行情格式异常')
  for(const x of batch){
   const hit=extract(x,data)
   const prior=accepted.find(r=>r.stock===x.stock)
   if(!hit||prior&&prior.open!==hit.open){missed++;continue}
   if(prior)Object.assign(prior,hit)
   else accepted.push({...hit,source:url})
  }
  stop.throwIfAborted()
  save()
 }
 if(!pending.length)save()
 if(missed)throw Error(missed+' 条首日行情未核实')
}

// Compare observed daily prices only. Intraday strategies need actual minute data.
export function dailyReplay(a={}){
 const key=String(a.stock||'').trim().toUpperCase()
 const list=new Map(load('watch.json').rows.map(r=>[r.stock,r]))
 const all=marketRows().filter(r=>{
  const v=list.get(r.stock)
  return r.close>0&&v&&!v.conflict&&v.date===r.date&&v.issue===r.issue
 }).reverse()
 if(!all.length)return '暂无完整开收盘日线，请刷新新股日历。'
 if(!key)return '可按首日开收盘复盘 '+all.length+' 只。最近上市：'+all.slice(0,8).map(r=>r.name+' '+r.stock).join('、')+'。请提供股票和股数。'
 const hits=all.filter(r=>[r.stock,r.stock.slice(0,6),r.name].includes(key))
 if(hits.length!==1)return '没有唯一匹配的已核实首日开收盘记录，请检查代码或刷新新股日历。'
 if(Object.keys(a).some(k=>!['action','stock','shares','mode'].includes(k)&&a[k]!=null&&a[k]!==false)||a.mode&&a.mode!=='三种对比')
  return '当前只有日线，分批和盘中策略需要另行导入分钟复盘数据。'
 const r=hits[0],n=a.shares??500
 if(!Number.isSafeInteger(n)||n<1||n>100000000)return '股数须为1至1亿的整数。'
 const fen=x=>Math.round(x*100)
 const profit=(price,base=r.issue)=>((fen(price)-fen(base))*n/100).toFixed(2)
 return [r.name+' '+r.stock+' 上市首日 '+r.date+'，发行价 '+r.issue+' 元，'+(a.shares==null?'默认':'')+n+' 股。',
  '按开盘价 '+r.open+' 元卖出，未扣费盈亏 '+profit(r.open)+' 元。',
  '按收盘价 '+r.close+' 元卖出，未扣费盈亏 '+profit(r.close)+' 元。',
  '收盘相对开盘差额 '+profit(r.close,r.open)+' 元。仅比较日线，不代表实际成交或最佳卖点。'].join('\n')
}
