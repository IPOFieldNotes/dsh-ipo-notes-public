import {prepare,forecasts,calibrate,pct} from './dynamic.js'
export function engine(rows){
 const h=prepare(rows)
 const errors=[]
 // 2024 年末的 80 条滚动预测仅用来初始化残差池
 for(const r of h.slice(1119)){
  const {pred}=forecasts(h,r,'2025')
  errors.push({date:r.date,delta:r.y-pred.双窗口})
 }
 return (x,extra=[])=>{
  const {s,pred}=forecasts(h,x,'2025',extra)
  const prior=errors.filter(r=>r.date<x.date).map(r=>r.delta)
  return {s,pred,band:calibrate(pred.双窗口,prior),mood:[pct(s.fast),pct(s.m),100*s.down]}
 }
}
