// SPDX-License-Identifier: MIT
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

// Rolling calibration for a fresh installation without a precomputed residual table.
export function localForecast(rows,x){
 const prior=rows.filter(r=>r.date<x.date&&r.stock!==x.stock)
 if(prior.length<130)return null
 const h=prepare(prior.slice(-460))
 const errors=[]
 for(const row of h.slice(-60)){
  if(h[99].date>=row.date)continue
  const {pred}=forecasts(h,row,row.date)
  const delta=row.y-pred.双窗口
  if(Number.isFinite(delta))errors.push(delta)
 }
 if(errors.length<30)return null
 const {s,pred}=forecasts(h,x,x.date)
 return {s,pred,band:calibrate(pred.双窗口,errors),mood:[pct(s.fast),pct(s.m),100*s.down]}
}
