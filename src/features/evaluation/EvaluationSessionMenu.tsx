import { evaluationErrorText } from "@/services/evaluation-text"
import {useState} from 'react'
import {DropdownMenu,Icon,showToast} from '@/ui'
import type {Message,Session} from '@/mock/types'

export function EvaluationSessionMenu({session,messages,objectId,ensureSession,onNew,onRename}:{session:Session;messages:Message[];objectId:string;ensureSession:()=>Promise<Session>;onNew:()=>void;onRename:(id:string)=>void}) {
  const [busy,setBusy]=useState(false)
  const markdown=(title:string)=>`# ${title}\n\n`+messages.map(message=>`## ${message.role==='user'?'用户':'助手'}\n\n`+message.parts.filter(part=>part.type==='text').map(part=>part.text).join('\n\n')).join('\n\n')
  async function perform(action:(current:Session)=>Promise<void>|void,success?:string) {
    if(busy)return
    setBusy(true)
    try {await action(await ensureSession());if(success)showToast({title:success,variant:'success'})}
    catch(error){showToast({title:evaluationErrorText(error,'操作失败，请稍后重试'),variant:'error'})}
    finally{setBusy(false)}
  }
  const item=(icon:'play-circle'|'pencil'|'dev'|'copy'|'export',label:string,onSelect:()=>void,disabled=false)=><DropdownMenu.Item disabled={disabled} onSelect={onSelect}><Icon name={icon} size="small"/><DropdownMenu.ItemLabel>{label}</DropdownMenu.ItemLabel></DropdownMenu.Item>
  return <DropdownMenu placement="bottom-start" gutter={4}>
    <DropdownMenu.Trigger className="eval-session-menu-trigger" aria-label="评测会话菜单"><Icon name="dot-grid" size="small"/></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className="session-menu-content eval-session-menu-content">
      {item('play-circle','新建会话',onNew,busy||session.status==='running')}
      {item('pencil','重命名会话',()=>void perform(current=>onRename(current.id)),busy)}
      <DropdownMenu.Separator/>
      {item('dev','复制会话 ID',()=>void perform(current=>navigator.clipboard.writeText(current.id),'会话 ID 已复制'),busy)}
      {item('copy','复制为 Markdown',()=>void perform(current=>navigator.clipboard.writeText(markdown(current.title)),'会话已复制为 Markdown'),busy)}
      <DropdownMenu.Separator/>
      {item('export','导出诊断日志',()=>void perform(async current=>{
        const {default:JSZip}=await import('jszip');const zip=new JSZip()
        zip.file('diagnostic.json',JSON.stringify({source:'prototype',engineLogsAvailable:false,sessionId:current.id,objectId,status:current.status,exportedAt:Date.now()},null,2))
        zip.file('conversation.md',markdown(current.title))
        const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));const link=document.createElement('a');link.href=url;link.download=`session-diagnostic-${current.id}.zip`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
      },'诊断日志已导出'),busy)}
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu>
}
