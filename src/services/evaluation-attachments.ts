import type { EvalAttachment } from "./evaluation"
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("lingee-evaluation-attachments", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("files")
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function saveAttachment(file: File): Promise<EvalAttachment> {
  const db = await database()
  const id = crypto.randomUUID()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite")
      tx.objectStore("files").put(file, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return { id, name: file.name, size: file.size, data: "" }
  } finally { db.close() }
}
/** 附件读取与单独下载、用例导出和报告打包共用，缺失时明确失败。 */
export async function readAttachmentBytes(file: Pick<EvalAttachment, "id" | "data">): Promise<Uint8Array<ArrayBuffer>> {
  if (file.data) {
    const response = await fetch(file.data)
    if (!response.ok) throw new Error("附件无法读取")
    return new Uint8Array(await response.arrayBuffer())
  }
  const db = await database()
  try {
    const blob = await new Promise<Blob>((resolve,reject) => {
      const request = db.transaction("files").objectStore("files").get(file.id)
      request.onsuccess = () => request.result instanceof Blob ? resolve(request.result) : reject(new Error("附件不存在"))
      request.onerror = () => reject(request.error)
    })
    return new Uint8Array(await blob.arrayBuffer())
  } finally { db.close() }
}
export async function downloadAttachment(file: EvalAttachment) {
  const url = URL.createObjectURL(new Blob([await readAttachmentBytes(file)]))
  const a = document.createElement("a"); a.href = url; a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}

/** 一个事务清理已无其他评测引用的附件；失败时整个事务回滚。 */
export async function removeEvaluationAttachments(ids: string[]) {
  if (!ids.length) return
  const db = await database()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite")
      for (const id of ids) tx.objectStore("files").delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
