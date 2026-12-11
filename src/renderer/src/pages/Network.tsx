import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import type { Contact, ContactChannel, ContactRelation, ContactStatus, Job, Profile, SavedAnswer } from '@shared/types'
import { coverLetterTemplate, jobSearchLinks } from '@shared/jobs'
import { CONTACT_STATUS_LABEL, RELATION_LABEL, SUGGESTED_ANSWER_LABELS, applicationAnswers, followUpDraft, gmailUrl, isSensitive, looksLikeEmail, mailtoUrl, outlookUrl, outreachActions, referralDraft, thankYouDraft, type Draft } from '@shared/outreach'
import { outreachPolishPrompt } from '@shared/prompts'
import { unsupportedNumbers } from '@shared/retrieve'
import { id } from '@shared/text'
import { Banner, Btn, Card, Chip, Empty, Field, Modal, PageHead, Spinner, Tabs, copy, fmtDate } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'

type Tab = 'apply' | 'people' | 'answers'
const DAY = 86400000

export default function NetworkPage() {
  const { data, params, saveProfile, saveJob, go, say } = useStore()
  const [tab, setTab] = useState<Tab>((params.tab as Tab) || 'apply')
  const [person, setPerson] = useState<Partial<Contact> | null>(null)
  const [drafting, setDrafting] = useState<Contact | null>(null)
  if (!data) return null
  const p = data.profile
  const contacts = p.contacts ?? []
  const saved = p.savedAnswers ?? []
  const setP = (patch: Partial<Profile>) => saveProfile({ ...p, ...patch })
  const saveContact = (c: Contact) => setP({ contacts: contacts.some((x) => x.id === c.id) ? contacts.map((x) => (x.id === c.id ? c : x)) : [c, ...contacts] })
  const due = outreachActions(contacts).filter((a) => a.urgency === 'high').length

  return (
    <div className="page">
      <PageHead title="Apply & Network" sub="Get each application ready in minutes, and ask people for referrals the right way. You press send and submit yourself, so your accounts stay safe." />
      <Tabs<Tab> tabs={[{ id: 'apply', label: 'Apply pack' }, { id: 'people', label: due ? `Referrals & people (${due} due)` : 'Referrals & people' }, { id: 'answers', label: 'My saved answers' }]} value={tab} onChange={setTab} />
      {tab === 'apply' && <ApplyTab p={p} jobs={data.jobs} saved={saved} saveJob={saveJob} go={go} say={say} jobId={params.jobId} onFindPeople={(j) => { setTab('people'); setPerson({ company: j.company, jobId: j.id }) }} />}
      {tab === 'people' && <PeopleTab p={p} contacts={contacts} jobs={data.jobs} onAdd={() => setPerson({})} onEdit={(c) => setPerson(c)} onWrite={setDrafting} onStatus={(c, status) => saveContact({ ...c, status })} onDelete={(cid) => setP({ contacts: contacts.filter((c) => c.id !== cid) })} />}
      {tab === 'answers' && <AnswersTab saved={saved} onChange={(a) => setP({ savedAnswers: a })} />}
      {person && <ContactForm initial={person} jobs={data.jobs} onClose={() => setPerson(null)} onSave={(c) => { saveContact(c); setPerson(null); say('Saved. Write your message when you are ready.') }} />}
      {drafting && <DraftModal p={p} contact={drafting} job={data.jobs.find((j) => j.id === drafting.jobId)} onClose={() => setDrafting(null)} onUpdate={(c) => { saveContact(c); setDrafting(c) }} />}
    </div>
  )
}

/* ---------------------------------- Apply pack ---------------------------------- */

