import type { Profile, QuestionType, Level, DomainId } from './types'
import type { AnswerCard } from './answerPlan'
import { domainLabel } from './bank'
import { profileChunks } from './retrieve'

/**
 * Prompts are kept SHORT and rigid because the local models are small (1.5-4B parameters).
 * Every prompt states the no-invention rule. Output formats are plain lines, easy to parse.
 */

export const SYSTEM_COACH =
  'You are a calm, practical interview coach. Use simple, natural spoken English with short sentences. ' +
  'Use ONLY facts given in the PROFILE or NOTES. Never invent employers, tools, numbers, dates or achievements. ' +
  'If something is not in the profile, say so or leave it out. Be concise.'

export function profileDigest(p: Profile, maxChars = 1400): string {
  const lines: string[] = []
  if (p.headline || p.targetRole) lines.push(`Role: ${p.headline || p.targetRole} (${p.level})`)
  const skills = p.skills.filter((s) => s.verified || p.skills.every((x) => !x.verified)).map((s) => s.name)
  if (skills.length) lines.push(`Skills: ${skills.slice(0, 25).join(', ')}`)
  for (const e of p.experience.slice(0, 3)) lines.push(`Work: ${e.title} at ${e.company} (${e.start}-${e.end}): ${e.bullets.slice(0, 3).join(' | ')}`)
  for (const pr of p.projects.slice(0, 3)) lines.push(`Project: ${pr.name}: ${pr.description} ${pr.bullets.slice(0, 2).join(' | ')}`)
  for (const a of p.achievements.slice(0, 3)) lines.push(`Achievement: ${a}`)
  const text = lines.join('\n')
  return text.length > maxChars ? text.slice(0, maxChars) + '...' : text
}

/** Live assistant polish: turn the deterministic card into 3-4 spoken talking points. */
export function polishAnswerPrompt(card: AnswerCard, p: Profile): { system: string; user: string } {
  const notes = [
    card.modelAnswer ? `Reference answer: ${card.modelAnswer}` : '',
    card.points.length ? `Key points to cover: ${card.points.join('; ')}` : '',
    card.example ? `Candidate's relevant experience: ${card.example.text}` : ''
  ]
    .filter(Boolean)
    .join('\n')
  return {
    system: SYSTEM_COACH,
    user:
      `Interview question: ${card.question}\n\nPROFILE:\n${profileDigest(p, 900)}\n\nNOTES:\n${notes || 'None.'}\n\n` +
      `Write what the candidate could say, as 3 to 4 short bullet points (start each with "- "). ` +
      `Each bullet is one simple spoken sentence under 20 words. Use the candidate's own experience when relevant. No numbers unless in the profile.`
  }
}

export function evaluationPrompt(question: string, answer: string, missed: string[]): { system: string; user: string } {
  return {
    system: SYSTEM_COACH,
    user:
      `Interview question: ${question}\n\nCandidate answer: ${answer}\n\n` +
      (missed.length ? `Points the answer did not mention: ${missed.join('; ')}\n\n` : '') +
      'Give feedback in exactly 3 lines:\n' +
      'Good: <one specific thing done well>\n' +
      'Improve: <one specific thing to improve>\n' +
      'Try saying: <one improved opening sentence the candidate could use>'
  }
}

export function questionGenPrompt(opts: { field: string; type: QuestionType | 'mixed'; level: Level; count: number; jd?: string; profile?: Profile }): { system: string; user: string } {
  const jd = opts.jd ? `\nJob description (excerpt):\n${opts.jd.slice(0, 1200)}\n` : ''
  const prof = opts.profile ? `\nCandidate background:\n${profileDigest(opts.profile, 500)}\n` : ''
  return {
    system: 'You write realistic job interview questions. Output only the questions.',
    user:
      `Write ${opts.count} ${opts.type === 'mixed' ? 'varied' : opts.type} interview questions for a ${opts.level}-level candidate in: ${opts.field}.${jd}${prof}\n` +
      'Rules: one question per line, numbered "1." to "' + opts.count + '.". Plain spoken style. No explanations, no answers.'
  }
}

export function followUpPrompt(question: string, answer: string): { system: string; user: string } {
  return {
    system: 'You are an interviewer. Ask one short, natural follow-up question. Output only the question.',
    user: `Question asked: ${question}\nCandidate answer: ${answer.slice(0, 700)}\n\nAsk ONE follow-up question that probes something the candidate said or skipped.`
  }
}

export function bulletRewritePrompt(bullet: string, jdKeywords: string[]): { system: string; user: string } {
  return {
    system:
      'You improve resume bullets. Keep every fact. Do NOT add numbers, tools, or results that are not in the original. ' +
      'Start with a strong action verb, keep under 25 words, output only the rewritten bullet.',
    user: `Original bullet: ${bullet}\nKeywords the job wants (use ONLY if they truly fit the original): ${jdKeywords.slice(0, 8).join(', ')}\n\nRewritten bullet:`
  }
}

export function coverLetterPrompt(p: Profile, job: { company: string; title: string; jdText: string }, keywords: string[]): { system: string; user: string } {
  return {
    system: SYSTEM_COACH + ' Write in a warm, direct, professional tone. No clichés like "I am writing to express".',
    user:
      `Write a cover letter body (3 short paragraphs, under 200 words) for the ${job.title} role at ${job.company}.\n\n` +
      `PROFILE:\n${profileDigest(p, 1100)}\n\nKey job requirements: ${keywords.slice(0, 10).join(', ')}\n\n` +
      'Paragraph 1: why this role and company. Paragraph 2: two relevant strengths proven by the PROFILE. Paragraph 3: a polite close. Do not invent anything. Do not include a greeting or signature.'
  }
}

export function profileExtractPrompt(resumeText: string): { system: string; user: string } {
  return {
    system: 'You extract structured data from resumes. Output only valid JSON.',
    user: `Resume text:\n${resumeText.slice(0, 3500)}\n\nReturn JSON with keys: headline (string), summary (string, max 2 sentences copied or condensed from the text), targetRole (string).`
  }
}

export function storyPrompt(raw: string): { system: string; user: string } {
  return {
    system: SYSTEM_COACH,
    user: `The candidate described an experience:\n"${raw.slice(0, 1200)}"\n\nSplit it into STAR lines using ONLY what they said:\nSituation: ...\nTask: ...\nAction: ...\nResult: ...\n(If the result is missing, write: Result: (not mentioned))`
  }
}

export function describeCandidateForInterviewer(p: Profile, domain: DomainId): string {
  return `Field: ${domainLabel(domain)}. ${profileChunks(p).length ? profileDigest(p, 600) : 'No profile provided.'}`
}

export function outreachPolishPrompt(draft: string, p: Profile, channel: 'email' | 'linkedin'): { system: string; user: string } {
  return {
    system: SYSTEM_COACH + ' You polish short networking messages. Keep every fact exactly as written. Add no new claims, numbers or flattery.',
    user:
      `Rewrite this ${channel === 'linkedin' ? 'LinkedIn note (max 290 characters)' : 'email body (under 130 words)'} so it sounds natural, warm and respectful of the reader's time. ` +
      'Keep the polite way out ("no worries if not"). Keep names and the greeting. Do not add a subject line.\n\n' +
      `SENDER FACTS:\n${profileDigest(p, 600)}\n\nDRAFT:\n${draft}`
  }
}
