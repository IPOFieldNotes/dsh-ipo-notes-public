// SPDX-License-Identifier: MIT
import {describe} from './facts.js'
import {saveView} from './view.js'
import {quantile} from './opening.js'
const fmt=n=>n.toFixed(2)
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
function select(x,rows){
 const cutoff=x.date&&x.date<today()?x.date:today()
 const past=[...new Map(rows.filter(r=>r.date<cutoff&&Number.isFinite(r.gain)&&r.gain>-100&&
  r.stock.slice(0,6)!==x.stock?.slice(0,6)).map(r=>[r.stock,r])).values()].sort((a,b)=>a.date.localeCompare(b.date))
 const same=r=>x.industry&&r.industry===x.industry
 const board=r=>x.board&&r.board===x.board
 const pools=[['同板块同行业',past.filter(r=>same(r)&&board(r))],['同行业',past.filter(same)],['同板块',past.filter(board)],['沪深注册制',past]]
 const [label,group]=pools.find(([,rs])=>rs.length>=10)||pools.at(-1)
 return {label,group,past}
}
export function reference(x,rows,gs){
 const {label,group,past}=select(x,rows)
 if(!group.length)return '历史样本不足，无法估算。'
 const gains=group.map(r=>r.gain)
 const price=g=>Number(fmt(x.issue*(1+g/100)))
 const [a,b,m,c,d]=[.1,.25,.5,.75,.9].map(p=>price(quantile(gains,p)))
 const level=v=>v<a?'明显低估':v<b?'相对低估':v<c?'合理':v<d?'相对高估':'明显高估'
 const out=[label+' '+group.length+'只，样本 '+group[0].date+' 至 '+group.at(-1).date+'。'+
 (x.industry&&!label.includes('行业')?'同行业不足10只，扩大范围。':'')+
 (group.length<10||label==='沪深注册制'?'可比性有限。':''),
 '预估开盘价（历史涨幅中位数） '+fmt(m)+'元，合理区间 '+fmt(b)+'～'+fmt(c)+'元。',
 '历史分位 P10 / P25 / P50 / P75 / P90（元） '+[a,b,m,c,d].map(fmt).join(' / '),
 '明显低估 < '+fmt(a)+'元；相对低估 ['+fmt(a)+', '+fmt(b)+')元；合理 ['+fmt(b)+', '+fmt(c)+')元；相对高估 ['+fmt(c)+', '+fmt(d)+')元；明显高估 ≥ '+fmt(d)+'元。']
 for(const g of gs)out.push(fmt(g)+'%（'+fmt(price(g))+'元）'+level(price(g)))
 const recent=past.slice(-30)
 out.push('全市场近10 / 30只开盘涨幅中位数 '+[10,30].map(n=>recent.length<n?'样本不足':fmt(quantile(recent.slice(-n).map(r=>r.gain),.5))+'%').join(' / ')+'，仅供对照。')
 out.push('高低估仅相对历史首日开盘涨幅，不代表内在价值或实时行情，仅供研究。')
 return out.join('\n')
}

// 展示最近的实际案例，不以涨幅筛选，也不拿三只股票单独定价。
export function brief(x,rows,gs,band,page=false,stale=false){
 const {label,group}=select(x,rows)
 if(!group.length)return '可供对照的历史新股不足，暂无法估算开盘价。'
 const price=g=>Number(fmt(x.issue*(1+g/100)))
 const gains=group.map(r=>r.gain)
 const [low,mid,upper]=(band??[.25,.5,.75].map(p=>quantile(gains,p))).map(price)
 const high=band||upper<=low?upper:Number(fmt(upper-.01))
 const out=[`**${x.name||x.stock||'新股'}首日开盘参考价约 ${fmt(mid)} 元**，参考区间 ${fmt(low)}～${fmt(high)} 元（发行价 ${fmt(x.issue)} 元）。`]
 const scope=label.replace('同板块',x.board||'同板块')
 const peers=label==='沪深注册制'?[]:group.filter(r=>r.name&&r.issue>0).slice(-3).reverse()
 const cuts=[.1,.25,.75,.9].map(p=>price(quantile(gains,p)))
 const levels=['明显低估','相对低估','合理','相对高估','明显高估']
 const ranges=levels.map((_,i)=>i===0?'低于 '+fmt(cuts[0]):i===4?fmt(cuts[3])+' 及以上':
  cuts[i]===cuts[i-1]?'无独立区间':fmt(cuts[i-1])+'～'+fmt(cuts[i]-.01))
 const name=x.name||x.stock||'新股'
 const stocks=[{name,stock:x.stock,issue:x.issue,open:mid,gain:band?.[1]??100*(mid/x.issue-1)},...peers.map(r=>({
  name:r.name,stock:r.stock,issue:r.issue,open:r.open??r.issue*(1+r.gain/100),gain:r.gain,date:r.date
 }))]
 const method=band?(x.modelLabel+'估算'+(x.marketAsOf?' · 行情截至 '+x.marketAsOf:'')+(x.modelMissing?.length?' · '+x.modelMissing.join('、')+'未核实，按训练均值处理':'')+(x.industry?'':' · 行业未知，按市场基准处理')):'历史涨幅对照，未使用多因素模型'
 if(x.shares){
  const v=gs.length?price(gs[0]):mid
  const money=(Math.round(v*100)-Math.round(x.issue*100))*x.shares/100
  out.push('试算 '+x.shares+' 股 × '+fmt(v)+' 元，未扣费盈亏 '+(money>0?'+':'')+fmt(money)+' 元。')
 }
 out.push(method)
 if(describe(x))out.push(describe(x))
 const note=(stale?'行情距估算截止日超过两周，估算可能偏差较大。':'')+(label==='沪深注册制'||group.length<10?'可比性有限。':'')+'高低估仅对照历史开盘涨幅，不能确定盘中最佳卖价。'
 for(const g of gs){
  const v=price(g)
  out.push(`若开盘 ${fmt(v)} 元，较发行价${g<0?'下跌':'上涨'} ${fmt(Math.abs(g))}%，${v<low?'低于参考区间':v>high?'高于参考区间':'在参考区间内'}，按历史涨幅属${levels[cuts.filter(c=>v>=c).length]}。`)
 }
 out.push('',`**历史开盘价格分档（元）** · ${group.length} 只${scope}新股`,'',...levels.map((l,i)=>'- '+l+'　'+ranges[i]))
 out.push('','**首日开盘对比**','','| 股票 | 上市日 | 发行价 | 首日开盘价 | 开盘涨跌幅 |','|---|---|---:|---:|---:|')
 for(const [i,r] of stocks.entries())out.push(`| ${i?r.name+'（'+r.stock.slice(0,6)+'）':'**'+name+'（预估）**'} | ${i?r.date:'—'} | ${fmt(r.issue)} 元 | ${fmt(r.open)} 元 | ${r.gain>0?'+':''}${fmt(r.gain)}% |`)
 out.push('',note)
 if(page)try{
  const file=saveView({method,facts:describe(x),name,stocks,scope,count:group.length,asof:group.at(-1).date,low,high,mid,cuts,levels,ranges,note,initial:gs.length?price(gs[0]):mid,model:!!band})
  out.unshift('[打开交互估值页](<'+file+'>)','')
 }catch(e){console.warn('交互页生成失败',e.message)}
 return out.join('\n')
}
