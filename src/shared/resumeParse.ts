import type { Education, Experience, Profile, Project, Skill } from './types'
import { id, uniq } from './text'

export function emptyProfile(): Profile {
  return {
    fullName: '', email: '', phone: '', location: '', links: [], headline: '', summary: '', targetRole: '',
    domain: 'general', customDomain: '', level: 'entry', skills: [], experience: [], projects: [], education: [],
    certifications: [], achievements: [], languages: [], stories: [], rawResume: '', updatedAt: Date.now()
  }
}

type Section = 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications' | 'achievements' | 'languages' | 'other'

const HEADERS: Array<[Section, RegExp]> = [
  ['summary', /^(professional\s+)?(summary|profile|objective|career objective|about( me)?|personal statement)$/i],
  ['experience', /^((professional|work|relevant|employment|internship)\s+)?(experience|history)(\s+(and|&)\s+internships?)?$|^employment( history)?$|^internships?$|^work history$/i],
  ['education', /^(education|academic( background| qualifications?)?|qualifications?|education (and|&) training)$/i],
  ['skills', /^((key|core|technical|professional|it)\s+)?(skills|competencies|technologies|tech stack|tools( (and|&) technologies)?|skills (and|&) tools|areas of expertise)$/i],
  ['projects', /^((academic|personal|key|selected|major)\s+)?projects?$/i],
  ['certifications', /^(certifications?|licenses?( (and|&) certifications?)?|courses|training|certificates?)$/i],
  ['achievements', /^(achievements?|accomplishments?|awards?( (and|&) honou?rs)?|honou?rs|activities|extracurricular( activities)?|leadership)$/i],
  ['languages', /^languages?$/i]
]

/** "S U M M A RY" (letter-spaced headings from some PDFs) -> "SUMMARY" */
export function despace(line: string): string {
  const toks = line.trim().split(/\s+/)
  if (toks.length >= 4 && toks.filter((t) => t.length === 1).length / toks.length >= 0.6) return toks.join('')
  return line
}

