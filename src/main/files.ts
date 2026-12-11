import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import type { Profile } from '../shared/types'
import { itemsToText } from '../shared/pdfText'
import { buildResumeDocx } from '../shared/docxBuild'

/** Read text out of a resume file: .pdf, .docx, .txt, .md. Everything stays on this computer. */
export async function readResumeFile(file: string): Promise<string> {
  const ext = path.extname(file).toLowerCase()
  const buf = fs.readFileSync(file)
  if (buf.length > 15 * 1024 * 1024) throw new Error('That file is larger than 15 MB. Please choose a smaller resume.')
  if (ext === '.txt' || ext === '.md') return buf.toString('utf8')
  if (ext === '.docx') {
    const mammoth: any = await import('mammoth')
    const res = await (mammoth.default || mammoth).extractRawText({ buffer: buf })
    return String(res.value || '')
  }
  if (ext === '.pdf') return pdfToText(buf)
  throw new Error('Unsupported file type. Please use a PDF, DOCX or TXT file.')
}

async function pdfToText(buf: Buffer): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise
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

/** Render HTML to a PDF file using an invisible window. */
export async function htmlToPdf(html: string, out: string): Promise<void> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, offscreen: false } })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
    fs.writeFileSync(out, pdf)
  } finally {
    win.destroy()
  }
}

export async function profileToDocx(p: Profile, out: string): Promise<void> {
  const { doc, Packer } = await buildResumeDocx(p)
  fs.writeFileSync(out, await Packer.toBuffer(doc))
}
