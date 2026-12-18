import {useState} from 'react'
import {prepareEvaluationReportPackage} from '@/services/evaluation-report-package'
import {Button, Dialog, Icon} from '@/ui'
import {useT} from '@/i18n'
import {type EvalRun} from '@/services/evaluation'
import {buildReportData} from './report-document'

type Node = {name:string;path:string;count:number;children:Map<string,Node>}
function tree(paths:string[]) {
  const root:Node={name:'',path:'',count:0,children:new Map()}
  for(const file of paths){let parent=root;for(const name of file.split('/')){let node=parent.children.get(name);if(!node){node={name,path:parent.path?parent.path+'/'+name:name,count:0,children:new Map()};parent.children.set(name,node)}node.count++;parent=node}}
  return root
}
function FileTree({node}:{node:Node}) {return <ul className="eval-download-tree">{[...node.children.values()].sort((a,b)=>Number(!!b.children.size)-Number(!!a.children.size)||a.name.localeCompare(b.name)).map(child=><li key={child.path}>{child.children.size?<details open={child.path==='inputs'||child.path==='artifacts'}><summary><Icon name="folder" size="small"/><bdi>{child.name}/</bdi><span className="eval-muted">({child.count})</span></summary><FileTree node={child}/></details>:<span className="eval-download-file"><bdi>{child.name}</bdi></span>}</li>)}</ul>}
/** 清单和下载共用同一个冻结内容，预览后不再读取活动运行。 */
export function EvaluationReportDownload({run,archivedAt,contents,close}:{run:EvalRun;archivedAt?:number;contents:Awaited<ReturnType<typeof prepareEvaluationReportPackage>>;close:()=>void}) {
  const t = useT()
  const [snapshot]=useState(()=>structuredClone(run))
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const files=contents.files
  const omitted=contents.omitted
  return <Dialog title={t("proto.evalUi.download.title")} width="min(640px, 100vw - 32px)" fit className="eval-download-dialog" onClose={()=>{if(!busy)close()}}><div className="eval-download-dialog-body">
    <p className="eval-download-version"><strong>{snapshot.code}</strong><span>{t("proto.evalUi.download.revision", { revision: buildReportData(snapshot).revision })}</span><span>{archivedAt ? t("proto.evalUi.download.archivedAt", { time: new Date(archivedAt).toLocaleString() }) : t("proto.evalUi.download.temporary")}</span></p>
    <p className="eval-download-counts">{t("proto.evalUi.download.counts", { files: Object.keys(files).length, attachments: contents.attachments, artifacts: contents.artifacts })}</p><p className="eval-download-hint">{t("proto.evalUi.download.hint")}</p>
    <div className="eval-download-tree-scroll eval-scrollbars" role="region" aria-label={t("proto.evalUi.download.treeAria")} tabIndex={0}><FileTree node={tree(Object.keys(files))}/></div>
    {!!omitted.length&&<details className="eval-download-omitted"><summary>{t("proto.evalUi.download.omitted", { count: omitted.length })}</summary><ul>{omitted.map(file=><li key={file}>{file}</li>)}</ul></details>}
    {error&&<p className="eval-field-error" role="alert">{error}</p>}
    <div className="eval-paired-actions eval-download-footer"><button type="button" className="eval-dialog-cancel" disabled={busy} onClick={close}>{t("proto.eval.cancel")}</button><Button variant="primary" disabled={busy||!!error} onClick={async()=>{setBusy(true);try{const {default:JSZip}=await import('jszip');const zip=new JSZip();Object.entries(files).forEach(([path,text])=>zip.file(path,text,{createFolders:false}));const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));const link=document.createElement('a');link.href=url;link.download=t("proto.evalUi.download.filename",{code:snapshot.code ?? ""});link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);close()}catch{setError(t("proto.evalUi.report.downloadFailed"))}finally{setBusy(false)}}}>{busy?t("proto.evalUi.download.packing"):t("proto.evalUi.download.zip")}</Button></div>
  </div></Dialog>
}
