import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { sentences, hasPhrase, tokenize } from '@shared/text'
import { extractKeywords, matchResume, canonicalize } from '@shared/keywords'
import { coverage, countFillers, evaluateAnswer, structureReport, deliveryReport } from '@shared/scoring'
import { simplify, splitLong, analyzeSpeech } from '@shared/coach'
import { looksLikeQuestion, classifyQuestion, extractQuestion } from '@shared/questionDetect'
import { parseResume, totalExperienceYears, profileText } from '@shared/resumeParse'
import { atsReport, renderResumeHtml, tailorProfile, renderResumeText } from '@shared/resumeBuild'
import { profileChunks, retrieve, unsupportedNumbers } from '@shared/retrieve'
import { coverLetterTemplate, jobSearchLinks, nextActions } from '@shared/jobs'

const resumeText = readFileSync(resolve(__dirname, 'fixtures/sample-resume.txt'), 'utf8')

describe('text helpers', () => {
  it('splits sentences without breaking abbreviations or versions', () => {
    const s = sentences('I used e.g. Redis for caching. We upgraded to Node 20.1 last year. It worked!')
    expect(s).toHaveLength(3)
  })
  it('matches phrases on word boundaries with simple inflection', () => {
    expect(hasPhrase('we are deploying to aws', 'deploy')).toBe(true)
    expect(hasPhrase('javascripty things', 'javascript')).toBe(false)
    expect(tokenize('Built C++ and C# apps on Node.js')).toEqual(expect.arrayContaining(['c++', 'c#', 'node.js']))
  })
})

describe('keywords', () => {
  const jd = `Senior Frontend Engineer
We are looking for someone with strong experience in React and TypeScript. Must have experience with REST APIs, unit testing (Jest), and CI/CD pipelines.
Nice to have: AWS, Docker, GraphQL. You will mentor junior developers and work with stakeholders.`
  it('extracts and canonicalises keywords', () => {
    const k = extractKeywords(jd).map((x) => x.term)
    expect(k).toEqual(expect.arrayContaining(['react', 'typescript', 'rest api', 'ci/cd', 'aws', 'docker', 'graphql']))
    expect(canonicalize('k8s and ReactJS and Amazon Web Services')).toContain('kubernetes')
    expect(canonicalize('k8s and ReactJS and Amazon Web Services')).toContain('aws')
  })
  it('scores a resume against a job description', () => {
    const p = parseResume(resumeText)
    const m = matchResume(profileText(p), jd)
    expect(m.score).toBeGreaterThan(40)
    expect(m.matched.map((x) => x.term)).toEqual(expect.arrayContaining(['react', 'typescript']))
    expect(m.missing.map((x) => x.term)).toContain('graphql')
  })
})

describe('scoring', () => {
  const kp = ['closure|closures|lexical scope', 'callback|callbacks', 'event loop|single thread', 'promise|promises|async await']
  it('detects covered key points with synonyms', () => {
    const c = coverage('A closure keeps access to its lexical scope. Promises and async await help with callbacks.', kp)
    expect(c.covered).toEqual(expect.arrayContaining(['closure', 'callback', 'promise']))
    expect(c.missed).toEqual(['event loop'])
  })
  it('counts strong fillers but forgives a couple of weak ones', () => {
    expect(countFillers('Um, so basically I, uh, built it, you know').count).toBeGreaterThanOrEqual(3)
    expect(countFillers('I like this team and I like the product').count).toBe(0)
  })
  it('rewards structure and penalises tiny answers', () => {
    const good = 'The short answer is that a closure remembers variables from its outer scope. First, the inner function keeps a reference to that scope. For example, in my last project I used a closure to build a counter. In short, closures give you private state.'
    expect(structureReport(good, 'technical').score).toBeGreaterThanOrEqual(75)
    expect(structureReport('Closures.', 'technical').score).toBeLessThanOrEqual(45)
  })
  it('scores a behavioural answer using STAR markers', () => {
    const a = 'Last year at my company we were late on a release. My task was to fix the failing tests. I decided to split the work, I wrote a script and I asked the team to help. As a result we shipped two days early and I learned to ask for help sooner.'
    const r = structureReport(a, 'behavioral')
    expect(r.has.star).toEqual({ S: true, T: true, A: true, R: true })
    expect(r.score).toBeGreaterThanOrEqual(80)
  })
  it('flags a fast pace and a very short answer in delivery', () => {
    const fast = deliveryReport('word '.repeat(100), 20)
    expect(fast.wpm).toBe(300)
    expect(fast.score).toBeLessThan(70)
  })
  it('combines everything into explainable scores', () => {
    const r = evaluateAnswer({ question: { type: 'technical', keyPoints: kp }, answer: 'A closure remembers its lexical scope. It is used with callbacks. In short, it keeps state private.', durationSec: 12, spoken: true })
    expect(r.scores.knowledge).toBe(50)
    expect(r.missed).toEqual(expect.arrayContaining(['event loop', 'promise']))
    expect(r.scores.overall).toBeGreaterThan(0)
    expect(r.feedback.length).toBeGreaterThan(0)
  })
})

