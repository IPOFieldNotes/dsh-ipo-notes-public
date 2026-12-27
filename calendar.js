import {complete} from './facts.js'
import {rows} from './state.js'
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
 let status='仅查询本地导入的发行日历，未联网。'
 try{for(const x of rows('issues'))map.set(x.stock,complete(x))}
 catch(e){status+=e.message}
 if(!map.size)status+='请导入 issues.json。'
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
 return ['v0.4.5 ｜ '+status,...(rows.length?rows.sort():['本地未查到，不能确认无安排。'])].join('\n')
}
export const calendarTool={name:'ipo_public_calendar',label:'打新笔记 · 发行日历',description:'查询申购、中签公告、缴款和上市日。按股票查询返回全部已知日期，默认从北京时间今天起7天。',parameters:{type:'object',additionalProperties:false,properties:{refresh:{type:'boolean',description:'重新读取本地文件'},start:{type:'string',description:'YYYY-MM-DD'},days:{type:'integer',minimum:1,maximum:31},stock:{type:'string'}}},output:{schema:{type:'object',properties:{report:{type:'string'}},required:['report'],additionalProperties:false},render:(_,v)=>[{type:'text',text:v.report}]},execute:async a=>{
 return {report:calendar(a)}
}}
