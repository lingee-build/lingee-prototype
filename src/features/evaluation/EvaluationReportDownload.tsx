import {useState} from 'react'
import {prepareEvaluationReportPackage} from '@/services/evaluation-report-package'
import {Button, Dialog, Icon} from '@/ui'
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
  const [snapshot]=useState(()=>structuredClone(run))
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const files=contents.files
  const omitted=contents.omitted
  return <Dialog title="完整 ZIP 下载预览" width="min(640px, 100vw - 32px)" fit className="eval-download-dialog" onClose={()=>{if(!busy)close()}}><div className="eval-download-dialog-body">
    <p className="eval-download-version"><strong>{snapshot.code}</strong><span>修订 {buildReportData(snapshot).revision}</span><span>{archivedAt?'归档于 '+new Date(archivedAt).toLocaleString('zh-CN'):'临时打包'}</span></p>
    <p className="eval-download-counts">共 {Object.keys(files).length} 个文件 · 附件 {contents.attachments} 个 · 产物 {contents.artifacts} 个</p><p className="eval-download-hint">ZIP 包含清单中的原始附件和产物，请在分享前核对。</p>
    <div className="eval-download-tree-scroll eval-scrollbars" role="region" aria-label="ZIP 文件目录" tabIndex={0}><FileTree node={tree(Object.keys(files))}/></div>
    {!!omitted.length&&<details className="eval-download-omitted"><summary>未收录内容（{omitted.length}）</summary><ul>{omitted.map(file=><li key={file}>{file}</li>)}</ul></details>}
    {error&&<p className="eval-field-error" role="alert">{error}</p>}
    <div className="eval-paired-actions eval-download-footer"><button type="button" className="eval-dialog-cancel" disabled={busy} onClick={close}>取消</button><Button variant="primary" disabled={busy||!!error} onClick={async()=>{setBusy(true);try{const {default:JSZip}=await import('jszip');const zip=new JSZip();Object.entries(files).forEach(([path,text])=>zip.file(path,text,{createFolders:false}));const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));const link=document.createElement('a');link.href=url;link.download=`${snapshot.code}-完整报告.zip`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);close()}catch{setError('下载失败，请重新打开下载预览。')}finally{setBusy(false)}}}>{busy?'正在打包…':'下载完整 ZIP'}</Button></div>
  </div></Dialog>
}
