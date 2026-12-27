// SPDX-License-Identifier: MIT
import {positive,complete,disagreement,shanghaiDay} from './facts.js'
const origin='https://vip.stock.finance.sina.com.cn'
const clean=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>|&nbsp;|\s/g,'').replace(/[，,](?=\d{3}(?:\D|$))/g,'').replaceAll('：',':')
export function parseNotice(body){
 const t=clean(body).replace(/(?:拟|计划|项目所需|原计划|拟使用)募集资金总额/g,'计划金额'),r={}
 function read(key,re){
  const m=t.match(re)
  if(!m)return
  let value=Number(m[1])
  if(m[2]==='万股')value=Math.round(value*10000)
  if(m[2]==='万元')value/=10000
  if(m[2]==='元'&&key!=='issue')value/=1e8
  if(positive(value)&&(!['volume','freeShares','totalShares'].includes(key)||Number.isSafeInteger(value)))r[key]=value
 }
 read('issue',/(?:本次发行价格|发行价格|发行价)(?:确定为|为|:)?(\d+(?:\.\d+)?)元\/(?:股|A股)/)
 read('totalShares',/发行后(?:的|公司|发行人)?(?:总股本|股份总数)(?:为|:)?(\d+(?:\.\d+)?)(万股|股)/)
 read('volume',/(?:本次(?:拟)?公开发行(?:人民币普通股(?:[（(]A股[）)])?|股票)?(?:数量)?|本次发行(?:股票)?数量)(?:为|:)?(\d+(?:\.\d+)?)(万股|股)/)
 read('freeShares',/(?:本次上市的?(?:无流通限制(?:及|和)限售安排的?|无限售条件的?|可流通的?)(?:股|股份|股票)(?:数量|总数)?|本次上市流通股数)(?:为|:)?(\d+(?:\.\d+)?)(万股|股)/)
 read('raiseAmount',/(?<!拟)(?<!计划)募集资金总额(?:约为|为|:)?(\d+(?:\.\d+)?)(亿元|万元|元)/)
 read('net',/募集资金净额(?:约为|为|:)?(\d+(?:\.\d+)?)(亿元|万元|元)/)
 read('pe',/(?:摊薄后市盈率|发行市盈率)(?:为|:)?(\d+(?:\.\d+)?)倍/)
 read('sectorPE',/(?:行业|制造业|服务业|零售业)[^。；]{0,55}最近一个月平均静态市盈率(?:为|:)?(\d+(?:\.\d+)?)倍/)
 read('win',/(?:回拨后[^。；]{0,28}网上发行的?中签率|网上最终中签率)(?:为|:)?(\d+(?:\.\d+)?)%/)
 return r
}
export async function get(url,signal){
 const resp=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),redirect:'error'})
 if(!resp.ok)throw Error('公告 HTTP '+resp.status)
 const chunks=[]
 let size=0
 for await(const part of resp.body){
  if((size+=part.length)>3000000)throw Error('公告过大')
  chunks.push(part)
 }
 const data=Buffer.concat(chunks)

 try{return new TextDecoder('utf8',{fatal:true}).decode(data)}catch{return new TextDecoder('gb18030').decode(data)}
}
export function noticeLinks(html,code){
 const urls=new Set()
 for(const [,href,title] of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  if(!/(?:上市公告书|上市发行公告|投资风险特别公告|中签率公告|发行结果公告|初步询价及推介公告)/.test(clean(title)))continue
  let u
  try{u=new URL(href.replaceAll('&amp;','&'),origin)}catch{continue}
  if(u?.origin===origin&&u.pathname==='/corp/view/vCB_AllBulletinDetail.php'&&u.searchParams.get('stockid')===code&&/^\d+$/.test(u.searchParams.get('id')))urls.add(u.href)
 }
 return [...urls].slice(0,6)
}
async function readNotice(url,row,signal){
 const html=await get(url,signal)
 let text=clean(html)
 if(!text.includes(row.name)||!text.includes('首次公开发行'))return null
 if(text.includes('公告内容详见附件')||!Object.keys(parseNotice(html)).length){
  return null // PDF-only disclosures require separate verification.
 }
 const facts=parseNotice(text)
 return Object.keys(facts).length?facts:null
}
export function combine(row,docs){
 const r={...row,documents:docs}
 for(const [url,fields] of Object.entries(docs)){
  const different=disagreement(r,fields)
  if(different.length){r.conflict=true;r.reason=different.join(',')+' 与公告不一致 '+url;continue}
  Object.assign(r,fields)
 }
 return complete(r)
}
export async function enrich(rows,old,signal){
 const timeout=AbortSignal.timeout(35000)
 const stop=signal?AbortSignal.any([signal,timeout]):timeout
 const today=shanghaiDay(),since=new Date(Date.parse(today)-45*86400000).toISOString().slice(0,10)
 const cache=new Map(old.rows.map(r=>[r.stock,r]))
 let failures=0
 for(const [i,row] of rows.entries()){
  const prior=cache.get(row.stock)
  const docs=prior?.apply===row.apply&&!prior.conflict?{...prior.documents}:{}
  if(row.apply>=since&&(!row.date||row.date>=since&&(!prior?.documents||!prior.floatCap))&&!stop.aborted){
   try{
    const code=row.stock.slice(0,6)
    const links=noticeLinks(await get(origin+'/corp/go.php/vCB_AllBulletin/stockid/'+code+'.phtml',stop),code)
    if(!links.length&&row.issue&&!row.date)failures++
    for(const url of links){
     if(docs[url]||stop.aborted)continue
     try{
      const facts=await readNotice(url,row,stop)
      if(facts)docs[url]=facts
      else failures++
     }catch{failures++}
    }
   }catch{failures++}
  }
  if(Object.keys(docs).length)rows[i]=combine(row,docs)
 }
 return failures+Number(timeout.aborted)
}