describe('coach', () => {
  it('simplifies formal English', () => {
    const r = simplify('We utilized Redis in order to facilitate caching, and subsequently improved performance.')
    expect(r.text).toBe('We used Redis to help caching, and then improved performance.')
    expect(r.changes.length).toBeGreaterThanOrEqual(3)
  })
  it('splits long sentences', () => {
    const long = 'I built the dashboard using React and then I connected it to the backend API which returned all the metrics, and after that I added caching because the page was loading slowly for large customers.'
    const r = splitLong(long, 20)
    expect(r.split).toBe(1)
    expect(sentences(r.text).length).toBeGreaterThan(1)
  })
  it('reports speaking issues', () => {
    const r = analyzeSpeech('Um, basically I think maybe I sort of did it, you know, perhaps. I guess it was probably fine.')
    expect(r.issues.map((i) => i.kind)).toEqual(expect.arrayContaining(['filler', 'hedge']))
  })
})

describe('question detection', () => {
  it('recognises interview questions and ignores small talk', () => {
    expect(looksLikeQuestion('Tell me about a time you handled a conflict at work.')).toBe(true)
    expect(looksLikeQuestion('Can you explain how garbage collection works?')).toBe(true)
    expect(looksLikeQuestion('Thanks, that was great.')).toBe(false)
    expect(looksLikeQuestion('Okay.')).toBe(false)
  })
  it('classifies question types', () => {
    expect(classifyQuestion('Tell me about a time you failed.').type).toBe('behavioral')
    expect(classifyQuestion('Why do you want to work here?').type).toBe('hr')
    expect(classifyQuestion('What would you do if the server went down at night?').type).toBe('scenario')
    expect(classifyQuestion('What is the difference between a process and a thread?').type).toBe('technical')
  })
  it('extracts the last question from a longer chunk', () => {
    expect(extractQuestion('Great, thanks for that. So, how do you manage state in a large React app?')).toMatch(/manage state/)
    expect(extractQuestion('Okay. Good. Nice to meet you.')).toBeNull()
  })
})

describe('resume parsing', () => {
  const p = parseResume(resumeText)
  it('extracts contact details', () => {
    expect(p.fullName).toBe('Priya Sharma')
    expect(p.email).toBe('priya.sharma@example.com')
    expect(p.phone).toContain('98765')
    expect(p.links.some((l) => l.includes('github.com/priyasharma'))).toBe(true)
    expect(p.headline).toBe('Full Stack Developer')
  })
  it('parses experience with bullets', () => {
    expect(p.experience.length).toBe(2)
    expect(p.experience[0].company).toMatch(/BrightApps/)
    expect(p.experience[0].title).toMatch(/Software Engineer/)
    expect(p.experience[0].bullets.length).toBe(4)
    expect(p.experience[0].end.toLowerCase()).toBe('present')
    expect(p.experience[1].bullets.length).toBe(2)
  })
  it('parses skills, education, projects, certifications', () => {
    expect(p.skills.map((s) => s.name)).toEqual(expect.arrayContaining(['JavaScript', 'React', 'Docker', 'AWS']))
    expect(p.education[0].degree).toMatch(/B\.E\./)
    expect(p.education[0].school).toMatch(/University/)
    expect(p.projects[0].name).toBe('Expense Tracker')
    expect(p.certifications[0]).toMatch(/AWS/)
  })
  it('estimates experience and level', () => {
    expect(totalExperienceYears(p)).toBeGreaterThan(3)
    expect(['mid', 'senior']).toContain(p.level)
  })
})

