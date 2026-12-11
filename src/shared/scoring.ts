import type { AnswerScores, BankQuestion, QuestionType } from './types'
import { clamp, contentTokens, hasPhrase, norm, sentences, wordCount } from './text'

/** Words that signal hesitation. "strong" ones are always filler; "weak" ones only count when overused. */
const STRONG_FILLERS = ['um', 'uh', 'umm', 'uhh', 'erm', 'er', 'ah', 'uhm', 'hmm', 'you know', 'i mean', 'sort of', 'kind of', 'you see']
const WEAK_FILLERS = ['basically', 'literally', 'actually', 'honestly', 'obviously', 'like', 'right', 'so yeah', 'and stuff', 'and things like that']

export function countFillers(text: string): { count: number; found: Record<string, number> } {
  const t = ' ' + norm(text).replace(/[.,!?;:]/g, ' ') + ' '
  const found: Record<string, number> = {}
  let count = 0
  for (const f of STRONG_FILLERS) {
    const m = t.match(new RegExp(`(?<= )${f}(?= )`, 'g'))
    if (m) {
      found[f] = m.length
      count += m.length
    }
  }
  for (const f of WEAK_FILLERS) {
    const m = t.match(new RegExp(`(?<= )${f}(?= )`, 'g'))
    // weak fillers only count beyond the first two occurrences ("like" is also a normal verb)
    if (m && m.length > 2) {
      found[f] = m.length
      count += m.length - 2
    }
  }
  return { count, found }
}

export interface Coverage {
  covered: string[]
  missed: string[]
  ratio: number
}

/** Display label for a key point: its first synonym. */
export function keyPointLabel(kp: string): string {
  return kp.split('|')[0].trim()
}

/** Multi-word synonym matches when all of its content words (stemmed) appear close together, in any order. */
function fuzzyPhrase(answerTokens: string[], phrase: string): boolean {
  const need = Array.from(new Set(contentTokens(phrase)))
  if (need.length < 2) return false
  const window = need.length + 4
  for (let i = 0; i < answerTokens.length; i++) {
    const seen = new Set<string>()
    for (let j = i; j < Math.min(answerTokens.length, i + window); j++) if (need.includes(answerTokens[j])) seen.add(answerTokens[j])
    if (seen.size === need.length) return true
  }
  return false
}

