import { describe, it, expect } from 'vitest'
import { emptyProfile } from '../src/shared/resumeParse'
import { referralDraft, followUpDraft, mailtoUrl, gmailUrl, outreachActions, applicationAnswers, isSensitive, trimTo, looksLikeEmail } from '../src/shared/outreach'
import type { Contact, Profile } from '../src/shared/types'

const profile = (): Profile => ({
  ...emptyProfile(),
  fullName: 'Priya Sharma',
  headline: 'Full Stack Developer',
  targetRole: 'Frontend Engineer',
  skills: [{ name: 'React', verified: true } as any, { name: 'TypeScript', verified: true } as any, { name: 'Perl', verified: false } as any],
  achievements: ['Reduced API response time by 40% with Redis caching']
})
const contact = (o: Partial<Contact> = {}): Contact => ({ id: 'c1', name: 'Rahul Verma', company: 'Acme', role: 'Engineer', channel: 'email', email: 'rahul@acme.com', profileUrl: '', relation: 'colleague', status: 'to-contact', notes: '', createdAt: Date.now(), ...o })

describe('referral drafts', () => {
  it('uses only facts from the profile and keeps a polite way out', () => {
    const d = referralDraft(profile(), contact(), { title: 'Frontend Engineer', company: 'Acme', url: 'https://acme.com/jobs/1' })
    expect(d.subject).toContain('Frontend Engineer')
    expect(d.body).toContain('Hi Rahul')
    expect(d.body).toContain('React')
    expect(d.body).not.toContain('Perl') // unverified skill is not claimed
    expect(d.body).toMatch(/understand/i)
    expect(d.body).toContain('https://acme.com/jobs/1')
    expect(d.body).toContain('Priya Sharma')
  })
  it('does not ask a stranger for a referral straight away', () => {
    const d = referralDraft(profile(), contact({ relation: 'new' }))
    expect(d.body).not.toMatch(/refer(ring)? me/i)
    expect(d.body).toMatch(/no worries/i)
  })
  it('keeps the LinkedIn note within 300 characters', () => {
    const d = referralDraft(profile(), contact({ channel: 'linkedin', name: 'A very long name '.repeat(5) }), { title: 'Senior Principal Staff Frontend Platform Engineer', company: 'Some Extremely Long Company Name Incorporated International', url: '' })
    expect(d.short.length).toBeLessThanOrEqual(300)
    expect(trimTo('word '.repeat(100), 50).length).toBeLessThanOrEqual(50)
  })
  it('writes a follow-up that applies no pressure', () => {
    expect(followUpDraft(profile(), contact()).body).toMatch(/pressure/i)
  })
})

describe('links and reminders', () => {
  it('builds mail links that open the persons own mail app', () => {
    const u = mailtoUrl('a@b.com', 'Hi there', 'Line one\nLine two & more')
    expect(u.startsWith('mailto:a%40b.com?subject=Hi%20there&body=')).toBe(true)
    expect(u).toContain('%0A')
    expect(gmailUrl('a@b.com', 's', 'b')).toContain('mail.google.com')
    expect(looksLikeEmail('a@b.com')).toBe(true)
    expect(looksLikeEmail('nope')).toBe(false)
  })
  it('keeps very long drafts under a safe URL size', () => {
    expect(mailtoUrl('a@b.com', 's', 'word '.repeat(2000)).length).toBeLessThan(2400)
  })
  it('reminds about due follow-ups and referrals to thank', () => {
    const now = Date.now()
    const day = 86400000
    const acts = outreachActions([
      contact({ id: '1', status: 'sent', sentAt: now - 6 * day, followUpAt: now - day }),
      contact({ id: '2', status: 'sent', sentAt: now, followUpAt: now + 4 * day }),
      contact({ id: '3', status: 'referred' })
    ], now)
    expect(acts.map((a) => a.contact.id)).toEqual(['1', '3'])
    expect(acts[0].urgency).toBe('high')
  })
})

describe('application answers', () => {
  it('builds honest answers and flags the one that needs a personal detail', () => {
    const a = applicationAnswers(profile(), { title: 'Frontend Engineer', company: 'Acme' }, [{ id: 's', label: 'Notice period', value: '30 days' }])
    expect(a.find((x) => x.id === 'about')!.value).toContain('Full Stack Developer'.toLowerCase())
    expect(a.find((x) => x.id === 'why-company')!.needsEdit).toBe(true)
    expect(a.find((x) => x.label === 'Notice period')!.value).toBe('30 days')
    expect(a.map((x) => x.value).join(' ')).not.toContain('Perl')
  })
  it('refuses to store passwords and ID numbers', () => {
    for (const s of ['LinkedIn password', 'my OTP', 'Aadhaar number', 'PAN card', 'API key', 'card number']) expect(isSensitive(s), s).toBe(true)
    for (const s of ['Notice period', 'Expected salary', 'Portfolio link', 'Panel interview availability']) expect(isSensitive(s), s).toBe(false)
  })
})
