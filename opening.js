// SPDX-License-Identifier: MIT
import {rows} from './state.js'
export const history=rows('history')
export function quantile(values,p){
 const v=values.slice().sort((a,b)=>a-b),i=p*(v.length-1),k=Math.floor(i)
 return v[k]+(i-k)*(v[Math.ceil(i)]-v[k])
}
const sizes={cap:'发行总市值',floatCap:'首发流通市值',raiseAmount:'募集金额'}
const bucket=v=>v<50?0:v<100?1:v<200?2:3
export function estimate(x,size='cap',data=history){
 if(!Object.hasOwn(sizes,size)||!Number.isFinite(x[size])||x[size]<=0||!x.industry?.trim()||!x.board||!Number.isFinite(x.issue)||x.issue<=0||!/^\d{4}-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date)throw Error('请提供有效的上市日期、板块、发行行业、发行价和所选规模指标（亿元）。')
 const past=data.filter(r=>r.date<x.date&&r.stock!==x.stock&&r.board===x.board)
 if(past.length<20)throw Error('同板块历史不足20只，暂不预测。')
 const industry=r=>r.industry===x.industry,scale=r=>bucket(r[size])===bucket(x[size])
 const score=r=>2*Number(!industry(r))+Number(!scale(r))+Math.abs(Math.log2(r[size]/x[size]))+(Date.parse(x.date)-Date.parse(r.date))/86400000/365.25
 const peers=past.map(r=>[r,score(r)]).sort((a,b)=>a[1]-b[1]||a[0].stock.localeCompare(b[0].stock)).slice(0,30).map(a=>a[0])
 const band=[.25,.5,.75].map(p=>quantile(peers.map(r=>r.gain),p))
 const baseline=quantile(past.slice(-30).map(r=>r.gain),.5)
 return {peers,band,baseline,exact:peers.filter(r=>industry(r)&&scale(r)).length}
}
export function report(a){
 try{
 const code=a.stock?.trim(),known=code&&history.find(r=>[r.stock,r.stock.slice(0,6),r.name].includes(code))
 const x=known||a,size=a.size||'cap'
 const {peers,band,exact}=estimate(x,size)
 const fmt=v=>v.toFixed(2),price=g=>x.issue*(1+g/100)
 const lines=[(known?known.name+' 历史回放':'注册制新股情景估算')+'｜'+x.date+'｜'+x.board+'｜'+x.industry,
 '发行价 '+x.issue+' 元，'+sizes[size]+' '+x[size]+' 亿元。选取同板块较早上市的 '+peers.length+' 只，其中同行业同规模档 '+exact+' 只。'+(exact<5?'严格可比样本稀少。':''),
 '参考开盘价 P25 / 中位 / P75（元） '+band.map(v=>fmt(price(v))).join(' / '),
 '参考涨幅 '+band.map(v=>fmt(v)+'%').join(' / ')]
 if(a.open!==undefined&&a.gains!==undefined)throw Error('开盘价和假设涨幅请分开输入。')
 const gains=a.open===undefined?(a.gains??[]):[100*(a.open/x.issue-1)]
 if(!Array.isArray(gains)||gains.some(v=>!Number.isFinite(v)||v<=-100))throw Error('开盘价须为正，涨幅须大于 -100%。')
 for(const v of gains)lines.push(fmt(v)+'%（'+fmt(price(v))+' 元）相对同类'+(v<band[0]?'偏低':v>band[2]?'偏高':'处于常见区间'))
 lines.push('相近样本（前五） '+peers.slice(0,5).map(r=>r.name+' '+r.date+' '+r.industry+' '+r[size]+'亿 '+fmt(r.gain)+'%').join('；'),
 '用户导入数据，仅作历史探索。分位数不代表内在价值或预测置信度。')
 return lines.join('\n')
 }catch(e){return e.message}
}
export const tool={name:'ipo_public_open_estimate',label:'新股开盘区间与情景判断',description:'沪深注册制新股历史参考。历史股可传代码。库外须提供发行参数，不得猜测。',parameters:{type:'object',additionalProperties:false,properties:{
 stock:{type:'string'},date:{type:'string',description:'上市日 YYYY-MM-DD'},board:{type:'string',enum:['沪主板','深主板','科创板','创业板']},industry:{type:'string',description:'发行行业'},issue:{type:'number',description:'发行价元'},size:{type:'string',enum:Object.keys(sizes)},...Object.fromEntries(Object.entries(sizes).map(([k,d])=>[k,{type:'number',description:d+'（亿元）'}])),open:{type:'number',description:'实际或假设开盘价元'},gains:{type:'array',items:{type:'number'},description:'假设涨幅，50表示上涨50%'}}},output:{schema:{type:'object',properties:{report:{type:'string'}},required:['report'],additionalProperties:false},render:(_,v)=>[{type:'text',text:v.report}]},execute:async args=>({report:report(args)})}