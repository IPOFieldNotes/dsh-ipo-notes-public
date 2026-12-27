// SPDX-License-Identifier: MIT
export function compare(c,a={}){
  const value=p=>a.pressure?p.stress:p.net
  const match=(specified,actual)=>!specified||specified.join(',')===actual.join(',')
  const rank=(x,y)=>value(y)-value(x)||x.dd-y.dd||x.orders.length-y.orders.length||x.rule.localeCompare(y.rule)
  const pool=c.plans.filter(p=>(!a.fixedOnly||!p.times.some(t=>t.startsWith('回撤')))&&
    (a.maxDrawdown==null||p.dd<=a.maxDrawdown)).sort(rank)
  // 整签基准沿用相同成本、固定点限制及回撤上限，不受拆单数量或特定时点限制。
  const single=pool.find(p=>p.qty.length===1)
  const rows=pool.filter(p=>(!a.batches||p.qty.length===a.batches)&&
    match(a.qty,p.qty)&&match(a.times,p.times)&&
    (!a.target||p.times[Math.min(1,p.times.length-1)]===a.target)&&
    (!a.first||p.times[0]===a.first)&&(!a.second||p.times[1]===a.second)&&(!a.third||p.times[2]===a.third))
  const winners=[1,2,3].map(k=>rows.find(p=>p.qty.length===k)).filter(Boolean)
  const best=rows[0]
  const cheaperRisk=best&&rows.find(p=>p.orders.length>1&&p.dd<best.dd)
  const delta=p=>({gain:value(p)-value(single),dd:+(p.dd-single.dd).toFixed(4)})
  return {rows,best,winners,single,cheaperRisk,delta,value}
}
export function engine(samples){
const yuan=n=>(n/100).toFixed(2)
const signed=n=>(n>0?'+':'')+yuan(n)
const median=values=>values.sort((a,b)=>a-b)[2]
const list=samples.map(c=>c.name+' '+c.code+' '+c.total+'股').join('、')
const warning='仅五股上市首日一签历史模拟。回撤为费前组合分钟收价采样，回撤上限仅供事后筛选。预定分组成交与回撤后下一分钟开价均为代理，事后最高仅限候选集，不能保证实际或未来收益。'
const points=n=>(n>0?'+':'')+n.toFixed(4)+' 个百分点'
const actual=p=>p.orders.map((o,i)=>(o.signal?o.signal+'确认→'+o.t+'行':o.state==='临停顺延'?p.times[i]+'顺延至'+o.t:p.times[i]==='11:30'?'11:30午收':o.t)+' '+o.n+'股').join('、')
function paired(c,a){
  const {winners,single,value,delta}=compare(c,a)
  if(!winners.length) return c.name+' 无匹配方案'
  return c.name+' '+c.total+'股，整签参照 '+single.times[0]+' '+yuan(value(single))+'元 / '+single.dd+'%\n'+winners.map(p=>
    '计划'+p.qty.length+'批 '+timing(p)+'；模拟 '+actual(p)+'，净 '+yuan(value(p))+' 元，回撤 '+p.dd+'%'+
    (p===single?'':'，较整签 '+signed(delta(p).gain)+' 元，回撤变化 '+points(delta(p).dd))).join('\n')
}
const byTime=(a,b)=>a.rule.localeCompare(b.rule)
const money=(p,pressure)=>pressure?p.stress:p.net
const timing=p=>p.times.map((t,i)=>t+' 卖'+p.qty[i]+'股').join(' → ')
function receipt(p,base,close,pressure) {
  const legs=p.orders.map((o,i)=>{
    const t=o.signal?o.signal+'确认→'+o.t+'行开价':o.state==='临停顺延'?'复牌顺延至'+o.t:
      o.t==='15:00'?'收盘竞价':o.t==='09:25'?'开盘竞价':p.times[i]==='11:30'?'午收代理':o.t+'分组'
    return t+' '+o.n+'股 × '+o.price+'元（费'+yuan(o.fee)+'）'
  })
  const gap=money(p,pressure)-money(base,pressure)
  return [timing(p)+'  ['+p.rule+']',
    legs.join('；')+(p.orders.length<p.times.length?'，未触发，余股合并收盘':p.times.some(t=>t.startsWith('回撤'))&&!p.orders.some(o=>o.signal)?'，未触发，收盘退出':''),
    '净收益 '+yuan(money(p,pressure))+' 元，较开盘 '+signed(gap)+' 元，较收盘 '+signed(money(p,pressure)-money(close,pressure))+' 元，费用 '+yuan(p.fee)+' 元，压力额外成本 '+yuan(pressure?p.net-p.stress:0)+' 元，组合最大回撤 '+p.dd+'%'].join('\n')
}

return function query(a={}) {
  if(!a.stock) return '可查 '+list+'。输入简称或代码查一签，输入「五股」比较相同规则。'
  const pressure=a.pressure===true
  const mode=pressure?'非竞价额外扣10基点':'基础费用，零滑点'
  const key=String(a.stock).trim().toUpperCase()
  if(key==='五股'||key==='逐股'){
    if(a.qty||a.shares) return '五股每签数量不同。请按单股查具体股数，或取消股数限制比较同比例规则。'
    if(key==='逐股') return ['逐股事后比较，基准为同成本和风险限制下的最佳整签。'+mode,...samples.map(c=>paired(c,a)),warning].join('\n')
    const sets=samples.map(c=>new Map(compare(c,a).rows.map(p=>[p.rule,p])))
    const rows=[]
    for(const rule of sets[0].keys()){
      const group=sets.map(s=>s.get(rule))
      if(group.some(p=>!p)) continue
      const gains=group.map((p,i)=>money(p,pressure)-money(samples[i].plans[0],pressure))
      rows.push({rule,group,gains,med:median([...gains]),dd:median(group.map(p=>p.dd))})
    }
    rows.sort((a,b)=>b.med-a.med||a.dd-b.dd||byTime(a,b))
    if(!rows.length)return '无五股共同匹配的规则，请放宽条件。'
    const picks=a.batches?rows.slice(0,3):[1,2,3].map(k=>rows.find(r=>r.group[0].qty.length===k)).filter(Boolean)
    const ref=rows.find(r=>r.group[0].qty.length===1)
    return ['五股共同可用 '+rows.length+' 项，按较各自开盘净增量中位数选每种批数最高项，指定批数时列前三。比例为百分数。'+mode,
      ...picks.map(r=>r.rule+'  中位 '+signed(r.med)+' 元，胜 '+r.gains.filter(n=>n>0).length+'/5，最差 '+signed(Math.min(...r.gains))+' 元，回撤中位 '+r.dd+'%'+
        (ref&&ref!==r?'，相对共同整签冠军逐股配对后净差中位 '+signed(median(r.gains.map((g,i)=>g-ref.gains[i])))+' 元，回撤差中位 '+points(median(r.group.map((p,i)=>p.dd-ref.group[i].dd))):'')+
        '\n'+r.gains.map((g,i)=>samples[i].name+' '+actual(r.group[i])+' 较开盘 '+signed(g)+'元').join('，')),
      '全部五股已参与探索，未做独立检验。'+warning].join('\n')
  }
  const c=samples.find(x=>[x.code,x.code.slice(0,6),x.name].includes(key))
  if(!c) return '未收录该股票，不推算。可查 '+list
  if(a.shares!=null&&a.shares!==c.total) return c.name+'仅支持一签 '+c.total+' 股，不按比例外推。'
  const {rows:plans,single,cheaperRisk,delta,value}=compare(c,a)
  if(!plans.length) return '无匹配方案。'+c.name+'一签 '+c.total+' 股。'+(c.code.startsWith('688')?'科创单笔至少200股，余股不足200一次清仓，原型仅测100股网格及250股切点。':'整百持仓按100股拆单，不能卖250股。')+'请检查时间、批次或回撤限制。'
  const base=c.plans[0]
  const best=plans[0]
  const lines=[c.name+' '+c.code+' '+c.date+'，发行价 '+c.issue+' 元，一签 '+c.total+' 股。'+mode,
    '开盘全卖净收益 '+yuan(money(base,pressure))+' 元，收盘全卖 '+yuan(money(c.plans[8],pressure))+' 元。',
    '匹配 '+plans.length+' 项，按扣费净收益降序，第一名并列 '+plans.filter(p=>money(p,pressure)===money(best,pressure)).length+' 项，同收益优先低回撤。']
  const choices=new Set([best])
  if(!a.batches&&!a.qty&&!a.times){
    for(const k of [1,2,3]){
      const candidate=plans.find(p=>p.qty.length===k)
      if(candidate) choices.add(candidate)
    }
  }else for(const p of plans.slice(1,3)) choices.add(p)
  lines.push('整签参照（同费用、固定点限制及回撤上限，放开指定时间） '+timing(single)+'，净收益 '+yuan(value(single))+' 元，回撤 '+single.dd+'%。')
  for(const p of choices){
    lines.push('计划'+p.qty.length+'批 · '+receipt(p,base,c.plans[8],pressure))
    if(p!==single) lines.push('较最佳整签净差 '+signed(delta(p).gain)+' 元，回撤变化 '+points(delta(p).dd))
  }
  if(cheaperRisk){
    const p=cheaperRisk
    lines.push('在匹配方案中，回撤低于净收益冠军的最高收益分批方案：'+timing(p)+'，模拟 '+actual(p)+
      '，净收益 '+yuan(value(p))+' 元，回撤 '+p.dd+'%，较冠军少赚 '+yuan(value(best)-value(p))+' 元，回撤降低 '+(best.dd-p.dd).toFixed(4)+' 个百分点。')
  }
  return [...lines,warning].join('\n')
}

}
