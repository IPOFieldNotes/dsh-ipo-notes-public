// SPDX-License-Identifier: MIT
import {sync} from './sync.js'
import {marketRows} from './market.js'
import {complete,disagreement} from './facts.js'
import {rows,load,baseline} from './state.js'
const stamp=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
export function calendar({start=stamp(),days=7,stock}={}){
 if(!valid(start)||!Number.isInteger(days)||days<1||days>31)return '日期或天数无效（1至31天）。'
 const end=new Date(Date.parse(start)+86400000*days).toISOString().slice(0,10)
 const {map,status}=current()
 return format(map,status,start,end,stock)
}
export function current(){
 const map=new Map()
 const w=load('watch.json')
 let status=w.at?'发行日历更新于 '+w.at+'，共 '+w.rows.length+' 条。'+
   (Date.now()-Date.parse(w.at)>86400000?'缓存超过 24 小时。':''):'暂无联网快照。'
 status+=(baseline.history?' 内置模型样本 '+(baseline.history.length+baseline.recent.length)+' 只。':'')+(w.warning||'')+' 首日行情缓存 '+marketRows().length+' 只。'
 for(const x of [...(baseline.issues||[]),...(baseline.updates||[])])map.set(x.stock,complete(x))
 for(const x of w.rows){
  const old=map.get(x.stock)
  const conflict=old&&(disagreement(old,x).length||['date','apply','ballot','pay'].some(k=>old[k]&&x[k]&&old[k]!==x[k]))
  const present=Object.fromEntries(Object.entries(x).filter(([,v])=>v!=null))
  map.set(x.stock,complete({...old,...present,...(conflict?{conflict:true}:{})}))
 }
 try{const manual=rows('issues');if(manual!==baseline.issues)for(const x of manual){
  const cached=map.get(x.stock)
  const conflict=cached&&(disagreement(cached,x).length||['date','apply','ballot','pay'].some(k=>cached[k]&&x[k]&&cached[k]!==x[k]))
  map.set(x.stock,complete({...cached,...x,...(conflict?{conflict:true}:{})}))
 }}
 catch(e){status+=e.message}
 if(!map.size)status+='请刷新新股日历。离线使用请导入 issues.json。'
 return {map,status}
}
function format(map,status,start,end,stock){
 const rows=[]
 for(const x of map.values()){
  if(stock&&![x.stock,x.stock.slice(0,6),x.name,x.alias].includes(stock))continue
  if(x.conflict){if(stock)rows.push(x.stock+' 资料冲突，暂停显示日期');continue}
  for(const [k,n] of Object.entries({apply:'申购',ballot:'中签公告',pay:'缴款',date:'上市'})){
   const d=x[k]
   if(d&&(stock||d>=start&&d<end))rows.push(d+' '+n+' '+x.stock+' '+x.name+' 发行价 '+(x.issue??'待定')+' '+(x.source||''))
  }
  if(!x.date&&(stock||x.apply&&x.apply>=start&&x.apply<end))rows.push('上市日待定 '+x.stock+' '+x.name)
 }
 return [status,...(rows.length?rows.sort():['本地未查到，不能确认无安排。'])].join('\n')
}
export const calendarTool={name:'ipo_public_calendar',label:'打新笔记 · 发行日历',description:'查询申购、中签公告、缴款和上市日。按股票查询返回全部已知日期，默认从北京时间今天起7天。',parameters:{type:'object',additionalProperties:false,properties:{refresh:{type:'boolean',description:'立即联网更新发行日历和首日行情'},start:{type:'string',description:'YYYY-MM-DD'},days:{type:'integer',minimum:1,maximum:31},stock:{type:'string'}}},output:{schema:{type:'object',properties:{report:{type:'string'}},required:['report'],additionalProperties:false},render:(_,v)=>[{type:'text',text:v.report}]},execute:async a=>{
 let note=''
 if(a?.refresh){
  if(process.env.IPO_CALENDAR_SYNC==='0')note='已关闭联网更新。'
  else try{await sync()}catch(e){note='刷新失败，保留本地数据。'+(e.cause?.code||e.message)+'。'}
 }
 return {report:note+calendar(a)}
}}
