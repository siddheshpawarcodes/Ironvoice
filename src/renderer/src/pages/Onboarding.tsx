import { useState } from 'react'
import { useStore } from '../store'
import { DOMAINS } from '@shared/bank'
import type { DomainId, Level, Profile } from '@shared/types'
import { guessLevel } from '@shared/resumeParse'
import { Btn, Field, Modal, Banner } from '../components/ui'
import ModelManager from '../components/ModelManager'

const LEVELS: Array<[Level, string]> = [
  ['student', 'Student / fresher (no work experience yet)'],
  ['entry', 'Entry level (0-2 years)'],
  ['mid', 'Mid level (3-7 years)'],
  ['senior', 'Senior / lead (8+ years)']
]

export default function Onboarding() {
  const { data, saveProfile, saveSettings, say } = useStore()
  const [step, setStep] = useState(0)
  const [pasted, setPasted] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  if (!data) return null
  const p = data.profile
  const set = (patch: Partial<Profile>) => saveProfile({ ...p, ...patch })

  const merge = (parsed: Profile) => {
    // keep what the user already chose on step 1, take everything else from the resume
    saveProfile({ ...parsed, domain: p.domain, customDomain: p.customDomain, targetRole: p.targetRole || parsed.targetRole, level: p.level !== 'entry' ? p.level : guessLevel(parsed) })
  }
  const importFile = async () => {
    setBusy(true)
    setMsg('')
    const r = await window.api.importResume()
    setBusy(false)
    if ('canceled' in r) return
    if (!r.ok) return setMsg(r.error)
    merge(r.profile)
    setMsg(`Imported ${r.fileName}: found ${r.profile.experience.length} job(s), ${r.profile.skills.length} skills. You can review and fix everything in My profile.`)
  }
  const usePasted = async () => {
    if (pasted.trim().length < 40) return setMsg('Paste your resume text first.')
    merge(await window.api.parseResumeText(pasted))
    setMsg('Resume text read. You can review and fix everything in My profile.')
  }
  const finish = async () => {
    await saveSettings({ onboarded: true })
    say('You are all set. Start with a mock interview.')
  }

  return (
    <Modal wide>
      <div className="row between" style={{ marginBottom: 6 }}>
        <div className="muted small">Step {step + 1} of 3</div>
        <Btn size="sm" variant="ghost" onClick={finish}>Skip setup</Btn>
      </div>
      {step === 0 && (
        <div className="col" style={{ gap: 14 }}>
          <h1>Welcome to Ironvoice</h1>
          <p className="muted">A private coach that helps you prepare, build a resume, track applications and practise interviews, with AI that runs on your own computer. First, tell me what you are aiming for.</p>
          <div className="grid g2">
            <Field label="Your field">
              <select value={p.domain} onChange={(e) => set({ domain: e.target.value as DomainId })}>
                {Array.from(new Set(DOMAINS.map((d) => d.group))).map((g) => (
                  <optgroup key={g} label={g}>
                    {DOMAINS.filter((d) => d.group === g).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </Field>
            <Field label="Target job title">
              <input type="text" placeholder="e.g. Junior Accountant, React Developer, Staff Nurse" value={p.targetRole} onChange={(e) => set({ targetRole: e.target.value })} />
            </Field>
          </div>
          {p.domain === 'custom' && (
            <Field label="Which field?" hint="Practice questions for fields not in the list are written by the local AI model.">
              <input type="text" placeholder="e.g. Aviation maintenance, Interior design, Legal assistant" value={p.customDomain} onChange={(e) => set({ customDomain: e.target.value })} />
            </Field>
          )}
          <Field label="Your experience level">
            <select value={p.level} onChange={(e) => set({ level: e.target.value as Level })}>
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}><Btn variant="primary" onClick={() => setStep(1)}>Next</Btn></div>
        </div>
      )}
      {step === 1 && (
        <div className="col" style={{ gap: 14 }}>
          <h1>Add your resume</h1>
          <p className="muted">I will read it and fill in your profile. Nothing is uploaded anywhere. If you do not have a resume yet, skip this: the Profile and Resume builder pages will help you create one.</p>
          <div className="row wrap">
            <Btn variant="primary" onClick={importFile} disabled={busy}>{busy ? 'Reading…' : 'Choose a PDF, Word or text file'}</Btn>
          </div>
          <Field label="…or paste the text of your resume">
            <textarea rows={7} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste here" />
          </Field>
          <div className="row"><Btn onClick={usePasted} disabled={!pasted.trim()}>Read pasted text</Btn></div>
          {msg && <Banner tone="info">{msg}</Banner>}
          <div className="row between">
            <Btn variant="ghost" onClick={() => setStep(0)}>Back</Btn>
            <Btn variant="primary" onClick={() => setStep(2)}>Next</Btn>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="col" style={{ gap: 14 }}>
          <h1>Download the AI (one time)</h1>
          <p className="muted">These run on your computer, so they are free and private. Mock interviews, scoring and the resume tools already work without them; the AI adds written feedback, answer polishing and spoken-answer recognition. Download at least a language model and the Base speech model while you have internet.</p>
          <ModelManager compact />
          <div className="row between">
            <Btn variant="ghost" onClick={() => setStep(1)}>Back</Btn>
            <Btn variant="primary" onClick={finish}>Finish setup</Btn>
          </div>
        </div>
      )}
    </Modal>
  )
}
