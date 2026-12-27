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
const path='/home/test/Documents/打新笔记（公开版）'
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
 const buttons=()=>home().filter(n=>n?.type==='button')
 return {slots,renderNode,home,buttons,dirty:()=>dirty,unmount:()=>stops.forEach(stop=>stop())}
}

test('侧栏与主页关联，保留回答试算卡',()=>{
 const pkg=JSON.parse(readFileSync(new URL('./package.json',import.meta.url)))
 assert(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
 const {slots}=client()
 const side=slots['sidebar.panellist']
 assert.equal(side.meta.label(),'打新笔记（公开版）')
 assert.equal(side.meta.id,'ipo-notes-public-home')
 assert.equal(slots.main.meta.key,side.meta.id)
 assert.equal(slots['conversation.chat.turnTail'].meta.id,'dsh-ipo-notes-public/price')
 const icon=side.fn({size:18})
 assert.equal(icon.type(icon.props).props.width,18)
})

test('四个任务各预填一次，只追加草稿',async()=>{
 const calls=[]
 const {buttons}=client({startSession:(...args)=>calls.push(args)})
 const tasks=[['开盘估算','开盘参考价'],['新股日历','未来七天'],['卖出复盘','持股数量'],['五档对照','五档历史']]
 assert.equal(buttons().length,4)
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
 assert(existsSync(join(home,'Documents','打新笔记（公开版）')))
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
 const titles=()=>ui.buttons().slice(4).map(b=>b.props.title)
 assert.deepEqual(titles(),['最新会话','记录7','记录6','记录5','记录4','记录3','记录2','记录1'])
 assert.equal(calls.length,0)
 await ui.buttons()[4].props.onClick()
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
