// SPDX-License-Identifier: MIT
import {input} from './state.js'
const tables=input('financial',{})
const filings=input('filings',{})
const quantile=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2}
export function finance(x){
 const t=tables[x.stock]
 if(t&&t.pub<x.date){
  const unit=t.kind==='PE'?'扣非前后利润孰低静态PE':t.kind
  const summary=t.median?('正值中位 '+t.median.toFixed(2)+' 倍'):'没有可用正倍数'
  const point=t.factor!=null?'按同行中位静态折算 '+(x.issue*t.median/x.pe).toFixed(2)+' 元。':'样本量或口径不满足PE折算条件。'
  return [t.pub+' 公告，'+t.year+' 年'+unit+'，有效 '+t.valid+'/'+t.n+' 家，'+summary+'。'+point,
   '提取样本 '+t.names.join('、')+'。未必覆盖全部公司，未按发行人规则剔除正极值。仅作对照。',t.url].join('\n')
 }
 const f=filings[x.stock]
 if(!f)return '未导入可比财务数据。'
 const good=f.rows.filter(r=>!r[7]&&r[3]>0&&r[4]>0)
 const vals=good.map(r=>Math.max(r[5],r[6]))
 if(!vals.length)return '无可用同行样本。'
 const m=quantile(vals)
 return ['公告可比公司 '+f.year+' 年静态PE，基准日 '+f.date+'（境外按公告口径），扣非前后利润取低。有效 '+vals.length+'/'+f.rows.length+' 家。',
 f.rows.map(r=>r[1]+' '+(r[7]||Math.max(r[5],r[6])+'倍')).join('、'),
 '中位 '+m.toFixed(2)+' 倍，发行PE相对中位 '+((x.pe/m-1)*100).toFixed(2)+'%，静态折算 '+(m*x.issue/x.pe).toFixed(2)+' 元。'+(vals.length<5?'有效同行不足5家，不给正式估值区间。':'样本充足。'),f.url].join('\n')
}