export function coverage(answer: string, keyPoints: string[]): Coverage {
  const text = ' ' + norm(answer).replace(/[.,!?;:()"]/g, ' ').replace(/\s+/g, ' ') + ' '
  const aTokens = contentTokens(answer)
  const covered: string[] = []
  const missed: string[] = []
  for (const kp of keyPoints) {
    const syns = kp.split('|').map((s) => s.trim()).filter(Boolean)
    const hit = syns.some((s) => hasPhrase(text.trim(), s) || fuzzyPhrase(aTokens, s))
    ;(hit ? covered : missed).push(keyPointLabel(kp))
  }
  return { covered, missed, ratio: keyPoints.length ? covered.length / keyPoints.length : 0 }
}

const SIGNPOST = /\b(first(ly)?|second(ly)?|third(ly)?|next|then|finally|lastly|for example|for instance|such as|because|as a result|so that|in summary|to sum up|overall|in short|to conclude|the main|one reason|another)\b/gi
const EXAMPLE = /\b(for example|for instance|in my (last|previous|current)|at my (last|previous|current)|when i|once i|i worked|i built|i led|i handled|in one project|on one project|in a project|at (my )?(college|university|company|work))\b/i
const CONCLUSION = /\b(in summary|to sum up|overall|in short|to conclude|that is why|that's why|so in the end|so that is|the key (point|thing)|that's how|that is how|the result was|which is why)\b/i
const S_MARK = /\b(when|at (my|the)|while i was|during|last (year|month)|in (2\d{3}|my previous)|we were|there was|our (team|client|company))\b/i
const T_MARK = /\b(my (task|role|goal|job|responsibility)|i was (responsible|asked|tasked)|i needed to|we needed to|the goal|had to|objective|supposed to)\b/i
const A_MARK = /\b(i (decided|started|created|built|wrote|led|organi[sz]ed|talked|spoke|asked|proposed|set up|developed|designed|implemented|analy[sz]ed|fixed|planned|reviewed|called|suggested|worked|used|took|made|ran|trained|explained)|so i|then i|i then)\b/i
const R_MARK = /\b(as a result|the result|result was|in the end|because of (this|that)|this (led|helped|saved|improved|reduced|increased)|we (saved|reduced|improved|increased|delivered|finished|won)|improved|reduced|increased|saved|delivered|achieved|successfully|\d+\s?(%|percent|x)|learned|lesson)\b/i

export interface StructureReport {
  score: number
  has: { opening: boolean; signposts: number; example: boolean; conclusion: boolean; star?: { S: boolean; T: boolean; A: boolean; R: boolean } }
  tips: string[]
}

export function structureReport(answer: string, type: QuestionType): StructureReport {
  const sents = sentences(answer)
  const words = wordCount(answer)
  const first = sents[0] || ''
  const opening = wordCount(first) >= 6 && !/^(um|uh|so um|well um|hmm)\b/i.test(first.trim())
  const signposts = (answer.match(SIGNPOST) || []).length
  const example = EXAMPLE.test(answer)
  const conclusion = CONCLUSION.test(answer) || (sents.length >= 4 && /\b(so|overall|that)\b/i.test(sents[sents.length - 1]))
  const tips: string[] = []
  let score = 0
  let star: StructureReport['has']['star']
  if (type === 'behavioral' || type === 'scenario') {
    star = { S: S_MARK.test(answer), T: T_MARK.test(answer), A: A_MARK.test(answer), R: R_MARK.test(answer) }
    const hits = Object.values(star).filter(Boolean).length
    score = hits * 20 + (opening ? 8 : 0) + (conclusion ? 6 : 0) + Math.min(signposts, 3) * 2
    if (!star.S) tips.push('Set the scene first: where were you and what was happening?')
    if (!star.T) tips.push('Say your specific task or goal ("My job was to...").')
    if (!star.A) tips.push('Spend the most time on what YOU did. Use "I", not only "we".')
    if (!star.R) tips.push('End with a result. Numbers help: time saved, percent improved, feedback received.')
  } else {
    score = (opening ? 25 : 0) + Math.min(signposts, 3) * 10 + (example ? 20 : 0) + (conclusion ? 20 : 5)
    if (!opening) tips.push('Start with a direct one-sentence answer before the details.')
    if (signposts < 2) tips.push('Use signpost words: "First...", "Second...", "For example...", "In short...".')
    if (!example) tips.push('Add one real example from your own work or study.')
    if (!conclusion) tips.push('Finish with a one-line summary so the interviewer remembers your point.')
  }
  if (words < 25) {
    score = Math.min(score, 45)
    tips.unshift('Your answer is very short. Aim for 45 to 90 seconds (about 100-200 words).')
  }
  return { score: Math.round(clamp(score)), has: { opening, signposts, example, conclusion, star }, tips }
}

const JARGON_LONG = /\b[a-z]{14,}\b/gi

export interface ClarityReport {
  score: number
  avgSentenceWords: number
  longSentences: string[]
  fillerCount: number
  tips: string[]
}

export function clarityReport(answer: string): ClarityReport {
  const sents = sentences(answer)
  const words = Math.max(1, wordCount(answer))
  const lens = sents.map((s) => wordCount(s))
  const avg = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0
  const longSentences = sents.filter((s) => wordCount(s) > 32)
  const { count: fillerCount } = countFillers(answer)
  const fillerRate = (fillerCount / words) * 100
  const longWords = (answer.match(JARGON_LONG) || []).length
  let score = 100
  score -= Math.max(0, avg - 22) * 2.2
  score -= longSentences.length * 8
  score -= Math.max(0, fillerRate - 1) * 6
  score -= Math.max(0, (longWords / words) * 100 - 3) * 3
  const tips: string[] = []
  if (avg > 24) tips.push(`Your sentences average ${Math.round(avg)} words. Try to keep most under 20.`)
  if (longSentences.length) tips.push(`Split ${longSentences.length} very long sentence${longSentences.length > 1 ? 's' : ''}. One idea per sentence.`)
  if (fillerCount > 2) tips.push(`You used ${fillerCount} filler words. A short silent pause sounds more confident than "um".`)
  if (longWords / words > 0.05) tips.push('Replace some long, formal words with simple ones (use "use" not "utilise").')
  return { score: Math.round(clamp(score)), avgSentenceWords: Math.round(avg * 10) / 10, longSentences, fillerCount, tips }
}

export function wordsPerMinute(text: string, durationSec: number): number {
  if (durationSec <= 0) return 0
  return Math.round((wordCount(text) / durationSec) * 60)
}

export interface DeliveryReport {
  score: number
  wpm: number
  tips: string[]
}

export function deliveryReport(text: string, durationSec: number): DeliveryReport {
  const wpm = wordsPerMinute(text, durationSec)
  const tips: string[] = []
  let score = 100
  if (durationSec > 0) {
    if (wpm > 170) {
      score -= Math.min(40, (wpm - 170) * 0.8)
      tips.push(`You spoke fast (${wpm} words a minute). Aim for 120-160 and pause between ideas.`)
    } else if (wpm < 95) {
      score -= Math.min(35, (95 - wpm) * 0.8)
      tips.push(`Your pace was slow (${wpm} words a minute). It is fine to think, but try to keep a steady flow.`)
    }
    if (durationSec < 20) {
      score -= 25
      tips.push('That was under 20 seconds. Most interview answers work best at 45 to 90 seconds.')
    } else if (durationSec > 150) {
      score -= 20
      tips.push('Over 2.5 minutes is long. Lead with the key point and stop once you have made it.')
    }
  }
  return { score: Math.round(clamp(score)), wpm, tips }
}

export interface EvalInput {
  question: BankQuestion | { type: QuestionType; keyPoints: string[] }
  answer: string
  durationSec: number
  /** true when the answer was spoken (delivery is then scored) */
  spoken: boolean
}

export interface EvalResult {
  scores: AnswerScores
  covered: string[]
  missed: string[]
  fillerCount: number
  wpm: number
  feedback: string[]
}

/** Deterministic, explainable scoring. The local LLM only adds narrative feedback on top of this. */
export function evaluateAnswer(inp: EvalInput): EvalResult {
  const { question, answer, durationSec, spoken } = inp
  const cov = coverage(answer, question.keyPoints)
  const st = structureReport(answer, question.type)
  const cl = clarityReport(answer)
  const dl = deliveryReport(answer, spoken ? durationSec : 0)

  const words = wordCount(answer)
  // Knowledge is the share of key points covered, with a small credit for a substantive answer.
  let knowledge = Math.round(cov.ratio * 100)
  // Behavioural / HR / scenario answers are judged on their elements, which people word in many ways, so blend in structure evidence.
  if (question.type !== 'technical') knowledge = Math.round(knowledge * 0.6 + st.score * 0.4)
  // AI-written questions have no reference key points: judge on how well the answer is built instead.
  if (question.keyPoints.length === 0) knowledge = Math.round((st.score + cl.score) / 2)
  if (words < 15) knowledge = Math.min(knowledge, 20)
  const delivery = spoken ? dl.score : Math.round((st.score + cl.score) / 2)

  const weights = question.type === 'technical' ? { k: 0.45, s: 0.2, c: 0.2, d: 0.15 } : { k: 0.3, s: 0.35, c: 0.2, d: 0.15 }
  const overall = Math.round(knowledge * weights.k + st.score * weights.s + cl.score * weights.c + delivery * weights.d)

  const feedback: string[] = []
  if (question.keyPoints.length === 0) feedback.push('This question was written by the AI, so the score focuses on structure and clarity, not on specific facts.')
  if (cov.missed.length) {
    feedback.push(`You did not mention: ${cov.missed.slice(0, 4).join('; ')}.`)
  }
  if (cov.covered.length && cov.ratio >= 0.6) feedback.push(`Good coverage: you included ${cov.covered.slice(0, 3).join(', ')}.`)
  feedback.push(...st.tips.slice(0, 2), ...cl.tips.slice(0, 2), ...(spoken ? dl.tips.slice(0, 1) : []))

  return {
    scores: { knowledge, structure: st.score, clarity: cl.score, delivery, overall: Math.round(clamp(overall)) },
    covered: cov.covered,
    missed: cov.missed,
    fillerCount: cl.fillerCount,
    wpm: dl.wpm,
    feedback
  }
}

export function gradeLabel(overall: number): string {
  if (overall >= 85) return 'Excellent'
  if (overall >= 70) return 'Strong'
  if (overall >= 55) return 'Good start'
  if (overall >= 40) return 'Needs work'
  return 'Keep practising'
}
