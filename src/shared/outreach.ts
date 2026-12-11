import type { Contact, ContactRelation, ContactStatus, Job, Profile, SavedAnswer } from './types'
import { totalExperienceYears } from './resumeParse'

/**
 * Referral and application helpers. Everything here only DRAFTS text from the candidate's own profile.
 * Nothing is sent, submitted or logged into anywhere: the candidate reads, edits and presses send themselves.
 */

export const CONTACT_STATUS_LABEL: Record<ContactStatus, string> = {
  'to-contact': 'To contact',
  sent: 'Sent',
  replied: 'Replied',
  referred: 'Referred me',
  'no-reply': 'No reply',
  declined: 'Declined'
}

export const RELATION_LABEL: Record<ContactRelation, string> = {
  colleague: 'Former colleague',
  alumni: 'Alumni / classmate',
  friend: 'Friend or family',
  recruiter: 'Recruiter',
  new: 'Someone I have not met'
}

export interface Draft {
  subject: string
  body: string
  /** LinkedIn connection notes are limited to 300 characters. */
  short: string
}

const firstName = (n: string) => (n.trim().split(/\s+/)[0] || 'there').replace(/[,.;:]$/, '')

function strengths(p: Profile): string {
  const names = p.skills.filter((s) => s.verified).map((s) => s.name)
  const list = (names.length ? names : p.skills.map((s) => s.name)).slice(0, 3)
  if (!list.length) return ''
  return list.length === 1 ? list[0] : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]
}

function whoAmI(p: Profile): string {
  const yrs = totalExperienceYears(p)
  const role = (p.headline || p.targetRole || '').trim()
  const bits: string[] = []
  if (role) bits.push(`I work as a ${role.toLowerCase().replace(/^an? /, '')}${yrs >= 1 ? ` with about ${Math.round(yrs)} year${Math.round(yrs) === 1 ? '' : 's'} of experience` : ''}`)
  const st = strengths(p)
  if (st) bits.push(`mostly in ${st}`)
  return bits.length ? bits.join(', ') + '.' : ''
}

export function trimTo(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const sp = cut.lastIndexOf(' ')
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '') + '…'
}

export function referralDraft(p: Profile, c: Contact, job?: Pick<Job, 'title' | 'company' | 'url'>): Draft {
  const me = p.fullName || 'Your Name'
  const hi = firstName(c.name)
  const role = job?.title || p.targetRole || 'a role'
  const co = job?.company || c.company || 'your company'
  const intro = whoAmI(p)
  const link = job?.url ? ` Here is the posting: ${job.url}` : ''
  let lines: string[]
  let subject: string
  let short: string

  if (c.relation === 'recruiter') {
    subject = `${role} – introduction from ${me}`
    lines = [
      `Hi ${hi},`,
      '',
      `I came across ${co} and I am interested in ${role} opportunities. ${intro}`.trim(),
      '',
      `If there is a suitable opening, I would be glad to share my resume or have a short call.${link}`,
      '',
      'Thank you for your time.',
      me
    ]
    short = `Hi ${hi}, I'm interested in ${role} roles at ${co}. ${intro} Happy to share my resume if there's a fit. Thanks, ${me}`
  } else if (c.relation === 'new') {
    subject = `Quick question about working at ${co}`
    lines = [
      `Hi ${hi},`,
      '',
      `I hope you don't mind a message from someone you haven't met. ${intro}`.trim(),
      '',
      `I'm exploring ${role} roles and noticed you work at ${co}. Would you be open to sharing, in a few lines, what the team is like and what they value when hiring? Even a short reply would help a lot.${link}`,
      '',
      "I'm happy to send my resume, and no worries at all if you're too busy.",
      '',
      'Thank you,',
      me
    ]
    short = `Hi ${hi}, I'm exploring ${role} roles and saw you work at ${co}. ${intro} Could I ask you 2 quick questions about the team? Thanks, ${me}`
  } else {
    const warm = c.relation === 'friend' ? `I hope you're doing well!` : `I hope you've been well.`
    subject = `Could you refer me for ${role} at ${co}?`
    lines = [
      `Hi ${hi},`,
      '',
      warm,
      '',
      `I'm applying for ${role} at ${co}. ${intro}`.trim() + (link ? `\n${link.trim()}` : ''),
      '',
      `If you feel I'd be a good fit, would you be comfortable referring me? I've attached my resume so you can judge. If it's not possible or you'd prefer not to, I completely understand.`,
      '',
      'Thank you so much,',
      me
    ]
    short = `Hi ${hi}, I'm applying for ${role} at ${co}. ${intro} Would you be open to referring me? Happy to send my resume. Thanks, ${me}`
  }
  return { subject, body: lines.join('\n').replace(/\n{3,}/g, '\n\n'), short: trimTo(short.replace(/\s+/g, ' '), 295) }
}

export function followUpDraft(p: Profile, c: Contact, job?: Pick<Job, 'title' | 'company'>): Draft {
  const me = p.fullName || 'Your Name'
  const hi = firstName(c.name)
  const role = job?.title || p.targetRole || 'the role'
  const co = job?.company || c.company || 'your company'
  const body = `Hi ${hi},\n\nJust a gentle follow-up on my earlier message about ${role} at ${co}. I know things get busy, so please don't feel any pressure. If it helps, I'm happy to send a short summary of my background.\n\nThank you again,\n${me}`
  return { subject: `Re: ${role} at ${co}`, body, short: trimTo(`Hi ${hi}, a gentle follow-up on my earlier note about ${role} at ${co}. No pressure at all, and thank you for considering it. ${me}`, 295) }
}

