// Shared data model. Pure types only: safe to import from main, preload, renderer, worker tests.

export type DomainId =
  | 'general'
  | 'software-engineering'
  | 'frontend'
  | 'backend'
  | 'data-ml'
  | 'devops-cloud'
  | 'cybersecurity'
  | 'qa-testing'
  | 'mobile'
  | 'product-management'
  | 'project-management'
  | 'business-analysis'
  | 'marketing'
  | 'sales'
  | 'finance-accounting'
  | 'human-resources'
  | 'customer-support'
  | 'ux-design'
  | 'operations-supply-chain'
  | 'healthcare-nursing'
  | 'teaching-education'
  | 'mechanical-engineering'
  | 'civil-engineering'
  | 'electrical-engineering'
  | 'custom'

export type QuestionType = 'technical' | 'behavioral' | 'hr' | 'scenario'
export type Level = 'student' | 'entry' | 'mid' | 'senior'

/** One interview question in the built-in bank. */
export interface BankQuestion {
  id: string
  domain: DomainId
  type: QuestionType
  level: Level | 'any'
  q: string
  /**
   * Concepts a good answer touches. Each entry is a set of synonyms separated by "|",
   * e.g. "closure|lexical scope|captures variables". An entry counts as covered when ANY synonym appears.
   */
  keyPoints: string[]
  /** One-sentence coaching tip on how to approach the question. */
  tip: string
  /** A short model answer in plain, natural spoken English (60-120 words). */
  sample: string
  followUps: string[]
}

export interface Skill {
  name: string
  /** 1 (beginner) .. 5 (expert); optional */
  level?: number
  /** User confirmed they can discuss this skill in depth. Only verified skills are used in generated answers. */
  verified: boolean
}

export interface Experience {
  id: string
  company: string
  title: string
  location?: string
  start: string
  end: string
  bullets: string[]
}

export interface Project {
  id: string
  name: string
  description: string
  tech: string[]
  bullets: string[]
  link?: string
}

export interface Education {
  id: string
  school: string
  degree: string
  year: string
  details?: string
}

/** A reusable STAR story the candidate has written or confirmed. */
export interface Story {
  id: string
  title: string
  situation: string
  task: string
  action: string
  result: string
  tags: string[]
}

export interface Profile {
  fullName: string
  email: string
  phone: string
  location: string
  links: string[]
  headline: string
  summary: string
  targetRole: string
  domain: DomainId
  customDomain: string
  level: Level
  skills: Skill[]
  experience: Experience[]
  projects: Project[]
  education: Education[]
  certifications: string[]
  achievements: string[]
  languages: string[]
  stories: Story[]
  /** Raw resume text as imported (kept for keyword matching). */
  rawResume: string
  updatedAt: number
  /** People to ask for referrals / advice. Messages are drafted here but always sent by the candidate. */
  contacts?: Contact[]
  /** Reusable answers for application forms (notice period, expected salary, ...). Never passwords or ID numbers. */
  savedAnswers?: SavedAnswer[]
}

export type ContactStatus = 'to-contact' | 'sent' | 'replied' | 'referred' | 'no-reply' | 'declined'
export type ContactChannel = 'email' | 'linkedin' | 'other'
export type ContactRelation = 'colleague' | 'alumni' | 'friend' | 'recruiter' | 'new'

export interface Contact {
  id: string
  name: string
  company: string
  role: string
  channel: ContactChannel
  email: string
  profileUrl: string
  relation: ContactRelation
  jobId?: string
  status: ContactStatus
  notes: string
  createdAt: number
  sentAt?: number
  followUpAt?: number
}

export interface SavedAnswer {
  id: string
  label: string
  value: string
}

export type JobStatus = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected'

export interface Job {
  id: string
  company: string
  title: string
  location: string
  url: string
  jdText: string
  status: JobStatus
  notes: string
  createdAt: number
  appliedAt?: number
  followUpAt?: number
  matchScore?: number
  coverLetter?: string
}

export interface AnswerScores {
  /** Coverage of the expected key points, 0-100 */
  knowledge: number
  /** Opening, signposting, example, conclusion, 0-100 */
  structure: number
  /** Sentence length, filler words, jargon, 0-100 */
  clarity: number
  /** Pace and length, 0-100 (voice answers only meaningful) */
  delivery: number
  overall: number
}

export interface AnswerRecord {
  questionId: string
  question: string
  type: QuestionType
  domain: DomainId
  transcript: string
  durationSec: number
  scores: AnswerScores
  covered: string[]
  missed: string[]
  fillerCount: number
  wpm: number
  feedback: string[]
  aiFeedback?: string
}

export interface PracticeSession {
  id: string
  startedAt: number
  kind: 'mock'
  domain: DomainId
  type: QuestionType | 'mixed'
  level: Level
  jobId?: string
  answers: AnswerRecord[]
  overall: number
}

export type ModelTier = 'fast' | 'balanced' | 'best'

export interface Settings {
  onboarded: boolean
  theme: 'dark' | 'light'
  llmModel: string
  sttModel: string
  /** Seconds of silence that end a spoken utterance in live mode */
  silenceMs: number
  speakQuestions: boolean
  micDeviceId: string
  /** Unload AI models after this many idle minutes to give RAM back (0 = never) */
  unloadAfterMin: number
  llmThreads: number
}

export interface AppData {
  version: 1
  profile: Profile
  jobs: Job[]
  sessions: PracticeSession[]
  settings: Settings
  /** Per-question memory for spaced repetition: id -> {lastScore, due} */
  srs: Record<string, { lastScore: number; due: number; seen: number }>
}

export interface ModelInfo {
  id: string
  kind: 'llm' | 'stt'
  label: string
  note: string
  sizeMB: number
  ramMB: number
  installed: boolean
  recommended?: boolean
}

export interface AiStatus {
  llmLoaded: string | null
  sttLoaded: string | null
  busy: boolean
  downloading: { id: string; pct: number } | null
}
