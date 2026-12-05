export function Field({ label, children, hint }) {
  return <label className="d1-form-field">
    <span className="d1-form-field__label">{label}</span>
    {children}
    {hint ? <span className="d1-form-field__hint">{hint}</span> : null}
  </label>
}
export function TextInput({ className, ...props }) {
  return <input {...props} className={['input', 'd1-form-input', className].filter(Boolean).join(' ')} />
}
export function Select({ className, ...props }) {
  return <select {...props} className={['input', 'd1-form-input', className].filter(Boolean).join(' ')} />
}
export function Button({ children, variant = 'primary', className, type = 'button', ...props }) {
  const appearance = variant === 'subtle' ? 'secondary' : variant
  return <button {...props} type={type} className={['btn', appearance, 'd1-form-button', className].filter(Boolean).join(' ')}>{children}</button>
}
export function ConsentButton({ children, variant = 'secondary', className, type = 'button', ...props }) {
  return <button {...props} type={type} className={['btn', variant, className].filter(Boolean).join(' ')}>{children}</button>
}

export function InlineSpinner({ size = 14, color = '#0ea5e9' }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        border: `2px solid rgba(15,23,42,0.15)`,
        borderTopColor: color,
        animation: 'd1spin 0.9s linear infinite',
      }}
    />
  )
}
// Updated Badge: supports fractional fill & compact chips
export function Badge({ children, variant = 'default', half = false, fillPct = null, compact = false, ...rest }) {
  const readVar = (name, fallback) => {
    if (typeof document === 'undefined') return fallback
    const val = getComputedStyle(document.documentElement).getPropertyValue(name)
    return val && val.trim() ? val.trim() : fallback
  }
  const colors = {
    default: {
      bg: readVar('--badge-default-bg', '#eef2f7'),
      fg: readVar('--badge-default-fg', '#334155'),
      br: readVar('--badge-default-br', '#e5e7eb'),
      track: readVar('--badge-default-track', '#f8fafc'),
      fill: readVar('--badge-default-fill', '#94a3b8'),
    },
    info: {
      bg: readVar('--badge-info-bg', '#dbeafe'),
      fg: readVar('--badge-info-fg', '#1e40af'),
      br: readVar('--badge-info-br', '#bfdbfe'),
      track: readVar('--badge-info-track', '#eff6ff'),
      fill: readVar('--badge-info-fill', '#3b82f6'),
    },
    success: {
      bg: readVar('--badge-success-bg', '#dcfce7'),
      fg: readVar('--badge-success-fg', '#166534'),
      br: readVar('--badge-success-br', '#bbf7d0'),
      track: readVar('--badge-success-track', '#f0fdf4'),
      fill: readVar('--badge-success-fill', '#22c55e'),
    },
    warn: {
      bg: readVar('--badge-warn-bg', '#fef3c7'),
      fg: readVar('--badge-warn-fg', '#92400e'),
      br: readVar('--badge-warn-br', '#fde68a'),
      track: readVar('--badge-warn-track', '#fffbeb'),
      fill: readVar('--badge-warn-fill', '#f59e0b'),
    },
    danger: {
      bg: readVar('--badge-danger-bg', '#fee2e2'),
      fg: readVar('--badge-danger-fg', '#991b1b'),
      br: readVar('--badge-danger-br', '#fca5a5'),
      track: readVar('--badge-danger-track', '#fef2f2'),
      fill: readVar('--badge-danger-fill', '#ef4444'),
    },
    orange: {
      bg: readVar('--badge-orange-bg', '#ffe8cc'),
      fg: readVar('--badge-orange-fg', '#7c3a00'),
      br: readVar('--badge-orange-br', '#ffd0a6'),
      track: readVar('--badge-orange-track', '#fff7ed'),
      fill: readVar('--badge-orange-fill', '#f97316'),
    }, // email chips
  }
  const c = colors[variant] || colors.default
  let fillStop = 100
  if (half) {
    fillStop = 50
  } else if (fillPct !== null && fillPct >= 0 && fillPct <= 1) {
    fillStop = Math.round(fillPct * 100)
  }
  return (
    <span style={{ position: 'relative', width: 'fit-content', display: 'inline-flex', alignItems: 'center', fontSize: compact ? 11 : 11, fontWeight: 700, padding: compact ? '2px 6px' : '3px 8px', borderRadius: 999, border: `1px solid ${c.br}`, color: c.fg, background: c.track, lineHeight: 1, letterSpacing: 0.25, userSelect: 'none', cursor: (rest && rest.onClick) ? 'pointer' : 'default', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)', overflow: 'hidden' }} {...rest}>
      <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fillStop}%`, minWidth: fillStop > 0 ? 3 : 0, background: c.fill, opacity: 0.55 }} />
      <span style={{ position: 'relative', zIndex: 1 }}>{children}</span>
    </span>
  )
}
