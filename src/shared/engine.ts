import type { AnswerRecord, AppData, BankQuestion, DomainId, Level, PracticeSession, QuestionType } from './types'
import { ALL_QUESTIONS, questionsFor, levelDistance, domainLabel } from './bank'
import { extractKeywords } from './keywords'
import { canonicalize } from './keywords'
import { hasPhrase } from './text'

const LEVELS: Level[] = ['student', 'entry', 'mid', 'senior']

export interface PickOptions {
  domain: DomainId
  type: QuestionType | 'mixed'
  level: Level
  count: number
  srs?: AppData['srs']
  /** Prefer questions whose key points mention skills from this job description. */
  jdText?: string
  seed?: number
  bank?: BankQuestion[]
  exclude?: string[]
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * Choose a varied set of questions. Weights favour: right difficulty, weak/due items (spaced repetition),
 * job-description relevance, and a sensible mix of types for 'mixed' sessions.
 */
export function pickQuestions(o: PickOptions): BankQuestion[] {
  const rand = rng(o.seed ?? Date.now())
  const pool = questionsFor({ domain: o.domain, type: o.type, level: o.level }, o.bank || ALL_QUESTIONS).filter((q) => !o.exclude?.includes(q.id))
  const jdKw = o.jdText ? extractKeywords(o.jdText, 25).map((k) => k.term) : []
  const now = Date.now()
  const scored = pool.map((q) => {
    let w = 1
    w *= 1 / (1 + levelDistance(q, o.level) * 0.9)
    const s = o.srs?.[q.id]
    if (s) {
      if (s.due <= now) w *= 2 + (100 - s.lastScore) / 50
      else w *= 0.25
    }
    if (jdKw.length) {
      const text = canonicalize(q.q + ' ' + q.keyPoints.join(' '))
      const hits = jdKw.filter((k) => hasPhrase(text, k)).length
      w *= 1 + Math.min(hits, 3) * 0.6
    }
    return { q, w: w * (0.6 + rand() * 0.8) }
  })
  scored.sort((a, b) => b.w - a.w)
  if (o.type !== 'mixed') return scored.slice(0, o.count).map((x) => x.q)

  // mixed: aim for ~45% technical, 25% behavioural, 15% HR, 15% scenario
  const quota: Record<QuestionType, number> = { technical: 0.45, behavioral: 0.25, hr: 0.15, scenario: 0.15 }
  const out: BankQuestion[] = []
  const used = new Set<string>()
  const types = Object.keys(quota) as QuestionType[]
  for (const t of types) {
    const n = Math.max(t === 'technical' ? 1 : 0, Math.round(o.count * quota[t]))
    for (const x of scored.filter((s) => s.q.type === t).slice(0, n)) {
      out.push(x.q)
      used.add(x.q.id)
    }
  }
  for (const x of scored) {
    if (out.length >= o.count) break
    if (!used.has(x.q.id)) {
      out.push(x.q)
      used.add(x.q.id)
    }
  }
  // interview flow: HR warm-up first, technical middle, behavioural/scenario after
  const rank: Record<QuestionType, number> = { hr: 0, technical: 1, scenario: 2, behavioral: 3 }
  return out.slice(0, o.count).sort((a, b) => rank[a.type] - rank[b.type])
}

/** Raise or lower difficulty based on the last answers. */
export function adaptLevel(current: Level, recent: number[]): Level {
  if (recent.length < 2) return current
  const avg = recent.slice(-2).reduce((a, b) => a + b, 0) / 2
  const i = LEVELS.indexOf(current)
  if (avg >= 78 && i < LEVELS.length - 1) return LEVELS[i + 1]
  if (avg <= 38 && i > 0) return LEVELS[i - 1]
  return current
}

/** Next review time: weak answers come back sooner (days). */
export function nextDue(score: number, seen: number, now = Date.now()): number {
  const day = 86400000
  const days = score >= 85 ? 7 * Math.min(seen, 4) : score >= 65 ? 3 : score >= 45 ? 1 : 0.25
  return now + days * day
}

export function updateSrs(srs: AppData['srs'], rec: AnswerRecord, now = Date.now()): AppData['srs'] {
  const prev = srs[rec.questionId]
  const seen = (prev?.seen || 0) + 1
  return { ...srs, [rec.questionId]: { lastScore: rec.scores.overall, seen, due: nextDue(rec.scores.overall, seen, now) } }
}

export interface Analytics {
  sessions: number
  answers: number
  avgOverall: number
  trend: Array<{ t: number; overall: number; knowledge: number; structure: number; clarity: number; delivery: number }>
  byDomain: Array<{ domain: DomainId; label: string; avg: number; n: number }>
  byType: Array<{ type: QuestionType; avg: number; n: number }>
  weakestConcepts: Array<{ concept: string; missed: number }>
  fillerPer100: number
  avgWpm: number
  streakDays: number
  readiness: number
  recommendations: string[]
}

const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0)

