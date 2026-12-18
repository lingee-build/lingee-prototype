import {useState} from 'react'
import {DropdownMenu,Icon,showToast} from '@/ui'
import {useT} from '@/i18n'
import type {Message,Session} from '@/mock/types'

export function EvaluationSessionMenu({session,messages,objectId,ensureSession,onNew,onRename}:{session:Session;messages:Message[];objectId:string;ensureSession:()=>Promise<Session>;onNew:()=>void;onRename:(id:string)=>void}) {
  const t=useT()
  const [busy,setBusy]=useState(false)
  const markdown=(title:string)=>`# ${title}\n\n`+messages.map(message=>`## ${message.role==='user'?t('proto.evalUi.chat.roleUser'):t('proto.evalUi.chat.roleAssistant')}\n\n`+message.parts.filter(part=>part.type==='text').map(part=>part.text).join('\n\n')).join('\n\n')
  async function perform(action:(current:Session)=>Promise<void>|void,success?:string) {
    if(busy)return
    setBusy(true)
    try {await action(await ensureSession());if(success)showToast({title:success,variant:'success'})}
    catch(error){showToast({title:error instanceof Error?error.message:t('proto.evalUi.actionFailed'),variant:'error'})}
    finally{setBusy(false)}
  }
  const item=(icon:'play-circle'|'pencil'|'dev'|'copy'|'export',label:string,onSelect:()=>void,disabled=false)=><DropdownMenu.Item disabled={disabled} onSelect={onSelect}><Icon name={icon} size="small"/><DropdownMenu.ItemLabel>{label}</DropdownMenu.ItemLabel></DropdownMenu.Item>
  return <DropdownMenu placement="bottom-start" gutter={4}>
    <DropdownMenu.Trigger className="eval-session-menu-trigger" aria-label={t('proto.evalUi.chat.menuAria')}><Icon name="dot-grid" size="small"/></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className="session-menu-content eval-session-menu-content">
      {item('play-circle',t('proto.evalUi.chat.newSession'),onNew,busy||session.status==='running')}
      {item('pencil',t('proto.evalUi.chat.renameSession'),()=>void perform(current=>onRename(current.id)),busy)}
      <DropdownMenu.Separator/>
      {item('dev',t('proto.evalUi.chat.copySessionId'),()=>void perform(current=>navigator.clipboard.writeText(current.id),t('proto.evalUi.chat.sessionIdCopied')),busy)}
      {item('copy',t('proto.evalUi.chat.copyMarkdown'),()=>void perform(current=>navigator.clipboard.writeText(markdown(current.title)),t('proto.evalUi.chat.sessionCopied')),busy)}
      <DropdownMenu.Separator/>
      {item('export',t('proto.evalUi.run.exportDiagnostic'),()=>void perform(async current=>{
        const {default:JSZip}=await import('jszip');const zip=new JSZip()
        zip.file('diagnostic.json',JSON.stringify({source:'prototype',engineLogsAvailable:false,sessionId:current.id,objectId,status:current.status,exportedAt:Date.now()},null,2))
        zip.file('conversation.md',markdown(current.title))
        const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));const link=document.createElement('a');link.href=url;link.download=`session-diagnostic-${current.id}.zip`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
      },t('proto.evalUi.report.diagnosticExported')),busy)}
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu>
}
