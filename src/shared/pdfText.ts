export interface TextItem {
  str: string
  x: number
  y: number
  w?: number
  h?: number
}

/**
 * Turn positioned text fragments from a PDF page into readable lines.
 * Fragments whose baselines are within a few points belong to the same line; lines run top to bottom.
 * A big horizontal gap inside a line becomes a double space (helps later splitting of skill lists / date columns).
 * Handles the common two-column resume layout by detecting a wide vertical gutter and reading the left column first.
 */
export function itemsToText(items: TextItem[], pageWidth = 595): string {
  const clean = items.filter((i) => i.str && i.str.trim().length)
  if (!clean.length) return ''
  const cols = detectColumns(clean, pageWidth)
  const parts = cols.map((col) => linesOf(col).join('\n'))
  return parts.join('\n\n')
}

/** PDFs made from HTML draw list bullets as shapes, not text. Recover them from a consistent hanging indent. */
function markIndentBullets(lines: Array<{ x: number; text: string }>): string[] {
  const xs = lines.map((l) => Math.round(l.x))
  const left = Math.min(...xs)
  const hist = new Map<number, number>()
  for (const x of xs) if (x > left + 5 && x < left + 34) hist.set(x, (hist.get(x) || 0) + 1)
  let best = -1
  let bestN = 0
  for (const [x, n] of hist) if (n > bestN) { best = x; bestN = n }
  const hasRealBullets = lines.some((l) => /^[\u2022\u25CF\u25AA\u25E6\u00B7*\-\u2013]\s/.test(l.text))
  if (best < 0 || bestN < 3 || hasRealBullets) return lines.map((l) => l.text)
  return lines.map((l) => (Math.abs(Math.round(l.x) - best) <= 1 && /^[A-Z0-9]/.test(l.text) ? '\u2022 ' + l.text : l.text))
}

function linesOf(items: TextItem[]): string[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: TextItem[][] = []
  for (const it of sorted) {
    const last = lines[lines.length - 1]
    const tol = Math.max(2.5, (it.h || 10) * 0.35)
    if (last && Math.abs(last[0].y - it.y) <= tol) last.push(it)
    else lines.push([it])
  }
  const built = lines.map((l) => {
    l.sort((a, b) => a.x - b.x)
    let out = ''
    let prevEnd = -Infinity
    for (const it of l) {
      const gap = it.x - prevEnd
      if (out && gap > 18) out += '  '
      else if (out && gap > 0.8 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' '
      out += it.str
      prevEnd = it.x + (it.w ?? it.str.length * 4.5)
    }
    return { x: l[0].x, text: out.replace(/\s+$/g, '') }
  })
  return markIndentBullets(built)
}

/** Split into left/right columns only when there is a clear empty vertical gutter with substantial text on both sides. */
function detectColumns(items: TextItem[], pageWidth: number): TextItem[][] {
  const bins = new Array(Math.ceil(pageWidth / 10) + 1).fill(0)
  for (const it of items) {
    const x0 = Math.floor(it.x / 10)
    const x1 = Math.floor((it.x + (it.w ?? it.str.length * 4.5)) / 10)
    for (let b = x0; b <= Math.min(x1, bins.length - 1); b++) bins[b]++
  }
  const lo = Math.floor(bins.length * 0.3)
  const hi = Math.floor(bins.length * 0.7)
  let best = -1
  for (let b = lo; b <= hi; b++) {
    if (bins[b] === 0 && bins[b + 1] === 0) {
      best = b
      break
    }
  }
  if (best < 0) return [items]
  const gutter = (best + 0.5) * 10
  const left = items.filter((i) => i.x < gutter)
  const right = items.filter((i) => i.x >= gutter)
  // the sidebar is only a "column" if both sides have real content, and no wide text line crosses the gutter
  if (left.length < 8 || right.length < 8) return [items]
  const crossing = items.filter((i) => i.x < gutter && i.x + (i.w ?? i.str.length * 4.5) > gutter + 4).length
  if (crossing > 1) return [items]
  return [left, right]
}