describe('resume builder', () => {
  const p = parseResume(resumeText)
  it('renders ATS-safe html with no tables or images', () => {
    for (const t of ['classic', 'modern', 'compact'] as const) {
      const html = renderResumeHtml(p, t)
      expect(html).toContain('Priya Sharma')
      expect(html).toContain('Built a customer dashboard')
      expect(html).not.toMatch(/<table|<img/i)
    }
  })
  it('renders plain text', () => {
    expect(renderResumeText(p)).toMatch(/EXPERIENCE[\s\S]*BrightApps/)
  })
  it('gives an ATS report with job keyword match', () => {
    const r = atsReport(p, 'We need React, TypeScript, GraphQL, AWS and Kubernetes experience. Must have strong communication.')
    expect(r.score).toBeGreaterThan(50)
    const kw = r.checks.find((c) => c.id === 'keywords')!
    expect(kw.detail).toMatch(/graphql|kubernetes/i)
    expect(r.checks.find((c) => c.id === 'metrics')!.status).toBe('pass')
  })
  it('tailors by re-ordering only, never rewriting', () => {
    const t = tailorProfile(p, { jd: 'Looking for Jest unit testing and GitHub Actions CI/CD experience', maxBullets: 2 })
    expect(t.experience[0].bullets).toHaveLength(2)
    const original = new Set(p.experience.flatMap((e) => e.bullets))
    for (const b of t.experience.flatMap((e) => e.bullets)) expect(original.has(b)).toBe(true)
    expect(t.experience[0].bullets.join(' ')).toMatch(/GitHub Actions/)
  })
})

describe('retrieval and grounding', () => {
  const p = parseResume(resumeText)
  it('retrieves the most relevant profile fact', () => {
    const hits = retrieve(profileChunks(p), 'tell me about improving performance with caching', 2)
    expect(hits[0].chunk.text).toMatch(/Redis caching/)
  })
  it('flags numbers that are not in the profile', () => {
    expect(unsupportedNumbers('I cut response time by 40% and saved 3 million dollars', p)).toEqual(['3 million'])
  })
})

