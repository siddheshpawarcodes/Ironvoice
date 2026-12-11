import { useEffect, type ReactNode, type ButtonHTMLAttributes, type CSSProperties } from 'react'

export function Btn({ variant, size, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'good' | 'rec'; size?: 'sm' | 'lg' }) {
  return <button {...p} className={['btn', variant, size, p.className].filter(Boolean).join(' ')} />
}

export function Card({ children, flat, style, className }: { children: ReactNode; flat?: boolean; style?: CSSProperties; className?: string }) {
  return (
    <div className={['card', flat ? 'flat' : '', className].filter(Boolean).join(' ')} style={style}>
      {children}
    </div>
  )
}

export function Chip({ children, tone, onRemove, title }: { children: ReactNode; tone?: 'good' | 'bad' | 'warn' | 'accent'; onRemove?: () => void; title?: string }) {
  return (
    <span className={['chip', tone].filter(Boolean).join(' ')} title={title}>
      {children}
      {onRemove && (
        <button onClick={onRemove} aria-label="Remove">
          ×
        </button>
      )}
    </span>
  )
}

export function Meter({ value, small }: { value: number; small?: boolean }) {
  return (
    <div className={'meter' + (small ? ' sm' : '')} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="tiny faint" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  )
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="pagehead">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right && <div className="row">{right}</div>}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: string }>; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={'tab' + (value === t.id ? ' on' : '')} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ children, onClose, wide }: { children: ReactNode; onClose?: () => void; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="modalback" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" style={wide ? { width: 'min(980px,100%)' } : undefined}>
        {children}
      </div>
    </div>
  )
}

export function Banner({ tone, children, action }: { tone?: 'warn' | 'info' | 'bad'; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={'banner ' + (tone || '')}>
      <div className="grow">{children}</div>
      {action}
    </div>
  )
}

export function Spinner() {
  return <span className="spinner" aria-label="Working" />
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      <h3>{title}</h3>
      <div>{children}</div>
    </div>
  )
}

export function Ring({ value, size = 96, stroke = 9, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value))
  const color = v >= 70 ? 'var(--good)' : v >= 45 ? 'var(--warn)' : 'var(--bad)'
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel2)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} style={{ transition: 'stroke-dashoffset .6s' }} />
      </svg>
      <div className="num" style={{ fontSize: size / 3.6 }}>
        {Math.round(v)}
        {label && <small>{label}</small>}
      </div>
    </div>
  )
}

export function ScoreBars({ scores }: { scores: Array<[string, number]> }) {
  return (
    <div className="col" style={{ gap: 9 }}>
      {scores.map(([k, v]) => (
        <div key={k}>
          <div className="row between small">
            <span className="muted">{k}</span>
            <b>{Math.round(v)}</b>
          </div>
          <Meter value={v} small />
        </div>
      ))}
    </div>
  )
}

export function LineChart({ points, height = 150 }: { points: Array<{ label: string; value: number }>; height?: number }) {
  const w = 640
  const pad = 28
  if (points.length < 2) return <div className="muted small">Complete two or more sessions to see your trend.</div>
  const xs = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2)
  const ys = (v: number) => height - pad + 6 - (v / 100) * (height - pad * 1.6)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(p.value).toFixed(1)}`).join(' ')
  return (
    <svg className="svgchart" viewBox={`0 0 ${w} ${height}`} width="100%" role="img" aria-label="Score trend">
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={pad} x2={w - pad} y1={ys(g)} y2={ys(g)} stroke="var(--line)" strokeDasharray="3 4" />
          <text x={4} y={ys(g) + 4}>{g}</text>
        </g>
      ))}
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
      {points.map((p, i) => (
        <circle key={i} cx={xs(i)} cy={ys(p.value)} r={4} fill="var(--accent)">
          <title>{`${p.label}: ${p.value}`}</title>
        </circle>
      ))}
    </svg>
  )
}

export function copy(text: string) {
  navigator.clipboard?.writeText(text).catch(() => {})
}

export function fmtDate(t: number | undefined): string {
  if (!t) return ''
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
