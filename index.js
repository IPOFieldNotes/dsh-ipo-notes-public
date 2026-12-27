// SPDX-License-Identifier: MIT
import {dailyReplay} from './market.js'
import {input} from './state.js'
let registerEstimate,predict
try{
 const api=await import('./estimate.js')
 registerEstimate=api.apply
 predict=api.predict
}catch{
 predict=()=> '开盘模型文件不可用，已停用估算，卖出复盘仍可用。'
 registerEstimate=ctx=>ctx.effect(()=>ctx.tools.register({...calendarTool,parameters:{type:'object',properties:{stock:{type:'string'},issue:{type:'number'},open:{type:'number'},gains:{type:'array',items:{type:'number'}}}},name:'ipo_public_open_estimate',label:'开盘估算不可用',description:predict(),execute:async()=>({report:predict()})}))
}
import {calendarTool,current} from './calendar.js'
let modes=['三种对比','收益优先','回撤优先','收益风险平衡','五股复盘'],query=dailyReplay
export {query}


import {pathToFileURL} from 'node:url'

try{
const {engine}=await import('./engine.js')
const profiles=await import('./profiles.js')
modes=profiles.modes
const samples=input('data',[])
const stocks=input('m11',{}).stocks||[]
if(samples.length||stocks.length){
 const minute=profiles.withProfiles(engine(samples),new Set(samples.map(c=>c.code)))
 query=(args={})=>{
  const key=String(args.stock||'').trim().toUpperCase()
  if(!key)return minute()+'\n'+dailyReplay()
  const known=[...stocks,...samples].some(r=>[r.name,r.code,r.code.slice(0,6),r.code.slice(-2)+r.code.slice(0,6)].includes(key))
  return known||['五股','逐股'].includes(key)?minute(args):dailyReplay(args)
 }
}
}catch(e){console.warn(e.message)}
export const name='ipo-public-replay'
export const inject=['tools','systemPrompt']
function preview(args){
  const key=String(args?.stock||'').trim().toUpperCase()
  if(!key)return
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
  const upcoming=[...current().map.values()].some(r=>[r.stock,r.stock.slice(0,6),r.name,r.alias].includes(key)&&(!r.date||r.date>today))
  if(upcoming)return predict({stock:key,...(args.shares?{shares:args.shares}:{})})
}
export function apply(ctx){

  registerEstimate(ctx)
  ctx.effect(()=>ctx.tools.register(calendarTool))
  ctx.effect(()=>ctx.systemPrompt.section({
    name:'ipo-notes:guidance',order:ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
    text:'只可使用工具提供的行情、用户导入数据和明确提供的价格。用户说刷新日历时传 refresh=true。日线复盘只比较首日开盘和收盘，不能据此推算盘中成交或分批卖点，缺少数据时说明限制，不得编造估算。你是打新笔记助手，新股问价、中签后多少钱卖、最合适卖出价或对标股票，优先只调用 ipo_public_open_estimate，即使提到股数也不查复盘。历史对照充足时可显示试算卡。正文简短给开盘参考价、区间和用户所问的盈亏，保留简短风险和未核实字段。只有用户要求才另列五档或对标表，不要主动生成附件。禁止把开盘价说成最佳卖点，不主动建议挂单或分批，不加版本、内部样本库说明、缴款日历、分位术语或“我的看法”。问日历、申购、缴款、上市安排用 ipo_public_calendar，问开盘预测、估值、情景涨幅用 ipo_public_open_estimate。保留过期提示。以下仅适用于明确要求历史交易复盘或模拟分批的情况，调用 ipo_public_sell_replay 取数。未指定股票先列样本。仅给股票或中签数量时不指定批数，调用三种对比。指定偏好用 mode 原名，不自行换算股数。M11 逐档列观察与模拟时间、每笔股数、净收益、较开盘差额和最大回撤，说明统一规则并非单股最优，禁止混入五股分笔结果。用户明确要自定义、逐股最高或五股比较时用五股复盘。以下仅适用五股复盘。按计划与实际逐单列时间、股数、净收益、相对开盘增量、组合回撤。对比整签和分批的净差、回撤百分点，区分收益最高和降低回撤的方案。问五只分别最佳用逐股，问同一规则用五股，禁止把逐股事后最高当成可提前选择的规则。固定时间是预先安排，回撤只在信号后下一行模拟。说明事后筛选局限，不用历史最高指导未发生交易，不推算库外数据，不下单。'
  }))
  const time={type:'string',description:'HH:MM 或 回撤3% 等，开盘09:25，收盘15:00'}
  ctx.effect(()=>ctx.tools.register({
    name:'ipo_public_sell_replay',label:'打新笔记 · 计算每批卖出时间与股数',
    description:'仅用于历史卖出复盘。内置分钟样本支持分批复盘，其余按可用的日线比较。新股问卖价请用 ipo_public_open_estimate。'+query()+'。仅五股复盘可自定义固定点09:25、09:35、09:45、10:00、10:30、11:30、13:30、14:30、15:00。回撤2/3/5/8/10/15%。',
    parameters:{type:'object',additionalProperties:false,properties:{
      mode:{type:'string',enum:modes,description:'单股默认三种对比，可选收益优先、回撤优先、收益风险平衡。仅原五股回测或自定义约束用五股复盘。'},
      stock:{type:'string',description:'简称、代码、逐股（各自选优）、五股（同一规则）或留空列样本'},
      shares:{type:'integer',description:'总持股数，仅用户给出时传'},
      batches:{type:'integer',minimum:1,maximum:3,description:'计划卖出批数'},
      qty:{type:'array',items:{type:'integer',minimum:1},description:'按顺序每批股数，如[200,300]'},
      times:{type:'array',items:time,description:'完整的计划时间列表，如["09:25","13:30"]'},
      first:time,second:time,third:time,
      target:{...time,description:'整签目标或第二批目标，如回撤3%'},
      fixedOnly:{type:'boolean',description:'仅预定时点'},
      pressure:{type:'boolean',description:'非竞价额外成本10基点'},
      maxDrawdown:{type:'number',minimum:0,description:'事后组合最大回撤上限，5表示5%'}
    }},
    output:{schema:{type:'object',properties:{report:{type:'string'}},required:['report'],additionalProperties:false},
      render:(_,result)=>[{type:'text',text:result.report}]},
    execute:async args=>({report:preview(args)??('历史复盘，仅供研究。\n'+query(args))})
  }))
}
export default {name,inject,apply}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
{
  const a=JSON.parse(process.argv[2]||'{}')
  console.log(a.action==='calendar'?(await calendarTool.execute(a)).report:a.action==='open'||a.issue!==undefined||a.gains||a.open!==undefined?predict(a):preview(a)??query(a))
}
