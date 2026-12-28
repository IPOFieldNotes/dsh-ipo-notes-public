// SPDX-License-Identifier: MIT
// The host supplies React and the session's read-only chat projection.
window.__ModuleLoader__.load({id:'dsh-ipo-notes-public',factory:require=>{
 const {createElement:h,useState,useMemo,useRef,useSyncExternalStore}=require('react')
 // Compare with the issue price, independently of historical valuation tiers.
 const trend=delta=>delta>0?'#d11d32':delta<0?'#087842':'#68717d'
 const money=n=>(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
 const cents=n=>Math.round(Number(n)*100)
 function parse(text){
  const head=text.match(/\*\*(.+?)首日开盘参考价约 ([\d.]+) 元\*\*，参考区间 ([\d.]+～[\d.]+) 元（发行价 ([\d.]+) 元/)
  const tiers=[...text.matchAll(/^- (明显低估|相对低估|合理|相对高估|明显高估)\s+(.+)$/gm)].map(m=>[m[1],m[2]])
  if(!head||tiers.length!==5||tiers.some(t=>!t[1].match(/\d/)))return
  const cuts=tiers.slice(1).map(t=>cents(t[1].match(/[\d.]+/)[0]))
  const issue=cents(head[4]),mid=cents(head[2])
  if(!issue||!mid||cuts.some((v,i)=>!Number.isSafeInteger(v)||v<cuts[i-1]))return
  const rows=[...text.matchAll(/^\| ([^|]+) \| ([^|]+) \| ([\d.]+) 元 \| ([\d.]+) 元 \| ([+-]?[\d.]+)% \|/gm)]
   .map(([,name,date,base,open,gain])=>({name:name.replaceAll('**',''),date,base,open,gain,value:Math.round(issue*Number(open)/Number(base))}))
  const initial=cents(text.match(/若开盘 ([\d.]+) 元/)?.[1]||head[2])
  const shares=Number(text.match(/试算 (\d+) 股/)?.[1]||500)
  return {name:head[1],mid,range:head[3],issue,initial,shares,tiers,cuts,rows,
   scope:text.match(/价格分档（元）\*\* · (.+)/)?.[1],facts:text.split('\n').find(s=>/^(发行总市值|首发流通市值|募集总额|发行数量|发行市盈率|行业市盈率|中签率)/.test(s))}
 }
 function result(block){
  if(['ipo_public_open_estimate','ipo_public_sell_replay'].includes(block?.call?.name)){
   const content=block.content?.find(c=>c.type==='text'&&c.text?.includes('历史开盘价格分档'))
   if(content)return content.text
  }
  for(const child of block?.subCalls||[]){const text=result(child);if(text)return text}
 }
 function Tail({turn,useChat}){
  const report=useChat(snapshot=>{
   let last
   for(const node of snapshot.nodes.values()){
    if(node.kind==='tool-call'&&node.location?.turn?.turn===turn.turn)last=result(node.data.root)??last
   }
   return last
  })
  const data=useMemo(()=>report?parse(report):null,[report])
  if(!data||!turn.end)return null
  return h(Card,{key:report,data})
 }
 const flex={display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',justifyContent:'space-between'}
 const line='1px solid color-mix(in srgb,currentColor 13%,transparent)'
 const action={font:'inherit',color:'inherit',background:'transparent',border:line,borderRadius:8,padding:'5px 9px',cursor:'pointer'}
 const field={...action,fontSize:15,width:92,cursor:'text',fontWeight:600}
 const small={opacity:.72,fontSize:12}
 function Card({data:d}){
  const [price,setPrice]=useState((d.initial/100).toFixed(2)),[qty,setQty]=useState(String(d.shares))
  const v=cents(price),n=Number(qty)
  const ok=/^\d+(?:\.\d{0,2})?$/.test(price)&&v>0&&v<=1e8
  const valid=/^\d+$/.test(qty)&&n>=1&&n<=1e8&&Number.isSafeInteger((v-d.issue)*n)
  const level=ok?d.cuts.filter(c=>v>=c).length:-1
  const max=Math.max(d.mid,d.initial,d.issue,Math.ceil(d.cuts[3]*1.25),...d.rows.map(r=>r.value),100)
  const change=c=>setPrice((Math.max(1,c)/100).toFixed(2))
  const sign=v>d.issue?'+':''
  const ink=trend(ok?v-d.issue:0)
  const cell={textAlign:'right',padding:'8px 6px',whiteSpace:'nowrap',borderBottom:line}
  return h('section',{'aria-label':d.name+'开盘试算',className:'ipo-notes-trial',style:{border:line,borderRadius:16,padding:16,margin:'12px 0',fontSize:13,lineHeight:1.55,fontVariantNumeric:'tabular-nums',minWidth:0,maxWidth:'100%',boxSizing:'border-box'}},
   h('div',{style:flex},h('strong',{style:{fontSize:16}},d.name+' · 开盘试算'),h('button',{style:action,onClick:()=>change(d.mid)},'回到预估价 '+money(d.mid)+' 元')),
   h('div',{style:{...small,margin:'4px 0 14px'}},'发行价 '+money(d.issue)+' 元　开盘参考区间 '+d.range+' 元'),
   h('div',{style:{...flex,borderRadius:12,background:'color-mix(in srgb,currentColor 5%,transparent)',padding:'12px 14px',marginBottom:14},'aria-live':'polite'},
    h('div',null,h('div',{style:small},'未扣费盈亏（元）'),
     h('strong',{style:{color:valid?ink:trend(0),fontSize:23}},!ok?'—':valid?sign+money((v-d.issue)*n):'请核对股数')),
    h('div',null,h('div',{style:small},'较发行价'),
     h('b',{style:{color:ink,fontSize:17}},ok?sign+((v/d.issue-1)*100).toFixed(2)+'%':'—')),
    h('div',null,h('div',{style:small},'历史涨幅分档'),
     h('strong',null,ok?d.tiers[level][0]:'请输入有效价格'))),
   h('div',{style:flex},h('label',null,'价格（元） ',h('input',{style:field,type:'number',min:.01,max:1000000,step:.01,value:price,onChange:e=>setPrice(e.target.value)})),
   h('label',null,'股数 ',h('input',{style:field,type:'number',min:1,max:1e8,step:1,value:qty,onChange:e=>setQty(e.target.value)}))),
   h('input',{'aria-label':'拖动试算价',type:'range',min:1,max,step:1,value:ok?Math.min(max,v):1,onChange:e=>change(+e.target.value),style:{width:'100%',margin:'15px 0',accentColor:ink,cursor:'pointer'}}),
   h('div',{style:{...flex,justifyContent:'flex-start'}},
    h('span',{style:small},'快捷股数'),
    [100,500,1000].map(q=>h('button',{key:q,type:'button',style:{...action,
     background:valid&&q===n?'color-mix(in srgb,#d11d32 14%,transparent)':'transparent'},
     'aria-pressed':valid&&q===n,onClick:()=>setQty(String(q))},q+' 股')),
    h('button',{type:'button',style:{...action,marginLeft:'auto'},onClick:()=>{change(d.initial);setQty(String(d.shares))}},'恢复初始值')),
   h('div',{style:{...small,marginTop:14}},'点击档位试算（元） · '+(d.scope||'按开盘涨幅对照')),
   h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(95px,1fr))',gap:5,marginTop:6}},d.tiers.map(([title,range],i)=>
    h('button',{key:title,style:{...action,padding:'7px 2px',border:level===i?'1px solid currentColor':line,background:level===i?'color-mix(in srgb,currentColor 10%,transparent)':'transparent'},'aria-pressed':level===i,onClick:()=>change(i?d.cuts[i-1]:d.cuts[0]-1)},h('b',null,(level===i?'✓ ':'')+title),h('div',{style:{fontSize:11}},range)))),
   d.rows.length>1&&h('details',{style:{overflowX:'auto',marginTop:14}},h('summary',{style:{cursor:'pointer'}},'对比历史新股（'+(d.rows.length-1)+' 只）'),h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12}},h('thead',null,h('tr',null,['首日对比','发行价','开盘价','涨跌幅','按此涨幅试算'].map((s,i)=>h('th',{key:s,style:{...cell,textAlign:i?'right':'left'}},s)))),
    h('tbody',null,d.rows.map((r,i)=>h('tr',{key:r.name,style:{fontWeight:i?400:650}},h('td',{style:{...cell,textAlign:'left'},title:r.date},r.name),...[r.base,r.open,r.gain+'%'].map((s,j)=>h('td',{key:j,style:j?{...cell,color:trend(Number(r.gain))}:cell},s)),h('td',{style:cell},h('button',{style:{...action,color:trend(r.value-d.issue)},onClick:()=>change(r.value)},money(r.value)+' 元'))))))),
   d.facts&&h('details',{style:{marginTop:10}},h('summary',{style:{cursor:'pointer'}},'发行指标'),h('div',{style:small},d.facts)),
   h('div',{style:{...small,marginTop:8}},'仅在本条消息内试算。高低估按历史涨幅划分，与模型预测区间分开。'))
 }

 const IPO_PANEL = 'ipo-notes-public-home'
 const IPO_TASKS = [
   { id: 'estimate', request:'请估算首日开盘参考价和区间，并说明估算依据。', title: '开盘估算', desc: '查看参考区间与历史分档，试算中签盈亏',
     prompt: '帮我估算一只新股的开盘参考价。请先问我股票名称或代码；如果我已经给了发行价，可以直接计算。' },
   { id: 'calendar', request:'请查这只股票的申购、中签、缴款和上市日期。', title: '新股日历', desc: '查看未来七天的申购、缴款和上市安排',
     prompt: '查看未来七天的新股日历。' }
 ]

 const intro='跟踪沪深新股发行进度，参考同类新股的历史表现，估算上市首日开盘区间。'
 const muted={fontSize:13,lineHeight:1.6,color:'var(--dsw-alias-label-secondary, #667580)'}
 const brand='#c51931'
 const border='1px solid var(--dsw-alias-border-l1, #8796a444)'
 const paths={
  estimate:'M3 19h18M4 15l5-6 4 3 7-8m-6 0h6v6',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M7 14h2m4 0h3m-9 3h2',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2M8 9h8m-8 4h5',
  book:'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M2 8h4m-4 7h4m3-1 3-4 2 2 3-5'
 }
 function glyph(name,size=18,stroke='currentColor'){
   return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke,
     strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round',style:{flexShrink:0},'aria-hidden':true},
     h('path',{d:paths[name]}))
 }
 function PanelGlyph({size=16}){return glyph('book',size,brand)}
 const css=`
 .ipo-notes-home{height:100%;min-height:0;width:100%;overflow:auto;container-type:inline-size;color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-bg-base,transparent)}
 .ipo-notes-home *{box-sizing:border-box}
 .ipo-notes-home .ipo-wrap{max-width:888px;margin:auto;padding:clamp(18px,5cqw,48px) clamp(16px,4cqw,36px)}
 .ipo-notes-home button,.ipo-notes-home input{font:inherit;color:inherit;background:transparent;border:0;min-width:0}
 .ipo-notes-home button{cursor:pointer}
 .ipo-notes-home button:disabled{cursor:wait;opacity:.65}
 .ipo-notes-home :is(input,button):focus-visible,.ipo-notes-trial button:focus-visible{outline:2px solid ${brand};outline-offset:2px}
 .ipo-notes-home .ipo-hero{position:relative;overflow:hidden;color:#fff9ea;background:radial-gradient(ellipse at 85% 65%,#ef4633,transparent 57%),linear-gradient(115deg,#780923,#be1228 70%,#e72b2a);border-radius:20px;padding:clamp(20px,4cqw,34px)}
 .ipo-hero .ipo-kicker{display:flex;gap:9px;align-items:center;color:#ffdb9b;font-size:11px;font-weight:650;letter-spacing:2px}
 .ipo-hero h1{font-size:clamp(26px,4cqw,34px);font-weight:650;color:inherit;letter-spacing:1px;margin:12px 0 8px;line-height:1.25}
 .ipo-hero p{max-width:74%;line-height:1.8;font-size:14px;margin:0;color:#ffeae0}
 .ipo-hero .ipo-art{position:absolute;right:4%;bottom:100px;width:24%;max-width:170px;height:calc(100% - 110px);pointer-events:none;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 6px 6px #64051940)}
 .ipo-hero form{display:flex;align-items:center;gap:8px;background:#fff;color:#183443;border-radius:12px;padding:6px;margin-top:23px;font-size:14px}
 .ipo-hero form input{padding:9px 8px;flex:1;color:#12353f;border-radius:7px}
 .ipo-hero form input::placeholder{color:#647781}
 .ipo-hero form button{display:flex;align-items:center;gap:8px;background:#bc142a;color:white;border-radius:8px;padding:10px 15px;font-weight:600}
 .ipo-hero form button:hover{background:#941028}
 .ipo-notes-home h2{color:inherit;font-size:17px;line-height:1.5;font-weight:650;margin:0}
 .ipo-notes-home .ipo-section{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:26px 0 12px}
 .ipo-notes-home .ipo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .ipo-notes-home .ipo-task,.ipo-notes-home .ipo-row{display:flex;align-items:center;width:100%;text-align:left;gap:14px;padding:18px;border:${border};border-radius:14px;background:var(--dsw-alias-bg-layer-1,transparent)}
 .ipo-notes-home .ipo-task:hover,.ipo-notes-home .ipo-row:hover{background:color-mix(in srgb,${brand} 6%,transparent);border-color:${brand}}
 .ipo-task .ipo-glyph{width:42px;height:42px;flex:none;border-radius:12px;background:var(--tile);color:var(--ink);display:grid;place-items:center}
 .ipo-notes-home .ipo-row{padding:13px 6px;border:0;border-bottom:${border};border-radius:0;background:transparent;font-size:14px}
 .ipo-notes-home .ipo-filter{border:${border};padding:7px 10px;border-radius:9px;font-size:13px;width:180px;max-width:100%}
 @container(max-width:630px){.ipo-notes-home .ipo-grid{grid-template-columns:1fr}.ipo-hero .ipo-art{right:14px;top:10px;width:88px;height:88px}.ipo-hero p{max-width:none;margin-top:22px}.ipo-hero .ipo-kicker{letter-spacing:1px;font-size:10px}.ipo-notes-home .ipo-task{padding:14px}.ipo-notes-home .ipo-row{gap:8px}}
 @container(max-width:410px){.ipo-hero .ipo-art{width:65px;height:65px;top:16px}.ipo-hero .ipo-kicker svg{display:none}.ipo-hero form button{flex-shrink:0;padding:10px}.ipo-hero form button svg,.ipo-notes-home .ipo-row>svg{display:none}.ipo-notes-home .ipo-filter{width:138px}.ipo-hero form{font-size:13px}.ipo-hero p{font-size:13px}}
 `
 // Inline the icon artwork so the isolated plugin panel works offline.
 const bull='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">

