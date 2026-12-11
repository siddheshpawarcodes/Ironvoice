// File handling in the browser: nothing is uploaded anywhere, files are read locally.
import { itemsToText } from '../shared/pdfText'
import { buildResumeDocx } from '../shared/docxBuild'
import type { Profile } from '../shared/types'

/** Ask the browser for a file. Resolves null when the person cancels the dialog. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.style.display = 'none'
    document.body.appendChild(input)
    const done = (f: File | null) => {
      input.remove()
      resolve(f)
    }
    input.addEventListener('change', () => done(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => done(null))
    input.click()
  })
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export async function readResumeFile(file: File): Promise<string> {
  if (file.size > 15 * 1024 * 1024) throw new Error('That file is larger than 15 MB. Please choose a smaller resume.')
  const ext = file.name.toLowerCase().split('.').pop() || ''
  if (ext === 'txt' || ext === 'md') return file.text()
  if (ext === 'docx') {
    const mammoth: any = await import('mammoth/mammoth.browser.js')
    const res = await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await file.arrayBuffer() })
    return String(res.value || '')
  }
  if (ext === 'pdf') return pdfToText(await file.arrayBuffer())
  throw new Error('Unsupported file type. Please use a PDF, DOCX or TXT file.')
}

async function pdfToText(buf: ArrayBuffer): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist/build/pdf.mjs')
  const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise
  const pages: string[] = []
  for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
    const page = await doc.getPage(n)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = (tc.items as any[])
      .filter((i) => typeof i.str === 'string')
      .map((i) => ({ str: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width as number, h: i.height as number }))
    pages.push(itemsToText(items, vp.width))
  }
  const text = pages.join('\n\n').trim()
  if (text.length < 30) throw new Error('This PDF has no selectable text (it may be a scanned image). Please paste the text instead, or use a DOCX/TXT version.')
  return text
}

/** PDF export: the browser's own "Save as PDF" in the print dialog gives a real, selectable-text PDF. */
export function printHtml(html: string, title: string): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden'
    frame.srcdoc = html
    frame.onload = () => {
      const w = frame.contentWindow!
      try {
        frame.contentDocument!.title = title
      } catch {
        /* ignore */
      }
      const cleanup = () => setTimeout(() => frame.remove(), 500)
      w.addEventListener('afterprint', cleanup)
      setTimeout(() => frame.remove(), 120000)
      w.focus()
      w.print()
      resolve()
    }
    document.body.appendChild(frame)
  })
}

export async function docxBlob(p: Profile): Promise<Blob> {
  const { doc, Packer } = await buildResumeDocx(p)
  return Packer.toBlob(doc)
}
