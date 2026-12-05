import { useState } from 'react'
import Modal from '../components/Modal.jsx'
import CompactStatusButton from '../components/CompactStatusButton.jsx'
import { NTP_STATUS_OPTIONS } from './custodianStatusCatalog.js'

export default function HoldBulkStatusModal({ hold, members, sources, sourceStatusOptions, busy, onClose, onApply }) {
  const [sourceKey, setSourceKey] = useState(sources[0]?.source_key || '')
  const [status, setStatus] = useState(sources.length ? 'active' : 'not sent')
  const [reason, setReason] = useState('')
  const [failures, setFailures] = useState([])
  const [updatedCount, setUpdatedCount] = useState(0)
  const options = sourceKey ? sourceStatusOptions : NTP_STATUS_OPTIONS
  const sourceLabel = sources.find(source => source.source_key === sourceKey)?.source_label || 'NTP'
  const statusLabel = options.find(option => option.value === status)?.label || status
  const silent = !sourceKey && status === 'silent'

  const submit = async event => {
    event.preventDefault()
    if (busy || !members.length || (silent && !reason.trim())) return
    const result = await onApply({ sourceKey: sourceKey || null, status, reason: silent ? reason.trim() : null })
    if (!result) return
    if (!result.failed.length) { onClose(); return }
    setUpdatedCount(result.updated.length)
    setFailures(result.failed.map(failure => ({ ...failure,
      name: members.find(member => member.custodian_id === failure.custodianId)?.name || `Custodian ${failure.custodianId}`,
    })))
  }

  return <Modal title="Update selected custodians" onClose={() => { if (!busy) onClose() }} width={500}
    footer={<div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
      <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" form="hold-bulk-status-form" className="btn" disabled={busy || !members.length || (silent && !reason.trim())}>
        {busy ? 'Updating...' : `Apply to ${members.length} custodian${members.length === 1 ? '' : 's'}`}
      </button>
    </div>}>
    <form id="hold-bulk-status-form" className="named-hold-form" onSubmit={submit}>
      <p style={{ margin: 0 }}>Update <strong>{members.length} selected custodian{members.length === 1 ? '' : 's'}</strong> in <strong>{hold.name}</strong>.</p>
      <label>Source
        <select className="input" value={sourceKey} disabled={busy} onChange={event => {
          setSourceKey(event.target.value)
          setStatus(event.target.value ? 'active' : 'not sent')
          setFailures([])
        }}>
          <option value="">NTP</option>
          {sources.map(source => <option key={source.source_key} value={source.source_key}>{source.source_label}</option>)}
        </select>
      </label>
      <div><div style={{ marginBottom: 6, fontWeight: 600 }}>New status</div>
        <CompactStatusButton value={status} options={options} label="Bulk update status" disabled={busy}
          onChange={value => { setStatus(value); setFailures([]) }} />
      </div>
      {silent && <label>Reason for Silent NTP
        <textarea className="input" value={reason} required maxLength={4000} disabled={busy} rows={3} onChange={event => setReason(event.target.value)} />
      </label>}
      <p className="muted" style={{ margin: 0 }}>
        {sourceLabel} will be set to <strong>{statusLabel}</strong> for these custodians in this hold.
        {!sourceKey && ' This updates tracking status; it does not send NTPs.'}
        {sourceKey && status === 'pending' && ' This starts preservation when automation is configured.'}
        {sourceKey && status === 'released' && ' This releases preservation when automation is configured.'}
      </p>
      {!!failures.length && <div role="alert" className="alert error">
        <p>{updatedCount} updated; {failures.length} failed. Failed custodians remain selected for retry.</p>
        <ul>{failures.map(failure => <li key={failure.custodianId}>{failure.name}: {failure.error}</li>)}</ul>
      </div>}
    </form>
  </Modal>
}
