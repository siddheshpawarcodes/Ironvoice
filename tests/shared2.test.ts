import { describe, it, expect } from 'vitest'
import { defaultData, normalizeData } from '../src/shared/defaults'
import { despace, parseResume } from '../src/shared/resumeParse'
import { itemsToText } from '../src/shared/pdfText'

describe('defaults', () => {
  it('fills missing fields so old saved data keeps working', () => {
    const d = normalizeData({ version: 1, profile: { fullName: 'Asha' } as any })
    expect(d.profile.fullName).toBe('Asha')
    expect(d.profile.skills).toEqual([])
    expect(d.settings.llmModel).toBe(defaultData().settings.llmModel)
    expect(d.jobs).toEqual([])
  })
  it('handles null and garbage', () => {
    expect(normalizeData(null).profile.fullName).toBe('')
    expect(normalizeData({} as any).sessions).toEqual([])
  })
})

describe('PDF round-trip helpers', () => {
  it('joins letter-spaced headings', () => {
    expect(despace('S U M M A RY')).toBe('SUMMARY')
    expect(despace('E X P E R I E N C E')).toBe('EXPERIENCE')
    expect(despace('Full stack developer with 3 years')).toBe('Full stack developer with 3 years')
  })
  it('recovers bullets drawn as shapes from a consistent hanging indent', () => {
    const items = [
      { str: 'Work History', x: 50, y: 700, w: 80, h: 10 },
      { str: 'Built a dashboard used by 1,200 people', x: 62, y: 680, w: 200, h: 10 },
      { str: 'Reduced API time by 40% with caching', x: 62, y: 665, w: 200, h: 10 },
      { str: 'Mentored two interns', x: 62, y: 650, w: 120, h: 10 },
      { str: 'Education', x: 50, y: 620, w: 60, h: 10 }
    ]
    const t = itemsToText(items)
    expect(t).toContain('• Built a dashboard')
    expect(t).toContain('• Mentored two interns')
    expect(t).not.toContain('• Education')
  })
  it('parses "Title, Company (Location)" experience lines', () => {
    const p = parseResume('Priya Sharma\npriya@example.com\n\nEXPERIENCE\nSoftware Engineer, BrightApps Pvt Ltd (Pune)    Jun 2022 - Present\n- Built a React dashboard used by 1,200 daily users\n- Cut API time by 40%\n')
    expect(p.experience[0].title).toBe('Software Engineer')
    expect(p.experience[0].company).toBe('BrightApps Pvt Ltd')
    expect(p.experience[0].bullets.length).toBe(2)
  })
})
