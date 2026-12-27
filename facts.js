// SPDX-License-Identifier: MIT
export const positive=n=>Number.isFinite(n)&&n>0
export const shanghaiDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
export const boardOf=code=>/^688/.test(code)?'科创板':/^30[01]/.test(code)?'创业板':/^60[0135]/.test(code)?'沪主板':/^00[0123]/.test(code)?'深主板':undefined
export const labels={cap:'发行总市值',floatCap:'首发流通市值',raiseAmount:'募集总额',volume:'发行数量',pe:'发行市盈率',sectorPE:'行业市盈率',win:'中签率'}
export function describe(x){
 const fields=Object.keys(labels)
 return fields.filter(k=>positive(x[k])).map(k=>labels[k]+(k==='win'?x[k]+'%':k==='volume'?(x.volumeDerived?'约':'')+x[k]+'股':x[k].toFixed(2)+(['pe','sectorPE'].includes(k)?'倍':'亿'))).join(' · ')
}
export function complete(row){
 const x={...row}
 x.board ||= boardOf(x.stock)
 const check=(key,value)=>{
  if(!positive(value))return
  if(positive(x[key])&&Math.abs(x[key]-value)>0.00001)x.conflict=true
  else x[key]=value
 }
 if(positive(x.issue)){
  if(x.volumeDerived&&positive(x.raiseAmount))delete x.volume
  if(positive(x.volume))check('raiseAmount',x.volume*x.issue/1e8)
  else if(positive(x.raiseAmount)){
   x.volume=Math.round(x.raiseAmount*1e8/x.issue)
   x.volumeDerived=true
  }
  check('cap',x.totalShares*x.issue/1e8)
  check('floatCap',x.freeShares*x.issue/1e8)
 }
 if(positive(x.pe)&&positive(x.sectorPE))x.premium=100*(x.pe/x.sectorPE-1)
 if(positive(x.net)&&positive(x.raiseAmount)&&x.net>x.raiseAmount+.00001){
  delete x.net
  x.netWarning='净额高于初始募集总额，待核超额配售'
 }
 if((positive(x.cap)&&(x.floatCap>x.cap||x.raiseAmount>x.cap))||
    (positive(x.totalShares)&&(x.volume>x.totalShares||x.freeShares>x.totalShares))||x.win>100)x.conflict=true
 return x
}
export function disagreement(a,b){
 return ['issue','volume','totalShares','freeShares','cap','floatCap','raiseAmount','net','pe','win'].filter(k=>{
  if(!positive(a[k])||!positive(b[k]))return false
  const tolerance=({issue:.00001,volume:0,totalShares:0,freeShares:0,pe:.005,win:.0000001})[k]??.00001
  return Math.abs(a[k]-b[k])>tolerance
 })
}