export function thankYouDraft(p: Profile, c: Contact, job?: Pick<Job, 'title' | 'company'>): Draft {
  const me = p.fullName || 'Your Name'
  const hi = firstName(c.name)
  const co = job?.company || c.company || 'the company'
  const body = `Hi ${hi},\n\nThank you so much for taking the time to help with my application at ${co}. I really appreciate it, and I'll keep you posted on how it goes.\n\nBest wishes,\n${me}`
  return { subject: `Thank you, ${hi}`, body, short: trimTo(`Hi ${hi}, thank you so much for your help with ${co}. I really appreciate it and will let you know how it goes. ${me}`, 295) }
}

// ---------- links that open the person's OWN mail app / webmail with the draft filled in ----------
const enc = encodeURIComponent
/** Long bodies break some mail apps; keep the URL under about 1800 characters. */
const limitBody = (b: string, room: number) => (enc(b).length > room ? trimTo(b, Math.max(200, Math.floor(room / 3))) : b)

export function mailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${enc(to.trim())}?subject=${enc(subject)}&body=${enc(limitBody(body, 1500))}`
}
export function gmailUrl(to: string, subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to.trim())}&su=${enc(subject)}&body=${enc(limitBody(body, 1500))}`
}
export function outlookUrl(to: string, subject: string, body: string): string {
  return `https://outlook.office.com/mail/deeplink/compose?to=${enc(to.trim())}&subject=${enc(subject)}&body=${enc(limitBody(body, 1500))}`
}
export const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())

// ---------- reminders ----------
export function outreachActions(contacts: Contact[], now = Date.now()): Array<{ contact: Contact; action: string; urgency: 'high' | 'normal' }> {
  const day = 86400000
  const out: Array<{ contact: Contact; action: string; urgency: 'high' | 'normal' }> = []
  for (const c of contacts) {
    if (c.status === 'sent' && c.followUpAt && c.followUpAt <= now) out.push({ contact: c, action: `Send a gentle follow-up to ${c.name} (sent ${Math.max(1, Math.round((now - (c.sentAt || now)) / day))} days ago)`, urgency: 'high' })
    else if (c.status === 'to-contact' && now - c.createdAt > 2 * day) out.push({ contact: c, action: `Write to ${c.name}`, urgency: 'normal' })
    else if (c.status === 'referred' && !c.notes.toLowerCase().includes('thanked')) out.push({ contact: c, action: `Thank ${c.name} for the referral`, urgency: 'normal' })
  }
  return out
}

// ---------- application answers ----------
export const SUGGESTED_ANSWER_LABELS = ['Notice period', 'Current salary', 'Expected salary', 'Willing to relocate?', 'Work authorisation', 'Earliest start date', 'Portfolio / GitHub link', 'Reason for leaving my last job']

/** Things that must never be stored in a notes-style field. */
export const SENSITIVE = /pass(word|code)|\botp\b|\bcvv\b|card\s*(no|number)|\bpin\b|aadhaar|aadhar|\bpan\s*(no|number|card)?\b|\bssn\b|passport\s*(no|number)|secret|api[\s_-]?key|token/i
export const isSensitive = (s: string) => SENSITIVE.test(s)

export interface AnswerSuggestion {
  id: string
  label: string
  value: string
  /** true when the person should add one personal detail before using it */
  needsEdit?: boolean
}

export function applicationAnswers(p: Profile, job: Pick<Job, 'title' | 'company'>, saved: SavedAnswer[] = []): AnswerSuggestion[] {
  const yrs = Math.round(totalExperienceYears(p))
  const st = strengths(p)
  const wins = [...p.achievements, ...p.experience.flatMap((e) => e.bullets), ...p.projects.flatMap((x) => x.bullets)].filter((b) => /\d/.test(b)).slice(0, 2)
  const out: AnswerSuggestion[] = []
  const who = [p.headline && `I'm a ${p.headline.toLowerCase().replace(/^an? /, '')}`, yrs >= 1 && `with about ${yrs} year${yrs === 1 ? '' : 's'} of experience`, st && `in ${st}`].filter(Boolean).join(' ')
  out.push({ id: 'about', label: 'Tell me about yourself', value: [who ? who + '.' : '', wins[0] ? `Recently, ${wins[0].replace(/^[A-Z]/, (m) => m.toLowerCase()).replace(/\.$/, '')}.` : '', p.targetRole ? `I'm now looking for a ${p.targetRole} role where I can keep growing and contribute.` : ''].filter(Boolean).join(' ') })
  out.push({ id: 'why-company', label: `Why do you want to join ${job.company || 'this company'}?`, value: `The ${job.title || 'role'} matches my experience${st ? ' in ' + st : ''}. [Add one specific thing you like about ${job.company || 'the company'}: a product, value or project.]`, needsEdit: true })
  out.push({ id: 'why-you', label: 'Why should we hire you?', value: [st ? `I bring hands-on experience in ${st}.` : '', wins.length ? `For example: ${wins.map((w) => w.replace(/\.$/, '')).join('; ')}.` : '', 'I learn quickly and I communicate clearly with my team.'].filter(Boolean).join(' ') })
  for (const a of saved) if (a.label.trim() && a.value.trim()) out.push({ id: a.id, label: a.label, value: a.value })
  return out
}
