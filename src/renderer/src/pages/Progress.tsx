import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { computeAnalytics } from '@shared/engine'
import { gradeLabel } from '@shared/scoring'
import { Btn, Card, Chip, Empty, LineChart, Meter, PageHead, Ring, fmtDate } from '../components/ui'

export default function ProgressPage() {
  const { data, go } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const a = useMemo(() => (data ? computeAnalytics(data.sessions) : null), [data?.sessions])
  if (!data || !a) return null
  if (!a.answers) {
    return (
      <div className="page"><PageHead title="Progress" sub="Your scores, weak spots and what to practise next." />
        <Card><Empty icon="📈" title="Nothing to show yet">Finish a mock interview and your progress will appear here.<div style={{ marginTop: 12 }}><Btn variant="primary" onClick={() => go('practice')}>Start a mock interview</Btn></div></Empty></Card>
      </div>
    )
  }
  const sessions = [...data.sessions].sort((x, y) => y.startedAt - x.startedAt)
  const shown = sessions.find((s) => s.id === open)
  return (
    <div className="page">
      <PageHead title="Progress" sub="Your scores, weak spots and what to practise next." right={<Btn variant="primary" onClick={() => go('practice')}>Practise now</Btn>} />
      <div className="grid g4">
        <Card><div className="muted small">Interview readiness</div><div className="row" style={{ marginTop: 6 }}><Ring value={a.readiness} size={76} stroke={8} /><div className="small muted">{gradeLabel(a.readiness)}</div></div></Card>
        <Card><div className="muted small">Average score</div><div style={{ fontSize: 30, fontWeight: 700 }}>{a.avgOverall}</div><div className="tiny faint">{a.answers} answers · {a.sessions} session{a.sessions === 1 ? '' : 's'}</div></Card>
        <Card><div className="muted small">Practice streak</div><div style={{ fontSize: 30, fontWeight: 700 }}>{a.streakDays} <span className="small muted">day{a.streakDays === 1 ? '' : 's'}</span></div><div className="tiny faint">Short daily sessions work best</div></Card>
        <Card><div className="muted small">Speaking</div><div style={{ fontSize: 30, fontWeight: 700 }}>{a.avgWpm || '–'} <span className="small muted">wpm</span></div><div className="tiny faint">{a.fillerPer100} filler words per 100</div></Card>
      </div>

      <div className="grid g21" style={{ marginTop: 14 }}>
        <Card>
          <h2>Score trend</h2>
          <LineChart points={a.trend.map((t) => ({ label: fmtDate(t.t), value: t.overall }))} />
        </Card>
        <Card>
          <h2>What to do next</h2>
          <ul style={{ margin: 0, paddingLeft: 20 }}>{a.recommendations.map((r, i) => <li key={i} style={{ margin: '6px 0' }}>{r}</li>)}</ul>
        </Card>
      </div>

      <div className="grid g3" style={{ marginTop: 14 }}>
        <Card>
          <h2>By question type</h2>
          <div className="list">{a.byType.map((t) => <div key={t.type}><div className="row between small"><span>{t.type}</span><span className="muted">{t.avg} · {t.n}</span></div><Meter value={t.avg} small /></div>)}</div>
        </Card>
        <Card>
          <h2>By field</h2>
          <div className="list">{a.byDomain.map((t) => <div key={t.domain}><div className="row between small"><span>{t.label}</span><span className="muted">{t.avg} · {t.n}</span></div><Meter value={t.avg} small /></div>)}</div>
        </Card>
        <Card>
          <h2>Ideas you often miss</h2>
          {a.weakestConcepts.length ? <div className="row wrap" style={{ gap: 6 }}>{a.weakestConcepts.map((c) => <Chip key={c.concept} tone="bad">{c.concept} ×{c.missed}</Chip>)}</div> : <div className="muted small">Nothing repeated yet.</div>}
          <div className="tiny faint" style={{ marginTop: 8 }}>Study these, then say them aloud in your own words.</div>
        </Card>
      </div>

      <Card style={{ marginTop: 14 }}>
        <h2>History</h2>
        <div className="list">
          {sessions.slice(0, 20).map((s) => (
            <div key={s.id} className="item click" onClick={() => setOpen(open === s.id ? null : s.id)}>
              <Ring value={s.overall} size={44} stroke={5} />
              <div className="grow"><div>{fmtDate(s.startedAt)} · {s.answers.length} answers</div><div className="muted small">{s.type} · {s.level}</div></div>
              <span className="muted">{open === s.id ? '▾' : '▸'}</span>
            </div>
          ))}
        </div>
        {shown && (
          <div className="list" style={{ marginTop: 12 }}>
            {shown.answers.map((r) => (
              <div key={r.questionId} className="bubble small"><div className="row between"><b>{r.question}</b><Chip tone={r.scores.overall >= 70 ? 'good' : r.scores.overall >= 45 ? 'warn' : 'bad'}>{r.scores.overall}</Chip></div>{r.missed.length > 0 && <div className="muted" style={{ marginTop: 4 }}>Missed: {r.missed.join('; ')}</div>}</div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
