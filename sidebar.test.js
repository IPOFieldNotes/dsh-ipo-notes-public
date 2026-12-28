// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
const dir=mkdtempSync(join(tmpdir(),'ipo-chat-'))
process.env.IPO_NOTES_STATE_DIR=dir
test.after(()=>rmSync(dir,{recursive:true,force:true}))
function flatten(n){return n?.children?[n,...n.children.flatMap(flatten)]:[n]}
const path='/home/test/Documents/打新笔记'
function client(service, overrides={}){
 const services={
  uiWorkspace:service, remote:{$host:{home:'/home/test/'}},
  workspaces:{list:{getSnapshot:()=>({items:[]})},create:({path:dir})=>{
   assert.equal(dir,path)
   return {workspaceId:'ipo'}
  }},
  sessions:{list:{getSnapshot:()=>({byId:{}})}},
  ...overrides
 }
 const stops=[]
 let dirty=false
 let loader
 runInNewContext(readFileSync(new URL('./client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:x=>loader=x}}})
 const state=[]
 let i=0
 const react={useSyncExternalStore:(subscribe,read)=>{
  const k=i++
  stops[k]??=subscribe(()=>{dirty=true})
  return read()
 },useMemo:f=>f(),useRef:v=>state[i++]??={current:v},useState:v=>{const k=i++;return [state[k]??v,x=>state[k]=x]},createElement:(type,props,...children)=>({type,props,children:children.flat()})}
 const slots={}
 loader.factory(()=>react).apply({
  get(name){assert(Object.hasOwn(services,name));return services[name]},
  slots:{
   inject:(name,f)=>f(),
   register(meta,fn){assert(!slots[meta.name]);slots[meta.name]={meta,fn}}
  }
 })
 function renderNode(node){i=0;return flatten(node.type(node.props))}
 const home=()=>renderNode(slots.main.fn())
 const buttons=()=>home().filter(n=>n?.type==='button'&&n.props.type!=='submit')
 return {slots,renderNode,home,buttons,dirty:()=>dirty,unmount:()=>stops.forEach(stop=>stop())}
}

test('侧栏与主页关联，保留回答试算卡',()=>{
 const pkg=JSON.parse(readFileSync(new URL('./package.json',import.meta.url)))
 assert(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
 const {slots}=client()
 const side=slots['sidebar.panellist']
 assert.equal(side.meta.label(),'打新笔记')
 assert.equal(side.meta.id,'ipo-notes-public-home')
 assert.equal(slots.main.meta.key,side.meta.id)
 assert.equal(slots['conversation.chat.turnTail'].meta.id,'dsh-ipo-notes-public/price')
 const icon=side.fn({size:18})
 assert.equal(icon.type(icon.props).props.width,18)
})

test('仅展示两个主要任务，各预填一次，只追加草稿',async()=>{
 const calls=[]
 const {buttons}=client({startSession:(...args)=>calls.push(args)})
 const tasks=[['开盘估算','开盘参考价'],['新股日历','未来七天']]
 assert.equal(buttons().length,2)
 assert.equal(calls.length,0)
 for(const [i,[label,keyword]] of tasks.entries()){
  const button=buttons()[i]
  assert(flatten(button).includes(label))
  await button.props.onClick()
  assert.equal(calls.length,i+1)
  const [workspace,options]=calls[i]
  assert.equal(workspace,'ipo')
  assert(options.prompt.includes(keyword))
  assert.deepEqual({...options},{agentPreset:'ipo-notes-public',prompt:options.prompt,whenDraftExists:'append'})
 }
})

test('导航服务缺失时显示提示',async()=>{
 const {buttons,home}=client()
 await buttons()[0].props.onClick()
 assert.match(home().find(n=>n?.props?.role==='alert').children[0],/手动新建/)
})

test('打开中阻止重复点击，失败可重试',async()=>{
 let calls=0
 const {buttons,home}=client({async startSession(){if(++calls===1)throw Error('暂不可用')}})
 const click=buttons()[0].props.onClick
 const pending=click()
 assert(buttons().every(b=>b.props.disabled))
 await Promise.all([pending,click()])
 assert.equal(calls,1)
 assert(home().some(n=>typeof n==='string'&&n.includes('暂不可用')))
 await buttons()[1].props.onClick()
 assert.equal(calls,2)
 assert(!home().some(n=>n?.props?.role==='alert'))
})

test('宿主启动时可重复准备专用目录',async()=>{
 const {execFileSync}=await import('node:child_process')
 const home=mkdtempSync(join(dir,'home-'))
 execFileSync(process.execPath,['--input-type=module','-e',
  "import {apply} from './host.js'; await apply(); await apply()"],
  {cwd:new URL('.',import.meta.url),env:{...process.env,HOME:home,USERPROFILE:home}})
 assert(existsSync(join(home,'Documents','打新笔记')))
})

function store(snapshot){
 const listeners=new Set()
 return {getSnapshot:()=>snapshot,subscribe:f=>{listeners.add(f);return ()=>listeners.delete(f)},
  update(next){snapshot=next;listeners.forEach(f=>f())},listeners}
}

test('只显示专用目录最近八条主对话，复用工作区，继续对话，响应删除并解除订阅',async()=>{
 const byId=Object.fromEntries(Array.from({length:12},(_,i)=>['s'+i,{title:'记录'+i,updatedAt:i+1}]))
 byId.s11.blank=true
 byId.s10.origin='side'
 byId.s9.origin='subagent'
 byId.s8={displayTitle:'最新会话',updatedAt:9}
 const workspace={path:path+'/',workspaceId:'existing',sessionIds:[...Object.keys(byId),'missing']}
 byId.other={title:'其他项目',updatedAt:99}
 const other={path:path+'备份',sessionIds:['other']}
 const workspaces=store({items:[other,workspace]})
 const sessions=store({byId})
 const calls=[]
 const ui=client({openSession:id=>calls.push(['open',id]),startSession:id=>calls.push(['start',id])},
  {workspaces:{list:workspaces},sessions:{list:sessions}})
 const titles=()=>ui.buttons().slice(2).map(b=>b.props.title)
 assert.deepEqual(titles(),['最新会话','记录7','记录6','记录5','记录4','记录3','记录2','记录1'])
 assert.equal(calls.length,0)
 await ui.buttons()[2].props.onClick()
 await ui.buttons()[0].props.onClick()
 assert.deepEqual(calls,[['open','s8'],['start','existing']])
 sessions.update({byId:{...byId,s8:undefined}})
 assert(ui.dirty())
 assert.equal(titles()[0],'记录7')
 workspaces.update({items:[other]})
 assert.deepEqual(titles(),[])
 for(const list of [sessions,workspaces])assert.equal(list.listeners.size,1)
 ui.unmount()
 for(const list of [sessions,workspaces])assert.equal(list.listeners.size,0)
})

test('无法建立专用工作区时不回落到其他项目',async()=>{
 for(const overrides of [{remote:undefined},{workspaces:{create:async()=>({})}},
  {workspaces:{create:async()=>{throw Error('不可用')}}}]){
  let called=false
  const ui=client({startSession(){called=true}},overrides)
  await ui.buttons()[0].props.onClick()
  assert(!called)
  assert(ui.home().some(n=>n?.props?.role==='alert'))
 }
})

test('输入股票后选择任务带入上下文，回车仅预填草稿',async()=>{
 const calls=[]
 const ui=client({startSession:(id,opts)=>calls.push(opts)})
 const input=ui.home().find(n=>n?.props?.['aria-label']==='股票名称、代码或问题')
 input.props.onChange({target:{value:'  宇隆科技，500股 '}})
 await ui.buttons()[0].props.onClick()
 assert.match(calls[0].prompt,/^宇隆科技，500股\n请估算/)
 await ui.home().find(n=>n?.type==='form').props.onSubmit({preventDefault(){}})
 assert.equal(calls[1].prompt,'宇隆科技，500股')
 assert.equal(calls[1].whenDraftExists,'append')
})
test('沿用旧目录，搜索八条以外的历史记录',async()=>{
 const ids=Array.from({length:12},(_,i)=>String(i))
 const byId=Object.fromEntries(ids.map((id,i)=>[id,{title:'研报'+id,updatedAt:i}]))
 const calls=[]
 const ui=client({startSession:id=>calls.push(id)},{
  workspaces:{list:store({items:[{workspaceId:'legacy',path:path+'（公开版）',sessionIds:ids}]})},
  sessions:{list:store({byId})}
 })
 ui.home().find(n=>n?.props?.['aria-label']==='搜索历史对话').props.onChange({target:{value:'研报0'}})
 assert.deepEqual(ui.buttons().slice(2).map(b=>b.props.title),['研报0'])
 await ui.buttons()[0].props.onClick()
 assert.deepEqual(calls,['legacy'])
})
test('试算卡快捷股数、亏损及恢复初始价格和股数',()=>{
 const {slots,renderNode}=client()
 const text='**示例首日开盘参考价约 30.00 元**，参考区间 25.00～35.00 元（发行价 20.00 元）。\n试算 500 股\n若开盘 25.00 元\n**历史开盘价格分档（元）** · 20 只\n- 明显低估 低于 10\n- 相对低估 10～15\n- 合理 15～25\n- 相对高估 25～35\n- 明显高估 35 及以上'
 const root={call:{name:'ipo_public_open_estimate'},content:[{type:'text',text}]}
 const nodes=new Map([[1,{kind:'tool-call',location:{turn:{turn:1}},data:{root}}]])
 const card=slots['conversation.chat.turnTail'].fn({turn:{turn:1,end:{}},useChat:f=>f({nodes})})
 const render=()=>renderNode(card)
 const click=name=>render().find(n=>n?.type==='button'&&flatten(n).includes(name)).props.onClick()
 const checkColor=color=>{
  const tree=render()
  for(const key of ['strong','b'])assert(tree.some(n=>n?.type===key&&n.props?.style?.color===color))
  assert.equal(tree.find(n=>n?.props?.type==='range').props.style.accentColor,color)
 }
 checkColor('#d11d32')
 assert(render().includes('+2,500.00'))
 click('1000 股')
 assert(render().includes('+5,000.00'))
 render().find(n=>n?.props?.type==='range').props.onChange({target:{value:'1800'}})
 assert(render().includes('-2,000.00'))
 checkColor('#087842')
 render().find(n=>n?.props?.type==='range').props.onChange({target:{value:'2000'}})
 checkColor('#68717d')
 assert(render().includes('0.00%'))
 click('恢复初始值')
 assert(render().includes('+2,500.00'))
})

test('首页展示离线小牛，图形与插件图标一致',()=>{
 const img=client().home().find(n=>n?.props?.className==='ipo-art')
 assert.equal(img.type,'img')
 assert.match(img.props.src,/^data:image\/svg\+xml/)
 const svg=decodeURIComponent(img.props.src.split(',')[1])
 const icon=readFileSync(new URL('./icon.svg',import.meta.url),'utf8')
 assert.equal(svg,icon.replace(/<rect .*\n/,'').replace(/<!--.*-->/,'').trim())
})

test('独立试算页以发行价为基准，涨红跌绿，持平和空值为灰',()=>{
 const page=readFileSync(new URL('./price.html',import.meta.url),'utf8')
 const elements={}
 const el=id=>elements[id]??={style:{},validity:{valid:true}}
 const price=el('price')
 el('qty').valueAsNumber=500
 const tiers=Array.from({length:5},()=>({setAttribute(){}}))
 const script=page.split('<script>')[1].split('</script>')[0].replace('{{json}}',JSON.stringify({
  cuts:[10,15,25,30],levels:['a','b','c','d','e'],issue:20,initial:20,mid:20
 }))
 runInNewContext(script,{document:{getElementById:el,querySelectorAll:s=>s==='.tier'?tiers:[]},getComputedStyle:()=>({color:'inherit'})})
 for(const [v,expected] of [[21,'up'],[19,'down'],[20,'flat'],[NaN,'flat']]){
  price.valueAsNumber=v
  price.oninput()
  for(const id of ['profit','gain'])assert.equal(el(id).className,expected)
 }
 assert(page.includes('.up{color:#d11d32}.down{color:#087842}'))
})
