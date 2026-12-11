import { useEffect, type ReactNode } from 'react'
import { useStore, type Page } from './store'
import { nextActions } from '@shared/jobs'
import Home from './pages/Home'
import ProfilePage from './pages/Profile'
import ResumePage from './pages/Resume'
import JobsPage from './pages/Jobs'
import NetworkPage from './pages/Network'
import PracticePage from './pages/Practice'
import CoachPage from './pages/Coach'
import LivePage from './pages/Live'
import ProgressPage from './pages/Progress'
import SettingsPage from './pages/Settings'
import Onboarding from './pages/Onboarding'

const P = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)
const ICONS: Record<Page, ReactNode> = {
  home: P('M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'),
  profile: P('M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'),
  resume: P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h6'),
  network: P('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75'),
  jobs: P('M3 8h18v12H3z M8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3 M3 13h18'),
  practice: P('M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v4'),
  coach: P('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'),
  live: P('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'),
  progress: P('M3 3v18h18 M7 15l4-4 3 3 5-6'),
  settings: P('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z')
}

const NAV: Array<{ group: string; items: Array<{ id: Page; label: string }> }> = [
  { group: 'Prepare', items: [{ id: 'home', label: 'Home' }, { id: 'profile', label: 'My profile' }, { id: 'resume', label: 'Resume builder' }] },
  { group: 'Apply', items: [{ id: 'jobs', label: 'Job tracker' }, { id: 'network', label: 'Apply & Network' }] },
  { group: 'Practise', items: [{ id: 'practice', label: 'Mock interview' }, { id: 'coach', label: 'English coach' }, { id: 'progress', label: 'Progress' }] },
  { group: 'Interview day', items: [{ id: 'live', label: 'Live assistant' }] }
]

const TITLES: Record<Page, string> = { home: 'Home', profile: 'My profile', resume: 'Resume builder', jobs: 'Job tracker', network: 'Apply & Network', practice: 'Mock interview', coach: 'English coach', live: 'Live assistant', progress: 'Progress', settings: 'Settings' }

export default function App() {
  const { data, page, go, load, toast, ai } = useStore()
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    document.title = `${TITLES[page]} · Nailed It`
  }, [page])

  if (!data) return <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--muted)' }}>Loading…</div>
  const pending = nextActions(data.jobs).filter((a) => a.urgency === 'high').length
  const Comp = { home: Home, profile: ProfilePage, resume: ResumePage, jobs: JobsPage, network: NetworkPage, practice: PracticePage, coach: CoachPage, live: LivePage, progress: ProgressPage, settings: SettingsPage }[page]

  return (
    <div className="app">
      <aside className="side" aria-label="Main navigation">
        <div className="brand">
          <div className="logo">N!</div>
          Nailed It
        </div>
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="navgroup">{g.group}</div>
            {g.items.map((n) => (
              <button key={n.id} className={'nav' + (page === n.id ? ' on' : '')} onClick={() => go(n.id)} aria-current={page === n.id ? 'page' : undefined}>
                <span className="ic">{ICONS[n.id]}</span>
                {n.label}
                {n.id === 'jobs' && pending > 0 && <span className="badge">{pending}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidefoot">
          <button className={'nav' + (page === 'settings' ? ' on' : '')} onClick={() => go('settings')}>
            <span className="ic">{ICONS.settings}</span>Settings
          </button>
          <div className="row small" title="Everything runs on this computer. Nothing is uploaded.">
            <span style={{ width: 8, height: 8, borderRadius: 9, background: ai.llmLoaded ? 'var(--good)' : 'var(--faint)' }} />
            {ai.busy ? 'AI working…' : ai.llmLoaded ? 'AI model ready' : 'AI idle (loads when needed)'}
          </div>
          <div className="tiny faint">100% local. Your data never leaves this device.</div>
        </div>
      </aside>
      <main className="main">
        <Comp />
      </main>
      {!data.settings.onboarded && <Onboarding />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
