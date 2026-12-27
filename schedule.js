// SPDX-License-Identifier: MIT
import {sync} from './sync.js'
import {load} from './state.js'

export function due(now,at){
 const stamp=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(now)
 const [day,time]=stamp.split(' ')
 const slots=['07:30','09:05','12:15','18:30','21:30']
 const target=slots.filter(t=>t<=time).pop()
 const cutoff=target?Date.parse(day+'T'+target+':00+08:00'):Date.parse(day+'T21:30:00+08:00')-86400000
 return !at||Date.parse(at)<cutoff
}
export function start(){
 let busy=false,last=0,retry=false
 const controller=new AbortController()
 const tick=async()=>{
  if(busy||Date.now()-last<900000)return
  busy=true
  try{
   const {at,pending}=load('watch.json')
   if(retry||pending||due(new Date(),at)){last=Date.now();retry=(await sync(controller.signal)).includes('未完全更新')}
  }catch(e){retry=true;console.warn('新股日历未更新',e.cause?.code||e.message)}
  finally{busy=false}
 }
 const handle=setInterval(tick,60000)
 handle.unref?.()
 tick()
 return ()=>{clearInterval(handle);controller.abort()}
}
