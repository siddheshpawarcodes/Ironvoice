import { useState } from 'react'
import { useStore } from '../store'
import { DOMAINS } from '@shared/bank'
import type { DomainId, Education, Experience, Level, Profile, Project, Skill, Story } from '@shared/types'
import { id } from '@shared/text'
import { storyPrompt } from '@shared/prompts'
import { Banner, Btn, Card, Chip, Empty, Field, Meter, PageHead, Tabs, Modal } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'

type Tab = 'basics' | 'skills' | 'experience' | 'projects' | 'education' | 'stories' | 'extras'

function completeness(p: Profile): { pct: number; missing: string[] } {
  const checks: Array<[boolean, string]> = [
    [!!p.fullName, 'name'], [!!p.email, 'email'], [!!p.phone, 'phone'], [p.summary.length > 60, 'a short summary'], [p.skills.length >= 5, '5+ skills'],
    [p.experience.length + p.projects.length > 0, 'experience or projects'], [p.experience.some((e) => e.bullets.length >= 2) || p.projects.some((x) => x.bullets.length >= 2), 'achievement bullets'],
    [p.education.length > 0, 'education'], [p.stories.length >= 2, '2+ STAR stories']
  ]
  return { pct: Math.round((checks.filter((c) => c[0]).length / checks.length) * 100), missing: checks.filter((c) => !c[0]).map((c) => c[1]) }
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

export default function ProfilePage() {
  const { data, saveProfile, say } = useStore()
  const [tab, setTab] = useState<Tab>('basics')
  const [busy, setBusy] = useState(false)
  const [storyEdit, setStoryEdit] = useState<Story | null>(null)
  if (!data) return null
  const p = data.profile
  const set = (patch: Partial<Profile>) => saveProfile({ ...p, ...patch })
  const comp = completeness(p)

  const importFile = async () => {
    setBusy(true)
    const r = await window.api.importResume()
    setBusy(false)
    if ('canceled' in r) return
    if (!r.ok) return say(r.error)
    if (p.fullName && !confirm('Replace your current profile with the one read from this file? (You can restore from a backup in Settings.)')) return
    saveProfile({ ...r.profile, domain: p.domain, customDomain: p.customDomain, stories: p.stories, targetRole: p.targetRole || r.profile.targetRole })
    say(`Imported ${r.fileName}. Please check the details.`)
  }

  const updExp = (i: number, patch: Partial<Experience>) => set({ experience: p.experience.map((e, j) => (j === i ? { ...e, ...patch } : e)) })
  const updPrj = (i: number, patch: Partial<Project>) => set({ projects: p.projects.map((e, j) => (j === i ? { ...e, ...patch } : e)) })
  const updEdu = (i: number, patch: Partial<Education>) => set({ education: p.education.map((e, j) => (j === i ? { ...e, ...patch } : e)) })

  return (
    <div className="page">
      <PageHead
        title="My profile"
        sub="This is the single source of truth. Your resume, answer suggestions and cover letters use only what is written here. Nothing is invented."
        right={<Btn variant="primary" onClick={importFile} disabled={busy}>{busy ? 'Reading…' : 'Import resume file'}</Btn>}
      />
      <Card flat>
        <div className="row between">
          <div className="grow">
            <div className="row between small"><b>Profile strength {comp.pct}%</b><span className="muted">{comp.missing.length ? `Add: ${comp.missing.slice(0, 4).join(', ')}` : 'Looking complete'}</span></div>
            <Meter value={comp.pct} />
          </div>
        </div>
      </Card>
      <div style={{ height: 16 }} />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'basics', label: 'Basics' }, { id: 'skills', label: `Skills (${p.skills.length})` }, { id: 'experience', label: `Experience (${p.experience.length})` },
          { id: 'projects', label: `Projects (${p.projects.length})` }, { id: 'education', label: `Education (${p.education.length})` }, { id: 'stories', label: `My stories (${p.stories.length})` }, { id: 'extras', label: 'Extras' }
        ]}
      />

      {tab === 'basics' && (
        <Card>
          <div className="grid g2">
            <Field label="Full name"><input type="text" value={p.fullName} onChange={(e) => set({ fullName: e.target.value })} /></Field>
            <Field label="Headline (what you are)"><input type="text" placeholder="e.g. Full Stack Developer" value={p.headline} onChange={(e) => set({ headline: e.target.value })} /></Field>
            <Field label="Email"><input type="email" value={p.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Phone"><input type="tel" value={p.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Location"><input type="text" placeholder="City, Country" value={p.location} onChange={(e) => set({ location: e.target.value })} /></Field>
            <Field label="Links (one per line)"><textarea rows={2} value={p.links.join('\n')} onChange={(e) => set({ links: lines(e.target.value) })} /></Field>
          </div>
          <Field label="Summary (2-3 sentences)" hint={`${p.summary.length} characters. Say who you are, what you are good at, and what you want.`}>
            <textarea rows={4} value={p.summary} onChange={(e) => set({ summary: e.target.value })} />
          </Field>
          <div className="sep" />
          <div className="grid g3">
            <Field label="Field">
              <select value={p.domain} onChange={(e) => set({ domain: e.target.value as DomainId })}>
                {DOMAINS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </Field>
            <Field label="Target job title"><input type="text" value={p.targetRole} onChange={(e) => set({ targetRole: e.target.value })} /></Field>
            <Field label="Level">
              <select value={p.level} onChange={(e) => set({ level: e.target.value as Level })}>
                <option value="student">Student / fresher</option><option value="entry">Entry (0-2 yrs)</option><option value="mid">Mid (3-7 yrs)</option><option value="senior">Senior (8+ yrs)</option>
              </select>
            </Field>
          </div>
          {p.domain === 'custom' && <div style={{ marginTop: 12 }}><Field label="Your field"><input type="text" value={p.customDomain} onChange={(e) => set({ customDomain: e.target.value })} /></Field></div>}
        </Card>
      )}

      {tab === 'skills' && (
        <Card>
          <Banner tone="info">
            Tick <b>"I can discuss this"</b> only for skills you could explain in an interview. The assistant and your resume suggestions lean on those. Untick anything you are unsure about, so it never puts words in your mouth.
          </Banner>
          <div className="row wrap" style={{ margin: '14px 0' }}>
            {p.skills.map((s, i) => (
              <Chip key={i} tone={s.verified ? 'good' : undefined} onRemove={() => set({ skills: p.skills.filter((_, j) => j !== i) })}>
                <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={s.verified} onChange={(e) => set({ skills: p.skills.map((x, j) => (j === i ? { ...x, verified: e.target.checked } : x)) })} aria-label={`I can discuss ${s.name}`} />
                  {s.name}
                </label>
              </Chip>
            ))}
            {!p.skills.length && <span className="muted">No skills yet. Add some below, or import a resume.</span>}
          </div>
          <SkillAdder onAdd={(names) => set({ skills: [...p.skills, ...names.filter((n) => !p.skills.some((s) => s.name.toLowerCase() === n.toLowerCase())).map<Skill>((name) => ({ name, verified: true }))] })} />
          {p.skills.some((s) => !s.verified) && <div className="row" style={{ marginTop: 10 }}><Btn size="sm" onClick={() => set({ skills: p.skills.map((s) => ({ ...s, verified: true })) })}>Mark all as "I can discuss"</Btn></div>}
        </Card>
      )}

      {tab === 'experience' && (
        <div>
          {p.experience.map((e, i) => (
            <Card key={e.id}>
              <div className="grid g2">
                <Field label="Job title"><input type="text" value={e.title} onChange={(ev) => updExp(i, { title: ev.target.value })} /></Field>
                <Field label="Company"><input type="text" value={e.company} onChange={(ev) => updExp(i, { company: ev.target.value })} /></Field>
                <Field label="Start"><input type="text" placeholder="Jun 2022" value={e.start} onChange={(ev) => updExp(i, { start: ev.target.value })} /></Field>
                <Field label="End"><input type="text" placeholder="Present" value={e.end} onChange={(ev) => updExp(i, { end: ev.target.value })} /></Field>
              </div>
              <Field label="What you did (one achievement per line)" hint="Start with a verb: Built, Led, Reduced... Add real numbers where you can.">
                <textarea rows={5} value={e.bullets.join('\n')} onChange={(ev) => updExp(i, { bullets: ev.target.value.split('\n') })} onBlur={(ev) => updExp(i, { bullets: lines(ev.target.value) })} />
              </Field>
              <div className="row between" style={{ marginTop: 8 }}>
                <span className="tiny faint">{e.bullets.filter(Boolean).length} bullets</span>
                <Btn size="sm" variant="danger" onClick={() => confirm('Remove this job?') && set({ experience: p.experience.filter((_, j) => j !== i) })}>Remove</Btn>
              </div>
            </Card>
          ))}
          {!p.experience.length && <Card><Empty icon="💼" title="No work experience yet">Internships, part-time work and volunteering all count. If you have none, use Projects.</Empty></Card>}
          <div style={{ marginTop: 12 }}><Btn onClick={() => set({ experience: [...p.experience, { id: id('exp'), company: '', title: '', start: '', end: '', bullets: [] }] })}>+ Add a job</Btn></div>
        </div>
      )}

      {tab === 'projects' && (
        <div>
          {p.projects.map((x, i) => (
            <Card key={x.id}>
              <div className="grid g2">
                <Field label="Project name"><input type="text" value={x.name} onChange={(e) => updPrj(i, { name: e.target.value })} /></Field>
                <Field label="Tools / tech (comma separated)"><input type="text" value={x.tech.join(', ')} onChange={(e) => updPrj(i, { tech: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></Field>
              </div>
              <Field label="What is it?"><textarea rows={2} value={x.description} onChange={(e) => updPrj(i, { description: e.target.value })} /></Field>
              <Field label="Results / what you did (one per line)"><textarea rows={3} value={x.bullets.join('\n')} onChange={(e) => updPrj(i, { bullets: e.target.value.split('\n') })} onBlur={(e) => updPrj(i, { bullets: lines(e.target.value) })} /></Field>
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><Btn size="sm" variant="danger" onClick={() => set({ projects: p.projects.filter((_, j) => j !== i) })}>Remove</Btn></div>
            </Card>
          ))}
          {!p.projects.length && <Card><Empty icon="🛠️" title="No projects yet">College projects, personal projects and portfolio work are great for freshers.</Empty></Card>}
          <div style={{ marginTop: 12 }}><Btn onClick={() => set({ projects: [...p.projects, { id: id('prj'), name: '', description: '', tech: [], bullets: [] }] })}>+ Add a project</Btn></div>
        </div>
      )}

      {tab === 'education' && (
        <div>
          {p.education.map((x, i) => (
            <Card key={x.id}>
              <div className="grid g3">
                <Field label="Degree / course"><input type="text" value={x.degree} onChange={(e) => updEdu(i, { degree: e.target.value })} /></Field>
                <Field label="School / university"><input type="text" value={x.school} onChange={(e) => updEdu(i, { school: e.target.value })} /></Field>
                <Field label="Year"><input type="text" value={x.year} onChange={(e) => updEdu(i, { year: e.target.value })} /></Field>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><Btn size="sm" variant="danger" onClick={() => set({ education: p.education.filter((_, j) => j !== i) })}>Remove</Btn></div>
            </Card>
          ))}
          <Btn onClick={() => set({ education: [...p.education, { id: id('edu'), degree: '', school: '', year: '' }] })}>+ Add education</Btn>
        </div>
      )}

      {tab === 'stories' && (
        <div>
          <Banner tone="info">
            Interviewers love stories. Write 3-5 short real experiences (a challenge, a mistake you fixed, a time you led, a conflict). The live assistant and mock interviews use them as your example answers. Use the STAR format: <b>S</b>ituation, <b>T</b>ask, <b>A</b>ction, <b>R</b>esult.
          </Banner>
          <div className="list" style={{ margin: '14px 0' }}>
            {p.stories.map((s) => (
              <div key={s.id} className="item click" onClick={() => setStoryEdit(s)}>
                <div className="grow"><b>{s.title || 'Untitled story'}</b><div className="muted small">{(s.result || s.action || s.situation).slice(0, 140)}</div></div>
                <div className="row">{s.tags.slice(0, 3).map((t) => <Chip key={t}>{t}</Chip>)}</div>
              </div>
            ))}
          </div>
          <Btn variant="primary" onClick={() => setStoryEdit({ id: id('story'), title: '', situation: '', task: '', action: '', result: '', tags: [] })}>+ Add a story</Btn>
        </div>
      )}

      {tab === 'extras' && (
        <Card>
          <div className="grid g2">
            <Field label="Certifications (one per line)"><textarea rows={4} value={p.certifications.join('\n')} onChange={(e) => set({ certifications: e.target.value.split('\n') })} onBlur={(e) => set({ certifications: lines(e.target.value) })} /></Field>
            <Field label="Achievements and awards (one per line)"><textarea rows={4} value={p.achievements.join('\n')} onChange={(e) => set({ achievements: e.target.value.split('\n') })} onBlur={(e) => set({ achievements: lines(e.target.value) })} /></Field>
            <Field label="Languages (comma separated)"><input type="text" value={p.languages.join(', ')} onChange={(e) => set({ languages: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></Field>
          </div>
        </Card>
      )}

      {storyEdit && <StoryEditor story={storyEdit} onClose={() => setStoryEdit(null)} onSave={(s) => { set({ stories: p.stories.some((x) => x.id === s.id) ? p.stories.map((x) => (x.id === s.id ? s : x)) : [...p.stories, s] }); setStoryEdit(null) }} onDelete={(sid) => { set({ stories: p.stories.filter((x) => x.id !== sid) }); setStoryEdit(null) }} />}
    </div>
  )
}

function SkillAdder({ onAdd }: { onAdd: (n: string[]) => void }) {
  const [v, setV] = useState('')
  const add = () => {
    const names = v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
    if (names.length) onAdd(names)
    setV('')
  }
  return (
    <div className="row">
      <input type="text" placeholder="Add skills, separated by commas (e.g. Excel, Patient care, Python)" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <Btn onClick={add}>Add</Btn>
    </div>
  )
}

function StoryEditor({ story, onSave, onClose, onDelete }: { story: Story; onSave: (s: Story) => void; onClose: () => void; onDelete: (id: string) => void }) {
  const [s, setS] = useState(story)
  const [raw, setRaw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (patch: Partial<Story>) => setS({ ...s, ...patch })

  const structure = async () => {
    setBusy(true)
    setErr('')
    const pr = storyPrompt(raw)
    const r = await generate({ ...pr, maxTokens: 260, temperature: 0.2 })
    setBusy(false)
    if (!r.ok) return setErr(friendlyAiError(r))
    const grab = (k: string) => (r.text.match(new RegExp(`${k}:\\s*([\\s\\S]*?)(?=\\n(?:Situation|Task|Action|Result):|$)`, 'i')) || [])[1]?.trim() || ''
    setS({ ...s, situation: grab('Situation'), task: grab('Task'), action: grab('Action'), result: grab('Result').replace(/^\(not mentioned\)$/i, '') })
  }

  return (
    <Modal onClose={onClose}>
      <h2>{story.title ? 'Edit story' : 'New story'}</h2>
      <div className="col">
        <Field label="Title (so you can find it)"><input type="text" placeholder="e.g. Fixed the late-night outage" value={s.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <details>
          <summary className="muted small" style={{ cursor: 'pointer' }}>Not sure how to structure it? Tell it in your own words and let the AI split it into STAR</summary>
          <div className="col" style={{ marginTop: 8 }}>
            <textarea rows={4} placeholder="Just write what happened…" value={raw} onChange={(e) => setRaw(e.target.value)} />
            <div className="row"><Btn size="sm" onClick={structure} disabled={busy || raw.trim().length < 30}>{busy ? 'Working…' : 'Split into STAR'}</Btn><span className="tiny faint">Uses only your words. Please check the result.</span></div>
            {err && <Banner tone="warn">{err}</Banner>}
          </div>
        </details>
        <Field label="Situation: where were you, what was happening?"><textarea rows={2} value={s.situation} onChange={(e) => set({ situation: e.target.value })} /></Field>
        <Field label="Task: what was your goal or responsibility?"><textarea rows={2} value={s.task} onChange={(e) => set({ task: e.target.value })} /></Field>
        <Field label="Action: what did YOU do? (steps)"><textarea rows={3} value={s.action} onChange={(e) => set({ action: e.target.value })} /></Field>
        <Field label="Result: what changed? Numbers help. What did you learn?"><textarea rows={2} value={s.result} onChange={(e) => set({ result: e.target.value })} /></Field>
        <Field label="Topics (comma separated)" hint="e.g. teamwork, deadline, conflict, leadership, mistake, customer"><input type="text" value={s.tags.join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
      </div>
      <div className="row between" style={{ marginTop: 16 }}>
        <Btn variant="danger" onClick={() => onDelete(s.id)}>Delete</Btn>
        <div className="row"><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={!s.title.trim() || !s.action.trim()} onClick={() => onSave(s)}>Save story</Btn></div>
      </div>
    </Modal>
  )
}
