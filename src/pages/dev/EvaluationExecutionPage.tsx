import {useEffect,useState} from 'react'
import {useNavigate,useParams,useSearchParams} from 'react-router'
import {loadSalesEvaluationDemo} from '@/services/evaluation'
import {hydrateExecutionSession} from '@/services/evaluation-execution-session'
import {Button} from '@/ui'
import {useT} from '@/i18n'

/** 兼容已发布的报告链接，进入与 Build 相同的普通会话工作区。 */
export function Component() {
  const t=useT()
  const {mode,objectId,runId,sessionId}=useParams(),[query]=useSearchParams(),navigate=useNavigate()
  const [missing,setMissing]=useState(false)
  const search=query.toString()
  useEffect(()=>{
    let active=true
    void (async()=>{
      if(!mode||!objectId||!runId||!sessionId){setMissing(true);return}
      await loadSalesEvaluationDemo(`${mode}:${objectId}`)
      if(!active)return
      const session=hydrateExecutionSession(`${mode}:${objectId}`,runId,sessionId)
      if(!session){setMissing(true);return}
      const next=new URLSearchParams(search);next.set('reportKind',mode);next.set('reportTarget',objectId);next.set('reportRun',runId)
      navigate(`/p/${encodeURIComponent(session.projectId)}/session/${encodeURIComponent(session.id)}?${next}`,{replace:true})
    })()
    return()=>{active=false}
  },[mode,objectId,runId,sessionId,search,navigate])
  return <div className="p-6" role="status">{missing?<><Button variant="ghost" icon="arrow-left" onClick={()=>navigate(`/dev/${mode}/${encodeURIComponent(objectId??'')}/evaluation?${search}`)}>{t('proto.evalUi.executionPage.back')}</Button><p>{t('proto.evalUi.executionPage.missing')}</p></>:t('proto.evalUi.executionPage.opening')}</div>
}
