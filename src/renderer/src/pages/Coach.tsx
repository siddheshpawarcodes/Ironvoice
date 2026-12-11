import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { IDK_PLAYBOOK, PHRASE_BANK, SPEAKING_DRILLS, analyzeSpeech, simplify, splitLong } from '@shared/coach'
import { countFillers, wordsPerMinute } from '@shared/scoring'
import { wordCount } from '@shared/text'
import { Banner, Btn, Card, Chip, Field, PageHead, Spinner, Tabs, copy } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'
import { startRecording, type Recorder } from '../lib/audio'

type Tab = 'rewrite' | 'phrases' | 'idk' | 'drill'

export default function CoachPage() {
  const [tab, setTab] = useState<Tab>('rewrite')
  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <PageHead title="English coach" sub="Speak simply and clearly. Interviewers care about clear thinking, not fancy words. Use these tools to make your answers shorter, more natural and easier to say." />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'rewrite', label: 'Simplify my answer' }, { id: 'phrases', label: 'Phrase bank' }, { id: 'idk', label: 'When I don\'t know' }, { id: 'drill', label: 'Speaking drills' }]} />
      {tab === 'rewrite' && <Rewrite />}
      {tab === 'phrases' && <Phrases />}
      {tab === 'idk' && <Idk />}
      {tab === 'drill' && <Drill />}
    </div>
  )
}

function Rewrite() {
  const { data, say } = useStore()
  const [text, setText] = useState('')
  const [ai, setAi] = useState('')
  const [busy, setBusy] = useState(false)
  const a = analyzeSpeech(text)
  const s = simplify(text)
  const sp = splitLong(s.text, 20)
  const llmOn = !!data

  const natural = async () => {
    setBusy(true)
    setAi('')
    const r = await generate(
      {
        system: 'You help non-native English speakers sound natural in job interviews. Rewrite the text in simple, clear spoken English with short sentences. Keep the exact meaning and every fact. Do not add new facts, numbers or claims. Output only the rewritten text.',
        user: `Rewrite for speaking aloud:\n\n${text.slice(0, 1200)}`,
        maxTokens: 300,
        temperature: 0.3
      },
      setAi
    )
    setBusy(false)
    if (!r.ok) setAi(friendlyAiError(r))
  }

  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <Card>
        <Field label="Paste or type an answer you want to improve" hint="Works on anything you plan to say: your introduction, a project explanation, an answer from a mock interview.">
          <textarea rows={11} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. In my previous organisation I utilised React in order to facilitate the development of numerous dashboards…" />
        </Field>
        <div className="row between" style={{ marginTop: 10 }}>
          <span className="muted small">{a.stats.words} words · {a.stats.sentences} sentences · avg {a.stats.avgSentence} words each</span>
          <Btn variant="primary" disabled={busy || wordCount(text) < 8} onClick={natural}>{busy ? 'Writing…' : '✨ Make it natural (AI)'}</Btn>
        </div>
      </Card>
      <div className="col">
        <Card>
          <h3>What to fix</h3>
          {wordCount(text) < 8 ? <div className="muted small">Paste some text to see suggestions.</div> : a.issues.length ? <ul style={{ margin: 0, paddingLeft: 20 }}>{a.issues.map((i, k) => <li key={k} className="small" style={{ margin: '4px 0' }}>{i.message}{i.example && <div className="faint tiny">"{i.example.slice(0, 120)}…"</div>}</li>)}</ul> : <div className="good small">Looks clear. Nice.</div>}
        </Card>
        {wordCount(text) >= 8 && (
          <Card>
            <h3>Instant simpler version</h3>
            <div className="bubble" style={{ whiteSpace: 'pre-wrap' }}>{sp.text}</div>
            <div className="row between" style={{ marginTop: 8 }}>
              <span className="tiny faint">{s.changes.length} word swap(s), {sp.split} long sentence(s) split</span>
              <Btn size="sm" onClick={() => { copy(sp.text); say('Copied') }}>Copy</Btn>
            </div>
          </Card>
        )}
        {(ai || busy) && (
          <Card>
            <h3>AI version (natural spoken English)</h3>
            <div className="bubble" style={{ whiteSpace: 'pre-wrap' }}>{ai || <Spinner />}</div>
            {!busy && ai && <div className="row" style={{ marginTop: 8 }}><Btn size="sm" onClick={() => { copy(ai); say('Copied') }}>Copy</Btn><span className="tiny faint">Check that it still says what you mean, then practise saying it out loud.</span></div>}
          </Card>
        )}
        {!llmOn && null}
      </div>
    </div>
  )
}

