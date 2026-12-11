import type { Job, JobStatus, Profile } from './types'
import { extractKeywords, matchResume } from './keywords'
import { profileText } from './resumeParse'
import { retrieve, profileChunks } from './retrieve'

export const JOB_COLUMNS: Array<{ id: JobStatus; label: string; hint: string }> = [
  { id: 'saved', label: 'Saved', hint: 'Interesting roles to apply for' },
  { id: 'applied', label: 'Applied', hint: 'Waiting to hear back' },
  { id: 'interview', label: 'Interviewing', hint: 'Prepare for these first' },
  { id: 'offer', label: 'Offer', hint: 'Compare and negotiate' },
  { id: 'rejected', label: 'Closed', hint: 'Learn and move on' }
]

export interface SearchSite {
  name: string
  url: string
}

/** Opens normal job-board search pages in the browser. The candidate applies by hand: no automation, no spam. */
export function jobSearchLinks(role: string, location: string): SearchSite[] {
  const q = encodeURIComponent(role.trim() || 'jobs')
  const l = encodeURIComponent(location.trim())
  return [
    { name: 'LinkedIn', url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}` },
    { name: 'Indeed', url: `https://www.indeed.com/jobs?q=${q}&l=${l}` },
    { name: 'Glassdoor', url: `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${q}&locT=C&locKeyword=${l}` },
    { name: 'Naukri (India)', url: `https://www.naukri.com/${q.replace(/%20/g, '-').toLowerCase()}-jobs${l ? '-in-' + l.replace(/%20/g, '-').toLowerCase() : ''}` },
    { name: 'Google Jobs', url: `https://www.google.com/search?q=${q}+jobs+${l}&ibp=htl;jobs` },
    { name: 'Wellfound (startups)', url: `https://wellfound.com/jobs?query=${q}` },
    { name: 'We Work Remotely', url: `https://weworkremotely.com/remote-jobs/search?term=${q}` }
  ]
}

export function scoreJob(p: Profile, jdText: string): number {
  if (!jdText.trim()) return 0
  return matchResume(profileText(p), jdText).score
}

export function coverLetterTemplate(p: Profile, job: { company: string; title: string; jdText: string }): string {
  const kws = extractKeywords(job.jdText, 12).map((k) => k.term)
  const m = matchResume(profileText(p), job.jdText)
  const strengths = m.matched.slice(0, 3).map((k) => k.term)
  const hits = retrieve(profileChunks(p), `${job.title} ${kws.join(' ')}`, 2).filter((h) => h.chunk.kind === 'experience' || h.chunk.kind === 'project' || h.chunk.kind === 'achievement')
  const proof = hits.map((h) => h.chunk.text.replace(/[.\s]+$/, '')).slice(0, 2)
  const role = job.title || 'this role'
  const co = job.company || 'your company'
  const lines: string[] = []
  lines.push(`Dear Hiring Manager,`)
  lines.push('')
  lines.push(
    `I am applying for the ${role} position at ${co}. ${p.headline ? `I am ${/^[aeiou]/i.test(p.headline) ? 'an' : 'a'} ${p.headline.toLowerCase()}` : 'I am a motivated professional'}${strengths.length ? ` with hands-on strengths in ${strengths.join(', ')}` : ''}, and the requirements in your posting match the work I enjoy most.`
  )
  lines.push('')
  if (proof.length) {
    lines.push(`Here is some of the work that is relevant to this role: ${proof.map((x, i) => `${i === 0 ? '' : 'Also, '}${x.charAt(0).toLowerCase() === x.charAt(0) ? x : x.charAt(0) + x.slice(1)}.`).join(' ')}`)
  } else {
    lines.push(`I bring a strong learning mindset, reliable teamwork, and a record of finishing what I start. I would welcome the chance to show this in the role.`)
  }
  lines.push('')
  lines.push(`I would be glad to discuss how I can contribute to ${co}. Thank you for your time and consideration.`)
  lines.push('')
  lines.push('Kind regards,')
  lines.push(p.fullName || 'Your Name')
  if (p.phone || p.email) lines.push([p.phone, p.email].filter(Boolean).join(' | '))
  return lines.join('\n')
}

export function followUpEmail(p: Profile, job: Job, kind: 'after-applying' | 'after-interview' | 'thank-you' | 'no-response'): { subject: string; body: string } {
  const name = p.fullName || 'Your Name'
  const role = job.title || 'the role'
  const co = job.company || 'your team'
  switch (kind) {
    case 'after-applying':
      return {
        subject: `Following up on my application: ${role}`,
        body: `Dear Hiring Team,\n\nI applied for the ${role} position at ${co} and wanted to confirm that my application was received. I remain very interested in the role and would be happy to share anything else that would help.\n\nThank you for your time.\n\nKind regards,\n${name}`
      }
    case 'after-interview':
      return {
        subject: `Thank you: ${role} interview`,
        body: `Dear [Interviewer name],\n\nThank you for taking the time to speak with me about the ${role} position at ${co}. I enjoyed learning more about the team, and our conversation made me more excited about the role.\n\nPlease let me know if you need any further information from me. I look forward to hearing about next steps.\n\nKind regards,\n${name}`
      }
    case 'thank-you':
      return {
        subject: `Thank you, ${co}`,
        body: `Dear [Name],\n\nThank you for the opportunity to interview for the ${role} role. I appreciated your time and the insight into how ${co} works. I would be glad to answer any follow-up questions.\n\nBest regards,\n${name}`
      }
    default:
      return {
        subject: `Checking in: ${role}`,
        body: `Dear Hiring Team,\n\nI hope you are well. I wanted to check in on the status of my application for the ${role} position at ${co}. I am still very interested and happy to provide any further information.\n\nThank you,\n${name}`
      }
  }
}

/** Dates: what to do next on each job. */
export function nextActions(jobs: Job[], now = Date.now()): Array<{ job: Job; action: string; urgency: 'high' | 'normal' }> {
  const day = 86400000
  const out: Array<{ job: Job; action: string; urgency: 'high' | 'normal' }> = []
  for (const j of jobs) {
    if (j.status === 'interview') out.push({ job: j, action: 'Practise a mock interview for this role', urgency: 'high' })
    if (j.status === 'applied' && j.appliedAt && now - j.appliedAt > 7 * day) out.push({ job: j, action: 'No reply for over a week: send a polite follow-up', urgency: 'normal' })
    if (j.followUpAt && j.followUpAt <= now && j.status !== 'rejected' && j.status !== 'offer') out.push({ job: j, action: 'Follow-up date reached', urgency: 'high' })
    if (j.status === 'saved' && now - j.createdAt > 5 * day) out.push({ job: j, action: 'Saved for 5+ days: apply or archive', urgency: 'normal' })
  }
  return out
}
