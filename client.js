// SPDX-License-Identifier: MIT
// The host supplies React and the session's read-only chat projection.
window.__ModuleLoader__.load({id:'dsh-ipo-notes-public',factory:require=>{
 const {createElement:h,useState,useMemo,useRef,useSyncExternalStore}=require('react')
 const tones=['#138566','#288777','#487ac4','#bf7a19','#d05446']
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
  const max=Math.max(d.mid,d.initial,Math.ceil(d.cuts[3]*1.25),...d.rows.map(r=>r.value),100)
  const change=c=>setPrice((Math.max(1,c)/100).toFixed(2))
  const sign=v>d.issue?'+':''
  const ink=v>d.issue?'#d05446':v<d.issue?'#138566':'inherit'
  const cell={textAlign:'right',padding:'8px 6px',whiteSpace:'nowrap',borderBottom:line}
  return h('section',{'aria-label':d.name+'开盘试算',style:{border:line,borderRadius:16,padding:16,margin:'12px 0',fontSize:13,lineHeight:1.55,fontVariantNumeric:'tabular-nums',minWidth:0,maxWidth:'100%',boxSizing:'border-box'}},
   h('div',{style:flex},h('strong',{style:{fontSize:16}},d.name+' · 开盘试算'),h('button',{style:action,onClick:()=>change(d.mid)},'回到预估价 '+money(d.mid)+' 元')),
   h('div',{style:{...small,margin:'4px 0 14px'}},'发行价 '+money(d.issue)+' 元　参考区间 '+d.range+' 元'),
   h('div',{style:flex},h('label',null,'价格（元） ',h('input',{style:field,type:'number',min:.01,max:1000000,step:.01,value:price,onChange:e=>setPrice(e.target.value)})),
   h('label',null,'股数 ',h('input',{style:field,type:'number',min:1,max:1e8,step:1,value:qty,onChange:e=>setQty(e.target.value)}))),
   h('input',{'aria-label':'拖动试算价',type:'range',min:1,max,step:1,value:ok?Math.min(max,v):1,onChange:e=>change(+e.target.value),style:{width:'100%',margin:'15px 0',accentColor:'#168674',cursor:'pointer'}}),
   h('div',{style:{...flex,borderRadius:10,background:'color-mix(in srgb,currentColor 5%,transparent)',padding:'10px 12px'},'aria-live':'polite'},
    h('strong',null,ok?d.tiers[level][0]:'请输入有效价格'),
    h('span',null,'较发行价 ',h('b',{style:{color:ink}},ok?sign+((v/d.issue-1)*100).toFixed(2)+'%':'—')),
    h('span',null,'未扣费盈亏 ',h('b',{style:{color:ink,fontSize:17}},!ok?'—':valid?sign+money((v-d.issue)*n)+' 元':'请核对股数'))),
   h('div',{style:{...small,marginTop:14}},'历史分档（元） · '+(d.scope||'按开盘涨幅对照')),
   h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(95px,1fr))',gap:5,marginTop:6}},d.tiers.map(([title,range],i)=>
    h('button',{key:title,style:{...action,padding:'7px 2px',border:'1px solid '+tones[i]+(level===i?'':'44'),background:tones[i]+(level===i?'24':'09')},'aria-pressed':level===i,onClick:()=>change(i?d.cuts[i-1]:d.cuts[0]-1)},h('b',null,(level===i?'✓ ':'')+title),h('div',{style:{fontSize:11}},range)))),
   d.rows.length>1&&h('div',{style:{overflowX:'auto',marginTop:14}},h('table',{style:{width:'100%',borderCollapse:'collapse',fontSize:12}},h('thead',null,h('tr',null,['首日对比','发行价','开盘价','涨跌幅','按此涨幅试算'].map((s,i)=>h('th',{key:s,style:{...cell,textAlign:i?'right':'left'}},s)))),
    h('tbody',null,d.rows.map((r,i)=>h('tr',{key:r.name,style:{fontWeight:i?400:650}},h('td',{style:{...cell,textAlign:'left'},title:r.date},r.name),...[r.base,r.open,r.gain+'%'].map((s,j)=>h('td',{key:j,style:cell},s)),h('td',{style:cell},h('button',{style:action,onClick:()=>change(r.value)},money(r.value)+' 元'))))))),
   d.facts&&h('details',{style:{marginTop:10}},h('summary',{style:{cursor:'pointer'}},'发行指标'),h('div',{style:small},d.facts)),
   h('div',{style:{...small,marginTop:8}},'仅在本条消息内试算。高低估按历史涨幅划分，与模型预测区间分开。'))
 }

 const IPO_PANEL = 'ipo-notes-public-home'
 const IPO_TASKS = [
   { id: 'estimate', title: '开盘估算', desc: '用历史首日涨幅估算区间与盈亏',
     prompt: '帮我估算一只新股的开盘参考价。请先问我股票名称或代码；如果我已经给了发行价，可以直接计算。' },
   { id: 'calendar', title: '新股日历', desc: '查看近期申购、缴款和上市安排',
     prompt: '查看未来七天的新股日历。' },
   { id: 'replay', title: '卖出复盘', desc: '比较上市首日开盘与收盘卖出的盈亏',
     prompt: '请列出最近可复盘的新股，确认持股数量后比较首日开盘和收盘卖出的盈亏。' },
   { id: 'tiers', title: '五档对照', desc: '按发行价和历史涨幅划分五档',
     prompt: '请按发行价列出五档历史开盘涨幅及对应价格区间。如果我还没提供发行价，请先询问。' }
 ]

 const homeStyle = {
   page: { height: '100%', minHeight: 0, width: '100%', overflow: 'auto', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
   inner: { maxWidth: 800, margin: '0 auto', padding: '48px 28px' },
   title: { margin: '0 0 8px', fontSize: 26, lineHeight: 1.3 },
   lead: { margin: '0 0 24px', fontSize: 14, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)' },
   error: { margin: '0 0 16px', color: 'var(--dsw-alias-state-error-primary)' },
   grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, 320px),1fr))', gap: 12 },
   card: {
     display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8,
     textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer',
     padding: 18, borderRadius: 16,
     background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)'
   },
   cardTitle: { fontSize: 17 },
   cardDesc: { fontSize: 13, lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary)' },
   go: { marginTop: 'auto', paddingTop: 8, fontSize: 13, color: 'var(--dsw-alias-brand-primary)' }
 }

 function PanelGlyph({ size = 16 }) {
   return h('svg', {
     width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
     stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
     strokeLinejoin: 'round', 'aria-hidden': 'true'
   },
   h('path', { d: 'M2.5 13.5h11M4 10.5l2.2-2.6 2 1.5 2.3-4 1.9 1.4' }))
 }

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
   const home = ctx.get('remote')?.$host?.home
   const path = home && normalize(home) + '/Documents/打新笔记（公开版）'
   const workspaces = ctx.get('workspaces')
   const workspace = findWorkspace(useList(workspaces?.list), path)
   const sessions = useList(ctx.get('sessions')?.list)
   const recent = useMemo(() => (workspace?.sessionIds ?? [])
     .map(id => ({ id, summary: sessions?.byId?.[id] }))
     .filter(({ summary: s }) => s && !s.blank && s.origin !== 'subagent' && s.origin !== 'side')
     .sort((a,b) => b.summary.updatedAt - a.summary.updatedAt)
     .slice(0, 8), [workspace, sessions])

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
       if (!ui?.startSession) throw Error('请确认侧栏服务已启用，或手动新建「打新笔记（公开版）」会话。')
       if (!path || !workspaces) throw Error('无法定位专用工作区，请重启客户端。')
       const target = workspace ?? await workspaces.create({ path })
       if (!target?.workspaceId) throw Error('请检查文稿目录下的「打新笔记（公开版）」文件夹。')
       await ui.startSession(target.workspaceId, {
         agentPreset: 'ipo-notes-public',
         prompt: task.prompt,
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
     const muted = homeStyle.cardDesc
     if (!path || !workspaces?.list || !sessions?.byId)
       return h('p', { style: muted }, '暂时无法读取最近对话，请查看左侧工作区。')
     if (!recent.length)
       return h('p', { style: muted }, '在上方选择任务并发送第一条消息后，对话会显示在这里。')
     return recent.map(({ id, summary }) => {
       const title = summary.title || summary.displayTitle || '未命名对话'
       const date = new Date(summary.updatedAt)
       const time = Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', {
         year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'
       }) : ''
       return h('button', {
         key:id, type:'button', title, disabled:!!pending, onClick:() => open(null, id),
         style:{ ...homeStyle.card, width:'100%', flexDirection:'row', alignItems:'center',
           padding:'13px 0', border:0, borderBottom:'1px solid var(--dsw-alias-border-l1)',
           borderRadius:0, background:'transparent', fontSize:14 }
       },
       h('span', { style:{ flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' } }, title),
       h('span', { style:muted }, pending === id ? '正在打开…' : time),
       h('span', { 'aria-hidden':true }, '›'))
     })
   }
   return h('section', { style: homeStyle.page, 'aria-label': '打新笔记（公开版）入口' },
     h('div', { style: homeStyle.inner },
       h('h1', { style: homeStyle.title }, '打新笔记（公开版）'),
       h('p', { style: homeStyle.lead }, '首次启用自动同步新股日历和首日行情。可发送「查看新股日历」检查同步进度，或直接输入发行价、卖价与股数试算。'),
       error ? h('p', { role: 'alert', style: homeStyle.error }, error) : null,
       h('div', { style: homeStyle.grid }, IPO_TASKS.map(task =>
         h('button', { key: task.id, type: 'button', disabled: !!pending, style: homeStyle.card, onClick: () => open(task) },
           h('strong', { style: homeStyle.cardTitle }, task.title),
           h('span', { style: homeStyle.cardDesc }, task.desc),
           h('span', { style: homeStyle.go }, pending === task.id ? '正在打开…' : '填写问题 →')))),
       h('h2', { style:{ margin:'32px 0 6px', fontSize:18 } }, '最近对话'),
       history()
     ))
 }

 return { inject: ['slots'], apply(ctx) {
   ctx.slots.inject('conversation.chat.turnTail', () =>
     ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'dsh-ipo-notes-public/price' }, Tail))

   ctx.slots.inject('main', () =>
     ctx.slots.register({ name: 'main', key: IPO_PANEL }, () => h(Home, { ctx })))

   ctx.slots.inject('sidebar.panellist', () =>
     ctx.slots.register(
       { name: 'sidebar.panellist', id: IPO_PANEL, order: 35, label: () => '打新笔记（公开版）' },
       props => h(PanelGlyph, { size: props && props.size })))
 }}
}})
