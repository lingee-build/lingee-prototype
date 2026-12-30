import { observeReportViewport } from './report-viewport'
import { useEffect, useRef, useState } from 'react'

/** Build 的不透明源沙箱协议；仅补充恢复键盘焦点的权限，不开放同源访问。 */
export function ReportPreview({html,focusCaseIndex=-1,focusSession,onSession,onCase}:{html:string;focusCaseIndex?:number;focusSession?:string;onSession?:(id:string)=>void;onCase?:(index:number)=>void}) {
  const [initial]=useState(html)
  const displayed = useRef(initial)
  const frame=useRef<HTMLIFrameElement>(null)
  const [ready,setReady]=useState(false)
  useEffect(() => frame.current ? observeReportViewport(frame.current) : undefined, [])
  const updateId = useRef(0)
  const fallback = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(fallback.current), [])
  useEffect(()=>{
    if (!ready || displayed.current === html) return
    const start=html.indexOf('<main class="main">'), end=html.indexOf('</main>')
    const view = frame.current?.contentWindow
    if (view && start >= 0 && end >= start) {
      clearTimeout(fallback.current)
      fallback.current = setTimeout(() => { if (frame.current) frame.current.srcdoc = html }, 1000)
      view.postMessage({ type: 'evaluation-preview', updateId: ++updateId.current, body: html.slice(start, end + 7) }, '*')
      displayed.current = html
    }
  },[html,ready])
  useEffect(()=>{if(!ready)return;if(focusSession){if(focusCaseIndex>=0)frame.current?.contentWindow?.postMessage({type:'evaluation-focus-case',index:focusCaseIndex},'*');frame.current?.contentWindow?.postMessage({type:'evaluation-focus-session'},'*')}else if(focusCaseIndex>=0)frame.current?.contentWindow?.postMessage({type:'evaluation-focus-case',index:focusCaseIndex},'*')},[focusCaseIndex,focusSession,ready])
  useEffect(()=>{
    const listener=(e:MessageEvent)=>{if(e.source===frame.current?.contentWindow && e.data?.type==='evaluation-case-open' && Number.isInteger(e.data.index)){onCase?.(e.data.index);return}if(e.source===frame.current?.contentWindow && e.data?.type === 'evaluation-preview-applied' && e.data.updateId === updateId.current) clearTimeout(fallback.current); if(e.source===frame.current?.contentWindow && e.data?.type==='evaluation-session-open' && typeof e.data.sessionId==='string')onSession?.(e.data.sessionId)}
    window.addEventListener('message',listener);return()=>window.removeEventListener('message',listener)
  },[onSession,onCase])
  return <iframe ref={frame} className="eval-report-frame" title="评测报告" sandbox="allow-scripts" allow="focus-without-user-activation *" srcDoc={initial} onLoad={()=>setReady(true)}/>
}
