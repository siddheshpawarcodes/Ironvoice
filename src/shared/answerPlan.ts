import type { BankQuestion, DomainId, Profile, QuestionType } from './types'
import { classifyQuestion } from './questionDetect'
import { nearestBankQuestion } from './bank'
import { keyPointLabel } from './scoring'
import { profileChunks, retrieve } from './retrieve'
import { sentences, wordCount } from './text'

export interface AnswerCard {
  question: string
  type: QuestionType
  /** One sentence to start with. */
  opening: string
  /** 3-5 short talking points, in the order to say them. */
  points: string[]
  /** A real example taken from the candidate's own profile, or null when the profile has nothing relevant. */
  example: { label: string; text: string } | null
  closing: string
  /** STAR scaffold for behavioural / scenario questions. */
  star?: { S: string; T: string; A: string; R: string; fromStory?: string }
  /** If the candidate probably cannot answer from experience, an honest bridge line. */
  honestBridge: string
  /** Where the content came from, so the UI can show it was not invented. */
  sources: string[]
  /** How well we matched the question to something we know: 'high' | 'medium' | 'low'. */
  confidence: 'high' | 'medium' | 'low'
  /** Longer model answer from the bank, if matched. */
  modelAnswer?: string
}

const OPENERS: Record<QuestionType, string[]> = {
  technical: ['Sure, let me explain this in simple steps.', 'Good question. I will start with the main idea.', 'Let me answer that clearly, and then give an example.'],
  behavioral: ['I can think of a good example. Let me explain the situation first.', 'Sure. One example that comes to mind is from my work.', 'Let me tell you about a time when this happened.'],
  hr: ['Thank you for asking. I will keep it short and honest.', 'Sure. I would put it this way.'],
  scenario: ['I would approach it step by step.', 'First, I would make sure I understand the situation.']
}

const CLOSERS: Record<QuestionType, string> = {
  technical: 'So, in short, that is how it works and why it matters in practice. Would you like more detail on any part?',
  behavioral: 'So the result was positive, and I learned something I still use today.',
  hr: 'That is why I think this role is a good fit for me.',
  scenario: 'That is the approach I would take, and I would adjust it as I learn more.'
}

function pick<T>(arr: T[], seed: string): T {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return arr[h % arr.length]
}

function firstSentence(text: string): string {
  return sentences(text)[0] || text
}

/**
 * Instant, deterministic answer scaffold. It is built ONLY from (a) the built-in question bank and
 * (b) facts the candidate wrote in their profile. Nothing is invented. A local LLM may polish it afterwards.
 */
export function buildAnswerCard(question: string, profile: Profile, domain?: DomainId, bank?: BankQuestion[]): AnswerCard {
  const cls = classifyQuestion(question)
  const hit = nearestBankQuestion(question, domain || profile.domain, bank)
  const type: QuestionType = hit && hit.score >= 0.5 ? hit.q.type : cls.type
  const sources: string[] = []
  const chunks = profileChunks(profile)
  const hits = retrieve(chunks, question, 3)

  let points: string[] = []
  let modelAnswer: string | undefined
  let opening = pick(OPENERS[type], question)
  if (hit) {
    points = hit.q.keyPoints.map(keyPointLabel)
    modelAnswer = hit.q.sample
    sources.push(`Question bank: "${hit.q.q}"`)
    if (type === 'technical' || type === 'hr') opening = firstSentence(hit.q.sample)
  }
  points = points.slice(0, 5)

  // Example: prefer a STAR story for behavioural questions, else the best-matching profile fact.
  let example: AnswerCard['example'] = null
  let star: AnswerCard['star']
  const storyHit = hits.find((h) => h.chunk.kind === 'story')
  if ((type === 'behavioral' || type === 'scenario') && (storyHit || profile.stories.length)) {
    const story = profile.stories.find((s) => s.id === storyHit?.chunk.id) || (hits.length ? undefined : undefined)
    if (story) {
      star = { S: story.situation, T: story.task, A: story.action, R: story.result, fromStory: story.title }
      sources.push(`Your story: ${story.title}`)
    }
  }
  const factHit = hits.find((h) => h.chunk.kind !== 'story' && h.chunk.kind !== 'skill') || hits[0]
  if (factHit) {
    example = { label: factHit.chunk.label, text: factHit.chunk.text }
    sources.push(`Your profile: ${factHit.chunk.label}`)
  }
  if ((type === 'behavioral' || type === 'scenario') && !star) {
    star = {
      S: example ? `Set the scene around: ${example.text}` : 'Where were you, and what was the situation?',
      T: 'What was your specific job or goal?',
      A: 'What exactly did YOU do? Give 2-3 concrete steps.',
      R: 'What changed? Use a number or a clear outcome, then say what you learned.'
    }
  }

  if (!points.length) {
    if (type === 'behavioral') points = ['Situation: set the scene in one sentence', 'Task: your goal or responsibility', 'Action: what YOU did, step by step', 'Result: the outcome, with a number if you can', 'Lesson: what you learned']
    else if (type === 'scenario') points = ['Clarify what you do not yet know', 'List the options and the risks', 'Choose one and say why', 'Say how you would check it worked']
    else if (type === 'hr') points = ['Answer directly in one sentence', 'Give one proof from your experience', 'Link it to this role or company', 'Stay positive and honest']
    else points = ['Give a one-sentence definition or answer', 'Explain how or why it works', 'Give one example from your work or study', 'Mention one trade-off or limitation']
  }

  const topic = question.replace(/[?.!]+$/, '').replace(/^(what is|what are|how does|how do|explain|tell me about|can you explain|describe)\s+/i, '').slice(0, 60)
  const honestBridge = `I have not used ${topic ? `"${topic}"` : 'that'} directly, but the closest thing I have done is... and I would learn the rest quickly by reading the documentation and testing a small example.`

  let confidence: AnswerCard['confidence'] = 'low'
  if (hit && hit.score >= 0.6) confidence = 'high'
  else if (hit || (hits[0] && hits[0].score > 2)) confidence = 'medium'

  return { question, type, opening, points, example, closing: CLOSERS[type], star, honestBridge, sources, confidence, modelAnswer }
}

export function cardToSpeakable(card: AnswerCard): string {
  const parts = [card.opening, ...card.points.map((p, i) => `${i + 1}. ${p}`)]
  if (card.example) parts.push(`Example: ${card.example.text}`)
  parts.push(card.closing)
  return parts.join('\n')
}

export function cardWordCount(card: AnswerCard): number {
  return wordCount(cardToSpeakable(card))
}
