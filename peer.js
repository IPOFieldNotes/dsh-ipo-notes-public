// SPDX-License-Identifier: MIT
import {history,quantile as q} from './opening.js'
const qs=a=>[.25,.5,.75].map(p=>q(a,p))
export function peers(x,data=history){
 const prior=data.filter(y=>y.date<x.date&&y.stock!==x.stock&&Date.parse(x.date)-Date.parse(y.date)<=731*86400000)
 const pe=prior.filter(y=>y.industry===x.industry&&y.pe>0).map(y=>y.pe)
 const band=pe.length>=5&&x.pe>0?qs(pe).map(v=>v*x.issue/x.pe):null
 const board=prior.filter(y=>y.board===x.board)
 const sector=board.filter(y=>y.industry===x.industry)
 const pool=sector.length>=20?sector:board
 const keys=['cap','floatCap','raiseAmount'].filter(k=>x[k]>0)
 const dist=y=>keys.reduce((sum,k)=>sum+(y[k]>0?Math.abs(Math.log(x[k]/y[k])):3),0)/(keys.length||1)+Number(y.industry!==x.industry)
 const near=pool.sort((a,b)=>dist(a)-dist(b)||b.date.localeCompare(a.date)).slice(0,30)
 return {n:pe.length,band,near,gains:near.length>=10?qs(near.map(y=>y.gain)):null}
}
