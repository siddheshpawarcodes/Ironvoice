import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { DOMAINS, ALL_QUESTIONS, domainLabel } from '@shared/bank'
import type { AnswerRecord, BankQuestion, DomainId, Level, PracticeSession, QuestionType } from '@shared/types'
import { pickQuestions, adaptLevel } from '@shared/engine'
import { evaluateAnswer, gradeLabel } from '@shared/scoring'
import { evaluationPrompt, followUpPrompt, questionGenPrompt } from '@shared/prompts'
import { id as makeId, wordCount } from '@shared/text'
import { Banner, Btn, Card, Chip, Field, PageHead, Ring, ScoreBars, Spinner } from '../components/ui'
import { generate, friendlyAiError } from '../lib/ai'
import { startRecording, type Recorder } from '../lib/audio'
import { speak, stopSpeaking } from '../lib/speak'

type Phase = 'setup' | 'running' | 'summary'
const TYPES: Array<[QuestionType | 'mixed', string]> = [['mixed', 'Mixed (like a real interview)'], ['technical', 'Technical / knowledge'], ['behavioral', 'Behavioural (STAR stories)'], ['hr', 'HR / personal'], ['scenario', 'Scenario ("what would you do")']]

export default function PracticePage() {
  const { data, params, saveSession, go, say } = useStore()
  const p = data?.profile
  const [phase, setPhase] = useState<Phase>('setup')
  const [domain, setDomain] = useState<DomainId>(p?.domain || 'general')
  const [custom, setCustom] = useState(p?.customDomain || '')
  const [type, setType] = useState<QuestionType | 'mixed'>('mixed')
  const [level, setLevel] = useState<Level>(p?.level || 'entry')
  const [count, setCount] = useState(5)
  const [jobId, setJobId] = useState<string>(params.jobId || '')
  const [mode, setMode] = useState<'voice' | 'type'>('voice')
  const [aiQs, setAiQs] = useState(false)
  const [queue, setQueue] = useState<BankQuestion[]>([])
  const [idx, setIdx] = useState(0)
  const [answers, setAnswers] = useState<AnswerRecord[]>([])
  const [curLevel, setCurLevel] = useState<Level>('entry')
  const [startedAt, setStartedAt] = useState(0)
  const [sessionId, setSessionId] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [models, setModels] = useState<{ stt: boolean; llm: boolean }>({ stt: false, llm: false })

  useEffect(() => {
    window.api.aiModels().then((r) => {
      const s = data!.settings
      setModels({ stt: !!r.models.find((m) => m.id === s.sttModel)?.installed, llm: !!r.models.find((m) => m.id === s.llmModel)?.installed })
    })
  }, [data?.settings.sttModel, data?.settings.llmModel])
  useEffect(() => {
    if (params.retryIds) start(params.retryIds as string[])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => stopSpeaking(), [])

  if (!data || !p) return null
  const job = data.jobs.find((j) => j.id === jobId)
  const effectiveMode = mode === 'voice' && models.stt ? 'voice' : 'type'

  async function start(retryIds?: string[]) {
    setLoading(true)
    setNotice('')
    let qs: BankQuestion[]
    if (retryIds) qs = retryIds.map((qid) => ALL_QUESTIONS.find((q) => q.id === qid)).filter(Boolean) as BankQuestion[]
    else {
      qs = pickQuestions({ domain: domain === 'custom' ? 'general' : domain, type, level, count, srs: data!.srs, jdText: job?.jdText })
      if ((domain === 'custom' || aiQs) && models.llm) {
        const pr = questionGenPrompt({ field: domain === 'custom' ? custom || 'any field' : domainLabel(domain), type, level, count: Math.min(4, Math.ceil(count / 2)), jd: job?.jdText, profile: p })
        const r = await generate({ ...pr, maxTokens: 260, temperature: 0.7 })
        if (r.ok) {
          const extra: BankQuestion[] = r.text
            .split('\n')
            .map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim())
            .filter((l) => l.length > 15 && l.endsWith('?'))
            .slice(0, 4)
            .map((q) => ({ id: 'ai-' + makeId(), domain, type: type === 'mixed' ? 'technical' : type, level, q, keyPoints: [], tip: 'Answer directly, give an example, and finish with a one-line summary.', sample: '', followUps: [] }) as BankQuestion)
          qs = [...extra, ...qs].slice(0, count)
          if (extra.length) setNotice(`${extra.length} question(s) were written by the AI for your field. They are scored on structure and clarity.`)
        } else setNotice(friendlyAiError(r) + ' Using the built-in questions instead.')
      } else if (domain === 'custom') setNotice('Custom fields need the language model to write questions. Using general questions for now.')
    }
    setLoading(false)
    if (!qs.length) return say('No questions found for that choice.')
    setQueue(qs)
    setIdx(0)
    setAnswers([])
    setCurLevel(level)
    setStartedAt(Date.now())
    setSessionId(makeId('sess'))
    setPhase('running')
  }

  const finish = async (final: AnswerRecord[]) => {
    stopSpeaking()
    if (final.length) {
      const overall = Math.round(final.reduce((s, a) => s + a.scores.overall, 0) / final.length)
      const sess: PracticeSession = { id: sessionId, startedAt, kind: 'mock', domain, type, level, jobId: jobId || undefined, answers: final, overall }
      await saveSession(sess)
    }
    setPhase('summary')
  }

  const onScored = (rec: AnswerRecord) => {
    const next = [...answers.filter((a) => a.questionId !== rec.questionId), rec]
    setAnswers(next)
    // adapt difficulty for the remaining unseen questions
    const lvl = adaptLevel(curLevel, next.map((a) => a.scores.overall))
    if (lvl !== curLevel && idx + 1 < queue.length) {
      const remaining = queue.length - idx - 1
      const fresh = pickQuestions({ domain: domain === 'custom' ? 'general' : domain, type, level: lvl, count: remaining, srs: data.srs, jdText: job?.jdText, exclude: queue.map((q) => q.id) })
      if (fresh.length) setQueue([...queue.slice(0, idx + 1), ...fresh])
      setCurLevel(lvl)
      say(lvl > curLevel ? 'Nice. Raising the difficulty a little.' : 'Easing the difficulty to build confidence.')
    }
  }

  if (phase === 'setup') {
    return (
      <div className="page" style={{ maxWidth: 900 }}>
        <PageHead title="Mock interview" sub="A realistic practice interview. Answer out loud like the real thing. You get scored on knowledge, structure, clarity and delivery, with specific tips after every answer." />
        {notice && <Banner tone="info">{notice}</Banner>}
        <Card>
          <div className="grid g2">
            <Field label="Field">
              <select value={domain} onChange={(e) => setDomain(e.target.value as DomainId)}>
                {Array.from(new Set(DOMAINS.map((d) => d.group))).map((g) => (
                  <optgroup key={g} label={g}>{DOMAINS.filter((d) => d.group === g).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</optgroup>
                ))}
              </select>
            </Field>
            <Field label="Interview type">
              <select value={type} onChange={(e) => setType(e.target.value as any)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </Field>
            {domain === 'custom' && <Field label="Which field?"><input type="text" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Aviation maintenance" /></Field>}
            <Field label="Difficulty">
              <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>
                <option value="student">Student / fresher</option><option value="entry">Entry (0-2 yrs)</option><option value="mid">Mid (3-7 yrs)</option><option value="senior">Senior (8+ yrs)</option>
              </select>
            </Field>
            <Field label="Number of questions">
              <select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 5, 8, 10, 15].map((n) => <option key={n} value={n}>{n} questions (about {n * 2} min)</option>)}</select>
            </Field>
            <Field label="Prepare for a specific job (optional)" hint="Questions are chosen to match the job description.">
              <select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">No specific job</option>
                {data.jobs.filter((j) => j.jdText.trim()).map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company}</option>)}
              </select>
            </Field>
            <Field label="How will you answer?">
              <select value={mode} onChange={(e) => setMode(e.target.value as any)}>
                <option value="voice">Speak out loud (recommended)</option><option value="type">Type</option>
              </select>
            </Field>
          </div>
          {mode === 'voice' && !models.stt && <div style={{ marginTop: 12 }}><Banner tone="warn" action={<Btn size="sm" onClick={() => go('settings')}>Download</Btn>}>Spoken answers need the speech model (about 90 MB, one time). Until then you can type your answers.</Banner></div>}
          {domain !== 'custom' && (
            <label className="check" style={{ marginTop: 14 }}>
              <input type="checkbox" checked={aiQs} disabled={!models.llm} onChange={(e) => setAiQs(e.target.checked)} />
              <span>Also add a few AI-written questions based on my job and profile {!models.llm && <span className="faint">(needs the language model)</span>}</span>
            </label>
          )}
          <div className="row" style={{ marginTop: 18 }}>
            <Btn variant="primary" size="lg" onClick={() => start()} disabled={loading}>{loading ? 'Preparing…' : 'Start interview'}</Btn>
            <span className="muted small">Tip: sit up, use your headset, and answer as if it were real.</span>
          </div>
        </Card>
      </div>
    )
  }

  if (phase === 'running') {
    const q = queue[idx]
    const existing = answers.find((a) => a.questionId === q.id)
    return (
      <RunningQuestion
        key={q.id + (existing ? ':done' : '')}
        q={q}
        index={idx}
        total={queue.length}
        mode={effectiveMode}
        existing={existing}
        micId={data.settings.micDeviceId}
        speakOn={data.settings.speakQuestions}
        llmReady={models.llm}
        onScored={onScored}
        onInsertFollowUp={(fq) => setQueue([...queue.slice(0, idx + 1), fq, ...queue.slice(idx + 1)])}
        onNext={() => (idx + 1 >= queue.length ? finish(answers) : setIdx(idx + 1))}
        onEnd={() => finish(answers)}
        isLast={idx + 1 >= queue.length}
      />
    )
  }

  // summary
  const overall = answers.length ? Math.round(answers.reduce((s, a) => s + a.scores.overall, 0) / answers.length) : 0
  const avg = (k: 'knowledge' | 'structure' | 'clarity' | 'delivery') => (answers.length ? answers.reduce((s, a) => s + a.scores[k], 0) / answers.length : 0)
  const weak = answers.filter((a) => a.scores.overall < 60 && !a.questionId.startsWith('ai-'))
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <PageHead title="Session complete" sub={`${answers.length} answer${answers.length === 1 ? '' : 's'} · ${domainLabel(domain)}`} />
      {!answers.length ? (
        <Card><p>You ended before answering any question, so nothing was saved.</p><Btn variant="primary" onClick={() => setPhase('setup')}>Back</Btn></Card>
      ) : (
        <>
          <Card>
            <div className="row" style={{ gap: 28, alignItems: 'center' }}>
              <Ring value={overall} size={130} stroke={11} label={gradeLabel(overall)} />
              <div className="grow"><ScoreBars scores={[['Knowledge', avg('knowledge')], ['Structure', avg('structure')], ['Clarity', avg('clarity')], ['Delivery', avg('delivery')]]} /></div>
            </div>
          </Card>
          <Card>
            <h2>Question by question</h2>
            <div className="list">
              {answers.map((a) => (
                <div key={a.questionId} className="item">
                  <Ring value={a.scores.overall} size={46} stroke={5} />
                  <div className="grow"><div>{a.question}</div><div className="small muted">{a.missed.length ? 'Missed: ' + a.missed.slice(0, 3).join('; ') : 'Covered the key points'}</div></div>
                  <Chip>{a.type}</Chip>
                </div>
              ))}
            </div>
          </Card>
          <div className="row wrap" style={{ marginTop: 14 }}>
            <Btn variant="primary" onClick={() => setPhase('setup')}>New session</Btn>
            {weak.length > 0 && <Btn onClick={() => start(weak.map((w) => w.questionId))}>Retry the {weak.length} weak question{weak.length > 1 ? 's' : ''}</Btn>}
            <Btn onClick={() => go('progress')}>See my progress</Btn>
          </div>
        </>
      )}
    </div>
  )
}

