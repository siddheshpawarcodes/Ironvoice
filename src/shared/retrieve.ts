import type { Profile } from './types'
import { contentTokens } from './text'

export interface Chunk {
  id: string
  kind: 'experience' | 'project' | 'achievement' | 'story' | 'skill' | 'summary' | 'education' | 'certification'
  label: string
  text: string
}

/** Flatten the profile into small retrievable facts. Only facts the candidate actually wrote. */
export function profileChunks(p: Profile): Chunk[] {
  const c: Chunk[] = []
  if (p.summary.trim()) c.push({ id: 'summary', kind: 'summary', label: 'Summary', text: p.summary })
  for (const e of p.experience) {
    for (const [i, b] of e.bullets.entries()) {
      if (b.trim()) c.push({ id: `${e.id}:${i}`, kind: 'experience', label: `${e.title} at ${e.company}`, text: b })
    }
  }
  for (const pr of p.projects) {
    if (pr.description.trim()) c.push({ id: `${pr.id}:d`, kind: 'project', label: `Project: ${pr.name}`, text: `${pr.description} ${pr.tech.join(' ')}` })
    for (const [i, b] of pr.bullets.entries()) if (b.trim()) c.push({ id: `${pr.id}:${i}`, kind: 'project', label: `Project: ${pr.name}`, text: b })
  }
  for (const [i, a] of p.achievements.entries()) if (a.trim()) c.push({ id: `ach:${i}`, kind: 'achievement', label: 'Achievement', text: a })
  for (const s of p.stories) c.push({ id: s.id, kind: 'story', label: `Story: ${s.title}`, text: `${s.title}. ${s.situation} ${s.task} ${s.action} ${s.result} ${s.tags.join(' ')}` })
  for (const e of p.education) if (e.degree.trim()) c.push({ id: e.id, kind: 'education', label: 'Education', text: `${e.degree} ${e.school} ${e.details || ''}` })
  for (const [i, cert] of p.certifications.entries()) if (cert.trim()) c.push({ id: `cert:${i}`, kind: 'certification', label: 'Certification', text: cert })
  const skills = p.skills.filter((s) => s.name.trim())
  if (skills.length) c.push({ id: 'skills', kind: 'skill', label: 'Skills', text: skills.map((s) => s.name).join(', ') })
  return c
}

export interface Hit {
  chunk: Chunk
  score: number
}

/** BM25-style ranking over the (small) profile. Good enough for a few hundred chunks, no embeddings needed. */
export function retrieve(chunks: Chunk[], query: string, k = 3): Hit[] {
  const q = contentTokens(query)
  if (!q.length || !chunks.length) return []
  const docs = chunks.map((ch) => contentTokens(ch.text + ' ' + ch.label))
  const N = docs.length
  const avg = docs.reduce((s, d) => s + d.length, 0) / N || 1
  const df = new Map<string, number>()
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1)
  const k1 = 1.4
  const b = 0.75
  const hits: Hit[] = []
  docs.forEach((d, i) => {
    const tf = new Map<string, number>()
    for (const t of d) tf.set(t, (tf.get(t) || 0) + 1)
    let score = 0
    for (const t of new Set(q)) {
      const f = tf.get(t)
      if (!f) continue
      const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5))
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg)))
    }
    if (score > 0) hits.push({ chunk: chunks[i], score })
  })
  return hits.sort((a, b2) => b2.score - a.score).slice(0, k)
}

const UNIT_CLASS: Record<string, string> = {
  '%': '(?:%|percent)', percent: '(?:%|percent)', x: 'x', k: '(?:k|thousand)', thousand: '(?:k|thousand)', m: '(?:m|million)', million: '(?:m|million)',
  hour: 'hours?', day: 'days?', week: 'weeks?', month: 'months?', year: 'years?'
}

/** Numbers (with their unit) appearing in a text. */
export function numbersIn(text: string): Array<{ raw: string; digits: string; unit: string }> {
  const out: Array<{ raw: string; digits: string; unit: string }> = []
  const re = /(\d[\d,]*(?:\.\d+)?)\s?(%|percent\b|x\b|k\b|thousand\b|million\b|m\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b)?/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) out.push({ raw: m[0].trim(), digits: m[1].replace(/,/g, ''), unit: (m[2] || '').toLowerCase() })
  return out
}

/** Numbers in `output` that do not appear (with the same unit) in the profile: likely fabricated metrics to warn about. */
export function unsupportedNumbers(output: string, p: Profile, extraSource = ''): string[] {
  const source = (p.rawResume + ' ' + profileChunks(p).map((c) => c.text).join(' ') + ' ' + extraSource).toLowerCase().replace(/(\d),(\d)/g, '$1$2')
  const out: string[] = []
  for (const n of numbersIn(output)) {
    if (!n.unit && /^[1-9]$/.test(n.digits)) continue // tiny counts like "two steps" are not metrics
    const key = n.unit.replace(/s$/, '')
    const unitRe = n.unit ? '\\s?' + (UNIT_CLASS[key] || UNIT_CLASS[n.unit] || n.unit) : '(?!\\d)'
    const re = new RegExp('(?<![\\d.])' + n.digits.replace('.', '\\.') + unitRe)
    if (!re.test(source)) out.push(n.raw)
  }
  return Array.from(new Set(out))
}