function Phrases() {
  const { say } = useStore()
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      {PHRASE_BANK.map((g) => (
        <Card key={g.title}>
          <h3>{g.title}</h3>
          <div className="muted small" style={{ marginBottom: 8 }}>{g.when}</div>
          <div className="list">
            {g.phrases.map((ph) => (
              <button key={ph} className="item click" style={{ textAlign: 'left', color: 'inherit', font: 'inherit' }} onClick={() => { copy(ph); say('Copied') }} title="Click to copy">{ph}</button>
            ))}
          </div>
        </Card>
      ))}
    </div>
  )
}

function Idk() {
  return (
    <div className="col">
      <Banner tone="info">Saying "I don't know" well is a skill interviewers look for. It shows honesty and how you think. A confident guess that is wrong is worse. Use these four steps.</Banner>
      <Card>
        <div className="list">
          {IDK_PLAYBOOK.map((s) => (
            <div key={s.step} className="item"><div><b>{s.step}</b><div className="muted">"{s.say}"</div></div></div>
          ))}
        </div>
      </Card>
      <Card>
        <h3>Full example</h3>
        <div className="bubble">"I haven't worked with Kubernetes directly, so I don't want to guess. The closest thing I've done is deploying apps with Docker on AWS, and I understand that Kubernetes manages many containers at once. I would start with the official tutorial and set up a small test cluster. I learned Docker the same way in about two weeks."</div>
      </Card>
    </div>
  )
}

function Drill() {
  const { data } = useStore()
  const [i, setI] = useState(() => Math.floor(Date.now() / 86400000) % SPEAKING_DRILLS.length)
  const [state, setState] = useState<'idle' | 'rec' | 'work'>('idle')
  const [secs, setSecs] = useState(0)
  const [res, setRes] = useState<{ text: string; wpm: number; fillers: number; issues: string[] } | null>(null)
  const [err, setErr] = useState('')
  const rec = useRef<Recorder | null>(null)
  const t = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => () => { rec.current?.cancel(); if (t.current) clearInterval(t.current) }, [])

  const begin = async () => {
    setErr('')
    setRes(null)
    try {
      rec.current = await startRecording({ deviceId: data?.settings.micDeviceId || undefined })
      setSecs(0)
      setState('rec')
      t.current = setInterval(() => setSecs((s) => s + 1), 1000)
    } catch (e: any) {
      setErr('Microphone not available: ' + (e?.message || ''))
    }
  }
  const stop = async () => {
    if (t.current) clearInterval(t.current)
    setState('work')
    const r = await rec.current!.stop()
    const tr = await window.api.aiTranscribe(r.samples)
    setState('idle')
    if (!tr.ok) return setErr(tr.code === 'NOT_INSTALLED' ? 'Download the speech model in Settings first.' : tr.error || 'Could not transcribe')
    const a = analyzeSpeech(tr.text || '')
    setRes({ text: tr.text || '', wpm: wordsPerMinute(tr.text || '', r.durationSec), fillers: countFillers(tr.text || '').count, issues: a.issues.map((x) => x.message) })
  }

  return (
    <div className="col">
      <Card>
        <div className="row between"><h3>Today's drill</h3><Btn size="sm" variant="ghost" onClick={() => { setI((i + 1) % SPEAKING_DRILLS.length); setRes(null) }}>Another drill</Btn></div>
        <div className="qcard" style={{ fontSize: 19 }}>{SPEAKING_DRILLS[i]}</div>
        <div className="row" style={{ marginTop: 14 }}>
          {state === 'idle' && <Btn variant="primary" onClick={begin}>🎙️ Record my answer</Btn>}
          {state === 'rec' && <><span className="rec-dot" /> <b>{secs}s</b><Btn variant="rec" onClick={stop}>■ Stop</Btn></>}
          {state === 'work' && <><Spinner /> Listening back…</>}
        </div>
        {err && <div style={{ marginTop: 10 }}><Banner tone="bad">{err}</Banner></div>}
      </Card>
      {res && (
        <Card>
          <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
            <Chip tone={res.wpm >= 110 && res.wpm <= 165 ? 'good' : 'warn'}>{res.wpm} words/min</Chip>
            <Chip tone={res.fillers <= 2 ? 'good' : 'warn'}>{res.fillers} filler words</Chip>
          </div>
          <div className="bubble" style={{ whiteSpace: 'pre-wrap' }}>{res.text || 'No words detected.'}</div>
          {res.issues.length > 0 && <ul style={{ paddingLeft: 20 }}>{res.issues.map((x, k) => <li key={k} className="small">{x}</li>)}</ul>}
          <div className="tiny faint" style={{ marginTop: 8 }}>Aim for 120-160 words per minute. Do it again and beat your last score.</div>
        </Card>
      )}
    </div>
  )
}
