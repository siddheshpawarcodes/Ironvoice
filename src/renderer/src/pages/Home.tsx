import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { computeAnalytics } from '@shared/engine'
import { nextActions } from '@shared/jobs'
import { atsReport } from '@shared/resumeBuild'
import { domainLabel } from '@shared/bank'
import { Btn, Card, Chip, PageHead, Ring } from '../components/ui'

export default function Home() {
  const { data, go } = useStore()
  const [llm, setLlm] = useState<boolean | null>(null)
  const [stt, setStt] = useState<boolean | null>(null)
  useEffect(() => {
    window.api.aiModels().then((r) => {
      const s = data!.settings
      setLlm(!!r.models.find((m) => m.id === s.llmModel)?.installed)
      setStt(!!r.models.find((m) => m.id === s.sttModel)?.installed)
    })
  }, [data?.settings.llmModel, data?.settings.sttModel])
  const a = useMemo(() => (data ? computeAnalytics(data.sessions) : null), [data?.sessions])
  if (!data || !a) return null
  const p = data.profile
  const ats = atsReport(p)
  const acts = nextActions(data.jobs).slice(0, 3)
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  const steps = [
    { done: !!p.fullName && (p.experience.length > 0 || p.projects.length > 0), label: 'Add your resume or profile', sub: 'Everything else uses it.', go: () => go('profile') },
    { done: !!(llm && stt), label: 'Download the AI models', sub: 'One time, about 2 GB. Then it works offline.', go: () => go('settings') },
    { done: a.sessions > 0, label: 'Do your first mock interview', sub: '5 questions, about 10 minutes.', go: () => go('practice') },
    { done: data.jobs.length > 0, label: 'Save a job you want', sub: 'Get a match score and tailored resume.', go: () => go('jobs') },
    { done: p.stories.length >= 2, label: 'Write two STAR stories', sub: 'Your best examples, ready for any behavioural question.', go: () => go('profile') }
  ]
  const doneCount = steps.filter((s) => s.done).length

  return (
    <div className="page">
      <PageHead title={`${greet}${p.fullName ? ', ' + p.fullName.split(' ')[0] : ''}`} sub={p.targetRole ? `Working towards: ${p.targetRole} · ${domainLabel(p.domain)}` : 'Let\'s get you ready for your next interview.'} right={<Btn variant="primary" size="lg" onClick={() => go('practice')}>Start a mock interview</Btn>} />

      <div className="grid g3">
        <Card>
          <div className="muted small">Interview readiness</div>
          <div className="row" style={{ marginTop: 8, gap: 16 }}><Ring value={a.readiness} size={92} /><div className="small muted">{a.answers ? `Based on ${a.answers} practice answers.` : 'Practise to build your score.'}</div></div>
        </Card>
        <Card>
          <div className="muted small">Resume strength</div>
          <div className="row" style={{ marginTop: 8, gap: 16 }}><Ring value={ats.score} size={92} /><div className="small muted">{ats.score >= 80 ? 'Ready to send.' : <>Fix: {ats.checks.filter((c) => c.status !== 'pass').slice(0, 2).map((c) => c.label.toLowerCase()).join(', ') || 'details'}.</>}<div style={{ marginTop: 6 }}><Btn size="sm" onClick={() => go('resume')}>Open builder</Btn></div></div></div>
        </Card>
        <Card>
          <div className="muted small">Practice</div>
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>{a.streakDays} <span className="small muted">day streak</span></div>
          <div className="small muted">{a.sessions} session{a.sessions === 1 ? '' : 's'} · {a.answers} answers · avg {a.avgOverall || '–'}</div>
        </Card>
      </div>

      <div className="grid g21" style={{ marginTop: 14 }}>
        <Card>
          <div className="row between"><h2>Your plan</h2><span className="muted small">{doneCount} of {steps.length} done</span></div>
          <div className="list" style={{ marginTop: 8 }}>
            {steps.map((s) => (
              <div key={s.label} className="item click" onClick={s.go}>
                <span style={{ width: 22, height: 22, borderRadius: 99, display: 'grid', placeItems: 'center', background: s.done ? 'var(--good)' : 'var(--panel)', border: '1px solid var(--line)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 800 }}>{s.done ? '✓' : ''}</span>
                <div className="grow"><div style={{ fontWeight: 600, textDecoration: s.done ? 'line-through' : 'none', opacity: s.done ? 0.6 : 1 }}>{s.label}</div><div className="muted small">{s.sub}</div></div>
                <span className="muted">›</span>
              </div>
            ))}
          </div>
        </Card>
        <div className="col">
          <Card>
            <h2>Focus next</h2>
            {a.recommendations.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{a.recommendations.slice(0, 3).map((r, i) => <li key={i} className="small" style={{ margin: '6px 0' }}>{r}</li>)}</ul> : <div className="muted small">Finish a mock interview and I will tell you exactly what to work on.</div>}
            {a.weakestConcepts.length > 0 && <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>{a.weakestConcepts.slice(0, 4).map((c) => <Chip key={c.concept} tone="bad">{c.concept}</Chip>)}</div>}
          </Card>
          {acts.length > 0 && (
            <Card>
              <h2>Job to-do</h2>
              <div className="list">{acts.map((x, i) => <div key={i} className="item click" onClick={() => go('jobs')}><div className="grow small"><b>{x.job.title}</b> · {x.job.company}<div className="muted">{x.action}</div></div></div>)}</div>
            </Card>
          )}
          <Card flat>
            <div className="small muted"><b>Honest preparation wins.</b> Interviewers can tell when an answer is rehearsed from real experience. Practise out loud, use your own stories, and say "I'm not sure, but here is how I would find out" when needed.</div>
          </Card>
        </div>
      </div>
    </div>
  )
}
