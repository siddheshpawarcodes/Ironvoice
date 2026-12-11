import type { BankQuestion, DomainId, Level, QuestionType } from './types'
import { BANK_TECH } from './data/bank-tech'
import { BANK_BUSINESS } from './data/bank-business'
import { BANK_GENERAL } from './data/bank-general'
import { contentTokens } from './text'

export interface DomainInfo {
  id: DomainId
  label: string
  group: 'Technology' | 'Business' | 'Engineering & Science' | 'People & Public' | 'Any field'
}

export const DOMAINS: DomainInfo[] = [
  { id: 'software-engineering', label: 'Software Engineering', group: 'Technology' },
  { id: 'frontend', label: 'Frontend / Web', group: 'Technology' },
  { id: 'backend', label: 'Backend / APIs', group: 'Technology' },
  { id: 'data-ml', label: 'Data / ML / AI', group: 'Technology' },
  { id: 'devops-cloud', label: 'DevOps / Cloud', group: 'Technology' },
  { id: 'cybersecurity', label: 'Cybersecurity', group: 'Technology' },
  { id: 'qa-testing', label: 'QA / Testing', group: 'Technology' },
  { id: 'mobile', label: 'Mobile Apps', group: 'Technology' },
  { id: 'product-management', label: 'Product Management', group: 'Business' },
  { id: 'project-management', label: 'Project Management', group: 'Business' },
  { id: 'business-analysis', label: 'Business Analysis', group: 'Business' },
  { id: 'marketing', label: 'Marketing', group: 'Business' },
  { id: 'sales', label: 'Sales', group: 'Business' },
  { id: 'finance-accounting', label: 'Finance / Accounting', group: 'Business' },
  { id: 'operations-supply-chain', label: 'Operations / Supply Chain', group: 'Business' },
  { id: 'ux-design', label: 'UX / Design', group: 'Business' },
  { id: 'mechanical-engineering', label: 'Mechanical Engineering', group: 'Engineering & Science' },
  { id: 'civil-engineering', label: 'Civil Engineering', group: 'Engineering & Science' },
  { id: 'electrical-engineering', label: 'Electrical Engineering', group: 'Engineering & Science' },
  { id: 'healthcare-nursing', label: 'Healthcare / Nursing', group: 'People & Public' },
  { id: 'teaching-education', label: 'Teaching / Education', group: 'People & Public' },
  { id: 'human-resources', label: 'Human Resources', group: 'People & Public' },
  { id: 'customer-support', label: 'Customer Support', group: 'People & Public' },
  { id: 'general', label: 'General (any job)', group: 'Any field' },
  { id: 'custom', label: 'Other field (type your own)', group: 'Any field' }
]

export const ALL_QUESTIONS: BankQuestion[] = [...BANK_GENERAL, ...BANK_TECH, ...BANK_BUSINESS]

export function domainLabel(id: DomainId): string {
  return DOMAINS.find((d) => d.id === id)?.label || id
}

const LEVEL_ORDER: Level[] = ['student', 'entry', 'mid', 'senior']

export function levelDistance(q: BankQuestion, level: Level): number {
  if (q.level === 'any') return 0.5
  return Math.abs(LEVEL_ORDER.indexOf(q.level) - LEVEL_ORDER.indexOf(level))
}

export interface QuestionFilter {
  domain: DomainId
  type?: QuestionType | 'mixed'
  level?: Level
}

/** Questions for a domain. 'custom' and thin domains fall back to general questions. */
export function questionsFor(f: QuestionFilter, bank: BankQuestion[] = ALL_QUESTIONS): BankQuestion[] {
  let pool = bank.filter((q) => q.domain === f.domain)
  if (f.type && f.type !== 'mixed') {
    const typed = pool.filter((q) => q.type === f.type)
    // behavioural / HR / scenario questions apply to every field; fill from general when the domain has few
    const general = bank.filter((q) => q.domain === 'general' && q.type === f.type)
    pool = f.domain === 'general' || f.type === 'technical' ? typed : [...typed, ...general]
  } else if (f.domain !== 'general') {
    pool = [...pool, ...bank.filter((q) => q.domain === 'general')]
  }
  return pool
}

const STOP_Q = new Set(['tell', 'describe', 'explain', 'would', 'could', 'give', 'example', 'walk', 'through'])

/** Find the bank question closest in meaning (token overlap) to free text, e.g. a question heard in the live assistant. */
export function nearestBankQuestion(text: string, domain?: DomainId, bank: BankQuestion[] = ALL_QUESTIONS): { q: BankQuestion; score: number } | null {
  const toks = new Set(contentTokens(text).filter((t) => !STOP_Q.has(t)))
  if (toks.size < 2) return null
  let best: { q: BankQuestion; score: number } | null = null
  for (const q of bank) {
    const qt = new Set(contentTokens(q.q).filter((t) => !STOP_Q.has(t)))
    if (!qt.size) continue
    let inter = 0
    for (const t of toks) if (qt.has(t)) inter++
    let score = inter / Math.sqrt(toks.size * qt.size)
    if (domain && (q.domain === domain || q.domain === 'general')) score *= 1.08
    if (!best || score > best.score) best = { q, score }
  }
  return best && best.score >= 0.34 ? best : null
}
