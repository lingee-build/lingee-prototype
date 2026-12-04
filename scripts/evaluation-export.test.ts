import {expect,test} from 'bun:test'
import {createHash} from 'node:crypto'
import JSZip from 'jszip'
import sales from '../src/mock/evaluation/sales-demo.json'
import type {EvalCase,EvalRun} from '../src/services/evaluation'
import {exportEvaluationCases} from '../src/services/evaluation-export'
import {openEvaluationImport} from '../src/services/evaluation-import-package'
import {parseEvaluationWorkbook} from '../src/services/evaluation-import'
import {prepareEvaluationReportPackage} from '../src/services/evaluation-report-package'

const bytes=(text:string)=>new TextEncoder().encode(text)
test('含附件导出 ZIP：同名文件分别改名、工作簿附件不误判为第二份用例表，重导入保持内容',async()=>{
  const item=structuredClone(sales.cases[0]) as EvalCase
  item.turns![0].attachments=[{id:'a',name:'证据,原始.csv',size:1,data:''},{id:'b',name:'证据,原始.csv',size:1,data:''},{id:'c',name:'业务.xlsx',size:1,data:''}]
  const output=await exportEvaluationCases([item],async file=>bytes(file.id))
  expect(output.type).toBe('application/zip')
  const bundle=await openEvaluationImport(new File([output],'cases.zip'),text=>text)
  const preview=await parseEvaluationWorkbook(await bundle.workbook.arrayBuffer())
  expect(preview.errors).toEqual([])
  expect(preview.references[0].names).toEqual(['证据_原始.csv','2-证据_原始.csv','业务.xlsx.data'])
  const files=await bundle.attachments(preview.references[0].names)
  expect(await Promise.all(files.map(file=>file.text()))).toEqual(['a','b','c'])
})
test('附件读取失败时用例导出失败，不生成附件丢失的文件；超长单元格也明确失败',async()=>{
  const item=structuredClone(sales.cases[0]) as EvalCase
  item.turns![0].attachments=[{id:'missing',name:'missing.txt',size:1,data:''}]
  await expect(exportEvaluationCases([item],async()=>{throw new Error('附件不存在')})).rejects.toThrow('附件不存在')
  item.turns![0].attachments=[];item.turns![0].input='x'.repeat(32768)
  await expect(exportEvaluationCases([item])).rejects.toThrow('单元格长度限制')
})
test('报告 ZIP 准备冻结原始附件与 manifest；缺失附件列入未收录，其余报告仍可下载',async()=>{
  const run=structuredClone(sales.runs[0]) as EvalRun
  run.caseSnapshot!.cases[0].attachments=[{id:'saved',name:'订单.csv',size:3,data:''},{id:'missing',name:'缺失.csv',size:1,data:''}]
  const bundle=await prepareEvaluationReportPackage(run,1000,async file=>{if(file.id==='missing')throw new Error('missing');return bytes('qty,amount\n2,4.00')})
  expect(bundle.attachments).toBe(1)
  expect(bundle.omitted).toEqual(['inputs/attachments/missing/缺失.csv'])
  expect(bundle.files['inputs/attachments/saved/订单.csv']).toEqual(bytes('qty,amount\n2,4.00'))
  const manifest=JSON.parse(bundle.files['manifest.json'] as string)
  expect(manifest.savedAt).toBe(1000)
  expect(JSON.parse(bundle.files['report.json'] as string).cases[0].quality.score).toBe(100)
  for(const [path,hash] of Object.entries(manifest.files))
    expect(createHash('sha256').update(bundle.files[path]).digest('hex')).toBe(hash)
  const zip=new JSZip()
  for(const [path,value] of Object.entries(bundle.files))zip.file(path,value,{createFolders:false})
  const restored=await JSZip.loadAsync(await zip.generateAsync({type:'uint8array'}))
  expect(await restored.file('inputs/attachments/saved/订单.csv')!.async('string')).toBe('qty,amount\n2,4.00')
})
