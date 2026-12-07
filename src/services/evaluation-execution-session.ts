import type {Message,Part,Session,ToolPart} from '@/mock/types'
import {db} from '@/mock/db'
import {devStore} from '@/mock/dev-store'
import {useSync} from '@/stores/sync'
import {useEvaluation,type EvalRun} from './evaluation'
import {buildReportData} from '@/features/evaluation/report-document'
import {evidenceFields} from '@/vendor/build-evaluation/evidence-fields'

const object=(value:unknown):Record<string,unknown>|undefined=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined
const text=(value:unknown)=>typeof value==='string'?value:JSON.stringify(value,null,2)
/** 只回放冻结记录，保留工具输入/输出与回复原文，不由评分结论补造轨迹。 */
export function executionMessages(run:EvalRun,sessionId:string):Message[] {
  const report=buildReportData(run),entry=report.cases.find(item=>item.sessionId===sessionId)
  if(!entry)return []
  return entry.evidence.flatMap(turn=>{
    const input=turn.input ?? turn.records.find(record=>record.kind==='input')?.value
    const start=entry.startedAt ?? run.started,end=entry.endedAt ?? run.ended ?? start
    const tools:Part[]=turn.records.flatMap<Part>(record=>{
      const value=object(record.value),state=object(value?.state)
      if(record.kind==='tool'&&typeof value?.tool==='string'){
        const name=value.tool;const tool:ToolPart['tool']=/skill|技能/i.test(name)?'skill':(['read','write','edit','bash','grep','websearch'].includes(name)?name as ToolPart['tool']:'mcp')
        return [{id:record.id,type:'tool',tool,title:name,detail:state?.input===undefined?undefined:text(state.input),output:state?.output===undefined?(state?.error===undefined?undefined:text(state.error)):text(state.output),state:state?.error?'error':'completed'} satisfies ToolPart]
      }
      if(record.kind==='clarification'){
        const fields=evidenceFields(record.kind,record.value)
        if(!fields.length)return []
        return [{id:record.id,type:'tool',tool:'question',title:'澄清回复',output:fields.map(f=>`${f.label}：${f.text}`).join('\n'),questionAnswers:fields.filter(f=>f.label==='实际追问').map((f,i)=>({question:f.text,answers:fields.filter(f=>f.label==='自动回复')[i]?.text?[fields.filter(f=>f.label==='自动回复')[i].text]:[]})),state:'completed'} satisfies ToolPart]
      }
      return []
    })
    const parts:Part[]=[...tools,...(typeof turn.reply==='string'&&turn.reply?[{id:turn.id+'-reply',type:'text' as const,text:turn.reply}]:[])]
    return [
      ...(typeof input==='string'?[{id:turn.id+'-user',sessionId,role:'user' as const,time:{created:start,completed:start},parts:[{id:turn.id+'-input',type:'text' as const,text:input}]}]:[]),
      ...(parts.length?[{id:turn.id+'-assistant',sessionId,role:'assistant' as const,model:run.models?.execution.id,time:{created:start,completed:end},parts}]:[]),
    ]
  })
}
export function hydrateExecutionSession(objectId:string,runId:string,sessionId:string):Session|undefined {
  const run=useEvaluation.getState().runs[objectId]?.find(item=>item.id===runId)
  if(!run)return
  const entry=buildReportData(run).cases.find(item=>item.sessionId===sessionId)
  const [kind,id]=objectId.split(':');const target=kind==='skill'?devStore.skills.find(x=>x.id===id):devStore.agents.find(x=>x.id===id)
  if(!entry||!target)return
  const existing=db.sessions.find(item=>item.id===sessionId)
  const session:Session=existing??{id:sessionId,projectId:target.projectId,title:`评测 · ${entry.content.name} · ${run.code}`,status:'idle',time:{created:entry.startedAt??run.started,updated:entry.endedAt??run.ended??run.started}}
  if(!existing){db.sessions.push(session);db.messages.push(...executionMessages(run,sessionId))}
  useSync.getState().apply({type:'session.updated',session})
  if(!existing||!useSync.getState().messages[sessionId])useSync.setState(state=>({messages:{...state.messages,[sessionId]:db.messages.filter(item=>item.sessionId===sessionId)}}))
  return session
}
