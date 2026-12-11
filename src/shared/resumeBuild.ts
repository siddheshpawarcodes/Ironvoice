import type { Profile } from './types'
import { canonicalize, extractKeywords, matchResume } from './keywords'
import { hasPhrase, wordCount } from './text'
import { profileText } from './resumeParse'

export type TemplateId = 'classic' | 'modern' | 'compact'

export const TEMPLATES: Array<{ id: TemplateId; label: string; note: string }> = [
  { id: 'classic', label: 'Classic', note: 'Traditional single column. Safest for any ATS and any industry.' },
  { id: 'modern', label: 'Modern', note: 'Clean headings with an accent colour. Still ATS-friendly (no tables or icons).' },
  { id: 'compact', label: 'Compact', note: 'Smaller type to fit more on one page. Good for experienced candidates.' }
]

const esc = (s: string) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface TailorOptions {
  jd?: string
  /** Max bullets kept per job. Most relevant bullets (to the JD) are kept first. */
  maxBullets?: number
}

/** Re-order (never rewrite or invent) so the most relevant facts for the job come first. */
export function tailorProfile(p: Profile, opts: TailorOptions = {}): Profile {
  const t: Profile = JSON.parse(JSON.stringify(p))
  const maxB = opts.maxBullets ?? 6
  if (!opts.jd?.trim()) {
    t.experience.forEach((e) => (e.bullets = e.bullets.slice(0, maxB)))
    return t
  }
  const kws = extractKeywords(opts.jd).map((k) => k.term)
  const score = (text: string) => {
    const c = canonicalize(text)
    return kws.reduce((s, k) => s + (hasPhrase(c, k) ? 1 : 0), 0)
  }
  t.experience.forEach((e) => {
    e.bullets = e.bullets
      .map((b, i) => ({ b, i, s: score(b) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, maxB)
      .map((x) => x.b)
  })
  t.projects = t.projects.map((pr) => ({ pr, s: score(`${pr.name} ${pr.description} ${pr.tech.join(' ')} ${pr.bullets.join(' ')}`) })).sort((a, b) => b.s - a.s).map((x) => x.pr)
  t.skills = t.skills.map((s, i) => ({ s, i, m: hasPhrase(canonicalize(kws.join(' ')), canonicalize(s.name)) ? 1 : 0 })).sort((a, b) => b.m - a.m || a.i - b.i).map((x) => x.s)
  return t
}

const CSS: Record<TemplateId, string> = {
  classic: `
    body{font-family:Georgia,'Times New Roman',serif;color:#111;font-size:10.5pt;line-height:1.38}
    h1{font-size:22pt;margin:0;text-align:center}
    .sub{text-align:center;color:#333;margin-top:2px}
    .contact{text-align:center;font-size:9.5pt;color:#333;margin:4px 0 10px}
    h2{font-size:11pt;text-transform:uppercase;border-bottom:1px solid #111;padding-bottom:2px;margin:14px 0 6px}
    .row{display:flex;justify-content:space-between;gap:12px}
    .role{font-weight:bold}.dates{color:#333;white-space:nowrap}
    ul{margin:3px 0 6px 18px;padding:0}li{margin:1px 0}`,
  modern: `
    body{font-family:'Segoe UI',Calibri,Arial,sans-serif;color:#1c2330;font-size:10.2pt;line-height:1.42}
    h1{font-size:24pt;margin:0;color:#0f3d8a;font-weight:700}
    .sub{font-size:12pt;color:#44546a;margin-top:2px}
    .contact{font-size:9.5pt;color:#44546a;margin:6px 0 8px}
    h2{font-size:10.5pt;text-transform:uppercase;color:#0f3d8a;border-bottom:2px solid #0f3d8a;padding-bottom:2px;margin:14px 0 6px}
    .row{display:flex;justify-content:space-between;gap:12px}
    .role{font-weight:600}.dates{color:#44546a;white-space:nowrap;font-size:9.5pt}
    ul{margin:3px 0 6px 17px;padding:0}li{margin:1px 0}`,
  compact: `
    body{font-family:Calibri,Arial,Helvetica,sans-serif;color:#111;font-size:9.6pt;line-height:1.3}
    h1{font-size:19pt;margin:0}
    .sub{color:#333}
    .contact{font-size:9pt;color:#333;margin:3px 0 6px}
    h2{font-size:10pt;text-transform:uppercase;background:#eef1f5;padding:2px 6px;margin:10px 0 5px}
    .row{display:flex;justify-content:space-between;gap:10px}
    .role{font-weight:bold}.dates{color:#333;white-space:nowrap}
    ul{margin:2px 0 4px 16px;padding:0}li{margin:0}`
}

/** Self-contained, ATS-safe HTML resume (real text, simple structure, no tables / images / icons). */
export function renderResumeHtml(p: Profile, template: TemplateId = 'classic'): string {
  const contact = [p.email, p.phone, p.location, ...p.links.slice(0, 3)].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ')
  const skills = p.skills.filter((s) => s.name.trim()).map((s) => esc(s.name))
  const sec = (title: string, body: string) => (body.trim() ? `<h2>${title}</h2>${body}` : '')
  const exp = p.experience
    .map(
      (e) => `<div class="item"><div class="row"><span class="role">${esc(e.title)}${e.company ? `, ${esc(e.company)}` : ''}${e.location ? ` (${esc(e.location)})` : ''}</span><span class="dates">${esc(e.start)}${e.end ? ` - ${esc(e.end)}` : ''}</span></div>${
        e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''
      }</div>`
    )
    .join('')
  const prj = p.projects
    .map(
      (x) => `<div class="item"><div class="row"><span class="role">${esc(x.name)}</span>${x.link ? `<span class="dates">${esc(x.link)}</span>` : ''}</div>${x.description ? `<div>${esc(x.description)}</div>` : ''}${
        x.tech.length ? `<div><b>Tech:</b> ${x.tech.map(esc).join(', ')}</div>` : ''
      }${x.bullets.length ? `<ul>${x.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`
    )
    .join('')
  const edu = p.education
    .map((e) => `<div class="item"><div class="row"><span class="role">${esc(e.degree)}${e.school ? `, ${esc(e.school)}` : ''}</span><span class="dates">${esc(e.year)}</span></div>${e.details ? `<div>${esc(e.details)}</div>` : ''}</div>`)
    .join('')
  const list = (a: string[]) => (a.filter(Boolean).length ? `<ul>${a.filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.fullName || 'Resume')} - Resume</title><style>
@page{size:A4;margin:14mm 15mm}*{box-sizing:border-box}${CSS[template]}</style></head><body>
<h1>${esc(p.fullName || 'Your Name')}</h1>${p.headline ? `<div class="sub">${esc(p.headline)}</div>` : ''}<div class="contact">${contact}</div>
${sec('Summary', p.summary ? `<div>${esc(p.summary)}</div>` : '')}
${sec('Skills', skills.length ? `<div>${skills.join(' &bull; ')}</div>` : '')}
${sec('Experience', exp)}${sec('Projects', prj)}${sec('Education', edu)}
${sec('Certifications', list(p.certifications))}${sec('Achievements', list(p.achievements))}${sec('Languages', p.languages.length ? `<div>${p.languages.map(esc).join(', ')}</div>` : '')}
</body></html>`
}

export function renderResumeText(p: Profile): string {
  const L: string[] = []
  L.push(p.fullName.toUpperCase())
  if (p.headline) L.push(p.headline)
  L.push([p.email, p.phone, p.location, ...p.links].filter(Boolean).join(' | '))
  if (p.summary) L.push('', 'SUMMARY', p.summary)
  if (p.skills.length) L.push('', 'SKILLS', p.skills.map((s) => s.name).join(', '))
  if (p.experience.length) {
    L.push('', 'EXPERIENCE')
    for (const e of p.experience) {
      L.push(`${e.title}${e.company ? ', ' + e.company : ''} (${e.start} - ${e.end})`)
      e.bullets.forEach((b) => L.push(`- ${b}`))
    }
  }
  if (p.projects.length) {
    L.push('', 'PROJECTS')
    for (const x of p.projects) {
      L.push(x.name + (x.description ? ': ' + x.description : ''))
      x.bullets.forEach((b) => L.push(`- ${b}`))
    }
  }
  if (p.education.length) {
    L.push('', 'EDUCATION')
    p.education.forEach((e) => L.push(`${e.degree}, ${e.school} (${e.year})`))
  }
  if (p.certifications.length) L.push('', 'CERTIFICATIONS', ...p.certifications.map((c) => `- ${c}`))
  if (p.achievements.length) L.push('', 'ACHIEVEMENTS', ...p.achievements.map((c) => `- ${c}`))
  return L.join('\n')
}

export interface AtsCheck {
  id: string
  label: string
  status: 'pass' | 'warn' | 'fail'
  detail: string
  weight: number
}

const ACTION_VERBS = /^(achieved|analy[sz]ed|architected|automated|built|collaborated|completed|conducted|configured|coordinated|created|cut|debugged|delivered|deployed|designed|developed|directed|drove|enhanced|established|evaluated|executed|expanded|facilitated|fixed|generated|grew|handled|identified|implemented|improved|increased|initiated|integrated|introduced|launched|led|maintained|managed|mentored|migrated|monitored|negotiated|operated|optimi[sz]ed|organi[sz]ed|owned|performed|planned|prepared|presented|processed|produced|programmed|proposed|provided|published|reduced|refactored|researched|resolved|reviewed|saved|scheduled|served|set up|shipped|simplified|solved|streamlined|supervised|supported|taught|tested|trained|translated|updated|upgraded|wrote|administered|assisted|advised|audited|balanced|booked|closed|cared|diagnosed|educated|engineered|forecasted|hired|inspected|installed|investigated|measured|modelled|modeled|onboarded|procured|reconciled|recruited|redesigned|reported|sold|sourced|surveyed|tracked|won)\b/i

export interface AtsReport {
  score: number
  checks: AtsCheck[]
  match?: ReturnType<typeof matchResume>
  wordCount: number
}

/** Explainable ATS-readiness check. Each rule says what to fix. Optional JD keyword match. */
export function atsReport(p: Profile, jd?: string): AtsReport {
  const checks: AtsCheck[] = []
  const add = (id: string, label: string, ok: boolean | 'warn', detail: string, weight: number) =>
    checks.push({ id, label, status: ok === true ? 'pass' : ok === 'warn' ? 'warn' : 'fail', detail, weight })
  const bullets = [...p.experience.flatMap((e) => e.bullets), ...p.projects.flatMap((x) => x.bullets)]
  const text = profileText(p)
  const words = wordCount(text)

  add('name', 'Name', !!p.fullName.trim(), p.fullName ? 'Found.' : 'Add your full name at the top.', 4)
  add('email', 'Email address', /@/.test(p.email), p.email ? 'Found.' : 'Add a professional email address.', 6)
  add('phone', 'Phone number', p.phone.replace(/\D/g, '').length >= 9, p.phone ? 'Found.' : 'Add a phone number recruiters can call.', 4)
  add('summary', 'Short summary', p.summary.trim().length >= 60 ? (p.summary.length > 450 ? 'warn' : true) : 'warn', p.summary ? (p.summary.length > 450 ? 'A bit long. Aim for 2-3 sentences.' : 'Good.') : 'Add a 2-3 sentence summary of who you are and what you offer.', 6)
  add('experience', 'Experience or projects', p.experience.length + p.projects.length > 0, p.experience.length + p.projects.length ? `${p.experience.length} job(s), ${p.projects.length} project(s).` : 'Add work experience, internships, or projects.', 14)
  add('bullets', 'Achievement bullets', bullets.length >= 3, bullets.length >= 3 ? `${bullets.length} bullets.` : 'Write 3-6 bullets per role describing what you did.', 8)
  const verbRatio = bullets.length ? bullets.filter((b) => ACTION_VERBS.test(b.trim())).length / bullets.length : 0
  add('verbs', 'Bullets start with action verbs', verbRatio >= 0.7 ? true : verbRatio >= 0.4 ? 'warn' : false, `${Math.round(verbRatio * 100)}% start with a strong verb (Built, Led, Improved...).`, 8)
  const numRatio = bullets.length ? bullets.filter((b) => /\d/.test(b)).length / bullets.length : 0
  add('metrics', 'Numbers and results', numRatio >= 0.3 ? true : numRatio >= 0.15 ? 'warn' : false, `${Math.round(numRatio * 100)}% of bullets contain a number. Add real figures: team size, time saved, % improved. Only if true.`, 8)
  const pronoun = bullets.filter((b) => /^(i|we|my)\b/i.test(b.trim())).length
  add('pronouns', 'No "I / we / my" in bullets', pronoun === 0 ? true : 'warn', pronoun ? `${pronoun} bullet(s) start with I/we/my. Start with a verb instead.` : 'Good.', 3)
  add('skills', 'Skills section', p.skills.length >= 5 ? true : p.skills.length ? 'warn' : false, p.skills.length ? `${p.skills.length} skills listed.` : 'Add a skills section with the tools and abilities for your target job.', 10)
  add('education', 'Education', p.education.length > 0, p.education.length ? 'Found.' : 'Add your education, even if it is a certificate.', 6)
  add('length', 'Length', words >= 200 && words <= 950 ? true : words < 200 ? false : 'warn', `${words} words. Ideal is about 300-700 for one to two pages.`, 6)
  const longBullets = bullets.filter((b) => wordCount(b) > 35).length
  add('bulletlen', 'Concise bullets', longBullets === 0 ? true : 'warn', longBullets ? `${longBullets} bullet(s) are over 35 words. Shorten.` : 'Good.', 3)
  const dated = p.experience.filter((e) => e.start).length
  add('dates', 'Dates on experience', !p.experience.length || dated === p.experience.length ? true : 'warn', 'Every job should show a start and end date.', 4)

  let match: AtsReport['match']
  if (jd && jd.trim().length > 40) {
    match = matchResume(text, jd)
    add('keywords', 'Keywords from the job description', match.score >= 70 ? true : match.score >= 45 ? 'warn' : false, `${match.score}% of important keywords found. Missing: ${match.missing.slice(0, 6).map((m) => m.term).join(', ') || 'none'}.`, 20)
  }
  const totalW = checks.reduce((s, c) => s + c.weight, 0)
  const got = checks.reduce((s, c) => s + (c.status === 'pass' ? c.weight : c.status === 'warn' ? c.weight * 0.5 : 0), 0)
  return { score: Math.round((got / totalW) * 100), checks, match, wordCount: words }
}
