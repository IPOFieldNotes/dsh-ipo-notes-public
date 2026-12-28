// SPDX-License-Identifier: MIT
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {dir} from './state.js'
const fmt=n=>n.toFixed(2)
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function saveView(d){
 const {stocks,levels,ranges,mid,low,high,initial}=d
 const peak=Math.max(...stocks.map(r=>Math.abs(r.gain)),1)
 const slots={
  facts:escape(d.facts),basis:escape(d.method),name:escape(d.name),code:escape(stocks[0].stock||'情景试算'),scope:escape(d.scope),count:d.count,asof:escape(d.asof),
  issue:fmt(stocks[0].issue),mid:fmt(mid),low:fmt(low),high:fmt(high),initial:fmt(initial),note:escape(d.note),
  method:d.model?'模型开盘参考区间':'历史开盘参考区间',
  levels:levels.map((l,i)=>`<button class="tier" data-i="${i}" ${ranges[i]==='无独立区间'?'disabled':''}><b>${l}</b><span>${ranges[i]}</span></button>`).join(''),
  rows:stocks.map((r,i)=>{
   const direction=r.gain<0?'down':r.gain>0?'up':'flat'
   return `<tr><th scope="row">${escape(r.name)} <em>${i?'实际':'预估'}</em><small>${escape(r.stock?.slice(0,6)||'')}${i?' · '+escape(r.date):''}</small></th><td>${fmt(r.issue)}</td><td class="${direction}">${fmt(r.open)}</td><td class="${direction}">${r.gain>0?'+':''}${fmt(r.gain)}%<i style="width:${100*Math.abs(r.gain)/peak}%"></i></td><td><button class="copy ${direction}" data-v="${fmt(stocks[0].issue*(1+r.gain/100))}">${fmt(stocks[0].issue*(1+r.gain/100))}</button></td></tr>`
  }).join(''),
  json:JSON.stringify({cuts:d.cuts,levels,issue:stocks[0].issue,initial,mid}).replaceAll('<','\\u003c')
 }
 const html=readFileSync(new URL('./price.html',import.meta.url),'utf8').replace(/{{(\w+)}}/g,(_,key)=>slots[key])
 const folder=join(dir,'views')
 mkdirSync(folder,{recursive:true,mode:0o700})
 const file=join(folder,'IPO-'+createHash('sha256').update(html).digest('hex').slice(0,16)+'.html')
 if(!existsSync(file))writeFileSync(file,html,{flag:'wx',mode:0o600})
 return file
}