<circle cx="100" cy="111" r="84" fill="#ffe1ac"/>
<g stroke-linejoin="round" stroke-linecap="round">
<path fill="#a40d27" d="M46 174Q54 123 100 123Q146 123 154 174Q100 216 46 174"/>
<path fill="#ff4934" d="M52 175Q62 130 100 130Q135 130 148 175Q100 208 52 175"/>
<path stroke="#8c1722" stroke-width="4" fill="#ffb932" d="M56 136Q98 151 144 136L143 149Q101 169 57 149Z"/>
<circle cx="100" cy="166" r="14" fill="#ffcb43" stroke="#891426" stroke-width="4"/>
<path stroke="#92341d" stroke-width="4" d="M94 169h12m-6 0v8"/>
<path stroke="#fff5ac" stroke-width="4" d="M94 162l3-3"/>
<g fill="#eb3029" stroke="#8c1422" stroke-width="4">
<path d="M56 69Q33 50 8 70Q18 104 49 91M144 69Q167 50 192 70Q182 104 151 91"/>
</g>
<path fill="#ff9479" d="M46 75Q36 66 20 74Q29 87 45 85M154 75Q164 66 180 74Q171 87 155 85"/>
<path fill="#ffba39" stroke="#811326" stroke-width="4" d="M69 45Q40 47 35 18Q31 10 27 21Q16 62 54 69ZM131 45Q160 47 165 18Q169 10 173 21Q184 62 146 69Z"/>
<path fill="#fff1ba" d="M32 21Q37 44 57 49L49 56Q29 52 32 21M168 21Q163 44 143 49L151 56Q171 52 168 21"/>
<path fill="#dc1927" stroke="#811326" stroke-width="4" d="M36 88Q38 33 100 33Q162 33 164 88Q177 141 100 145Q23 141 36 88Z"/>
<path fill="#ff4131" d="M40 91Q41 35 100 36Q159 35 160 91Q160 123 100 126Q40 123 40 91"/>
<path fill="#ff4932" stroke="#961628" stroke-width="4" d="M76 37Q66 25 80 15Q83 25 99 22Q127 15 130 42Q120 34 108 38Q95 45 83 37"/>
<path fill="none" stroke="#ff9c69" stroke-width="5" d="M88 30Q109 25 115 29M50 68Q53 56 65 51"/>
<path fill="none" stroke="#681522" stroke-width="5" d="M61 70q5-5 11-2m56 0q6-3 11 2"/>
<g fill="#39141c">
<ellipse cx="69" cy="89" rx="9" ry="12"/><ellipse cx="131" cy="89" rx="9" ry="12"/>
</g>
<g fill="white"><circle cx="66" cy="85" r="3.6"/><circle cx="128" cy="85" r="3.6"/></g>
<path fill="none" stroke="#ff907d" stroke-width="9" d="M49 105h9m84 0h9"/>
<path fill="#ffad83" stroke="#9d1824" stroke-width="4" d="M55 122Q55 100 80 99Q100 103 120 99Q145 100 145 122Q145 148 100 148Q55 148 55 122Z"/>
<path fill="#ffdbb3" d="M58 121Q58 102 80 102Q100 106 120 102Q142 102 142 121Q139 140 100 140Q61 140 58 121"/>
<path fill="none" stroke="#79212a" stroke-width="7" d="M79 115l2 4m40-4-2 4"/>
<path fill="none" stroke="#79212a" stroke-width="4" d="M89 129q11 12 22 0"/>
</g></svg>`)
 function coverArt(){
   return h('img',{className:'ipo-art',src:bull,alt:'','aria-hidden':true,draggable:false})
 }
 const tiles=[['#ffe6e6','#bf142b'],['#fff0dc','#a74c10']]
 const normalize = path => path?.replace(/\\/g, '/').replace(/\/+$/, '')
 const findWorkspace = (snapshot, path) => path && snapshot?.items?.find(item => normalize(item.path) === path)

 function useList(store) {
   const adapter = useMemo(() => ({
     subscribe: notify => store?.subscribe?.(notify) ?? (() => {}),
     read: () => store?.getSnapshot?.()
   }), [store])
   return useSyncExternalStore(adapter.subscribe, adapter.read)
 }

 function Home({ ctx }) {
   const [error, setError] = useState('')
   const [pending, setPending] = useState('')
   const opening = useRef(false)
   const [question,setQuestion]=useState('')
   const [filter,setFilter]=useState('')
   const home = ctx.get('remote')?.$host?.home
   const path = home && normalize(home) + '/Documents/打新笔记'
   const workspaces = ctx.get('workspaces')
   const list=useList(workspaces?.list)
   // Keep existing conversations attached to their original DSH workspace.
   const legacy=findWorkspace(list,path && path+'（公开版）')
   const workspace=legacy ?? findWorkspace(list,path)
   const sessions = useList(ctx.get('sessions')?.list)
   const recent = useMemo(() => (workspace?.sessionIds ?? [])
     .map(id => ({ id, summary: sessions?.byId?.[id] }))
     .filter(({ summary: s }) => s && !s.blank && s.origin !== 'subagent' && s.origin !== 'side')
     .sort((a,b) => b.summary.updatedAt - a.summary.updatedAt), [workspace, sessions])
   const visible=recent.filter(({summary:s})=>(s.title||s.displayTitle||'未命名对话').toLowerCase()
     .includes(filter.trim().toLowerCase())).slice(0,8)

   async function open(task, sessionId) {
     if (opening.current) return
     opening.current = true
     setPending(task?.id ?? sessionId)
     setError('')
     try {
       const ui = ctx.get('uiWorkspace')
       if (sessionId) {
         if (!ui?.openSession) throw Error('请从左侧工作区继续对话。')
         await ui.openSession(sessionId)
         return
       }
       if (!ui?.startSession) throw Error('请确认侧栏服务已启用，或手动新建「打新笔记」会话。')
       if (!path || !workspaces) throw Error('无法定位专用工作区，请重启客户端。')
       const target = workspace ?? await workspaces.create({ path })
       if (!target?.workspaceId) throw Error('请检查文稿目录下的「打新笔记」文件夹。')
       if(legacy?.title==='打新笔记（公开版）'&&workspaces.rename){
         try{await workspaces.rename(target.workspaceId,'打新笔记')}catch{/* Navigation remains available. */}
       }
       const input=question.trim()
       const prompt=task.id==='ask'?(input||'请帮我分析一只新股，先确认股票名称或代码。'):input?input+'\n'+task.request:task.prompt
       await ui.startSession(target.workspaceId, {
         agentPreset: 'ipo-notes-public',
         prompt,
         whenDraftExists: 'append'
       })
     } catch (e) {
       setError('打开对话失败，请重试。' + (e?.message || ''))
     } finally {
       opening.current = false
       setPending('')
     }
   }

   function history() {
     if (!path || !workspaces?.list || !sessions?.byId)
       return h('p', { style: muted }, '暂时无法读取最近对话，请查看左侧工作区。')
     if (!recent.length)
       return h('p', { style: muted }, '在上方选择任务并发送第一条消息后，对话会显示在这里。')
     if(!visible.length)return h('p',{style:muted},'没有匹配的对话，试试股票简称或清空搜索。')
     return visible.map(({ id, summary }) => {
       const title = summary.title || summary.displayTitle || '未命名对话'
       const date = new Date(summary.updatedAt)
       const time = Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', {
         year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'
       }) : ''
       return h('button', {
         key:id, type:'button', title, disabled:!!pending, onClick:() => open(null, id),
         className:'ipo-row'
       },glyph('chat',16),
       h('span', { style:{ flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' } }, title),
       h('span', { style:{...muted,fontSize:12,whiteSpace:'nowrap'} }, pending === id ? '正在打开…' : time),
       h('span', { 'aria-hidden':true }, '›'))
     })
   }
   return h('section',{className:'ipo-notes-home','aria-label':'打新笔记'},
    h('style',null,css),
    h('div',{className:'ipo-wrap'},
     h('header',{className:'ipo-hero'},
      coverArt(),
      h('div',{className:'ipo-kicker'},glyph('book',20),'IPO FIELD NOTES'),
      h('h1',null,'打新笔记'),h('p',null,intro),
      h('form',{onSubmit:e=>{e.preventDefault();return open({id:'ask'})}},
       h('input',{type:'search',value:question,disabled:!!pending,'aria-label':'股票名称、代码或问题',
        placeholder:'输入股票名称、代码或问题',onChange:e=>setQuestion(e.target.value)}),
       h('button',{type:'submit',disabled:!!pending},pending==='ask'?'正在打开…':'起草对话',glyph('arrow',16)))),
     error&&h('p',{role:'alert',style:{color:'var(--dsw-alias-state-error-primary,#c44736)'}},error),
     h('div',{className:'ipo-section'},h('h2',null,'研究工具'),h('span',{style:muted},question.trim()?'选择工具将带入上方内容':'选择任务后可编辑草稿，确认后发送')),
     h('div',{className:'ipo-grid'},IPO_TASKS.map((task,i)=>
      h('button',{key:task.id,type:'button',className:'ipo-task',disabled:!!pending,onClick:()=>open(task)},
       h('span',{className:'ipo-glyph',style:{'--tile':tiles[i][0],'--ink':tiles[i][1]}},glyph(task.id,22)),
       h('span',{style:{flex:1}},h('strong',{style:{display:'block',fontSize:16,marginBottom:4}},task.title),
        h('span',{style:muted},pending===task.id?'正在打开…':question.trim()&&task.id==='calendar'?'查询所填新股的申购、中签、缴款和上市日期':task.desc)),
       glyph('arrow',16)))),
     h('div',{className:'ipo-section'},h('h2',null,'最近对话'),
      recent.length>0?h('input',{className:'ipo-filter',type:'search',placeholder:'搜索历史对话','aria-label':'搜索历史对话',value:filter,
       onChange:e=>setFilter(e.target.value)}):null),
     history(),
     h('p',{style:{...muted,fontSize:12,marginTop:24}},'仅供研究。开盘估算不代表实际成交价，盈亏试算未扣除交易费用。')))
 }

 return { inject: ['slots'], apply(ctx) {
   ctx.slots.inject('conversation.chat.turnTail', () =>
     ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'dsh-ipo-notes-public/price' }, Tail))

   ctx.slots.inject('main', () =>
     ctx.slots.register({ name: 'main', key: IPO_PANEL }, () => h(Home, { ctx })))

   ctx.slots.inject('sidebar.panellist', () =>
     ctx.slots.register(
       { name: 'sidebar.panellist', id: IPO_PANEL, order: 35, label: () => '打新笔记' },
       props => h(PanelGlyph, { size: props && props.size })))
 }}
}})
