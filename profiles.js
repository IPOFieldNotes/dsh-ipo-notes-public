// SPDX-License-Identifier: MIT
import {input} from './state.js'
const snapshot=input('m11',{profiles:{},stocks:[]})
const profiles=Object.keys(snapshot.profiles)
export const modes=['三种对比',...profiles,'五股复盘']
const money=fen=>(fen/100).toFixed(2)
const diff=fen=>(fen>0?'+':'')+money(fen)
const observations={'13:31':'13:30 观察→13:31 行开价','13:01':'11:30 观察→13:01 行开价',
  '09:25':'09:25 开盘竞价','15:00':'15:00 收盘竞价'}
const lookup=new Map()
for(const c of snapshot.stocks){
  const [num,exchange]=c.code.split('.')
  for(const id of [num,c.name,c.code,exchange+num]) lookup.set(id,c)

}
const list=snapshot.stocks.map(c=>c.name+' '+c.code+' '+c.shares+'股').join('、')
const legacyKeys=['qty','times','batches','first','second','third','target','fixedOnly','maxDrawdown']
function report(c,mode,pressure){
  const p=c.profiles[mode]
  const net=pressure?p.stressFen:p.netFen
  const fees=p.orders.reduce((v,o)=>v+o.feeFen,0)
  const lines=p.orders.map(o=>observations[o.time]+'，卖 '+o.shares+' 股 × '+money(o.priceFen)+' 元，余 '+o.remaining+' 股')
  return [mode+' · '+p.rule,...lines,
    '净收益 '+money(net)+' 元，较开盘 '+diff(net-c.profiles['回撤优先'].netFen)+' 元，最大回撤 '+p.drawdownPct+'%',
    '税费 '+money(fees)+' 元'+(pressure?'，压力另扣 '+money(p.netFen-net)+' 元':'')].join('\n')
}
export function withProfiles(legacy,legacyCodes){
  return function query(a={}){
    const key=String(a.stock??'').trim().toUpperCase()
    const c=lookup.get(key)
    const mode=a.mode??'三种对比'
    if(!modes.includes(mode))return '未知模式。可选 '+modes.join('、')
    if(!key)return '可查一签 '+list+'。输入股票和中签股数默认比较三种偏好，可指定 '+profiles.join('、')+'。原五股自定义条件请用五股复盘。'
    const custom=legacyKeys.some(k=>a[k]!=null && !(k==='fixedOnly'&&a[k]===false))
    const group=['五股','逐股'].includes(key)
    if(mode==='五股复盘'||(a.mode==null&&(custom||group))){
      if(c&&!legacyCodes.has(c.code))return c.name+' 仅支持十一股三种偏好，暂不支持五股自定义批次、时间或回撤限制。'
      return legacy(c?{...a,stock:c.code}:a)
    }
    if(custom||group)return '三种偏好采用统一固定规则。请按单股查询并移除自定义条件，或用五股复盘单独筛选。'
    if(!c)return '未收录该股票，不推算。可查 '+list
    if(a.shares!=null&&a.shares!==c.shares)return c.name+' 仅支持一签 '+c.shares+' 股，不按比例外推。'
    const selected=mode==='三种对比'?profiles:[mode]
    const notes=c.notes.length?'注意 '+c.notes.join('，')+'。':''
    return [
      c.name+' '+c.code+' '+c.date+' · M11 一签 '+c.shares+' 股，发行价 '+money(c.issueFen)+' 元，成本 '+money(c.issueFen*c.shares)+' 元。'+(a.pressure?'非竞价加扣 10 基点':'基础费用，零滑点'),
      ...selected.map(m=>report(c,m,a.pressure)),
      '11 股历史共同规则，收益按较开盘净增量中位数，回撤按费前组合最大回撤中位数，平衡为两项等权。各档不保证在该股最优。',
      notes+'盘中按下一有效分钟行开价，竞价按日开收价假设成交，未验证实际成交容量。仅供历史复盘，不预测或下单。'
    ].join('\n\n')
  }
}
