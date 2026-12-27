// SPDX-License-Identifier: MIT
import {history,quantile} from './opening.js'
export const labels={cap:'发行总市值亿',floatCap:'首发流通市值亿',raiseAmount:'募集金额亿',volume:'发行股数',issue:'发行价元',ratio:'流通占比',pe:'发行PE',sectorPE:'行业PE',premium:'行业相对溢价',win:'网上中签率',sector:'同行业历史涨幅',recent:'近期市场涨幅',board:'板块'}
const med=v=>quantile(v,.5),log=v=>v>0?Math.log(v):NaN
const past=x=>history.filter(r=>r.date<x.date&&r.stock!==x.stock)
const response=x=>Math.log1p(x.gain/100)
function features(x){
 const h=past(x),sector=h.filter(r=>r.industry===x.industry).slice(-20),recent=h.slice(-30)
 const mood=recent.length?med(recent.map(response)):0
 const peer=sector.length?med(sector.map(response)):mood
 return [log(x.cap),log(x.floatCap),log(x.raiseAmount),log(x.volume),log(x.issue),log(x.floatCap/x.cap),log(x.pe),log(x.sectorPE),log(1+x.premium/100),log(x.win),mood+(peer-mood)*sector.length/(sector.length+5),mood,...['创业板','科创板','深主板','沪主板'].map(k=>Number(k===x.board))]
}
const train=history.map(x=>({...x,f:features(x),y:response(x)}))
export function fit(x,window=400,lambda=20){
 const a=train.filter(r=>r.date<x.date&&r.stock!==x.stock).slice(-window)
 if(a.length<100)return null
 const v=features(x),n=a.length,k=v.length
 const mu=[],sd=[]
 for(let j=0;j<k;j++){
  const z=a.map(r=>r.f[j]).filter(Number.isFinite)
  mu[j]=z.reduce((s,r)=>s+r,0)/(z.length||1)
  sd[j]=Math.sqrt(z.reduce((s,r)=>s+(r-mu[j])**2,0)/(z.length||1))||1
 }
 const std=z=>z.map((r,j)=>Number.isFinite(r)?Math.min(4,Math.max(-4,(r-mu[j])/sd[j])):0)
 const mean=a.reduce((s,r)=>s+r.y,0)/n
 const H=Array.from({length:k},()=>Array(k+1).fill(0))
 for(const r of a){
  const z=std(r.f)
  for(let i=0;i<k;i++){
   for(let j=0;j<k;j++)H[i][j]+=z[i]*z[j]
   H[i][k]+=z[i]*(r.y-mean)
  }
 }
 const b=std(v)
 return function predict(skip=-1){
  const M=H.map(row=>row.slice())
  for(let i=0;i<k;i++)M[i][i]+=i===skip||skip===12&&i>=12?1e12:lambda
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
  return mean+w.reduce((s,r,i)=>s+r*b[i],0)
 }
}
export const gain=z=>100*Math.expm1(z)