interface RQProps {
  q: BankQuestion
  index: number
  total: number
  mode: 'voice' | 'type'
  existing?: AnswerRecord
  micId: string
  speakOn: boolean
  llmReady: boolean
  isLast: boolean
  onScored: (r: AnswerRecord) => void
  onInsertFollowUp: (q: BankQuestion) => void
  onNext: () => void
  onEnd: () => void
}

function RunningQuestion({ q, index, total, mode, existing, micId, speakOn, llmReady, isLast, onScored, onInsertFollowUp, onNext, onEnd }: RQProps) {
  const [state, setState] = useState<'idle' | 'recording' | 'transcribing' | 'editing' | 'scored'>(existing ? 'scored' : 'idle')
  const [text, setText] = useState(existing?.transcript || '')
  const [secs, setSecs] = useState(0)
  const [level, setLevel] = useState(0)
  const [err, setErr] = useState('')
  const [hint, setHint] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const [rec, setRec] = useState<AnswerRecord | null>(existing || null)
  const [aiFb, setAiFb] = useState(existing?.aiFeedback || '')
  const [aiBusy, setAiBusy] = useState(false)
  const [fuBusy, setFuBusy] = useState(false)
  const recorder = useRef<Recorder | null>(null)
  const dur = useRef(0)
  const spoken = useRef(mode === 'voice')
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (speakOn && !existing) speak(q.q)
    return () => {
      stopSpeaking()
      recorder.current?.cancel()
      if (timer.current) clearInterval(timer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const begin = async () => {
    setErr('')
    stopSpeaking()
    try {
      recorder.current = await startRecording({ deviceId: micId || undefined, onLevel: setLevel })
      setSecs(0)
      setState('recording')
      timer.current = setInterval(() => setSecs((s) => s + 1), 1000)
    } catch (e: any) {
      setErr('Could not use the microphone: ' + (e?.message || 'permission denied') + '. Check Windows Settings > Privacy > Microphone, or switch to typing.')
    }
  }
  const stopRec = async () => {
    if (timer.current) clearInterval(timer.current)
    setState('transcribing')
    const r = await recorder.current!.stop()
    recorder.current = null
    dur.current = r.durationSec
    if (r.durationSec < 1) {
      setErr('That was too short. Try again.')
      return setState('idle')
    }
    const t = await window.api.aiTranscribe(r.samples)
    if (!t.ok) {
      setErr(t.code === 'NOT_INSTALLED' ? 'The speech model is not installed. Download it in Settings.' : t.error || 'Could not transcribe.')
      return setState('idle')
    }
    setText(t.text || '')
    if (!t.text) setErr('I could not hear any words. Check your microphone and try again.')
    setState(t.text ? 'editing' : 'idle')
  }
  const score = () => {
    const r = evaluateAnswer({ question: q, answer: text, durationSec: dur.current, spoken: spoken.current && dur.current > 0 })
    const record: AnswerRecord = { questionId: q.id, question: q.q, type: q.type, domain: q.domain, transcript: text, durationSec: Math.round(dur.current), scores: r.scores, covered: r.covered, missed: r.missed, fillerCount: r.fillerCount, wpm: r.wpm, feedback: r.feedback }
    setRec(record)
    setState('scored')
    onScored(record)
  }
  const aiFeedback = async () => {
    if (!rec) return
    setAiBusy(true)
    setAiFb('')
    const pr = evaluationPrompt(q.q, rec.transcript, rec.missed)
    const r = await generate({ ...pr, maxTokens: 150, temperature: 0.3 }, setAiFb)
    setAiBusy(false)
    if (!r.ok) setAiFb(friendlyAiError(r))
    else {
      const upd = { ...rec, aiFeedback: r.text }
      setRec(upd)
      onScored(upd)
    }
  }
  const followUp = async () => {
    if (!rec) return
    setFuBusy(true)
    const pr = followUpPrompt(q.q, rec.transcript)
    const r = await generate({ ...pr, maxTokens: 60, temperature: 0.6 })
    setFuBusy(false)
    const fq = r.ok ? r.text.split('\n')[0].replace(/^["'\d.\s-]+|["'\s]+$/g, '') : q.followUps[0]
    if (!fq) return setErr(friendlyAiError(r))
    onInsertFollowUp({ id: 'ai-fu-' + makeId(), domain: q.domain, type: q.type, level: q.level, q: fq, keyPoints: [], tip: 'Keep it short: answer, reason, example.', sample: '', followUps: [] })
    onNext()
  }

  const fillers = (t: string) => t.split(/(\b(?:um+|uh+|erm|you know|i mean|basically|literally|actually|sort of|kind of)\b)/gi).map((part, i) => (i % 2 ? <mark key={i} style={{ background: 'color-mix(in srgb, var(--warn) 35%, transparent)', color: 'inherit', borderRadius: 4 }}>{part}</mark> : part))
  const mm = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div className="muted small">Question {index + 1} of {total} · {q.type}</div>
        <Btn size="sm" variant="ghost" onClick={onEnd}>End session</Btn>
      </div>
      <div className="meter" style={{ marginBottom: 18 }}><i style={{ width: `${((index + (state === 'scored' ? 1 : 0)) / total) * 100}%` }} /></div>

      <Card>
        <div className="row between" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div className="qcard">{q.q}</div>
          <Btn size="sm" onClick={() => speak(q.q)} aria-label="Read the question aloud">🔊 Replay</Btn>
        </div>
        {state !== 'scored' && q.tip && (
          <div style={{ marginTop: 12 }}>
            {hint ? <div className="banner info small">💡 {q.tip}</div> : <Btn size="sm" variant="ghost" onClick={() => setHint(true)}>Need a hint?</Btn>}
          </div>
        )}
      </Card>
      {err && <div style={{ marginTop: 12 }}><Banner tone="bad">{err}</Banner></div>}

      {state === 'idle' && (
        <Card>
          {mode === 'voice' ? (
            <div className="col" style={{ alignItems: 'center', padding: 8 }}>
              <Btn variant="primary" size="lg" onClick={begin}>🎙️ Start answering</Btn>
              <div className="muted small">Take a breath first. A 45-90 second answer is ideal.</div>
              <Btn size="sm" variant="ghost" onClick={() => { spoken.current = false; setState('editing') }}>I prefer to type this one</Btn>
            </div>
          ) : (
            <div className="col">
              <textarea rows={7} autoFocus value={text} onChange={(e) => { spoken.current = false; setText(e.target.value) }} placeholder="Type your answer as you would say it out loud…" aria-label="Your answer" />
              <div className="row between"><span className="muted small">{wordCount(text)} words</span><div className="row"><Btn variant="ghost" onClick={onNext}>Skip</Btn><Btn variant="primary" disabled={wordCount(text) < 3} onClick={() => { dur.current = 0; score() }}>Score my answer</Btn></div></div>
            </div>
          )}
        </Card>
      )}

      {state === 'recording' && (
        <Card>
          <div className="col" style={{ alignItems: 'center' }}>
            <div className="row"><span className="rec-dot" /> <b>Recording {mm(secs)}</b></div>
            <div className="level" aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ height: `${Math.max(3, level * 36 * (0.4 + 0.6 * Math.abs(Math.sin(i + secs))))}px` }} />)}</div>
            <Btn variant="rec" size="lg" onClick={stopRec}>■ Stop and review</Btn>
          </div>
        </Card>
      )}

      {state === 'transcribing' && <Card><div className="row" style={{ justifyContent: 'center', padding: 14 }}><Spinner /> Turning your voice into text… (the first time takes a little longer while the model loads)</div></Card>}

      {state === 'editing' && (
        <Card>
          <h3>{spoken.current && dur.current ? 'What I heard' : 'Your answer'}</h3>
          <div className="muted small" style={{ marginBottom: 6 }}>{spoken.current && dur.current ? 'Fix any words I misheard before scoring.' : ''}</div>
          <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} aria-label="Your answer" />
          <div className="row between" style={{ marginTop: 10 }}>
            <span className="muted small">{wordCount(text)} words{dur.current ? ` · ${Math.round(dur.current)} s` : ''}</span>
            <div className="row"><Btn variant="ghost" onClick={() => { setText(''); setState('idle') }}>Re-record</Btn><Btn variant="primary" disabled={wordCount(text) < 3} onClick={score}>Score my answer</Btn></div>
          </div>
        </Card>
      )}

      {state === 'scored' && rec && (
        <>
          <Card>
            <div className="row" style={{ gap: 26 }}>
              <Ring value={rec.scores.overall} size={118} stroke={10} label={gradeLabel(rec.scores.overall)} />
              <div className="grow"><ScoreBars scores={[['Knowledge', rec.scores.knowledge], ['Structure', rec.scores.structure], ['Clarity', rec.scores.clarity], ['Delivery', rec.scores.delivery]]} /></div>
            </div>
            {(rec.covered.length > 0 || rec.missed.length > 0) && (
              <div style={{ marginTop: 14 }}>
                <div className="row wrap" style={{ gap: 6 }}>{rec.covered.map((c) => <Chip key={c} tone="good">✓ {c}</Chip>)}{rec.missed.map((c) => <Chip key={c} tone="bad">✗ {c}</Chip>)}</div>
                {rec.missed.length > 0 && <div className="tiny faint" style={{ marginTop: 6 }}>Red = an idea a strong answer usually includes. Your wording may differ: judge for yourself.</div>}
              </div>
            )}
          </Card>
          <Card>
            <h3>How to improve</h3>
            <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{rec.feedback.map((f, i) => <li key={i} style={{ margin: '4px 0' }}>{f}</li>)}</ul>
            <div className="sep" />
            <h3>Your answer {rec.wpm > 0 && <span className="muted small" style={{ fontWeight: 400 }}>· {rec.wpm} words/min · {rec.fillerCount} filler word{rec.fillerCount === 1 ? '' : 's'}</span>}</h3>
            <div className="bubble" style={{ whiteSpace: 'pre-wrap' }}>{fillers(rec.transcript)}</div>
          </Card>
          <Card>
            <div className="row wrap">
              <Btn onClick={aiFeedback} disabled={aiBusy || !llmReady}>{aiBusy ? 'AI is writing…' : '✨ AI coach feedback'}</Btn>
              {q.sample && <Btn onClick={() => setShowModel(!showModel)}>{showModel ? 'Hide' : 'Show'} a model answer</Btn>}
              <Btn onClick={followUp} disabled={fuBusy || !llmReady}>{fuBusy ? 'Thinking…' : 'Ask me a follow-up'}</Btn>
              <Btn variant="ghost" onClick={() => { setState('idle'); setRec(null); setText(''); setErr('') }}>Try this question again</Btn>
            </div>
            {!llmReady && <div className="tiny faint" style={{ marginTop: 8 }}>AI feedback and follow-ups need the language model (Settings).</div>}
            {(aiFb || aiBusy) && <div className="bubble" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{aiFb || <Spinner />}</div>}
            {showModel && <div className="bubble" style={{ marginTop: 12 }}><b>One good way to answer:</b><div style={{ marginTop: 6 }}>{q.sample}</div><div className="tiny faint" style={{ marginTop: 6 }}>Use it for ideas, not word for word. Your own real examples will be stronger.</div></div>}
            {q.followUps.length > 0 && <div className="small muted" style={{ marginTop: 12 }}>Be ready for follow-ups like: {q.followUps.join(' · ')}</div>}
          </Card>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><Btn variant="primary" size="lg" onClick={onNext}>{isLast ? 'Finish session' : 'Next question →'}</Btn></div>
        </>
      )}
    </div>
  )
}
