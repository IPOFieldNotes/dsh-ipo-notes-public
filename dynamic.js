// SPDX-License-Identifier: MIT
import {quantile as q} from './opening.js'
const log=x=>x>0?Math.log(x):NaN
const y=x=>Math.log1p(x.gain/100)
const med=a=>a.length?q(a,.5):0
export const pct=t=>Math.expm1(t)*100
const boards=['创业板','科创板','深主板','沪主板']
export function signal(rows,x){
 const last=rows.slice(-30),industry=rows.filter(r=>r.industry===x.industry).slice(-20)
 const m=med(last.map(y)),j=med(industry.map(y))
 const b=rows.filter(r=>r.board===x.board).slice(-30)
 return {m,sector:m+(j-m)*industry.length/(industry.length+5),fast:med(rows.slice(-10).map(y)),
  board:med(b.map(y)),down:last.filter(r=>r.gain<0).length/last.length,latest:rows.at(-1)?.date}
}
function vector(x,s){
 return [log(x.cap),log(x.floatCap),log(x.raiseAmount),log(x.volume),log(x.issue),log(x.floatCap/x.cap),log(x.pe),log(x.sectorPE),log(1+x.premium/100),log(x.win),s.sector,s.m,...boards.map(k=>Number(k===x.board))]
}
export function prepare(rows){
 const out=[]
 for(const r of rows){
  const past=out.filter(p=>p.date<r.date)
  const s=signal(past,r)
  out.push({...r,f:vector(r,s),y:y(r),fast:s.fast,m:s.m})
 }
 return out
}

function ridge(data,x,s,window,lambda,anchor='none'){
 const anchorValue=r=>anchor==='none'?0:anchor==='fast'?r.fast:r.m
 const a=data.slice(-window).map(r=>({...r,target:r.y-anchorValue(r)}))
 const v=vector(x,s),n=a.length,k=v.length
 const mu=[],sd=[]
 for(let j=0;j<k;j++){
  const z=a.map(r=>r.f[j]).filter(Number.isFinite)
  mu[j]=z.reduce((s,r)=>s+r,0)/(z.length||1)
  sd[j]=Math.sqrt(z.reduce((s,r)=>s+(r-mu[j])**2,0)/(z.length||1))||1
 }
 const std=z=>z.map((r,j)=>Number.isFinite(r)?Math.min(4,Math.max(-4,(r-mu[j])/sd[j])):0)
 const mean=a.reduce((s,r)=>s+r.target,0)/n
 const H=Array.from({length:k},()=>Array(k+1).fill(0))
 for(const r of a){
  const z=std(r.f)
  for(let i=0;i<k;i++){
   for(let j=0;j<k;j++)H[i][j]+=z[i]*z[j]
   H[i][k]+=z[i]*(r.target-mean)
  }
 }
 const b=std(v)
 {
  const M=H.map(row=>row.slice())
  for(let i=0;i<k;i++)M[i][i]+=lambda
  for(let i=0;i<k;i++)for(let j=i+1;j<k;j++){
   const q=M[j][i]/M[i][i]
   for(let l=i;l<=k;l++)M[j][l]-=q*M[i][l]
  }
  const w=[]
  for(let i=k-1;i>=0;i--){
   let t=M[i][k]
   for(let j=i+1;j<k;j++)t-=w[j]*M[i][j]
   w[i]=t/M[i][i]
  }
  return anchorValue(s)+mean+w.reduce((s,r,i)=>s+r*b[i],0)
 }
}

export function forecasts(data,x,cut,extra=[]){
 const h=data.filter(r=>r.date<x.date&&r.stock!==x.stock)
 if(h.length<100)throw Error('训练数据不足')
 const daily=extra.filter(r=>r.date<x.date&&r.stock!==x.stock&&r.date>h.at(-1).date)
 const s=signal(h.concat(daily),x),base=h.filter(r=>r.date<cut)
 const fixed=signal(base,x)
 const old=ridge(h,x,s,400,20)
 const slow=ridge(h,x,s,400,20,'m')
 const fast=ridge(h,x,s,400,20,'fast')
 const pred={同板块:s.board,冻结旧版:ridge(base,x,fixed,400,20),仅更新情绪:ridge(base,x,s,400,20),滚动旧版:old,近十只:s.fast,近三十只:s.m,慢速调整:slow,快速调整:fast,双窗口:(fast+slow)/2,短窗调整:ridge(h,x,s,150,20,'fast'),混合:(old+fast+slow)/3}
 return {s,pred}
}
export function calibrate(z,errors){
 const a=errors.slice(-60)
 if(a.length<30)throw Error('校准不足')
 return [Math.min(z,z+q(a,.25)),z,Math.max(z,z+q(a,.75))].map(pct)
}
