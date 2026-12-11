import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { buildAnswerCard, type AnswerCard } from '@shared/answerPlan'
import { extractQuestion } from '@shared/questionDetect'
import { polishAnswerPrompt } from '@shared/prompts'
import { unsupportedNumbers } from '@shared/retrieve'
import { totalExperienceYears } from '@shared/resumeParse'
import { Banner, Btn, Card, Chip, Field, PageHead, Spinner } from '../components/ui'
import { generate, bulletsOf, friendlyAiError } from '../lib/ai'
import { startLiveSegmenter, micStream, systemAudioStream } from '../lib/audio'

const isWeb = !!(window as any).__IP_WEB__

interface Line {
  id: number
  t: number
  text: string
  q: boolean
}

const ASK_THEM = [
  'What does success look like in the first 90 days?',
  'How is the team structured, and who would I work with most?',
  'What are the biggest challenges the team is facing right now?',
  'How do you measure performance in this role?',
  'What are the next steps in the process?'
]

export default function LivePage() {
  const { data, go, say } = useStore()
  const [stage, setStage] = useState<'setup' | 'running'>('setup')
  const [mode, setMode] = useState<'assistant' | 'notes'>('assistant')
  const [source, setSource] = useState<'mic' | 'system'>('mic')
  const [c1, setC1] = useState(false)
  const [c2, setC2] = useState(false)
  const [lines, setLines] = useState<Line[]>([])
  const [card, setCard] = useState<AnswerCard | null>(null)
  const [polish, setPolish] = useState('')
  const [polishBusy, setPolishBusy] = useState(false)
  const [polishWarn, setPolishWarn] = useState<string[]>([])
  const [level, setLevel] = useState(0)
  const [speaking, setSpeaking] = useState(false)
  const [working, setWorking] = useState(false)
  const [err, setErr] = useState('')
  const [manual, setManual] = useState('')
  const [onTop, setOnTop] = useState(false)
  const [lat, setLat] = useState<{ stt?: number; card?: number }>({})
  const seg = useRef<{ stop: () => void } | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef({ text: '', at: 0 })
  const lineId = useRef(0)
  const dataRef = useRef(data)
  dataRef.current = data
  const polishToken = useRef(0)
  const [models, setModels] = useState({ stt: false, llm: false })

  useEffect(() => {
    window.api.aiModels().then((r) => {
      const s = data!.settings
      setModels({ stt: !!r.models.find((m) => m.id === s.sttModel)?.installed, llm: !!r.models.find((m) => m.id === s.llmModel)?.installed })
    })
    return () => {
      seg.current?.stop()
      window.api.liveConsent(false)
      window.api.setAlwaysOnTop(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const profile = data?.profile
  const notes = useMemo(() => {
    if (!profile) return null
    const yrs = totalExperienceYears(profile)
    const intro = [
      profile.fullName ? `I'm ${profile.fullName}.` : '',
      profile.headline ? `I work as a ${profile.headline.toLowerCase()}${yrs ? ` with about ${yrs} years of experience` : ''}.` : '',
      profile.skills.filter((s) => s.verified).slice(0, 4).length ? `My strongest areas are ${profile.skills.filter((s) => s.verified).slice(0, 4).map((s) => s.name).join(', ')}.` : '',
      profile.targetRole ? `I'm looking for a ${profile.targetRole} role where I can grow and contribute.` : ''
    ].filter(Boolean).join(' ')
    const wins = [...profile.achievements, ...profile.experience.flatMap((e) => e.bullets), ...profile.projects.flatMap((x) => x.bullets)].filter((b) => /\d/.test(b)).slice(0, 4)
    return { intro, wins }
  }, [profile])
  if (!data || !profile) return null

  const handleQuestion = async (question: string) => {
    const t0 = performance.now()
    const c = buildAnswerCard(question, dataRef.current!.profile, dataRef.current!.profile.domain)
    setCard(c)
    setLat((l) => ({ ...l, card: Math.round(performance.now() - t0) }))
    setPolish('')
    setPolishWarn([])
    const token = ++polishToken.current
    if (!models.llm) return
    window.api.aiCancel()
    setPolishBusy(true)
    const pr = polishAnswerPrompt(c, dataRef.current!.profile)
    const r = await generate({ ...pr, maxTokens: 130, temperature: 0.35 }, (full) => token === polishToken.current && setPolish(full))
    if (token !== polishToken.current) return
    setPolishBusy(false)
    if (!r.ok) return setPolish('')
    setPolishWarn(unsupportedNumbers(r.text, dataRef.current!.profile, c.modelAnswer || ''))
  }

  const onUtterance = (samples: Float32Array) => {
    queue.current = queue.current.then(async () => {
      setWorking(true)
      const t0 = performance.now()
      const r = await window.api.aiTranscribe(samples)
      setWorking(false)
      if (!r.ok) return setErr(r.code === 'NOT_INSTALLED' ? 'The speech model is not installed. Download it in Settings.' : r.error || 'Transcription failed')
      setLat((l) => ({ ...l, stt: Math.round(performance.now() - t0) }))
      const text = (r.text || '').trim()
      if (text.length < 3) return
      const now = Date.now()
      const combined = now - pending.current.at < 6000 && pending.current.text ? `${pending.current.text} ${text}` : text
      const q = extractQuestion(combined)
      setLines((ls) => [...ls.slice(-40), { id: ++lineId.current, t: now, text, q: !!q }])
      if (q) {
        pending.current = { text: '', at: 0 }
        await handleQuestion(q)
      } else pending.current = { text: combined.slice(-300), at: now }
    })
  }

  const begin = async () => {
    setErr('')
    setLines([])
    setCard(null)
    if (mode === 'notes') return setStage('running')
    await window.api.liveConsent(true)
    try {
      const ens = await window.api.aiEnsure({ stt: true })
      if (!ens.ok) throw new Error(ens.code === 'NOT_INSTALLED' ? 'The speech model is not installed. Download it in Settings first.' : ens.error)
      if (models.llm) window.api.aiEnsure({ llm: true }) // warm up in the background
      const stream = source === 'system' ? await systemAudioStream() : await micStream(data.settings.micDeviceId || undefined)
      seg.current = startLiveSegmenter({ stream, silenceMs: data.settings.silenceMs, onUtterance: (r) => onUtterance(r.samples), onLevel: (v, sp) => { setLevel(v); setSpeaking(sp) } })
      setStage('running')
    } catch (e: any) {
      await window.api.liveConsent(false)
      setErr(e?.message || 'Could not start listening.')
    }
  }

  const stop = async () => {
    seg.current?.stop()
    seg.current = null
    await window.api.liveConsent(false)
    await window.api.setAlwaysOnTop(false)
    setOnTop(false)
    setStage('setup')
    setC1(false)
    setC2(false)
    say('Stopped. Nothing was saved or sent anywhere.')
  }

  if (stage === 'setup') {
    const ready = mode === 'notes' || (c1 && c2)
    return (
      <div className="page" style={{ maxWidth: 900 }}>
        <PageHead title="Live assistant" sub="Listens to a question, then shows you a short outline built from your own profile: an opening line, key points, a real example from your experience and a closing line." />
        <Banner tone="warn">
          <b>Use this openly.</b> Only use the live assistant in <b>practice sessions</b> (with a friend or a recorded interview) or when <b>the interviewer knows and allows</b> you to use notes or an AI assistant. Many employers do not allow AI help, and some tests are proctored. This app is a normal visible page: it does not hide itself, and it never tries to avoid detection or bypass any monitoring. If you are not sure it is allowed, <b>ask first</b>, or use Notes only mode.
        </Banner>
        <div style={{ height: 14 }} />
        <Card>
          <h2>1. Choose a mode</h2>
          <div className="grid g2">
            <label className="item click" style={mode === 'notes' ? { borderColor: 'var(--accent)' } : undefined}>
              <input type="radio" name="mode" checked={mode === 'notes'} onChange={() => setMode('notes')} />
              <div><b>Notes only</b><div className="muted small">No microphone, no AI. Shows your own prepared talking points: introduction, achievements, stories, questions to ask. Works anywhere notes are allowed.</div></div>
            </label>
            <label className="item click" style={mode === 'assistant' ? { borderColor: 'var(--accent)' } : undefined}>
              <input type="radio" name="mode" checked={mode === 'assistant'} onChange={() => setMode('assistant')} />
              <div><b>Listening assistant</b><div className="muted small">Hears the question and suggests an answer outline. Transcription runs on this computer; nothing is recorded or sent.</div></div>
            </label>
          </div>
        </Card>
        {mode === 'assistant' && (
          <Card>
            <h2>2. Audio source</h2>
            <div className="grid g2">
              <label className="item click" style={source === 'mic' ? { borderColor: 'var(--accent)' } : undefined}>
                <input type="radio" name="src" checked={source === 'mic'} onChange={() => setSource('mic')} />
                <div><b>Microphone</b><div className="muted small">Best for practising with a friend in the room, or an in-person interview where assistance is allowed.</div></div>
              </label>
              <label className="item click" style={source === 'system' ? { borderColor: 'var(--accent)' } : undefined}>
                <input type="radio" name="src" checked={source === 'system'} onChange={() => setSource('system')} />
                <div><b>Computer audio</b><div className="muted small">{isWeb ? 'Hears the audio of a browser tab (e.g. a call or a recorded mock interview). Your browser will ask you to pick the tab and tick “Share tab audio”.' : 'Hears what your PC plays (e.g. a call or a recorded mock interview). Windows works directly; on a Mac it needs Screen Recording permission.'}</div></div>
              </label>
            </div>
            {(!models.stt) && <div style={{ marginTop: 12 }}><Banner tone="warn" action={<Btn size="sm" onClick={() => go('settings')}>Download</Btn>}>The speech model is not installed yet.</Banner></div>}
            {!models.llm && <div className="tiny faint" style={{ marginTop: 8 }}>Without the language model you still get the instant outline; the AI wording polish needs it.</div>}
            <div className="sep" />
            <h2>3. Confirm</h2>
            <label className="check"><input type="checkbox" checked={c1} onChange={(e) => setC1(e.target.checked)} /><span>This is a <b>practice session</b>, or the <b>interviewer knows and has allowed</b> me to use an assistant or notes.</span></label>
            <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={c2} onChange={(e) => setC2(e.target.checked)} /><span>Everyone whose voice may be picked up is fine with it being <b>transcribed on this computer</b> (nothing is saved or sent anywhere).</span></label>
          </Card>
        )}
        {err && <div style={{ marginTop: 12 }}><Banner tone="bad">{err}</Banner></div>}
        <div className="row" style={{ marginTop: 16 }}>
          <Btn variant="primary" size="lg" disabled={!ready} onClick={begin}>{mode === 'notes' ? 'Open my notes' : 'Start listening'}</Btn>
          <Btn variant="ghost" onClick={() => go('practice')}>I'd rather practise first</Btn>
        </div>
      </div>
    )
  }

  const NotesPanel = (
    <Card>
      <h3>My talking points</h3>
      {notes?.intro ? <div className="bubble small"><b>Introduction</b><div style={{ marginTop: 4 }}>{notes.intro}</div></div> : <div className="muted small">Fill in your profile to get a ready introduction.</div>}
      {notes && notes.wins.length > 0 && <div style={{ marginTop: 10 }}><div className="small"><b>Achievements to mention</b></div><ul style={{ margin: '4px 0', paddingLeft: 18 }}>{notes.wins.map((w, i) => <li key={i} className="small">{w}</li>)}</ul></div>}
      {profile.stories.length > 0 && (
        <div style={{ marginTop: 10 }}><div className="small"><b>My stories</b></div>
          {profile.stories.map((s) => <details key={s.id} className="small" style={{ margin: '4px 0' }}><summary style={{ cursor: 'pointer' }}>{s.title}</summary><div className="muted"><b>S:</b> {s.situation}<br /><b>T:</b> {s.task}<br /><b>A:</b> {s.action}<br /><b>R:</b> {s.result}</div></details>)}
        </div>
      )}
      <div style={{ marginTop: 10 }}><div className="small"><b>Questions to ask them</b></div><ul style={{ margin: '4px 0', paddingLeft: 18 }}>{ASK_THEM.map((q) => <li key={q} className="small">{q}</li>)}</ul></div>
    </Card>
  )

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <div className="row between" style={{ marginBottom: 16 }}>
        <div className="row">
          <h1 style={{ fontSize: 22 }}>Live assistant</h1>
          <span className="livebadge" role="status">{mode === 'assistant' ? <><span className="rec-dot" style={{ background: 'var(--warn)' }} /> AI assistant active · listening</> : 'Notes mode'}</span>
        </div>
        <div className="row">
          {!isWeb && <label className="row small" style={{ cursor: 'pointer' }}><input type="checkbox" checked={onTop} onChange={(e) => { setOnTop(e.target.checked); window.api.setAlwaysOnTop(e.target.checked) }} /> Keep window on top</label>}
          <Btn variant="danger" onClick={stop}>■ Stop</Btn>
        </div>
      </div>
      {err && <div style={{ marginBottom: 12 }}><Banner tone="bad">{err}</Banner></div>}

      {mode === 'notes' ? NotesPanel : (
        <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr', alignItems: 'start' }}>
          <div className="col">
            {!card ? (
              <Card>
                <div className="col" style={{ alignItems: 'center', padding: 24 }}>
                  <div className="level" aria-hidden>{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ height: `${Math.max(3, level * 34 * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.3 + Date.now() / 400))))}px` }} />)}</div>
                  <div className="muted">{working ? 'Understanding what was said…' : speaking ? 'Hearing someone speak…' : 'Waiting for a question…'}</div>
                  <div className="tiny faint">When a question is detected, your outline appears here within a moment.</div>
                </div>
              </Card>
            ) : (
              <div className="answercard">
                <div className="row between"><Chip tone="accent">{card.type}</Chip>{card.confidence === 'low' && <Chip tone="warn" title="No close match in the question bank. Use the structure, add your own details.">general outline</Chip>}</div>
                <div className="muted" style={{ margin: '8px 0 12px' }}>"{card.question}"</div>
                <div className="open">{card.opening}</div>
                <ol>{card.points.map((p, i) => <li key={i}>{p}</li>)}</ol>
                {card.star && <div className="bubble small"><b>Tell it as a story</b><div style={{ marginTop: 4 }}><b>S</b> {card.star.S}<br /><b>T</b> {card.star.T}<br /><b>A</b> {card.star.A}<br /><b>R</b> {card.star.R}</div></div>}
                {card.example && <div className="bubble small" style={{ marginTop: 10 }}><b>From your experience</b> <span className="muted">({card.example.label})</span><div style={{ marginTop: 4 }}>{card.example.text}</div></div>}
                <div style={{ marginTop: 10 }}><b>Close with:</b> <span className="muted">{card.closing}</span></div>
                <div className="sep" />
                <div className="small muted"><b>If this is new to you:</b> {card.honestBridge}</div>
                {(polish || polishBusy) && (
                  <div className="bubble" style={{ marginTop: 12 }}>
                    <div className="row between small"><b>✨ AI wording from your profile</b>{polishBusy && <Spinner />}</div>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{bulletsOf(polish).map((b, i) => <li key={i}>{b}</li>)}</ul>
                    {polishWarn.length > 0 && <div className="warn tiny" style={{ marginTop: 6 }}>Careful: the AI used {polishWarn.join(', ')}, which is not in your profile. Do not say it unless it is true.</div>}
                  </div>
                )}
                <div className="tiny faint" style={{ marginTop: 10 }}>Sources: {card.sources.length ? card.sources.join(' · ') : 'general structure only'}. Say it in your own words.</div>
              </div>
            )}
            <Card>
              <Field label="Or type a question yourself">
                <div className="row"><input type="text" value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && manual.trim()) { handleQuestion(manual.trim()); setManual('') } }} placeholder="Paste or type the question, then press Enter" /><Btn onClick={() => { if (manual.trim()) { handleQuestion(manual.trim()); setManual('') } }}>Get outline</Btn></div>
              </Field>
            </Card>
          </div>
          <div className="col">
            <Card>
              <h3>What I heard</h3>
              <div className="list" style={{ maxHeight: 300, overflow: 'auto' }}>
                {lines.length === 0 && <div className="muted small">Nothing yet. Transcripts stay on screen only and are cleared when you stop.</div>}
                {[...lines].reverse().map((l) => <div key={l.id} className="small" style={{ padding: '6px 8px', borderRadius: 8, background: l.q ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'transparent' }}>{l.q && <Chip tone="accent">question</Chip>} {l.text}</div>)}
              </div>
              <div className="tiny faint" style={{ marginTop: 8 }}>Speech to text: {lat.stt ? `${(lat.stt / 1000).toFixed(1)}s` : '–'} · outline: {lat.card ?? '–'} ms</div>
            </Card>
            {NotesPanel}
          </div>
        </div>
      )}
    </div>
  )
}