export function computeAnalytics(sessions: PracticeSession[], now = Date.now()): Analytics {
  const answers = sessions.flatMap((s) => s.answers.map((a) => ({ ...a, t: s.startedAt })))
  const trend = sessions
    .filter((s) => s.answers.length)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => ({
      t: s.startedAt,
      overall: avg(s.answers.map((a) => a.scores.overall)),
      knowledge: avg(s.answers.map((a) => a.scores.knowledge)),
      structure: avg(s.answers.map((a) => a.scores.structure)),
      clarity: avg(s.answers.map((a) => a.scores.clarity)),
      delivery: avg(s.answers.map((a) => a.scores.delivery))
    }))
  const group = <K extends string>(key: (a: (typeof answers)[number]) => K) => {
    const m = new Map<K, number[]>()
    for (const a of answers) m.set(key(a), [...(m.get(key(a)) || []), a.scores.overall])
    return Array.from(m, ([k, v]) => ({ k, avg: avg(v), n: v.length }))
  }
  const byDomain = group((a) => a.domain).map((x) => ({ domain: x.k as DomainId, label: domainLabel(x.k as DomainId), avg: x.avg, n: x.n })).sort((a, b) => a.avg - b.avg)
  const byType = group((a) => a.type).map((x) => ({ type: x.k as QuestionType, avg: x.avg, n: x.n })).sort((a, b) => a.avg - b.avg)
  const missed = new Map<string, number>()
  for (const a of answers) for (const m of a.missed) missed.set(m, (missed.get(m) || 0) + 1)
  const weakestConcepts = Array.from(missed, ([concept, n]) => ({ concept, missed: n })).sort((a, b) => b.missed - a.missed).slice(0, 8)
  const totalWords = answers.reduce((s, a) => s + a.transcript.split(/\s+/).filter(Boolean).length, 0)
  const fillers = answers.reduce((s, a) => s + a.fillerCount, 0)
  const wpms = answers.map((a) => a.wpm).filter((w) => w > 0)

  const days = new Set(sessions.map((s) => new Date(s.startedAt).toDateString()))
  let streak = 0
  for (let d = 0; d < 365; d++) {
    const key = new Date(now - d * 86400000).toDateString()
    if (days.has(key)) streak++
    else if (d > 0) break
  }

  const recent = trend.slice(-3)
  const readiness = recent.length ? Math.round(avg(recent.map((r) => r.overall)) * 0.8 + Math.min(answers.length, 40) * 0.5) : 0

  const rec: string[] = []
  if (!answers.length) rec.push('Do your first mock interview. A 5-question session takes about 10 minutes.')
  else {
    const last = trend[trend.length - 1]
    const dims: Array<[string, number]> = [['knowledge', last.knowledge], ['structure', last.structure], ['clarity', last.clarity], ['delivery', last.delivery]]
    dims.sort((a, b) => a[1] - b[1])
    const [worst] = dims
    if (worst[0] === 'structure') rec.push('Your answers need more structure. Practise the opening sentence, then "First... Second... In short...".')
    if (worst[0] === 'clarity') rec.push('Work on clarity: shorter sentences and fewer filler words. Use the Coach page to rewrite your answers.')
    if (worst[0] === 'delivery') rec.push('Work on delivery: keep a steady pace (120-160 words a minute) and aim for 45-90 second answers.')
    if (worst[0] === 'knowledge') rec.push('Review the missed concepts below, then retry those questions in a focused session.')
    if (weakestConcepts[0]) rec.push(`You often miss "${weakestConcepts[0].concept}". Study it, then say it out loud in your own words.`)
    if (byType[0] && byType[0].n >= 2 && byType[0].avg < 60) rec.push(`Your weakest question type is ${byType[0].type}. Run a session of only ${byType[0].type} questions.`)
    if (totalWords && (fillers / totalWords) * 100 > 3) rec.push('Too many filler words. Try pausing for one second instead of saying "um".')
    if (streak === 0) rec.push('Practise a little every day. Short, frequent sessions beat one long session.')
  }
  return {
    sessions: sessions.length,
    answers: answers.length,
    avgOverall: avg(answers.map((a) => a.scores.overall)),
    trend,
    byDomain,
    byType,
    weakestConcepts,
    fillerPer100: totalWords ? Math.round((fillers / totalWords) * 1000) / 10 : 0,
    avgWpm: avg(wpms),
    streakDays: streak,
    readiness: Math.min(100, readiness),
    recommendations: rec.slice(0, 5)
  }
}
