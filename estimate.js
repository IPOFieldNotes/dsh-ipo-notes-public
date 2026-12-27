// SPDX-License-Identifier: MIT
import {complete,describe,labels,shanghaiDay} from './facts.js'
import {engine,localForecast} from './liveModel.js'
import {pct} from './dynamic.js'
import {input,baseline,customHistory} from './state.js'
import {marketRows as readMarket} from './market.js'
const imported=new Set(history.map(r=>r.stock))
const marketRows=()=>readMarket().filter(r=>!imported.has(r.stock))
import {reference,brief} from './bands.js'
const {finance}=await import('./finance.js').catch(()=>({finance:()=> '财务资料不可用'}))
import {peers} from './peer.js'
import {current} from './calendar.js'

import {tool,history,quantile} from './opening.js'
import {fit,gain} from './model.js'
const cal=input('cal',[])
const full=history
let live
export function rolling(x){
 live??=engine(full)
 return live(x,marketRows())
}
const positive=v=>Number.isFinite(v)&&v>0
const fmt=v=>v.toFixed(2)
export function predict(a={},page=false){
 if(a.shares!=null&&(!Number.isSafeInteger(a.shares)||a.shares<1||a.shares>100000000))return '股数须为1至1亿的整数。'
 const code=String(a.stock||'').trim()
 const {map}=current()
 const sample=full.concat(marketRows().map(r=>({...map.get(r.stock),...r}))).filter(r=>{
  if(!customHistory&&baseline.history&&imported.has(r.stock))return true
  const source=map.get(r.stock)
  return !source||(!source.conflict&&(!source.issue||source.issue===r.issue)&&(!source.date||source.date===r.date))
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.stock.localeCompare(b.stock))
 const found=[...map.values()].filter(r=>code&&[r.stock,r.stock.slice(0,6),r.name,r.alias].includes(code.toUpperCase()))
 if(found.length>1)return '存在重名，请提供证券代码。'
 const known=found[0]||sample.find(r=>code&&[r.stock,r.stock.slice(0,6),r.name].includes(code.toUpperCase()))
 if(known?.conflict)return known.name+' 发行日历与快照冲突，暂停预测，请核公告。'
 if(known&&['date','board','industry','issue','cap','floatCap','raiseAmount','volume','totalShares','freeShares','pe','sectorPE','win'].some(k=>a[k]!=null&&known[k]!=null&&a[k]!==known[k]))return '输入与已有发行资料冲突，请核对代码及快照。'
 const x=complete({...a,...Object.fromEntries(Object.entries(known||{}).filter(([,v])=>v!=null))})
 if(x.conflict)return '发行数量、股本或金额存在冲突，请核对公告。'
 if(!positive(x.issue))return (x.name||code)+' 发行价待定或无效，请提供正数发行价以试算。'
 if(x.date&&(!/^\d{4}-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date))return '上市日无效。'
 if(x.regime&&x.regime!=='注册制')return '仅覆盖沪深注册制普通新股。'
 if(a.open!==undefined&&(a.gains!==undefined||!positive(a.open)))return '请单独输入正数开盘价或一组涨幅。'
 const gs=a.open===undefined?(a.gains??[]):[100*(a.open/x.issue-1)]
 if(!Array.isArray(gs)||gs.some(v=>!Number.isFinite(v)||v<=-100))return '涨幅须为大于 -100 的百分数。'
 const listed=x.date
 if(!listed&&x.stock){
  const actual=sample.find(r=>r.stock===x.stock)
  if(actual)x.date=actual.date
 }
 const asof=shanghaiDay()
 // date is a strict training cutoff only. Never write the proxy date to the calendar.
 x.date=x.date&&x.date<asof?x.date:asof
 if(new Set(sample.filter(r=>r.date<x.date&&r.stock.slice(0,6)!==x.stock?.slice(0,6)).map(r=>r.stock.slice(0,6))).size<10){
  const note='不足 10 只历史新股，无法估算开盘区间。当前历史样本共 '+sample.length+' 只。请稍后重试或刷新新股日历。'
  if(!gs.length)return note+' 提供发行价、假设卖价和股数可试算盈亏。'
  return gs.map(g=>{
   const cents=Math.round(x.issue*(100+g))
   return '假设卖价 '+fmt(cents/100)+' 元'+(x.shares?'，试算 '+x.shares+' 股，未扣费盈亏 '+fmt((cents-Math.round(x.issue*100))*x.shares/100)+' 元':'')
  }).join('\n')+'\n'+note
 }
 const ref=()=>reference(x,sample,gs)
 const summary=(band,stale)=>brief(x,sample,gs,band,page,stale)
 const basic=()=>a.details!==true?summary(undefined,Date.parse(x.date)-Date.parse(sample.filter(r=>r.date<x.date).at(-1)?.date)>14*86400000):[(x.name||code||'新股情景')+' '+(listed||'上市日待定')+' '+[x.board,x.industry].filter(Boolean).join(' ')+' 发行价 '+x.issue+'元（历史分位试算）',ref()].join('\n')
 if(!x.board||(!known&&![x.cap,x.floatCap,x.raiseAmount,x.pe,x.win,x.sectorPE].some(positive)))return basic()
 const past=sample.filter(r=>r.date<x.date&&r.board===x.board&&r.stock!==x.stock)
 const z=cal.filter(r=>r.date<x.date).slice(-150).map(r=>r.res)
 if(past.length<20)return basic()
 const calibrated=!customHistory&&baseline.history&&z.length>=50
 const info=calibrated?(x.date>='2025'?rolling(x):null):localForecast(sample,x)
 if(!calibrated&&!info)return basic()
 const pred=info?null:fit(x)?.()
 if(!info&&!Number.isFinite(pred))return basic()
 const band=info?.band??[pred+Math.min(0,quantile(z,.25)),pred,pred+Math.max(0,quantile(z,.75))].map(gain)
 if(!band.every(Number.isFinite))return basic()
 x.modelLabel=info?'双窗口多因素':'历史多因素'
 x.modelMissing=Object.keys(labels).filter(k=>!positive(x[k])).map(k=>labels[k])
 x.marketAsOf=info?.s.latest
 if(a.details!==true){
  const stale=info&&(Date.parse(x.date)-Date.parse(info.s.latest))>14*86400000
  return summary(band,stale)
 }
 const price=g=>fmt(x.issue*(1+g/100))
 const lines=[(known?x.name+' '+x.stock+(x.date<'2025'?' 历史回放':' 双窗口研究试算'):'注册制新股情景估算')+' '+(listed||'上市日待定')+' '+x.board+' '+(x.industry||'')+' 发行价 '+x.issue+'元',
 '估计开盘价 '+price(band[1])+'元，参考区间 '+price(band[0])+'～'+price(band[2])+'元',
 '涨幅估计 '+fmt(band[1])+'%，参考区间 '+fmt(band[0])+'%～'+fmt(band[2])+'%']
 lines.push(x.modelLabel+'，使用 '+x.date+' 之前的样本。'+describe(x))
 if(x.modelMissing.length)lines.push('未披露或未核实，按训练均值处理：'+x.modelMissing.join('、'))
 if(!x.industry)lines.push('行业未知，行业信号使用市场基准。')
 if(x.volumeDerived)lines.push('发行数量由募集总额和发行价反推。')
 for(const g of gs)lines.push(fmt(g)+'%（'+price(g)+'元）'+(Number(price(g))<Number(price(band[0]))?'低于预期':Number(price(g))>Number(price(band[2]))?'高于预期':'预期区间内'))
 if(x.supplemented?.length)lines.push('本地资料补录 '+x.supplemented.map(k=>labels[k]).join('、'))
 if(known)lines.push('净募集 '+(x.net??'缺失')+' 亿元，流通比例 '+(positive(x.floatCap)&&positive(x.cap)?fmt(100*x.floatCap/x.cap)+'%':'未核实')+'，资料快照 '+(x.asof||asof)+' '+[x.source,...(x.sources||[]),...Object.keys(x.documents||{})].filter(Boolean).join(' '))
 lines.push(finance(x))
 const {n,band:val,near,gains}=peers(x,sample)
 lines.push('发行PE '+(x.pe??'缺失')+'，行业PE '+(x.sectorPE??'缺失')+'，近两年同行正发行PE样本 '+n+' 只')
 if(val){
  lines.push('历史同行发行PE折算价（元） '+val.map(fmt).join(' / ')+'，仅作发行定价代理，非当期可比公司价值。')
  for(const g of gs){
   const v=x.issue*(1+g/100)
   lines.push(fmt(v)+'元 相对历史新股发行PE '+(v<val[0]?'偏低':v>val[2]?'偏高':'合理区间内'))
  }
 }else lines.push('缺少正发行PE或同期历史同行不足5只，不作估值分档。')
 if(gains)lines.push('相似股 '+near.length+' 只，开盘涨幅四分位 '+gains.map(fmt).join(' / ')+'%，破发 '+near.filter(y=>y.gain<0).length+' 只，前五 '+near.slice(0,5).map(y=>y.name+' '+fmt(y.gain)+'%').join('、'))
 else lines.push('近两年相似股不足10只，不给相似股区间。')
 const same=past.filter(r=>r.industry===x.industry)
 function show(label,rs){
  lines.push(label+' '+rs.length+'只'+(rs.length?'，开盘涨幅中位 '+fmt(quantile(rs.map(r=>r.gain),.5))+'%':'')+(rs.length<5?'（样本稀少）':''))
 }
 show('同板块同行业',same)
 for(const [k,n] of Object.entries({cap:'发行总市值',floatCap:'首发流通市值',raiseAmount:'募集金额'})){
  if(!positive(x[k]))continue
  const t=[0,5,10,20,50,100,200,Infinity],j=t.findIndex(v=>v>x[k])
  const pool=past.filter(r=>r[k]>=t[j-1]&&r[k]<t[j])
  const label=n+' '+fmt(x[k])+'亿（'+t[j-1]+'亿'+(isFinite(t[j])?'至不足'+t[j]+'亿':'以上')+'）'
  show('同板块 '+label,pool)
  show('其中同行业',pool.filter(r=>r.industry===x.industry))
 }
 lines.push('最近同行 '+(same.slice(-5).map(r=>r.name+' '+r.date+' '+fmt(r.gain)+'%').join('、')||'无'))
 if(info){
  const [fast,slow,broken]=info.mood
  const gap=(Date.parse(x.date)-Date.parse(info.s.latest))/86400000
  lines.splice(3,0,'同板块最近至多30只中位数基线 '+price(pct(info.pred.同板块))+' 元，滚动旧版 '+price(pct(info.pred.滚动旧版))+' 元。',
   '仅用更早上市样本，情绪截至 '+info.s.latest+'。近10只／30只对数中位折算涨幅 '+fmt(fast)+'% / '+fmt(slow)+'%，近30只破发率 '+fmt(broken)+'%。')
  lines.push('研究用途，不能作为实时预测。结果取决于可用样本，未经独立验证。')
  if(gap>14)lines.unshift('市场信号距估算截止日超过14个自然日，数据可能过期。')
  if(calibrated&&info.s.latest>full.at(-1).date)lines.push('新增日线仅更新情绪和板块中位数，完整特征训练库截至 '+full.at(-1).date+'。')
 }else lines.push('历史回放仅用上市前样本。区间反映开盘预期，不代表内在价值。')
 lines.push('独立历史分位对照（高低估按以下分位判断）',ref())
 return lines.join('\n')
}
export const name='ipo-opening-preview',inject=['tools','systemPrompt']
export function apply(ctx){
 ctx.effect(()=>ctx.systemPrompt.section({name:'ipo-open:guide',order:ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),text:'问新股预计开盘、合理涨幅或高低时调用 ipo_public_open_estimate。只给发行价也可试算，传 issue。询问某价格贵不贵时传 open，涨幅数组用 gains。可传用户明确提供的行业、板块和日期。缺少市值、财务或上市日无需追问。用户给出股数传 shares，追问价格或盈亏时沿用本会话最近明确的股票和股数，改价格传 open。无需发送链接，只有明确要求导出网页才传 exportHtml=true 并保留返回的链接。区分多因素估算与历史分档，保留未核实指标。仅用户明确要求分位或模型细节时传 details=true。不猜发行资料。'}))
 const {size,...fields}=tool.parameters.properties
 ctx.effect(()=>ctx.tools.register({...tool,description:'新股问价、能卖多少、卖出价参考、贵不贵及对标股均用此工具。传简称、代码或发行价。',parameters:{...tool.parameters,properties:{...fields,shares:{type:'integer',minimum:1,maximum:100000000,description:'用户明确给出的股数'},exportHtml:{type:'boolean',description:'仅主动要求导出离线网页时传 true'},totalShares:{type:'integer',minimum:1,description:'发行后总股本，股'},volume:{type:'integer',minimum:1,description:'发行数量，股'},freeShares:{type:'integer',minimum:1,description:'首发可流通股数，股'},details:{type:'boolean',description:'仅明确要求分位、五档或模型明细时开启'},regime:{type:'string',enum:['注册制']},pe:{type:'number',description:'发行市盈率'},sectorPE:{type:'number',description:'行业市盈率'},win:{type:'number',description:'网上中签率，0.03表示0.03%'}}},execute:async a=>({report:predict(a,a.exportHtml===true)})}))
}
export default {name,inject,apply}