describe('jobs', () => {
  const p = parseResume(resumeText)
  it('builds a grounded cover letter', () => {
    const l = coverLetterTemplate(p, { company: 'Acme', title: 'Frontend Engineer', jdText: 'React TypeScript testing with Jest' })
    expect(l).toContain('Acme')
    expect(l).toContain('Priya Sharma')
    expect(l).not.toMatch(/\[Your/)
  })
  it('creates search links and next actions', () => {
    expect(jobSearchLinks('QA engineer', 'Pune').length).toBeGreaterThanOrEqual(5)
    const old = Date.now() - 9 * 86400000
    const acts = nextActions([{ id: '1', company: 'A', title: 'B', location: '', url: '', jdText: '', status: 'applied', notes: '', createdAt: old, appliedAt: old }])
    expect(acts[0].action).toMatch(/follow-up/)
  })
})

import { ALL_QUESTIONS, DOMAINS, questionsFor, nearestBankQuestion } from '@shared/bank'
import { pickQuestions, adaptLevel, computeAnalytics, updateSrs } from '@shared/engine'
import { buildAnswerCard } from '@shared/answerPlan'
import { itemsToText } from '@shared/pdfText'

describe('question bank', () => {
  it('is large, unique and well-formed', () => {
    expect(ALL_QUESTIONS.length).toBeGreaterThanOrEqual(400)
    expect(new Set(ALL_QUESTIONS.map((q) => q.id)).size).toBe(ALL_QUESTIONS.length)
    for (const q of ALL_QUESTIONS) {
      expect(q.keyPoints.length).toBeGreaterThanOrEqual(4)
      expect(q.sample.split(/\s+/).length).toBeGreaterThan(40)
    }
  })
  it('covers every selectable domain except custom', () => {
    for (const d of DOMAINS.filter((d) => d.id !== 'custom')) expect(questionsFor({ domain: d.id }).length, d.id).toBeGreaterThanOrEqual(10)
  })
  it('every model answer covers most of its own key points (scoring sanity)', () => {
    let weak = 0
    for (const q of ALL_QUESTIONS) {
      const r = evaluateAnswer({ question: q, answer: q.sample, durationSec: 0, spoken: false })
      if (r.scores.knowledge < 60) weak++
    }
    expect(weak / ALL_QUESTIONS.length).toBeLessThan(0.2)
  })
})

describe('interview engine', () => {
  it('picks a mixed, ordered set at the right level', () => {
    const qs = pickQuestions({ domain: 'frontend', type: 'mixed', level: 'entry', count: 8, seed: 7 })
    expect(qs).toHaveLength(8)
    expect(new Set(qs.map((q) => q.id)).size).toBe(8)
    expect(qs.some((q) => q.type === 'technical')).toBe(true)
    expect(qs.some((q) => q.type === 'behavioral' || q.type === 'hr')).toBe(true)
  })
  it('prefers questions that match the job description', () => {
    const qs = pickQuestions({ domain: 'devops-cloud', type: 'technical', level: 'mid', count: 4, jdText: 'Kubernetes, Terraform, Prometheus and incident response', seed: 3 })
    expect(qs.map((q) => q.q + q.keyPoints.join(' ')).join(' ').toLowerCase()).toMatch(/kubernetes|terraform|prometheus|incident/)
  })
  it('adapts difficulty and schedules weak questions sooner', () => {
    expect(adaptLevel('entry', [90, 85])).toBe('mid')
    expect(adaptLevel('mid', [20, 30])).toBe('entry')
    const q = ALL_QUESTIONS[0]
    const weak = updateSrs({}, { questionId: q.id, scores: { overall: 30 } } as any, 0)
    const strong = updateSrs({}, { questionId: q.id, scores: { overall: 95 } } as any, 0)
    expect(weak[q.id].due).toBeLessThan(strong[q.id].due)
  })
  it('computes analytics and recommendations', () => {
    const rec = (overall: number, missed: string[]) => ({ questionId: 'x', question: 'q', type: 'technical' as const, domain: 'frontend' as const, transcript: 'um one two three', durationSec: 10, scores: { knowledge: overall, structure: overall - 20, clarity: overall, delivery: overall, overall }, covered: [], missed, fillerCount: 1, wpm: 120, feedback: [] })
    const a = computeAnalytics([{ id: '1', startedAt: Date.now(), kind: 'mock', domain: 'frontend', type: 'mixed', level: 'entry', answers: [rec(60, ['closure']), rec(50, ['closure', 'event loop'])], overall: 55 }])
    expect(a.weakestConcepts[0]).toEqual({ concept: 'closure', missed: 2 })
    expect(a.recommendations.join(' ')).toMatch(/structure/i)
    expect(a.streakDays).toBe(1)
  })
})

describe('answer cards (live assistant scaffold)', () => {
  const p = parseResume(resumeText)
  it('builds a grounded card for a technical question', () => {
    const c = buildAnswerCard('What is the difference between a process and a thread?', p, 'software-engineering')
    expect(c.points.length).toBeGreaterThanOrEqual(3)
    expect(c.type).toBe('technical')
    expect(c.honestBridge).toMatch(/have not used/)
  })
  it('uses the candidate\'s own experience as the example, never invented facts', () => {
    const c = buildAnswerCard('Tell me about a time you improved performance.', p, 'general')
    expect(c.type).toBe('behavioral')
    expect(c.star).toBeDefined()
    if (c.example) expect(profileText(p)).toContain(c.example.text.slice(0, 20))
  })
  it('finds a near match in the bank for a reworded question', () => {
    const m = nearestBankQuestion('How would you explain closures in JavaScript?', 'frontend')
    expect(m).not.toBeNull()
  })
})

describe('pdf text reconstruction', () => {
  it('rebuilds lines from positioned fragments and keeps column order', () => {
    const items = [
      { str: 'Jane', x: 50, y: 800, w: 24, h: 18 }, { str: 'Doe', x: 78, y: 800, w: 20, h: 18 },
      { str: 'EXPERIENCE', x: 50, y: 770, w: 70, h: 11 },
      { str: '•', x: 50, y: 755, w: 4, h: 10 }, { str: 'Built things', x: 60, y: 755, w: 55, h: 10 },
      { str: 'Jun 2022 - Present', x: 400, y: 770, w: 90, h: 11 }
    ]
    const t = itemsToText(items)
    expect(t.split('\n')[0]).toBe('Jane Doe')
    expect(t).toMatch(/EXPERIENCE\s{2,}Jun 2022 - Present/)
    expect(t).toMatch(/• Built things/)
  })
})
