import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { invalidateSystemSettingsCache } from '../lib/systemSettingsClient.js'

const DEFAULT_TYPES = [
  'Public Record Request',
  'General Litigation',
  'Internal Investigation',
  'Subpoena Request',
]

export default function SystemMatterTypesPanel({ apiBase = '/api', isSysAdmin, titleStyle }) {
  const confirm = useConfirm()
  const [ready, setReady] = useState(false)
  const savedTypes = useRef(DEFAULT_TYPES)
  const pending = useRef(false)
  const [matterTypes, setMatterTypes] = useState(DEFAULT_TYPES)
  const [newType, setNewType] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const load = useCallback(async () => {
    if (!isSysAdmin) return
    try {
      const response = await fetch(`${apiBase}/system/matter-types`, { credentials: 'include' })
      if (!response.ok) throw new Error(`Request failed (${response.status})`)
      const payload = await response.json()
      savedTypes.current = Array.isArray(payload?.matter_types) ? payload.matter_types : DEFAULT_TYPES
      setMatterTypes(savedTypes.current)
      setReady(true)
    } catch (error) {
      setStatus(error?.message || 'Unable to load matter types.')
    }
  }, [apiBase, isSysAdmin])

  useEffect(() => { load() }, [load])

  const save = async (next) => {
    if (!ready || pending.current) return false
    const values = next.map(value => value.trim())
    const normalized = values.map(value => value.toLowerCase())
    if (!values.length || values.some(value => !value || value.length > 255) || normalized.includes('other') || new Set(normalized).size !== normalized.length) {
      setStatus('Enter at least one unique matter type. "Other" is added automatically.')
      setMatterTypes(savedTypes.current)
      return false
    }
    if (JSON.stringify(values) === JSON.stringify(savedTypes.current)) {
      setMatterTypes(savedTypes.current)
      return true
    }
    pending.current = true
    setBusy(true)
    setStatus('')
    try {
      const response = await fetch(`${apiBase}/system/matter-types`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matter_types: values }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.detail || `Request failed (${response.status})`)
      savedTypes.current = payload.matter_types
      setMatterTypes(savedTypes.current)
      invalidateSystemSettingsCache(apiBase)
      setStatus('Matter types saved.')
      return true
    } catch (error) {
      setMatterTypes(savedTypes.current)
      setStatus(error?.message || 'Unable to save matter types.')
      return false
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  const addType = async () => {
    const value = newType.trim()
    if (value && await save([...matterTypes, value])) setNewType('')
  }

  const removeType = async index => {
    if (pending.current || matterTypes.length <= 1) return
    pending.current = true
    setBusy(true)
    const accepted = await confirm({ title: 'Remove matter type?', description: 'Remove "' + matterTypes[index] + '" from future matter choices? Existing matters keep their saved type.', destructive: true, confirmLabel: 'Remove' })
    pending.current = false
    setBusy(false)
    if (accepted) await save(matterTypes.filter((_, itemIndex) => itemIndex !== index))
  }

  if (!isSysAdmin) return null
  return (
    <section className="card system-matter-types-panel">
      <div className="system-panel-heading">
        <div>
          <h3 style={titleStyle}>Matter Types</h3>
          <p className="muted">Manage the organization-approved choices shown when a Matter is created.</p>
        </div>
        <span className="muted" role="status">{busy ? 'Saving...' : 'Changes save automatically'}</span>
      </div>

      <div className="system-matter-type-list">
        {matterTypes.map((matterType, index) => (
          <div className="system-matter-type-row" key={index}>
            <input
              className="input"
              aria-label={`Matter type ${index + 1}`}
              value={matterType}
              disabled={!ready || busy}
              maxLength={255}
              onBlur={() => save(matterTypes)}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
              onChange={event => setMatterTypes(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
            />
            <button type="button" className="icon-button danger" title="Remove matter type" aria-label={`Remove ${matterType}`} disabled={!ready || busy || matterTypes.length <= 1} onClick={() => removeType(index)}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className="system-matter-type-add">
        <input className="input" value={newType} maxLength={255} disabled={!ready || busy} onChange={event => setNewType(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addType() } }} placeholder="Add a matter type" />
        <button type="button" className="btn secondary" onClick={addType} disabled={!ready || busy || !newType.trim()}><Plus size={16} aria-hidden="true" /> Add</button>
      </div>
      {status ? <div className={status.endsWith('saved.') ? 'alert success' : 'alert'}>{status}</div> : null}
    </section>
  )
}
