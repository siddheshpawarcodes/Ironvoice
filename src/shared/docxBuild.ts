import type { Profile } from './types'

/** Builds a plain, ATS-friendly Word document (shared by the desktop app and the website). */
export async function buildResumeDocx(p: Profile) {
  const d: any = await import('docx')
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle, TabStopType } = d
  const kids: any[] = []
  const h = (t: string) =>
    new Paragraph({ spacing: { before: 220, after: 80 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '222222', space: 2 } }, children: [new TextRun({ text: t.toUpperCase(), bold: true, size: 22 })] })
  const para = (t: string, o: any = {}) => new Paragraph({ spacing: { after: 40 }, ...o, children: [new TextRun({ text: t, size: 21 })] })
  const bullet = (t: string) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 20 }, children: [new TextRun({ text: t, size: 21 })] })
  kids.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: p.fullName || 'Your Name', bold: true, size: 40 })] }))
  if (p.headline) kids.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: p.headline, size: 24 })] }))
  const contact = [p.email, p.phone, p.location, ...p.links.slice(0, 3)].filter(Boolean).join('  |  ')
  if (contact) kids.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 100 }, children: [new TextRun({ text: contact, size: 19 })] }))
  if (p.summary) kids.push(h('Summary'), para(p.summary))
  const skills = p.skills.map((s) => s.name).filter(Boolean)
  if (skills.length) kids.push(h('Skills'), para(skills.join(', ')))
  if (p.experience.length) {
    kids.push(h('Experience'))
    for (const e of p.experience) {
      kids.push(
        new Paragraph({
          tabStops: [{ type: TabStopType.RIGHT, position: 9600 }],
          spacing: { before: 80, after: 20 },
          children: [new TextRun({ text: `${e.title}${e.company ? ', ' + e.company : ''}`, bold: true, size: 21 }), new TextRun({ text: `\t${e.start}${e.end ? ' - ' + e.end : ''}`, size: 20 })]
        })
      )
      e.bullets.forEach((b) => kids.push(bullet(b)))
    }
  }
  if (p.projects.length) {
    kids.push(h('Projects'))
    for (const x of p.projects) {
      kids.push(new Paragraph({ spacing: { before: 80, after: 20 }, children: [new TextRun({ text: x.name, bold: true, size: 21 })] }))
      if (x.description) kids.push(para(x.description))
      if (x.tech.length) kids.push(para('Tech: ' + x.tech.join(', ')))
      x.bullets.forEach((b) => kids.push(bullet(b)))
    }
  }
  if (p.education.length) {
    kids.push(h('Education'))
    for (const e of p.education) kids.push(para(`${e.degree}${e.school ? ', ' + e.school : ''}${e.year ? ' (' + e.year + ')' : ''}`))
  }
  if (p.certifications.length) kids.push(h('Certifications'), ...p.certifications.map(bullet))
  if (p.achievements.length) kids.push(h('Achievements'), ...p.achievements.map(bullet))
  const doc = new Document({ creator: 'Nailed It', title: `${p.fullName} - Resume`, sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } } }, children: kids }] })
  return { doc, Packer }
}
