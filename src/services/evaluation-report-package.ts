import type {EvalAttachment,EvalRun} from './evaluation'
import {turnsOf} from './evaluation'
import {readAttachmentBytes} from './evaluation-attachments'
import {buildReportData,buildReportDocument} from '@/features/evaluation/report-document'

/** 下载预览与 ZIP 使用同一个冻结清单，附件仅在准备阶段读取一次。 */
export async function prepareEvaluationReportPackage(run: EvalRun, savedAt: number, read = readAttachmentBytes) {
  const report = buildReportData(run)
  const files: Record<string,string | Uint8Array<ArrayBuffer>> = {
    'report.html':buildReportDocument(run),
    'report.json':JSON.stringify({schemaVersion:1,id:run.id,...report},null,2),
    'policy/scoring.json':JSON.stringify(run.scoring ?? report.scoringPolicy ?? {version:'Lingee-eval v1.0'},null,2),
  }
  const omitted: string[] = []
  const safe = (name:string) => name.replace(/[/\\\x00-\x1f]/g,'_').replace(/^\.+$/,'_') || 'attachment'
  const cases = run.caseSnapshot?.cases ?? run.results
  for (const item of cases) files[`inputs/cases/${safe(item.id)}.json`] = JSON.stringify(item,null,2)
  const attachments = new Map(cases.flatMap(item => [...item.attachments ?? [],...turnsOf(item).flatMap(turn => turn.attachments)]).map(file => [file.id,file]))
  for (const [id,name] of Object.entries(report.attachmentNames ?? {}))
    if (!attachments.has(id)) attachments.set(id,{id,name,data:'',size:0} satisfies EvalAttachment)
  for (const file of attachments.values()) {
    const path = `inputs/attachments/${safe(file.id)}/${safe(file.name)}`
    try { files[path] = await read(file) }
    catch { omitted.push(path) }
  }
  report.cases.forEach((item,index) => {
    const id = safe(cases[index]?.id ?? item.code)
    item.evidence.forEach(evidence => evidence.artifacts?.forEach(artifact => {
      const path = `artifacts/${id}/${evidence.turn}/${artifact.path.split(/[/\\]/).filter(part => part && part!=='.' && part!=='..').map(safe).join('/') || 'artifact'}`
      if (artifact.text === undefined) { omitted.push(path); return }
      files[path] = artifact.text
    }))
  })
  const hashes = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([path,value]) => {
    const data = typeof value === 'string' ? new TextEncoder().encode(value) : value
    const digest = await crypto.subtle.digest('SHA-256',data)
    return [path,Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('')]
  })))
  files['manifest.json'] = JSON.stringify({schemaVersion:1,runId:run.id,code:run.code,revision:report.revision,savedAt,files:hashes,omitted},null,2)
  return {files,omitted,attachments:Object.keys(files).filter(path => path.startsWith('inputs/attachments/')).length,
    artifacts:Object.keys(files).filter(path => path.startsWith('artifacts/')).length}
}
