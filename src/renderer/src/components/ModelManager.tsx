import { useEffect, useState } from 'react'
import type { ModelInfo } from '@shared/types'
import { recommendLlm } from '@shared/models'
import { useStore } from '../store'
import { Btn, Chip, Meter, Banner } from './ui'

export default function ModelManager({ compact }: { compact?: boolean }) {
  const { data, saveSettings, say } = useStore()
  const [models, setModels] = useState<ModelInfo[]>([])
  const [ram, setRam] = useState({ total: 0, free: 0 })
  const [prog, setProg] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')

  const refresh = () =>
    window.api.aiModels().then((r) => {
      setModels(r.models)
      setRam({ total: r.totalGb, free: r.freeGb })
    })
  useEffect(() => {
    refresh()
    return window.api.onAiProgress((p) => {
      setProg((x) => ({ ...x, [p.id]: p.pct }))
      if (p.pct >= 100) refresh()
    })
  }, [])

  if (!data) return null
  const s = data.settings
  const rec = ram.total ? recommendLlm(ram.total) : s.llmModel

  const download = async (m: ModelInfo) => {
    setErr('')
    setBusy(m.id)
    setProg((x) => ({ ...x, [m.id]: 0 }))
    const r = await window.api.aiDownload(m.id)
    setBusy(null)
    if (!r.ok) setErr(r.error || 'Download failed')
    else say(`${m.label} is ready`)
    refresh()
  }
  const remove = async (m: ModelInfo) => {
    if (!confirm(`Delete ${m.label} from this computer? You can download it again later.`)) return
    await window.api.aiDelete(m.id)
    refresh()
  }

  const group = (kind: 'llm' | 'stt', title: string, sub: string) => (
    <div style={{ marginBottom: 18 }}>
      <h3>{title}</h3>
      <div className="muted small" style={{ marginBottom: 8 }}>{sub}</div>
      <div className="list">
        {models.filter((m) => m.kind === kind).map((m) => {
          const selected = (kind === 'llm' ? s.llmModel : s.sttModel) === m.id
          const tight = m.ramMB / 1024 > ram.total * 0.5
          return (
            <div key={m.id} className="item" style={selected ? { borderColor: 'var(--accent)' } : undefined}>
              <input type="radio" name={'sel-' + kind} checked={selected} disabled={!m.installed} onChange={() => saveSettings(kind === 'llm' ? { llmModel: m.id } : { sttModel: m.id })} aria-label={`Use ${m.label}`} />
              <div className="grow">
                <div className="row wrap" style={{ gap: 8 }}>
                  <b>{m.label}</b>
                  {m.id === rec && kind === 'llm' && <Chip tone="good">Best for this PC</Chip>}
                  {m.recommended && kind === 'stt' && <Chip tone="good">Recommended</Chip>}
                  {m.installed && <Chip tone="accent">Installed</Chip>}
                  {tight && <Chip tone="warn" title="Uses more than half of this PC's memory">Heavy</Chip>}
                </div>
                <div className="muted small">{m.note} · {m.sizeMB >= 1000 ? (m.sizeMB / 1024).toFixed(1) + ' GB' : m.sizeMB + ' MB'} download · ~{(m.ramMB / 1024).toFixed(1)} GB RAM</div>
                {busy === m.id && <div style={{ marginTop: 6 }}><Meter value={prog[m.id] || 0} small /><div className="tiny faint">{prog[m.id] || 0}% (keep the app open)</div></div>}
              </div>
              {m.installed ? (
                <Btn size="sm" variant="ghost" onClick={() => remove(m)}>Delete</Btn>
              ) : (
                <Btn size="sm" variant={m.id === rec || m.recommended ? 'primary' : undefined} disabled={!!busy} onClick={() => download(m)}>
                  {busy === m.id ? 'Downloading…' : 'Download'}
                </Btn>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )

  return (
    <div>
      {!compact && ram.total > 0 && (
        <Banner tone="info">
          <b>This PC has {ram.total} GB of memory ({ram.free} GB free right now).</b> I recommend the <b>{models.find((m) => m.id === rec)?.label}</b> language model. Models run only on this computer. The download happens once; after that no internet is needed.
        </Banner>
      )}
      {err && <div style={{ marginTop: 10 }}><Banner tone="bad">{err}</Banner></div>}
      <div style={{ height: 14 }} />
      {group('llm', 'Language model (writes answer suggestions and feedback)', 'Smaller is faster and lighter. Bigger writes better.')}
      {group('stt', 'Speech recognition (turns your voice into text)', 'Needed for spoken mock interviews and the live assistant.')}
    </div>
  )
}
