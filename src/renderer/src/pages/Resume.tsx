import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { TEMPLATES, atsReport, renderResumeHtml, renderResumeText, tailorProfile, type TemplateId } from '@shared/resumeBuild'
import { bulletRewritePrompt } from '@shared/prompts'
import { unsupportedNumbers } from '@shared/retrieve'
import { wordCount } from '@shared/text'
import { Banner, Btn, Card, Chip, Field, PageHead, Ring } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'

const VERB = /^(achieved|analy[sz]ed|built|created|delivered|designed|developed|improved|increased|led|managed|reduced|launched|implemented|wrote|taught|trained|handled|supported|organi[sz]ed|coordinated|optimi[sz]ed|migrated|automated|resolved|negotiated|sold|cared)\b/i

export default function ResumePage() {
  const { data, params, saveProfile, say, go } = useStore()
  const [template, setTemplate] = useState<TemplateId>('classic')
  const [jobId, setJobId] = useState<string>(params.jobId || '')
  const [pasted, setPasted] = useState('')
  const [maxB, setMaxB] = useState(6)
  const [sugg, setSugg] = useState<Record<string, { text: string; warn: string[]; busy?: boolean; err?: string }>>({})

  const p = data?.profile
  const job = data?.jobs.find((j) => j.id === jobId)
  const jd = job?.jdText || pasted
  const tailored = useMemo(() => (p ? tailorProfile(p, { jd, maxBullets: maxB }) : null), [p, jd, maxB])
  const html = useMemo(() => (tailored ? renderResumeHtml(tailored, template) : ''), [tailored, template])
  const ats = useMemo(() => (tailored ? atsReport(tailored, jd) : null), [tailored, jd])
  if (!data || !p || !tailored || !ats) return null

  const name = `${p.fullName || 'Resume'}${job ? ' - ' + job.company : ''}`.replace(/[\\/:*?"<>|]/g, '')
  const exp = async (kind: 'pdf' | 'docx' | 'txt') => {
    const r = kind === 'pdf' ? await window.api.exportPdf(html, name) : kind === 'docx' ? await window.api.exportDocx(tailored, name) : await window.api.exportText(renderResumeText(tailored), name + '.txt')
    if (r.ok) say(`Saved: ${r.path}`)
    else if (r.error) say(r.error)
  }

  const weak: Array<{ key: string; where: 'exp' | 'prj'; i: number; j: number; text: string }> = []
  p.experience.forEach((e, i) => e.bullets.forEach((b, j) => (!VERB.test(b.trim()) || wordCount(b) > 32 ? weak.push({ key: `e${i}-${j}`, where: 'exp', i, j, text: b }) : null)))
  const kws = (ats.match?.keywords || []).map((k) => k.term)

  const suggest = async (w: (typeof weak)[number]) => {
    setSugg((s) => ({ ...s, [w.key]: { text: '', warn: [], busy: true } }))
    const pr = bulletRewritePrompt(w.text, ats.match?.matched.map((m) => m.term) || kws)
    const r = await generate({ ...pr, maxTokens: 70, temperature: 0.3 })
    if (!r.ok) return setSugg((s) => ({ ...s, [w.key]: { text: '', warn: [], err: friendlyAiError(r) } }))
    const text = r.text.replace(/^["'\-•\s]+|["'\s]+$/g, '').split('\n')[0]
    setSugg((s) => ({ ...s, [w.key]: { text, warn: unsupportedNumbers(text, p, w.text) } }))
  }
  const accept = (w: (typeof weak)[number]) => {
    const t = sugg[w.key]?.text
    if (!t) return
    saveProfile({ ...p, experience: p.experience.map((e, i) => (i === w.i ? { ...e, bullets: e.bullets.map((b, j) => (j === w.j ? t : b)) } : e)) })
    setSugg((s) => {
      const n = { ...s }
      delete n[w.key]
      return n
    })
    say('Bullet updated in your profile')
  }

  return (
    <div className="page" style={{ maxWidth: 1320 }}>
      <PageHead
        title="Resume builder"
        sub="Built from your profile, laid out for applicant tracking systems (plain text, no tables or icons). Pick a job to put the most relevant achievements first. I only re-order, never invent."
        right={<><Btn onClick={() => exp('txt')}>Text</Btn><Btn onClick={() => exp('docx')}>Word (.docx)</Btn><Btn variant="primary" onClick={() => exp('pdf')}>Download PDF</Btn></>}
      />
      {!p.fullName && <Banner tone="warn" action={<Btn size="sm" onClick={() => go('profile')}>Open profile</Btn>}>Your profile is empty. Import a resume or fill in your profile first.</Banner>}
      <div className="grid" style={{ gridTemplateColumns: '380px 1fr', alignItems: 'start', marginTop: 14 }}>
        <div className="col">
          <Card>
            <h3>1. Style</h3>
            <div className="col" style={{ gap: 8 }}>
              {TEMPLATES.map((t) => (
                <label key={t.id} className="item click" style={template === t.id ? { borderColor: 'var(--accent)' } : undefined}>
                  <input type="radio" name="tpl" checked={template === t.id} onChange={() => setTemplate(t.id)} />
                  <div><b>{t.label}</b><div className="muted small">{t.note}</div></div>
                </label>
              ))}
            </div>
          </Card>
          <Card>
            <h3>2. Tailor to a job (optional)</h3>
            <Field label="Saved job">
              <select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">None: general resume</option>
                {data.jobs.filter((j) => j.jdText.trim()).map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company}</option>)}
              </select>
            </Field>
            {!job && (
              <div style={{ marginTop: 8 }}>
                <Field label="…or paste a job description"><textarea rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste the job posting text" /></Field>
              </div>
            )}
            <div style={{ marginTop: 8 }}>
              <Field label={`Bullets per job: ${maxB}`}><input type="range" min={3} max={10} value={maxB} onChange={(e) => setMaxB(Number(e.target.value))} /></Field>
            </div>
          </Card>
          <Card>
            <div className="row between">
              <div><h3>3. ATS check</h3><div className="muted small">How well a screening system can read and rank this resume.</div></div>
              <Ring value={ats.score} size={70} stroke={7} />
            </div>
            {ats.match && (
              <div style={{ marginTop: 10 }}>
                <div className="small"><b>Job keyword match: {ats.match.score}%</b></div>
                <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>
                  {ats.match.matched.slice(0, 14).map((k) => <Chip key={k.term} tone="good">{k.term}</Chip>)}
                  {ats.match.missing.slice(0, 14).map((k) => <Chip key={k.term} tone="bad" title="The job asks for this but it is not in your profile. Add it only if it is true.">{k.term}</Chip>)}
                </div>
                {ats.match.missing.length > 0 && <div className="tiny faint" style={{ marginTop: 6 }}>Red = asked for but not found. If you really have the skill, add it to your profile. If you do not, leave it out.</div>}
              </div>
            )}
            <div className="list" style={{ marginTop: 12, gap: 6 }}>
              {ats.checks.filter((c) => c.status !== 'pass').map((c) => (
                <div key={c.id} className="small"><span className={c.status === 'fail' ? 'bad' : 'warn'}>{c.status === 'fail' ? '✗' : '!'}</span> <b>{c.label}.</b> <span className="muted">{c.detail}</span></div>
              ))}
              {ats.checks.every((c) => c.status === 'pass') && <div className="good small">All checks passed.</div>}
            </div>
          </Card>
          {weak.length > 0 && (
            <Card>
              <h3>4. Stronger bullets</h3>
              <div className="muted small" style={{ marginBottom: 8 }}>These bullets do not start with an action verb or are very long. The local AI can rewrite them using only the facts already there.</div>
              <div className="list">
                {weak.slice(0, 6).map((w) => {
                  const s = sugg[w.key]
                  return (
                    <div key={w.key} className="bubble small">
                      <div className="muted">{w.text}</div>
                      {s?.text && (
                        <div style={{ marginTop: 6 }}>
                          <b>{s.text}</b>
                          {s.warn.length > 0 && <div className="warn tiny">Check: contains {s.warn.join(', ')} which is not in your profile. Only keep if true.</div>}
                          <div className="row" style={{ marginTop: 6 }}><Btn size="sm" variant="primary" onClick={() => accept(w)}>Use this</Btn><Btn size="sm" variant="ghost" onClick={() => suggest(w)}>Another try</Btn></div>
                        </div>
                      )}
                      {s?.err && <div className="warn tiny" style={{ marginTop: 4 }}>{s.err}</div>}
                      {!s?.text && <div style={{ marginTop: 6 }}><Btn size="sm" onClick={() => suggest(w)} disabled={s?.busy}>{s?.busy ? 'Writing…' : 'Suggest a rewrite'}</Btn></div>}
                    </div>
                  )
                })}
              </div>
            </Card>
          )}
        </div>
        <div style={{ position: 'sticky', top: 10 }}>
          <iframe className="preview" title="Resume preview" sandbox="" srcDoc={html} />
        </div>
      </div>
    </div>
  )
}