function headerOf(line: string): Section | null {
  const t = despace(line).replace(/[:\-_=|*#]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 40) return null
  for (const [s, re] of HEADERS) if (re.test(t)) return s
  return null
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const PHONE = /(\+?\d[\d\s().-]{8,}\d)/
const URL_RE = /((https?:\/\/|www\.)[^\s,;|]+|(linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com)\/[^\s,;|]+)/gi
const MONTHS = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE_TOKEN = `(?:${MONTHS}\\.?\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})`
const DATE_RANGE = new RegExp(`(${DATE_TOKEN})\\s*(?:-|–|—|to)\\s*(${DATE_TOKEN}|present|current|now|ongoing|till date|today)`, 'i')
const BULLET = /^\s*([•●▪◦‣⁃·*\-–—>]|\d+[.)])\s+/

function cleanLines(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .replace(/ /g, ' ')
    .split('\n')
    .map((l) => l.replace(/\s+$/g, ''))
}

function isBullet(l: string): boolean {
  return BULLET.test(l)
}

function stripBullet(l: string): string {
  return l.replace(BULLET, '').trim()
}

/** Join wrapped bullet continuation lines (PDF extraction often wraps) into whole bullets. */
function gatherBullets(lines: string[]): string[] {
  const out: string[] = []
  for (const raw of lines) {
    const l = raw.trim()
    if (!l) continue
    if (isBullet(raw)) out.push(stripBullet(raw))
    else if (out.length && /^[a-z(]/.test(l) && !DATE_RANGE.test(l)) out[out.length - 1] += ' ' + l
    else out.push(l)
  }
  return out.filter((b) => b.length > 3)
}

function parseSkills(lines: string[]): Skill[] {
  const items: string[] = []
  for (const raw of lines) {
    let l = stripBullet(raw).trim()
    if (!l) continue
    // "Languages: Python, Java" -> drop the label, keep the items
    const m = l.match(/^([A-Za-z][A-Za-z &/]{2,28}):\s*(.+)$/)
    if (m) l = m[2]
    for (const part of l.split(/[,;|•·]| {2,}|\s\/\s/)) {
      const s = part.trim().replace(/^[-–]\s*/, '').replace(/\.$/, '')
      if (s && s.length >= 2 && s.length <= 40 && s.split(' ').length <= 5) items.push(s)
    }
  }
  return uniq(items).slice(0, 60).map((name) => ({ name, verified: false }))
}

function parseExperience(lines: string[]): Experience[] {
  const out: Experience[] = []
  let cur: Experience | null = null
  let pending: string[] = [] // header lines before a date line (company / title)
  const flush = () => {
    if (cur) out.push(cur)
    cur = null
  }
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const l = raw.trim()
    if (!l) continue
    const dm = l.match(DATE_RANGE)
    if (dm && !isBullet(raw) && l.length < 110) {
      flush()
      const rest = l.replace(DATE_RANGE, '').replace(/[|,–—-]+\s*$/g, '').replace(/^[|,–—-]+\s*/g, '').trim()
      const headerParts = [...pending, ...(rest ? [rest] : [])].filter(Boolean)
      pending = []
      let title = ''
      let company = ''
      let location = ''
      const joined = headerParts.join(' | ')
      const seg = joined.split(/\s*(?:\||–|—| - | @ | at )\s*/).map((s) => s.trim()).filter(Boolean)
      if (seg.length >= 2) {
        const roleWord = /(engineer|developer|manager|analyst|designer|intern|trainee|lead|director|consultant|executive|associate|officer|specialist|assistant|coordinator|administrator|nurse|teacher|technician|architect|scientist|representative|accountant|supervisor|head|president|founder|owner|clerk|agent)/i
        if (roleWord.test(seg[0]) || !roleWord.test(seg[1])) {
          title = seg[0]
          company = seg[1]
        } else {
          company = seg[0]
          title = seg[1]
        }
        location = seg[2] || ''
      } else {
        // "Title, Company (Location)"
        const loc = (seg[0] || '').match(/\(([^)]+)\)\s*$/)
        const clean = (seg[0] || '').replace(/\s*\([^)]+\)\s*$/, '')
        const comma = clean.indexOf(',')
        if (comma > 0) {
          title = clean.slice(0, comma).trim()
          company = clean.slice(comma + 1).trim()
          location = loc ? loc[1] : ''
        } else title = clean
      }
      cur = { id: id('exp'), company, title, location, start: dm[1], end: dm[2], bullets: [] }
      continue
    }
    if (isBullet(raw)) {
      if (cur) (cur as Experience).bullets.push(stripBullet(raw))
      continue
    }
    if (cur) {
      const c = cur as Experience
      // continuation of previous bullet (wrapped line) or a new un-bulleted sentence
      if (c.bullets.length && /^[a-z(]/.test(l)) c.bullets[c.bullets.length - 1] += ' ' + l
      else if (l.length > 45 || c.bullets.length) c.bullets.push(l)
      else if (!c.company) c.company = l
      else pending.push(l)
    } else pending.push(l)
    if (pending.length > 2) pending = pending.slice(-2)
  }
  flush()
  // header lines that preceded a date line were consumed; if no dates anywhere, fall back to bullets only
  if (!out.length) {
    const bullets = gatherBullets(lines)
    if (bullets.length) out.push({ id: id('exp'), company: '', title: '', start: '', end: '', bullets })
  }
  return out
}

function parseEducation(lines: string[]): Education[] {
  const out: Education[] = []
  const degreeRe = /(b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?a\b|m\.?\s?a\b|bca|mca|mba|bba|b\.?\s?com|m\.?\s?com|bachelor|master|ph\.?d|doctorate|diploma|associate|high school|secondary|higher secondary|hsc|ssc|certificate|degree|nursing|b\.?n\b|gnm)/i
  let cur: Education | null = null
  for (const raw of lines) {
    const l = raw.trim()
    if (!l) continue
    const year = (l.match(/(?:19|20)\d{2}(?:\s*[-–—to]+\s*(?:(?:19|20)\d{2}|present|current))?/i) || [''])[0]
    if (degreeRe.test(l)) {
      if (cur) out.push(cur)
      const body = l.replace(year, '').replace(/[|,–—-]+\s*$/g, '').trim()
      const parts = body.split(/\s*[|,]\s*|\s+[–—-]\s+/).map((x) => x.trim()).filter(Boolean)
      const schoolIdx = parts.findIndex((x) => /(university|college|institute|school|academy|polytechnic|campus)/i.test(x))
      let school = ''
      let degree = body
      if (schoolIdx > 0) {
        school = parts[schoolIdx]
        degree = parts.filter((_, i) => i !== schoolIdx).join(', ')
      }
      cur = { id: id('edu'), degree, school, year }
    } else if (cur) {
      if (!cur.school && /(university|college|institute|school|academy|polytechnic|campus)/i.test(l)) cur.school = l.replace(year, '').replace(/[|,–—-]+\s*$/g, '').trim()
      else if (!cur.year && year) cur.year = year
      else if (isBullet(raw) || /gpa|cgpa|percentage|grade/i.test(l)) cur.details = (cur.details ? cur.details + '; ' : '') + stripBullet(raw)
      else if (!cur.school) cur.school = l
    } else if (/(university|college|institute|school)/i.test(l)) {
      cur = { id: id('edu'), degree: '', school: l.replace(year, '').trim(), year }
    }
  }
  if (cur) out.push(cur)
  return out
}

function parseProjects(lines: string[]): Project[] {
  const out: Project[] = []
  let cur: Project | null = null
  for (const raw of lines) {
    const l = raw.trim()
    if (!l) continue
    if (isBullet(raw)) {
      if (cur) (cur as Project).bullets.push(stripBullet(raw))
      continue
    }
    const techM = l.match(/(?:tech(?:nologies)?(?: stack)?|tools|built with|stack)\s*[:\-]\s*(.+)$/i)
    if (techM && cur) {
      ;(cur as Project).tech = techM[1].split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
      continue
    }
    if (cur && /^[a-z(]/.test(l) && (cur as Project).bullets.length) {
      const c = cur as Project
      c.bullets[c.bullets.length - 1] += ' ' + l
      continue
    }
    if (!cur || (l.length < 70 && !/[.!]$/.test(l) && ((cur as Project).bullets.length || (cur as Project).description))) {
      if (cur) out.push(cur)
      const [name, ...rest] = l.split(/\s*[|–—]\s*|\s+-\s+/)
      cur = { id: id('prj'), name: name.trim(), description: rest.join(' - ').trim(), tech: [], bullets: [] }
    } else if (cur) {
      const c = cur as Project
      c.description = c.description ? c.description + ' ' + l : l
    }
  }
  if (cur) out.push(cur)
  return out
}

/**
 * Parse plain resume text into a Profile. Heuristic and forgiving: it always returns something editable,
 * and the UI asks the candidate to review it, because PDF text order varies between resume designs.
 */
export function parseResume(text: string): Profile {
  const p = emptyProfile()
  p.rawResume = text
  const lines = cleanLines(text)
  const nonEmpty = lines.filter((l) => l.trim())
  if (!nonEmpty.length) return p

  // contact details come from the whole text
  const em = text.match(EMAIL)
  if (em) p.email = em[0]
  const ph = text.match(PHONE)
  if (ph && ph[0].replace(/\D/g, '').length >= 9 && !DATE_RANGE.test(ph[0])) p.phone = ph[0].trim()
  p.links = uniq((text.match(URL_RE) || []).map((u) => u.replace(/[.)]+$/, ''))).filter((u) => !u.includes('@')).slice(0, 5)

  // Split into sections
  const sections: Record<Section, string[]> = { summary: [], experience: [], education: [], skills: [], projects: [], certifications: [], achievements: [], languages: [], other: [] }
  let cur: Section = 'other'
  const headLines: string[] = []
  let seenHeader = false
  for (const l of lines) {
    const h = headerOf(l)
    if (h) {
      cur = h
      seenHeader = true
      continue
    }
    if (!seenHeader) headLines.push(l)
    sections[cur].push(l)
  }

  // Name: first non-empty line that is not contact info
  for (const l of headLines.map((x) => x.trim()).filter(Boolean).slice(0, 6)) {
    if (EMAIL.test(l) || /\d{5,}/.test(l) || /https?:|www\.|linkedin|github/i.test(l)) continue
    if (l.split(/\s+/).length <= 5 && /^[A-Za-z][A-Za-z .'\-]+$/.test(l)) {
      p.fullName = l.replace(/\s+/g, ' ')
      break
    }
  }
  // Headline: the line after the name that looks like a job title
  const nameIdx = headLines.findIndex((l) => l.trim() === p.fullName)
  const after = headLines.slice(nameIdx + 1).map((l) => l.trim()).filter(Boolean)
  const titleLine = after.find((l) => !EMAIL.test(l) && !/\d{5,}/.test(l) && !/https?:|www\./i.test(l) && l.length < 70 && l.split(' ').length <= 9)
  if (titleLine) p.headline = titleLine
  // Location guess from "City, State/Country" in the header lines
  const loc = headLines.join(' | ').match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s?[A-Z][A-Za-z]+(?:\s[A-Z][a-z]+)?)\b/)
  if (loc && !/(Engineer|Developer|Manager)/.test(loc[1])) p.location = loc[1]

  p.summary = sections.summary.map((l) => l.trim()).filter(Boolean).join(' ').slice(0, 700)
  p.experience = parseExperience(sections.experience)
  p.education = parseEducation(sections.education)
  p.skills = parseSkills(sections.skills)
  p.projects = parseProjects(sections.projects)
  p.certifications = gatherBullets(sections.certifications).slice(0, 15)
  p.achievements = gatherBullets(sections.achievements).slice(0, 15)
  p.languages = sections.languages.flatMap((l) => stripBullet(l).split(/[,;|]/)).map((s) => s.trim().replace(/\s*[-(:].*$/, '')).filter((s) => s.length > 1 && s.length < 20).slice(0, 8)

  p.targetRole = p.headline
  p.level = guessLevel(p)
  return p
}

/** Total months of experience from the parsed date ranges (rough). */
export function totalExperienceYears(p: Profile): number {
  let months = 0
  const now = new Date()
  const parse = (s: string): Date | null => {
    if (/present|current|now|ongoing|till date|today/i.test(s)) return now
    const m = s.match(new RegExp(`(${MONTHS})?\\.?\\s*(\\d{4})`, 'i'))
    if (!m) return null
    const mi = m[1] ? ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].slice(0, 3).toLowerCase()) : 0
    return new Date(Number(m[2]), Math.max(0, mi), 1)
  }
  for (const e of p.experience) {
    const a = parse(e.start)
    const b = parse(e.end)
    if (a && b && b >= a) months += (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  }
  return Math.round((months / 12) * 10) / 10
}

export function guessLevel(p: Profile): Profile['level'] {
  const y = totalExperienceYears(p)
  const text = `${p.headline} ${p.summary}`.toLowerCase()
  if (/\b(senior|lead|principal|head|manager|director|architect)\b/.test(text) || y >= 8) return 'senior'
  if (y >= 3) return 'mid'
  if (y > 0 || p.experience.length) return 'entry'
  return /student|fresher|graduate|intern/.test(text) || !p.experience.length ? 'student' : 'entry'
}

/** Flatten a profile back to text for keyword matching. */
export function profileText(p: Profile): string {
  return [
    p.headline, p.summary, p.targetRole,
    p.skills.map((s) => s.name).join(', '),
    ...p.experience.flatMap((e) => [e.title, e.company, ...e.bullets]),
    ...p.projects.flatMap((x) => [x.name, x.description, x.tech.join(' '), ...x.bullets]),
    ...p.education.map((e) => `${e.degree} ${e.school}`),
    ...p.certifications, ...p.achievements,
    ...p.stories.map((s) => `${s.title} ${s.situation} ${s.task} ${s.action} ${s.result}`)
  ].join('\n')
}
