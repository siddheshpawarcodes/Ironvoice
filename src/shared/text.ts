// Small, dependency-free text helpers used by every scoring / matching module.

export const STOPWORDS = new Set(
  (
    'a an the and or but if then else of to in on at by for with from as is are was were be been being am do does did done have has had having ' +
    'it its this that these those i me my we our you your he she they them their his her not no yes so than too very can could should would will shall may might must ' +
    'about into over under up down out off again further once here there when where why how all any both each few more most other some such only own same just also ' +
    'what which who whom whose while during before after above below between through against until because per via etc using use used get got make made'
  ).split(' ')
)

export function norm(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Light suffix stripping. Not a full stemmer: good enough to match "deploying"/"deployed"/"deploys". */
const IRREGULAR: Record<string, string> = {
  understood: 'understand', did: 'do', done: 'do', made: 'make', took: 'take', taken: 'take', led: 'lead', ran: 'run', wrote: 'write', written: 'write', built: 'build',
  began: 'begin', gave: 'give', given: 'give', got: 'get', went: 'go', gone: 'go', saw: 'see', seen: 'see', told: 'tell', knew: 'know', known: 'know', thought: 'think',
  found: 'find', kept: 'keep', held: 'hold', brought: 'bring', taught: 'teach', felt: 'feel', met: 'meet', paid: 'pay', sold: 'sell', spoke: 'speak', chose: 'choose',
  stood: 'stand', lost: 'lose', won: 'win', sent: 'send', spent: 'spend', set: 'set', cut: 'cut', put: 'put', left: 'leave', heard: 'hear', learnt: 'learn', fell: 'fall'
}

export function stem(w: string): string {
  if (IRREGULAR[w]) return IRREGULAR[w]
  if (w.length <= 4) return w
  return w
    .replace(/(ies)$/, 'y')
    .replace(/(ing|ed|es|s|ly)$/, '')
    .replace(/(.)\1$/, '$1')
}

/** Tokens keep c++, c#, node.js, .net style technical words intact. */
export function tokenize(s: string): string[] {
  const m = norm(s).match(/[a-z0-9][a-z0-9+#.\-/]*[a-z0-9+#]|[a-z0-9]/g)
  return m ? m.map((t) => t.replace(/\.+$/, '')) : []
}

export function contentTokens(s: string): string[] {
  return tokenize(s)
    .filter((t) => !STOPWORDS.has(t) && t.length > 1)
    .map(stem)
}

export function sentences(s: string): string[] {
  const text = (s || '').replace(/\s+/g, ' ').trim()
  if (!text) return []
  // Split on . ! ? followed by space + capital/digit, keep abbreviations like "e.g." and versions "3.5" intact.
  const out = text
    .replace(/\b(e\.g|i\.e|etc|vs|mr|mrs|ms|dr|sr|jr|inc|ltd|approx)\./gi, '$1<dot>')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((x) => x.replace(/<dot>/g, '.').trim())
    .filter(Boolean)
  return out
}

export function wordCount(s: string): number {
  const m = (s || '').trim().match(/\S+/g)
  return m ? m.length : 0
}

export function uniq<T>(a: T[]): T[] {
  return Array.from(new Set(a))
}

export function clamp(n: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, n))
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when `phrase` occurs in already-normalised `text` on word boundaries (stem-tolerant for single words). */
export function hasPhrase(text: string, phrase: string): boolean {
  const p = norm(phrase)
  if (!p) return false
  const re = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(p)}([^a-z0-9+#]|$)`)
  if (re.test(text)) return true
  if (!p.includes(' ') && p.length > 4) {
    // allow simple inflection of single words: "deploy" matches "deploying", "deployed", "deploys"
    const base = stem(p)
    if (base.length >= 4) {
      const re2 = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(base)}(?:s|es|ed|d|ing|er|ers)?([^a-z0-9+#]|$)`)
      return re2.test(text)
    }
  }
  return false
}

export function id(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}
