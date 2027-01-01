import {useState} from 'react'
import {Popover} from 'radix-ui'
import {type EvalRun,finishedCaseCount,caseConclusion} from '@/services/evaluation'

/** 对齐 Build 的分段进度、阶段统计及逐例跳转。进度条右端写已处理数，下方是图例；子状态只显示在状态徽章旁。 */
export function ReportProgress({run,onCase,inList=false,container}:{run:EvalRun;inList?:boolean;onCase:(id:string)=>void;container?:HTMLElement|null}) {
 const [open,setOpen]=useState(false)
 // 进度条只体现未执行、执行中、评分中；用例结论只有通过 / 未通过 / 执行失败 / 未执行。排队中的用例也算未执行。
 const stage=(r:EvalRun['results'][number])=>r.judging?'judging':r.status==='pending'?'pending':r.status==='running'?'running':caseConclusion(r).kind==='error'?'blocked':caseConclusion(r).kind==='skipped'?'pending':caseConclusion(r).kind
 const labels:Record<string,string>={pass:'通过',fail:'未通过',blocked:'执行失败',judging:'评分中',running:'执行中',pending:'未执行'}
 const stages=Object.entries(labels).map(([key,label])=>({key,label,count:run.results.filter(r=>stage(r)===key).length})).filter(s=>s.count)
 const completion=`已处理 ${finishedCaseCount(run)}/${run.results.length}`
 return <Popover.Root open={open} onOpenChange={setOpen}><Popover.Trigger className={inList ? "eval-report-progress eval-report-list-progress" : "eval-report-progress"} aria-label={`评测进度，${completion}`}>
 <span className="eval-report-progress-track" role="progressbar" aria-label="评测进度" aria-valuemin={0} aria-valuemax={run.results.length} aria-valuenow={finishedCaseCount(run)}>{stages.map(s=><span key={s.key} className="eval-report-progress-segment" data-stage={s.key} style={{flexGrow:s.count}}/>)}</span>
 <span className="eval-report-progress-count">{finishedCaseCount(run)}/{run.results.length}</span>
 <span className="eval-report-progress-legend"><span className="eval-report-progress-title">用例进度</span>{stages.map(s=><span key={s.key} data-stage={s.key}>{s.label} {s.count}</span>)}</span>
 </Popover.Trigger><Popover.Portal container={container ?? undefined}><Popover.Content className="eval-report-progress-tooltip" sideOffset={6} align="start" aria-label="评测进度" onOpenAutoFocus={e=>e.preventDefault()}>
 {/* 下拉框按图例的阶段和顺序分组，不再重复列计数；组标题和图例同色同字。 */}
 <div className="eval-report-progress-groups">{stages.map(s=><section key={s.key} className="eval-report-progress-group" data-stage={s.key}>
 <h4 className="eval-report-progress-group-title"><span>{s.label}</span><span className="eval-report-progress-group-count">{s.count}</span></h4>
 <ul className="eval-report-progress-cases">{run.results.filter(r=>stage(r)===s.key).map(r=><li key={r.id}><button type="button" title={`${r.code} ${r.name}`} onClick={()=>{setOpen(false);onCase(r.id)}}><span className="eval-report-progress-case-code">{r.code}</span><span className="eval-report-progress-case-name">{r.name}</span></button></li>)}</ul>
 </section>)}</div>
 </Popover.Content></Popover.Portal></Popover.Root>
}
