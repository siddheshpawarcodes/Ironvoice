import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Btn, Card, Field, PageHead } from '../components/ui'
import ModelManager from '../components/ModelManager'
import { listMics } from '../lib/audio'
import type { AppInfo } from '@shared/api'

export default function SettingsPage() {
  const { data, saveSettings, say, load } = useStore()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    window.api.appInfo().then(setInfo)
    listMics().then(setMics)
  }, [])
  if (!data) return null
  const s = data.settings

  return (
    <div className="page">
      <PageHead title="Settings" sub="Models, microphone and your data. Everything here stays on this computer." />

      <Card>
        <h2>AI models</h2>
        <ModelManager />
        <div className="grid g2" style={{ marginTop: 6 }}>
          <Field label="Free memory after idle (minutes)" hint="The AI model is unloaded after this long without use, to give RAM back. 0 keeps it loaded.">
            <input type="number" min={0} max={120} value={s.unloadAfterMin} onChange={(e) => saveSettings({ unloadAfterMin: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          <Field label="CPU threads for the language model" hint="0 = automatic. Lower it if the laptop gets hot or video calls stutter.">
            <input type="number" min={0} max={16} value={s.llmThreads} onChange={(e) => saveSettings({ llmThreads: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <Btn size="sm" onClick={() => window.api.aiUnload().then(() => say('AI memory released'))}>Release AI memory now</Btn>
        </div>
      </Card>

      <Card>
        <h2>Voice and audio</h2>
        <div className="grid g2">
          <Field label="Microphone">
            <select value={s.micDeviceId} onChange={(e) => saveSettings({ micDeviceId: e.target.value })}>
              <option value="">Default microphone</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>{m.label || 'Microphone'}</option>
              ))}
            </select>
          </Field>
          <Field label="Live assistant: pause that ends a sentence (ms)" hint="Longer waits for slower speakers. 900-1500 is typical.">
            <input type="number" min={500} max={3000} step={100} value={s.silenceMs} onChange={(e) => saveSettings({ silenceMs: Number(e.target.value) || 1100 })} />
          </Field>
        </div>
        <label className="check" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={s.speakQuestions} onChange={(e) => saveSettings({ speakQuestions: e.target.checked })} />
          <span>Read mock-interview questions aloud (uses the voices built into this computer)</span>
        </label>
        <div style={{ marginTop: 12 }}>
          <Field label="Appearance">
            <select value={s.theme} onChange={(e) => saveSettings({ theme: e.target.value as 'dark' | 'light' })} style={{ maxWidth: 220 }}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card>
        <h2>Your data and privacy</h2>
        <p className="muted">Your resume, answers and scores are stored in one file on this computer. The AI models run locally. The only internet use is downloading models (when you click Download) and opening job-board links in your browser.</p>
        <div className="row wrap">
          <Btn onClick={async () => { const r = await window.api.backupData(); if (r.ok) say('Backup saved') }}>Back up my data</Btn>
          <Btn onClick={async () => { const r = await window.api.restoreData(); if (r.ok) { await load(); say('Backup restored') } else if ((r as any).error) say((r as any).error) }}>Restore from backup</Btn>
          <Btn variant="danger" onClick={async () => { if (confirm('Delete your profile, jobs, sessions and scores from this computer? This cannot be undone.')) { await window.api.deleteAllData(); await load(); say('All data deleted') } }}>Delete all my data</Btn>
        </div>
        {info && (
          <div className="tiny faint" style={{ marginTop: 14 }}>
            Nailed It {info.version} · {info.platform}/{info.arch} · {info.totalGb} GB RAM · data folder: <span className="mono">{info.dataDir}</span> · models: <span className="mono">{info.modelsDir}</span>
          </div>
        )}
      </Card>
    </div>
  )
}