function ApplyTab({ p, jobs, saved, saveJob, go, say, jobId: initial, onFindPeople }: { p: Profile; jobs: Job[]; saved: SavedAnswer[]; saveJob: (j: Job) => Promise<void>; go: (page: any, params?: any) => void; say: (m: string) => void; jobId?: string; onFindPeople: (j: Job) => void }) {
  const open = jobs.filter((j) => j.status === 'saved' || j.status === 'applied' || j.status === 'interview')
  const [jobId, setJobId] = useState<string>(initial || open[0]?.id || '')
  const job = jobs.find((j) => j.id === jobId)
  const [letter, setLetter] = useState('')
  useEffect(() => {
    if (job) setLetter(job.coverLetter ?? coverLetterTemplate(p, job))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])
  const answers = useMemo(() => (job ? applicationAnswers(p, job, saved) : []), [p, job, saved])

  return (
    <div className="col">
      <Banner tone="info">
        <b>Your passwords stay with the job sites.</b> Sign in to LinkedIn, Naukri, WorkIndia and others in your own browser, the way you normally do. This page prepares everything so each application takes a couple of minutes. Apps that log in for you can get your account blocked, so this one never asks for a password.
      </Banner>
      {open.length === 0 ? (
        <Card>
          <Empty icon="💼" title="Save a job first">
            Add a job you want in the Job tracker (paste the description), then come back here for its apply pack.
            <div className="row wrap" style={{ gap: 6, justifyContent: 'center', marginTop: 12 }}>
              <Btn variant="primary" onClick={() => go('jobs')}>Open the job tracker</Btn>
              {jobSearchLinks(p.targetRole, p.location).slice(0, 5).map((s) => <Btn key={s.name} size="sm" onClick={() => window.api.openExternal(s.url)}>Search {s.name}</Btn>)}
            </div>
          </Empty>
        </Card>
      ) : (
        <>
          <Card>
            <Field label="Which job are you applying for?">
              <select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                {open.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company}{j.status === 'applied' ? ' (applied)' : ''}</option>)}
              </select>
            </Field>
          </Card>
          {job && (
            <>
              <Step n={1} title="Tailor your resume for this job" done={false}>
                <div className="muted small">Re-orders your real experience to match the job's keywords and shows an ATS check. Nothing is invented.</div>
                <div className="row" style={{ marginTop: 8 }}><Btn variant="primary" onClick={() => go('resume', { jobId: job.id })}>Open the resume builder for this job</Btn></div>
              </Step>
              <Step n={2} title="Cover letter" done={!!job.coverLetter}>
                <textarea rows={9} value={letter} onChange={(e) => setLetter(e.target.value)} aria-label="Cover letter" />
                <div className="row" style={{ marginTop: 8 }}>
                  <Btn onClick={() => { copy(letter); say('Cover letter copied.') }}>Copy</Btn>
                  <Btn onClick={() => { saveJob({ ...job, coverLetter: letter }); say('Saved with this job.') }}>Save with job</Btn>
                  <span className="tiny faint">Replace anything in [brackets] before you send it.</span>
                </div>
              </Step>
              <Step n={3} title="Answers to common application questions" done={false}>
                <div className="list">
                  {answers.map((a) => (
                    <div key={a.id} className="item" style={{ alignItems: 'flex-start' }}>
                      <div className="grow">
                        <div style={{ fontWeight: 600 }}>{a.label} {a.needsEdit && <Chip tone="warn" title="Add one personal detail before using it">edit first</Chip>}</div>
                        <div className="muted small" style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>{a.value}</div>
                      </div>
                      <Btn size="sm" onClick={() => { copy(a.value); say('Copied.') }}>Copy</Btn>
                    </div>
                  ))}
                </div>
                <div className="tiny faint" style={{ marginTop: 8 }}>Notice period, salary and similar answers come from the “My saved answers” tab. Fill them in once and reuse them everywhere.</div>
              </Step>
              <Step n={4} title="Open the job page and apply" done={job.status !== 'saved'}>
                <div className="row wrap">
                  {job.url ? <Btn variant="primary" onClick={() => window.api.openExternal(job.url)}>Open the job page</Btn> : <span className="muted small">No link saved for this job. Search for it on:</span>}
                  {!job.url && jobSearchLinks(`${job.title} ${job.company}`, job.location).slice(0, 4).map((s) => <Btn key={s.name} size="sm" onClick={() => window.api.openExternal(s.url)}>{s.name}</Btn>)}
                </div>
                <div className="tiny faint" style={{ marginTop: 8 }}>Sign in there as usual, upload the resume you exported, paste the answers above, then press the site's own Submit button.</div>
              </Step>
              <Step n={5} title="Mark it as applied" done={job.status !== 'saved'}>
                <div className="row">
                  <Btn variant="good" disabled={job.status !== 'saved'} onClick={() => { saveJob({ ...job, status: 'applied', appliedAt: Date.now(), followUpAt: Date.now() + 7 * DAY, coverLetter: letter }); say('Marked as applied. I will remind you to follow up in a week.') }}>
                    {job.status === 'saved' ? 'I submitted it' : 'Already marked as applied'}
                  </Btn>
                  {job.appliedAt && <span className="muted small">on {fmtDate(job.appliedAt)}</span>}
                </div>
              </Step>
              <Step n={6} title="Ask someone for a referral" done={false}>
                <div className="muted small">A referral from someone inside the company is the strongest boost. Add one or two people you know (or would like to meet) and get a polite, personal message drafted.</div>
                <div className="row" style={{ marginTop: 8 }}><Btn onClick={() => onFindPeople(job)}>Add someone who works at {job.company}</Btn></div>
              </Step>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <Card>
      <div className="row" style={{ marginBottom: 8, gap: 10 }}>
        <span style={{ width: 26, height: 26, borderRadius: 99, display: 'grid', placeItems: 'center', background: done ? 'var(--good)' : 'var(--panel2)', color: done ? 'var(--accent-ink)' : 'var(--text)', fontWeight: 800, fontSize: 13, border: '1px solid var(--line)' }}>{done ? '✓' : n}</span>
        <h2 style={{ margin: 0 }}>{title}</h2>
      </div>
      {children}
    </Card>
  )
}

/* ------------------------------ Referrals & people ------------------------------ */

function PeopleTab({ p, contacts, jobs, onAdd, onEdit, onWrite, onStatus, onDelete }: { p: Profile; contacts: Contact[]; jobs: Job[]; onAdd: () => void; onEdit: (c: Contact) => void; onWrite: (c: Contact) => void; onStatus: (c: Contact, s: ContactStatus) => void; onDelete: (id: string) => void }) {
  const acts = outreachActions(contacts)
  const sentToday = contacts.filter((c) => c.sentAt && Date.now() - c.sentAt < DAY).length
  return (
    <div className="col">
      <Banner tone="info">
        <b>Messages are never sent for you.</b> You get a personal draft, you check it, and you send it from your own email or LinkedIn. A few thoughtful messages get replies; mass messages get you ignored or blocked.
      </Banner>
      {sentToday >= 8 && <Banner tone="warn">You have sent {sentToday} messages in the last day. Slow down: fewer, more personal messages work better and protect your email and LinkedIn from spam filters.</Banner>}
      {acts.length > 0 && (
        <Card>
          <h3>To do</h3>
          <div className="list">{acts.map((a) => <div key={a.contact.id} className="item click" onClick={() => onWrite(a.contact)}><div className="grow small">{a.action}</div>{a.urgency === 'high' && <Chip tone="warn">due</Chip>}<span className="muted">›</span></div>)}</div>
        </Card>
      )}
      <div className="row between">
        <h2 style={{ margin: 0 }}>People ({contacts.length})</h2>
        <Btn variant="primary" onClick={onAdd}>+ Add a person</Btn>
      </div>
      {contacts.length === 0 ? (
        <Card><Empty icon="🤝" title="No one yet">Think of former colleagues, classmates, friends of friends and recruiters at the companies you like. Start with two or three people.</Empty></Card>
      ) : (
        <div className="list">
          {contacts.map((c) => {
            const job = jobs.find((j) => j.id === c.jobId)
            return (
              <Card key={c.id}>
                <div className="row between wrap">
                  <div>
                    <div style={{ fontWeight: 650 }}>{c.name} <span className="muted small" style={{ fontWeight: 400 }}>{[c.role, c.company].filter(Boolean).join(' at ')}</span></div>
                    <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                      <Chip>{RELATION_LABEL[c.relation]}</Chip>
                      <Chip>{c.channel === 'linkedin' ? 'LinkedIn' : c.channel === 'email' ? 'Email' : 'Other'}</Chip>
                      {job && <Chip tone="accent">{job.title}</Chip>}
                      {c.sentAt && <span className="tiny faint">sent {fmtDate(c.sentAt)}</span>}
                      {c.status === 'sent' && c.followUpAt && <span className="tiny faint">follow up {fmtDate(c.followUpAt)}</span>}
                    </div>
                    {c.notes && <div className="muted small" style={{ marginTop: 6 }}>{c.notes}</div>}
                  </div>
                  <div className="row wrap">
                    <select aria-label={`Status of ${c.name}`} value={c.status} onChange={(e) => onStatus(c, e.target.value as ContactStatus)} style={{ width: 'auto' }}>
                      {(Object.keys(CONTACT_STATUS_LABEL) as ContactStatus[]).map((s) => <option key={s} value={s}>{CONTACT_STATUS_LABEL[s]}</option>)}
                    </select>
                    <Btn variant="primary" size="sm" onClick={() => onWrite(c)}>Write message</Btn>
                    <Btn size="sm" onClick={() => onEdit(c)}>Edit</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => { if (confirm(`Remove ${c.name}?`)) onDelete(c.id) }}>Remove</Btn>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ContactForm({ initial, jobs, onClose, onSave }: { initial: Partial<Contact>; jobs: Job[]; onClose: () => void; onSave: (c: Contact) => void }) {
  const [c, setC] = useState<Contact>({ id: id('contact'), name: '', company: '', role: '', channel: 'email', email: '', profileUrl: '', relation: 'colleague', status: 'to-contact', notes: '', createdAt: Date.now(), ...initial })
  const set = (patch: Partial<Contact>) => setC({ ...c, ...patch })
  return (
    <Modal onClose={onClose}>
      <h2>{initial.id ? 'Edit person' : 'Add a person'}</h2>
      <div className="col">
        <div className="grid g2">
          <Field label="Name"><input type="text" value={c.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></Field>
          <Field label="Company they work at"><input type="text" value={c.company} onChange={(e) => set({ company: e.target.value })} /></Field>
          <Field label="Their role (optional)"><input type="text" value={c.role} onChange={(e) => set({ role: e.target.value })} /></Field>
          <Field label="How do you know them?">
            <select value={c.relation} onChange={(e) => set({ relation: e.target.value as ContactRelation })}>
              {(Object.keys(RELATION_LABEL) as ContactRelation[]).map((r) => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}
            </select>
          </Field>
          <Field label="How will you contact them?">
            <select value={c.channel} onChange={(e) => set({ channel: e.target.value as ContactChannel })}>
              <option value="email">Email</option><option value="linkedin">LinkedIn message</option><option value="other">WhatsApp / other</option>
            </select>
          </Field>
          {c.channel === 'email' && <Field label="Their email address"><input type="email" value={c.email} onChange={(e) => set({ email: e.target.value })} placeholder="name@company.com" /></Field>}
          {c.channel === 'linkedin' && <Field label="Their LinkedIn profile link"><input type="url" value={c.profileUrl} onChange={(e) => set({ profileUrl: e.target.value })} placeholder="https://www.linkedin.com/in/…" /></Field>}
        </div>
        <Field label="Which job is this about? (optional)">
          <select value={c.jobId || ''} onChange={(e) => set({ jobId: e.target.value || undefined })}>
            <option value="">No specific job</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company}</option>)}
          </select>
        </Field>
        <Field label="Notes (optional)"><textarea rows={2} value={c.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Where you met, what you talked about…" /></Field>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" disabled={!c.name.trim() || !c.company.trim()} onClick={() => onSave({ ...c, name: c.name.trim(), company: c.company.trim() })}>Save</Btn>
      </div>
    </Modal>
  )
}

type Kind = 'first' | 'follow' | 'thanks'

function DraftModal({ p, contact, job, onClose, onUpdate }: { p: Profile; contact: Contact; job?: Job; onClose: () => void; onUpdate: (c: Contact) => void }) {
  const initialKind: Kind = contact.status === 'sent' ? 'follow' : contact.status === 'referred' ? 'thanks' : 'first'
  const [kind, setKind] = useState<Kind>(initialKind)
  const make = (k: Kind): Draft => (k === 'first' ? referralDraft(p, contact, job) : k === 'follow' ? followUpDraft(p, contact, job) : thankYouDraft(p, contact, job))
  const [d, setD] = useState<Draft>(() => make(initialKind))
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState<string[]>([])
  const [err, setErr] = useState('')
  const isLi = contact.channel === 'linkedin'
  const text = isLi ? d.short : d.body
  const setText = (t: string) => setD(isLi ? { ...d, short: t } : { ...d, body: t })
  const emailOk = looksLikeEmail(contact.email)

  const polish = async () => {
    setBusy(true)
    setErr('')
    setWarn([])
    const original = text
    const r = await generate({ ...outreachPolishPrompt(original, p, isLi ? 'linkedin' : 'email'), maxTokens: 260, temperature: 0.4 }, (full) => full.trim() && setText(full.trim()))
    setBusy(false)
    if (!r.ok) {
      setText(original)
      return setErr(friendlyAiError(r))
    }
    setWarn(unsupportedNumbers(r.text, p, original))
  }
  const markSent = () => {
    const now = Date.now()
    onUpdate(kind === 'thanks' ? { ...contact, notes: (contact.notes ? contact.notes + ' · ' : '') + 'thanked' } : { ...contact, status: 'sent', sentAt: now, followUpAt: now + (kind === 'follow' ? 7 : 5) * DAY })
    onClose()
  }

  return (
    <Modal onClose={onClose} wide>
      <div className="row between"><h2>Message to {contact.name}</h2><Btn variant="ghost" onClick={onClose} aria-label="Close">✕</Btn></div>
      <Banner tone="info">Nothing is sent from this app. Read it, make it yours, then send it from your own account.</Banner>
      <div style={{ height: 10 }} />
      <div className="row wrap" style={{ gap: 6 }}>
        {([['first', contact.relation === 'recruiter' || contact.relation === 'new' ? 'First message' : 'Ask for a referral'], ['follow', 'Gentle follow-up'], ['thanks', 'Thank you']] as Array<[Kind, string]>).map(([k, l]) => (
          <Btn key={k} size="sm" variant={kind === k ? 'primary' : undefined} onClick={() => { setKind(k); setD(make(k)); setWarn([]); setErr('') }}>{l}</Btn>
        ))}
      </div>
      <div className="col" style={{ marginTop: 12 }}>
        {!isLi && <Field label="Subject"><input type="text" value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} /></Field>}
        <Field label={isLi ? 'Connection note (LinkedIn allows up to 300 characters)' : 'Message'} hint={isLi ? `${text.length}/300 characters` : 'Attach your resume (PDF) when you send it.'}>
          <textarea rows={isLi ? 5 : 12} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message text" />
        </Field>
        {isLi && text.length > 300 && <div className="bad small">Too long for a LinkedIn note: shorten it by {text.length - 300} characters.</div>}
        {warn.length > 0 && <div className="warn small">Careful: the AI used {warn.join(', ')}, which is not in your profile. Remove it unless it is true.</div>}
        {err && <div className="bad small">{err}</div>}
      </div>
      <div className="row wrap" style={{ marginTop: 14 }}>
        {contact.channel === 'email' && (
          <>
            <Btn variant="primary" disabled={!emailOk} onClick={() => window.api.openExternal(mailtoUrl(contact.email, d.subject, d.body))}>Open in my email app</Btn>
            <Btn disabled={!emailOk} onClick={() => window.api.openExternal(gmailUrl(contact.email, d.subject, d.body))}>Open in Gmail</Btn>
            <Btn disabled={!emailOk} onClick={() => window.api.openExternal(outlookUrl(contact.email, d.subject, d.body))}>Open in Outlook</Btn>
            {!emailOk && <span className="tiny faint">Add their email address (Edit) to enable these.</span>}
          </>
        )}
        {isLi && contact.profileUrl.startsWith('https://') && <Btn variant="primary" onClick={() => window.api.openExternal(contact.profileUrl)}>Open their LinkedIn profile</Btn>}
        <Btn onClick={() => copy(contact.channel === 'email' ? `Subject: ${d.subject}\n\n${d.body}` : text)}>Copy</Btn>
        <Btn onClick={polish} disabled={busy}>{busy ? <><Spinner /> Polishing…</> : '✨ Polish with AI'}</Btn>
        <span className="grow" />
        <Btn variant="good" onClick={markSent}>{kind === 'thanks' ? 'I thanked them' : 'I sent it'}</Btn>
      </div>
      {isLi && <div className="tiny faint" style={{ marginTop: 8 }}>On LinkedIn: open their profile, press Connect, choose “Add a note”, paste, and send.</div>}
    </Modal>
  )
}

/* ------------------------------- Saved answers ------------------------------- */

function AnswersTab({ saved, onChange }: { saved: SavedAnswer[]; onChange: (a: SavedAnswer[]) => void }) {
  const [warn, setWarn] = useState('')
  const add = (label = '') => onChange([...saved, { id: id('ans'), label, value: '' }])
  const edit = (a: SavedAnswer, patch: Partial<SavedAnswer>) => {
    const next = { ...a, ...patch }
    if (isSensitive(next.label) || isSensitive(next.value)) {
      setWarn('Not saved: this looks like a password, ID or card number. Never store those here, and never share them with any app. Keep passwords in a password manager.')
      return
    }
    setWarn('')
    onChange(saved.map((x) => (x.id === a.id ? next : x)))
  }
  const missing = SUGGESTED_ANSWER_LABELS.filter((l) => !saved.some((a) => a.label.toLowerCase() === l.toLowerCase()))
  return (
    <div className="col">
      <Banner tone="info">Answers you give on almost every application. Fill them in once, then copy them from the Apply pack. <b>Do not store passwords, OTPs, bank, card or ID numbers here.</b></Banner>
      {warn && <Banner tone="bad">{warn}</Banner>}
      {missing.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="muted small">Quick add:</span>
          {missing.map((l) => <Btn key={l} size="sm" onClick={() => add(l)}>+ {l}</Btn>)}
        </div>
      )}
      {saved.length === 0 && <Card><Empty icon="📝" title="Nothing saved yet">Use the quick-add buttons above, or add your own.</Empty></Card>}
      {saved.map((a) => (
        <Card key={a.id}>
          <div className="grid" style={{ gridTemplateColumns: '1fr 2fr auto', alignItems: 'end' }}>
            <Field label="Question"><input type="text" defaultValue={a.label} onBlur={(e) => e.target.value !== a.label && edit(a, { label: e.target.value })} /></Field>
            <Field label="Your answer"><input type="text" defaultValue={a.value} onBlur={(e) => e.target.value !== a.value && edit(a, { value: e.target.value })} /></Field>
            <div className="row"><Btn size="sm" onClick={() => copy(a.value)}>Copy</Btn><Btn size="sm" variant="ghost" onClick={() => onChange(saved.filter((x) => x.id !== a.id))}>Remove</Btn></div>
          </div>
        </Card>
      ))}
      <div><Btn onClick={() => add()}>+ Add another</Btn></div>
    </div>
  )
}
