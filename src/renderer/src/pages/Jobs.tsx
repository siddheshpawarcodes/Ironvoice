import { useMemo, useState } from 'react'
import { useStore } from '../store'
import type { Job, JobStatus, Profile } from '@shared/types'
import { JOB_COLUMNS, coverLetterTemplate, followUpEmail, jobSearchLinks, nextActions, scoreJob } from '@shared/jobs'
import { matchResume } from '@shared/keywords'
import { profileText } from '@shared/resumeParse'
import { coverLetterPrompt } from '@shared/prompts'
import { unsupportedNumbers } from '@shared/retrieve'
import { id } from '@shared/text'
import { Banner, Btn, Card, Chip, Empty, Field, Modal, PageHead, Ring, copy, fmtDate } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'

const toInput = (t?: number) => (t ? new Date(t).toISOString().slice(0, 10) : '')

export default function JobsPage() {
  const { data, saveJob, deleteJob, go, say } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [over, setOver] = useState<JobStatus | null>(null)
  const [role, setRole] = useState('')
  const [loc, setLoc] = useState('')
  const jobs = data?.jobs || []
  const actions = useMemo(() => nextActions(jobs), [jobs])
  if (!data) return null
  const p = data.profile
  const current = jobs.find((j) => j.id === open) || null

  const move = (j: Job, status: JobStatus) => {
    if (j.status === status) return
    saveJob({ ...j, status, appliedAt: status === 'applied' && !j.appliedAt ? Date.now() : j.appliedAt, followUpAt: status === 'applied' && !j.followUpAt ? Date.now() + 7 * 86400000 : j.followUpAt })
  }

  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <PageHead
        title="Job tracker"
        sub="Save roles, see how well your profile matches, tailor your resume and cover letter, and never lose track of a follow-up. You apply yourself on the company's site: no auto-apply bots."
        right={<Btn variant="primary" onClick={() => setAdding(true)}>+ Add a job</Btn>}
      />

      {actions.length > 0 && (
        <Card flat>
          <h3>What to do next</h3>
          <div className="list">
            {actions.slice(0, 4).map((a, i) => (
              <div key={i} className="item click" onClick={() => setOpen(a.job.id)}>
                <span className={a.urgency === 'high' ? 'warn' : 'muted'}>●</span>
                <div className="grow"><b>{a.job.title}</b> <span className="muted">at {a.job.company}</span><div className="small muted">{a.action}</div></div>
                <span className="muted">›</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div style={{ height: 14 }} />
      <Card>
        <div className="row wrap">
          <b>Find openings</b>
          <input type="text" style={{ maxWidth: 240 }} placeholder={p.targetRole || 'Job title'} value={role} onChange={(e) => setRole(e.target.value)} />
          <input type="text" style={{ maxWidth: 200 }} placeholder={p.location || 'Location'} value={loc} onChange={(e) => setLoc(e.target.value)} />
          {jobSearchLinks(role || p.targetRole, loc || p.location).map((s) => (
            <Btn key={s.name} size="sm" onClick={() => window.api.openExternal(s.url)}>{s.name} ↗</Btn>
          ))}
        </div>
        <div className="tiny faint" style={{ marginTop: 6 }}>Opens the job board in your normal browser. When you find a role, copy its description into "Add a job".</div>
      </Card>

      <div style={{ height: 14 }} />
      {jobs.length === 0 ? (
        <Card><Empty icon="🎯" title="No jobs saved yet">Add the roles you are interested in. I will score how well your profile matches and tell you which keywords are missing.</Empty></Card>
      ) : (
        <div className="kanban">
          {JOB_COLUMNS.map((col) => {
            const items = jobs.filter((j) => j.status === col.id)
            return (
              <div key={col.id} className={'kcol' + (over === col.id ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(col.id) }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); const j = jobs.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (j) move(j, col.id) }}>
                <h3><span>{col.label}</span><span className="muted">{items.length}</span></h3>
                {items.map((j) => (
                  <div key={j.id} className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', j.id)} onClick={() => setOpen(j.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(j.id)}>
                    <div style={{ fontWeight: 600 }}>{j.title || 'Untitled role'}</div>
                    <div className="muted small">{j.company}{j.location ? ' · ' + j.location : ''}</div>
                    <div className="row between" style={{ marginTop: 6 }}>
                      {j.matchScore ? <Chip tone={j.matchScore >= 70 ? 'good' : j.matchScore >= 45 ? 'warn' : 'bad'}>{j.matchScore}% match</Chip> : <span />}
                      {j.followUpAt && j.followUpAt <= Date.now() && j.status === 'applied' && <Chip tone="warn">Follow up</Chip>}
                    </div>
                  </div>
                ))}
                {!items.length && <div className="tiny faint" style={{ padding: 6 }}>{col.hint}</div>}
              </div>
            )
          })}
        </div>
      )}

      {adding && <AddJob p={p} onClose={() => setAdding(false)} onSave={(j) => { saveJob(j); setAdding(false); setOpen(j.id) }} />}
      {current && (
        <div className="drawer" role="dialog" aria-label="Job details">
          <JobDetail job={current} onClose={() => setOpen(null)} onChange={(j) => saveJob(j)} onDelete={() => { if (confirm('Delete this job?')) { deleteJob(current.id); setOpen(null) } }} go={go} say={say} />
        </div>
      )}
    </div>
  )
}

function AddJob({ p, onClose, onSave }: { p: Profile; onClose: () => void; onSave: (j: Job) => void }) {
  const [j, setJ] = useState<Job>({ id: id('job'), company: '', title: '', location: '', url: '', jdText: '', status: 'saved', notes: '', createdAt: Date.now() })
  const first = j.jdText.split('\n').map((l) => l.trim()).find((l) => l.length > 3 && l.length < 80) || ''
  return (
    <Modal onClose={onClose}>
      <h2>Add a job</h2>
      <div className="col">
        <div className="grid g2">
          <Field label="Job title"><input type="text" value={j.title} onChange={(e) => setJ({ ...j, title: e.target.value })} placeholder={first} /></Field>
          <Field label="Company"><input type="text" value={j.company} onChange={(e) => setJ({ ...j, company: e.target.value })} /></Field>
          <Field label="Location"><input type="text" value={j.location} onChange={(e) => setJ({ ...j, location: e.target.value })} /></Field>
          <Field label="Link to the posting"><input type="url" value={j.url} onChange={(e) => setJ({ ...j, url: e.target.value })} placeholder="https://…" /></Field>
        </div>
        <Field label="Job description (paste the text)" hint="Used for the match score, tailored resume and interview practice.">
          <textarea rows={9} value={j.jdText} onChange={(e) => setJ({ ...j, jdText: e.target.value })} />
        </Field>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" disabled={!(j.title.trim() || first) || !j.company.trim()} onClick={() => onSave({ ...j, title: j.title.trim() || first, matchScore: scoreJob(p, j.jdText) })}>Save job</Btn>
      </div>
    </Modal>
  )
}


function JobDetail({ job, onChange, onClose, onDelete, go, say }: { job: Job; onChange: (j: Job) => void; onClose: () => void; onDelete: () => void; go: (p: any, params?: any) => void; say: (m: string) => void }) {
  const { data } = useStore()
  const p = data!.profile
  const [tab, setTab] = useState<'match' | 'letter' | 'email'>('match')
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState<string[]>([])
  const [emailKind, setEmailKind] = useState<'after-applying' | 'after-interview' | 'thank-you' | 'no-response'>('after-applying')
  const m = useMemo(() => (job.jdText ? matchResume(profileText(p), job.jdText) : null), [job.jdText, p])
  const email = followUpEmail(p, job, emailKind)

  const polish = async () => {
    setBusy(true)
    const base = job.coverLetter || coverLetterTemplate(p, job)
    const pr = coverLetterPrompt(p, job, m?.keywords.map((k) => k.term) || [])
    const r = await generate({ ...pr, maxTokens: 320, temperature: 0.5 })
    setBusy(false)
    if (!r.ok) return say(friendlyAiError(r))
    const body = r.text.trim()
    const text = `Dear Hiring Manager,\n\n${body}\n\nKind regards,\n${p.fullName || 'Your Name'}${p.phone || p.email ? '\n' + [p.phone, p.email].filter(Boolean).join(' | ') : ''}`
    setWarn(unsupportedNumbers(body, p, base))
    onChange({ ...job, coverLetter: text })
  }

  return (
    <div>
      <div className="row between">
        <div>
          <h2 style={{ fontSize: 20 }}>{job.title}</h2>
          <div className="muted">{job.company}{job.location ? ' · ' + job.location : ''}</div>
        </div>
        <Btn variant="ghost" onClick={onClose} aria-label="Close">✕</Btn>
      </div>
      <div className="grid g2" style={{ margin: '14px 0' }}>
        <Field label="Status">
          <select value={job.status} onChange={(e) => onChange({ ...job, status: e.target.value as JobStatus, appliedAt: e.target.value === 'applied' && !job.appliedAt ? Date.now() : job.appliedAt })}>
            {JOB_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Follow-up date"><input type="date" value={toInput(job.followUpAt)} onChange={(e) => onChange({ ...job, followUpAt: e.target.value ? new Date(e.target.value).getTime() : undefined })} /></Field>
      </div>
      <div className="row wrap">
        <Btn variant="primary" onClick={() => go('resume', { jobId: job.id })}>Tailor my resume</Btn>
        <Btn onClick={() => go('practice', { jobId: job.id })}>Practise for this job</Btn>
        {job.url && <Btn onClick={() => window.api.openExternal(job.url)}>Open posting ↗</Btn>}
      </div>
      <div className="tabs" style={{ marginTop: 16 }}>
        {([['match', 'Match'], ['letter', 'Cover letter'], ['email', 'Follow-up emails']] as const).map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'match' && (
        <div>
          {m ? (
            <>
              <div className="row" style={{ gap: 18 }}>
                <Ring value={m.score} label="match" />
                <div className="small muted">How many of the job's important keywords appear in your profile. Above 70 is strong. Add missing items only if they are true for you.</div>
              </div>
              <div className="sec-title"><h3>You have</h3></div>
              <div className="row wrap" style={{ gap: 6 }}>{m.matched.map((k) => <Chip key={k.term} tone="good">{k.term}</Chip>)}{!m.matched.length && <span className="muted small">Nothing matched yet.</span>}</div>
              <div className="sec-title"><h3>Missing from your profile</h3></div>
              <div className="row wrap" style={{ gap: 6 }}>{m.missing.map((k) => <Chip key={k.term} tone="bad">{k.term}</Chip>)}{!m.missing.length && <span className="muted small">None. Great.</span>}</div>
              <div className="sec-title"><h3>Likely interview focus</h3></div>
              <div className="muted small">Practise with this job's keywords: open "Practise for this job".</div>
            </>
          ) : <Banner tone="warn">Add the job description to see the match score.</Banner>}
          <div style={{ height: 14 }} />
          <Field label="Job description"><textarea rows={6} value={job.jdText} onChange={(e) => onChange({ ...job, jdText: e.target.value, matchScore: scoreJob(p, e.target.value) })} /></Field>
          <div style={{ height: 10 }} />
          <Field label="Notes"><textarea rows={3} value={job.notes} onChange={(e) => onChange({ ...job, notes: e.target.value })} placeholder="Recruiter name, salary range, questions to ask…" /></Field>
          <div className="tiny faint" style={{ marginTop: 8 }}>Saved {fmtDate(job.createdAt)}{job.appliedAt ? ' · applied ' + fmtDate(job.appliedAt) : ''}</div>
          <div style={{ marginTop: 14 }}><Btn variant="danger" size="sm" onClick={onDelete}>Delete job</Btn></div>
        </div>
      )}

      {tab === 'letter' && (
        <div className="col">
          <div className="muted small">The instant draft uses only your profile. "Polish with AI" asks the local model to write it more naturally, still using only your facts.</div>
          <textarea rows={16} value={job.coverLetter ?? coverLetterTemplate(p, job)} onChange={(e) => onChange({ ...job, coverLetter: e.target.value })} />
          {warn.length > 0 && <Banner tone="warn">The AI used numbers that are not in your profile: <b>{warn.join(', ')}</b>. Delete them unless true.</Banner>}
          <div className="row wrap">
            <Btn onClick={() => { copy(job.coverLetter ?? coverLetterTemplate(p, job)); say('Copied') }}>Copy</Btn>
            <Btn onClick={() => window.api.exportText(job.coverLetter ?? coverLetterTemplate(p, job), `Cover letter - ${job.company}.txt`)}>Save as text</Btn>
            <Btn variant="primary" disabled={busy} onClick={polish}>{busy ? 'Writing…' : 'Polish with AI'}</Btn>
            {job.coverLetter && <Btn variant="ghost" onClick={() => onChange({ ...job, coverLetter: undefined })}>Reset</Btn>}
          </div>
        </div>
      )}

      {tab === 'email' && (
        <div className="col">
          <Field label="Which email?">
            <select value={emailKind} onChange={(e) => setEmailKind(e.target.value as any)}>
              <option value="after-applying">After applying</option><option value="no-response">No reply yet</option><option value="after-interview">After an interview</option><option value="thank-you">Thank you</option>
            </select>
          </Field>
          <Field label="Subject"><input type="text" readOnly value={email.subject} /></Field>
          <textarea rows={12} readOnly value={email.body} />
          <div className="row"><Btn onClick={() => { copy(`Subject: ${email.subject}\n\n${email.body}`); say('Copied') }}>Copy email</Btn></div>
          <div className="tiny faint">Replace anything in [brackets]. Send it yourself from your own email.</div>
        </div>
      )}
    </div>
  )
}
