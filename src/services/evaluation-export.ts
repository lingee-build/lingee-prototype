import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import {checksOf, turnsOf, type EvalCase, type EvalAttachment} from './evaluation'
import {readAttachmentBytes} from './evaluation-attachments'
import {importHeaders} from './evaluation-import'

/** 与 Build 一致，用例表加附件返回 ZIP，无附件返回五列 Excel。 */
export async function exportEvaluationCases(cases: EvalCase[], read = readAttachmentBytes) {
  if (cases.reduce((count,item) => count + turnsOf(item).length,0) > 10000)
    throw new Error('导出文件超出导入模板限制，请减少选中的用例后重试。')
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('评测用例总表')
  sheet.addRow(importHeaders)
  sheet.getRow(1).font = {bold:true}
  const zip = new JSZip()
  const attachments = new Map<string,string>()
  const filenames = new Set<string>()
  let size = 0
  async function filename(file: EvalAttachment) {
    const existing = attachments.get(file.id)
    if (existing) return existing
    const bytes = await read(file)
    size += bytes.byteLength
    if (attachments.size >= 999 || size > 100 * 1024 * 1024 || bytes.byteLength > 20 * 1024 * 1024)
      throw new Error('导出文件超出导入模板限制，请减少选中的用例后重试。')
    const base = file.name.replace(/[,，<>"/\\|?*\x00-\x1f\ufffe\uffff]/g,'_').trim()
      .replace(/^(?:\._|\.+$)|[. ]+$/g,'_').replace(/\.xlsx$/i,'.xlsx.data') || 'attachment'
    let name = base
    for (let suffix=2;filenames.has(name.toLowerCase());suffix++) name = `${suffix}-${base}`
    filenames.add(name.toLowerCase())
    attachments.set(file.id,name)
    zip.file('attachments/'+name,bytes,{createFolders:false})
    return name
  }
  for (const item of cases) {
    for (const [index,turn] of turnsOf(item).entries()) {
      const files = [...new Map([...(index === 0 ? item.attachments ?? [] : []),...turn.attachments ?? []].map(file => [file.id,file])).values()]
      const row = [index === 0 ? item.code || item.businessId || item.id : '',turn.input,
        checksOf(turn).map(check => check.text).join('\n') || '本轮无单独验证点。',
        turn.rules?.length ? JSON.stringify(turn.rules.map(rule => ({matchDescription:rule.match,response:rule.responses}))) : '',
        (await Promise.all(files.map(filename))).join(', ')]
      if (row.some(value => value.length > 32767)) throw new Error('有用例的内容超出 Excel 单元格长度限制。')
      sheet.addRow(row)
    }
  }
  sheet.columns.forEach((column,index) => { column.width = index === 0 ? 28 : 55 })
  sheet.eachRow(row => { row.alignment = {vertical:'top',wrapText:true} })
  const workbook = await book.xlsx.writeBuffer()
  if (!attachments.size) return new Blob([workbook],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
  zip.file('cases.xlsx',workbook,{createFolders:false})
  return zip.generateAsync({type:'blob',compression:'DEFLATE'})
}
