import type { QuestionType } from './types'
import { norm, sentences, wordCount } from './text'

const Q_START = /^(what|why|how|when|where|which|who|whom|whose|can you|could you|would you|will you|do you|did you|does|have you|has|are you|were you|is there|is it|tell me|walk me through|take me through|talk me through|describe|explain|give me|share|talk about|talk to me|let's talk|i'd like to hear|i would like to hear|how would|what would|if you|imagine|suppose|say you|so tell|and what|and how|and why)\b/
const BACKCHANNEL = /^(ok|okay|alright|great|good|nice|thanks|thank you|sure|right|yes|yeah|no|hmm|uh huh|got it|i see|sounds good|perfect|cool|awesome|welcome|hello|hi|hey|nice to meet you)\b[\s,.!]*$/
const FILLER_START = /^(so|and|okay|ok|alright|well|now|um|uh|great|right)[, ]+/

export function looksLikeQuestion(text: string): boolean {
  const t = norm(text).replace(/^["'\s]+|["'\s]+$/g, '')
  if (!t || wordCount(t) < 3) return false
  if (BACKCHANNEL.test(t)) return false
  if (t.endsWith('?')) return true
  const stripped = t.replace(FILLER_START, '').replace(FILLER_START, '')
  return Q_START.test(stripped) && wordCount(stripped) >= 4
}

export interface Classified {
  type: QuestionType
  confidence: number
}

const BEHAVIORAL = /\b(tell me about a time|describe a (time|situation)|give me an example|example of (a time|when)|have you ever|a time when|time you|how did you (handle|deal|manage|react|respond)|situation where|tell us about a|walk me through a (time|project|situation)|biggest (challenge|failure|mistake|accomplishment)|proud of|conflict|disagree|difficult (coworker|colleague|customer|manager|boss))/
const HR = /\b(about yourself|your strengths?|your weakness|greatest weakness|why (do you want|are you interested|should we hire|this (company|role|job)|are you leaving|did you leave)|where do you see yourself|five years|5 years|salary|compensation|expectation|notice period|relocate|relocation|gap in your|career gap|work style|work-life|why us|why our company|what motivates|do you have any questions for|hobbies|available to start|joining|your goals|your ambition|career goals|ideal (job|manager|team))/
const SCENARIO = /\b(what would you do|how would you (handle|approach|deal|respond|solve|design|prioriti[sz]e|decide|test|debug|improve|measure)|imagine|suppose|if you (were|had|found|discovered)|say you|you are (asked|given|in charge|working)|your (manager|client|customer|team) (asks|asked|comes|calls)|what if)\b/

export function classifyQuestion(text: string): Classified {
  const t = norm(text)
  if (BEHAVIORAL.test(t)) return { type: 'behavioral', confidence: 0.85 }
  if (HR.test(t)) return { type: 'hr', confidence: 0.85 }
  if (SCENARIO.test(t)) return { type: 'scenario', confidence: 0.7 }
  return { type: 'technical', confidence: 0.5 }
}

/**
 * From a chunk of transcript (possibly several sentences, possibly with small talk before the real question),
 * return the question to answer, or null if nothing looks like one.
 * Looks backwards: the most recent question wins, and one immediately preceding context sentence is attached
 * when the question is very short ("Why?" / "How so?").
 */
export function extractQuestion(chunk: string): string | null {
  const sents = sentences(chunk.replace(/\s+/g, ' ').trim())
  if (!sents.length) return null
  for (let i = sents.length - 1; i >= 0; i--) {
    if (looksLikeQuestion(sents[i])) {
      let q = sents[i]
      // a question and its lead-in often come as "Tell me about a project you are proud of. What was your role?"
      if (wordCount(q) < 6 && i > 0) q = `${sents[i - 1]} ${q}`
      return q.replace(/^(so|and|okay|ok|alright|well|now)[, ]+/i, '').trim()
    }
  }
  return null
}

/** Is this chunk the interviewer still talking mid-question (no closing punctuation / very short)? */
export function seemsIncomplete(text: string): boolean {
  const t = text.trim()
  if (!t) return true
  if (/[?.!]$/.test(t)) return false
  return wordCount(t) < 5 || /\b(and|or|but|so|because|that|which|the|a|an|to|of|in|on|for|with)$/i.test(t)
}
