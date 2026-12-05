import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, RefreshCw, Trash2, UsersRound } from 'lucide-react'
import Modal from '../components/Modal.jsx'
import TemplateSelect from '../components/TemplateSelect.jsx'
import CompactStatusButton from '../components/CompactStatusButton.jsx'
import CaseDetailHoldSelector from './CaseDetailHoldSelector.jsx'
import CaseDetailStatusReasonModal from './CaseDetailStatusReasonModal.jsx'
import HoldBulkStatusModal from './HoldBulkStatusModal.jsx'
import { useCaseDetailNamedHolds } from './useCaseDetailNamedHolds.js'
import {
  NTP_STATUS_OPTIONS,
  normalizeNtpStatus,
} from './custodianStatusCatalog.js'

const emptyForm = () => ({
  name: '',
  description: '',
  status: 'active',
  ntp_template_name: '',
  preservation_template_name: '',
})

const SOURCE_STATUS_OPTIONS = [
  { value: 'not_started', label: 'Not started' },
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'failed', label: 'Failed' },
  { value: 'released', label: 'Released' },
]

function StatusBadge({ status, children }) {
  const normalized = String(status || 'not_started').toLowerCase()
  return <span className={'hold-status-badge is-' + normalized.replaceAll('_', '-')}>{children || normalized.replaceAll('_', ' ')}</span>
}

function aggregateWorkflowState(counts = {}, completeStatuses = []) {
  const entries = Object.entries(counts || {})
  const total = entries.reduce((sum, [, count]) => sum + Number(count || 0), 0)
  if (!total) return 'not_started'
  const failed = entries.some(([status, count]) => Number(count || 0) > 0 && /fail|error/i.test(status))
  if (failed) return 'failed'
  const complete = entries.reduce(
    (sum, [status, count]) => sum + (completeStatuses.includes(String(status).toLowerCase()) ? Number(count || 0) : 0),
    0,
  )
  if (complete === total) return 'active'
  const started = entries.some(([status, count]) => (
    Number(count || 0) > 0 && !['not sent', 'not performed', 'not_started'].includes(String(status).toLowerCase())
  ))
  return started || complete ? 'pending' : 'not_started'
}

function HoldTemplateLabel({ label, name }) {
  if (!name) return null
  return <span className="named-hold-template">
    <span className="named-hold-template__label">{label}:</span> {name}
  </span>
}

function HoldWorkflowSummary({ hold, onSendNtp, ntpBusy }) {
  const ntp = aggregateWorkflowState(hold.ntp_counts, ['acknowledged', 'silent', 'na'])
  return (
    <div className="named-hold-workflow-summary" aria-label={'NTP status for ' + hold.name}>
      {onSendNtp && hold.status === 'active' ? (
        <button type="button" className={'hold-status-badge hold-ntp-summary-button is-' + ntp.replaceAll('_', '-')}
          aria-label={'Send NTPs for ' + hold.name} title={'Open NTPs for ' + hold.name}
          disabled={ntpBusy} onClick={() => onSendNtp(hold)}>
          NTP: {ntp === 'active' ? 'complete' : ntp.replaceAll('_', ' ')}
        </button>
      ) : <StatusBadge status={ntp}>NTP: {ntp === 'active' ? 'complete' : ntp.replaceAll('_', ' ')}</StatusBadge>}
      <HoldTemplateLabel label="NTP template" name={hold.ntp_template_name} />
    </div>
  )
}

function SourceTotals({ totals = [] }) {
  if (!totals.length) return <span className="muted">No preservation sources</span>
  return (
    <div className="named-hold-source-totals">
      {totals.map(source => {
        const pending = Number(source.pending || 0)
        const active = Number(source.active || 0)
        const failed = Number(source.failed || 0)
        const released = Number(source.released || 0)
        const status = failed ? 'failed' : pending ? 'pending' : active ? 'active' : released ? 'released' : 'not_started'
        const count = failed || pending || active || released || 0
        return <StatusBadge key={source.source_key} status={status}>{source.source_label}: {count}</StatusBadge>
      })}
    </div>
  )
}

export default function CaseDetailNamedHoldsTab({
  apiBase,
  caseId,
  custodians,
  isReadOnly,
  showToast,
  initialHoldId = null,
  onHoldDataChanged,
  onSendNtp,
  ntpBusy = false,
}) {
  const holds = useCaseDetailNamedHolds({ apiBase, caseId, showToast, onMutationComplete: onHoldDataChanged })
  const [deleteHold, setDeleteHold] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [preservationTemplates, setPreservationTemplates] = useState([])
  const [ntpTemplates, setNtpTemplates] = useState([])
  const [templatesError, setTemplatesError] = useState('')
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editHold, setEditHold] = useState(null)
  const [memberHold, setMemberHold] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [selectedCustodians, setSelectedCustodians] = useState([])
  const [statusReasonRequest, setStatusReasonRequest] = useState(null)
  const [selectedHoldId, setSelectedHoldId] = useState(null)
  const [bulkCustodianIds, setBulkCustodianIds] = useState([])
  const [bulkOpen, setBulkOpen] = useState(false)

  useEffect(() => {
    if (initialHoldId) setSelectedHoldId(initialHoldId)
  }, [initialHoldId])

  const custodianById = useMemo(
    () => new Map((custodians || []).map(custodian => [Number(custodian.id), custodian])),
    [custodians],
  )
  const selectedHold = useMemo(
    () => holds.namedHolds.find(hold => String(hold.id) === String(selectedHoldId))
      || holds.namedHolds[0]
      || null,
    [holds.namedHolds, selectedHoldId],
  )
  const visibleNamedHolds = selectedHold ? [selectedHold] : []
  const bulkMembers = (selectedHold?.custodians || []).filter(member => bulkCustodianIds.includes(member.custodian_id))
  const allMembersSelected = !!selectedHold?.custodians?.length && bulkMembers.length === selectedHold.custodians.length
  useEffect(() => {
    setBulkCustodianIds([])
    setBulkOpen(false)
  }, [caseId, selectedHold?.id])
  const sourceColumns = useMemo(() => {
    const sources = new Map()
    for (const source of selectedHold?.source_totals || []) sources.set(source.source_key, source)
    for (const member of selectedHold?.custodians || []) {
      for (const source of member.preservation_sources || []) sources.set(source.source_key, source)
    }
    return [...sources.values()].sort((a, b) => a.source_label.localeCompare(b.source_label))
  }, [selectedHold])

  useEffect(() => {
    if (!createOpen && !editHold) return
    let cancelled = false
    setTemplatesLoading(true)
    setTemplatesError('')
    Promise.all(['/ntp/templates', '/preservation/templates'].map(async path => {
      const response = await fetch(apiBase + path, { credentials: 'include' })
      if (!response.ok) throw new Error('Unable to load hold templates. Close and reopen this form to retry.')
      const data = await response.json()
      return Array.isArray(data) ? data : []
    }))
      .then(([ntp, preservation]) => { if (!cancelled) { setNtpTemplates(ntp); setPreservationTemplates(preservation) } })
      .catch(error => { if (!cancelled) setTemplatesError(error.message) })
      .finally(() => { if (!cancelled) setTemplatesLoading(false) })
    return () => { cancelled = true }
  }, [apiBase, createOpen, editHold])

  const openCreate = () => {
    setForm(emptyForm())
    setCreateOpen(true)
  }

  const openEdit = hold => {
    setForm({
      name: hold.name || '',
      description: hold.description || '',
      status: hold.status || 'active',
      ntp_template_name: hold.ntp_template_name || '',
      preservation_template_name: hold.preservation_template_name || '',
    })
    setEditHold(hold)
  }

  const openMembers = hold => {
    setSelectedCustodians((hold.custodians || []).map(member => Number(member.custodian_id)))
    setMemberHold(hold)
  }

  const submitCreate = async event => {
    event.preventDefault()
    const success = await holds.createNamedHold({
      name: form.name.trim() || null,
      description: form.description.trim() || null,
      ntp_template_name: form.ntp_template_name.trim() || null,
      preservation_template_name: form.preservation_template_name.trim() || null,
    })
    if (success) setCreateOpen(false)
  }

  const submitEdit = async event => {
    event.preventDefault()
    const success = await holds.updateNamedHold(editHold.id, {
      name: form.name,
      description: form.description || null,
      status: form.status,
      ntp_template_name: form.ntp_template_name || null,
      preservation_template_name: form.preservation_template_name || null,
    })
    if (success) setEditHold(null)
  }

  const saveMembers = async () => {
    const current = new Set((memberHold.custodians || []).map(member => Number(member.custodian_id)))
    const desired = new Set(selectedCustodians.map(Number))
    const additions = [...desired].filter(id => !current.has(id))
    const removals = [...current].filter(id => !desired.has(id))

    let success = true
    if (additions.length) success = await holds.addNamedHoldCustodians(memberHold.id, additions)
    for (const custodianId of removals) {
      if (!success) break
      success = await holds.removeNamedHoldCustodian(memberHold.id, custodianId)
    }
    if (success) setMemberHold(null)
  }

  const updateNtpStatus = async (hold, member, value) => {
    const status = normalizeNtpStatus(value)
    const payload = { ntp_status: status, ntp_not_required_reason: null }
    if (status === 'silent') {
      setStatusReasonRequest({
        kind: 'ntp',
        hold,
        member,
        status,
        title: 'Silent NTP reason',
        question: 'Why should this custodian be Silent for NTP?',
        initialReason: member.ntp_not_required_reason || '',
      })
      return
    }
    await holds.updateNamedHoldWorkflow(hold.id, member.custodian_id, payload)
  }

  const submitStatusReason = async reason => {
    const request = statusReasonRequest
    if (!request || holds.namedHoldBusy) return
    const success = await holds.updateNamedHoldWorkflow(
      request.hold.id,
      request.member.custodian_id,
      { ntp_status: request.status, ntp_not_required_reason: reason },
    )
    if (success) setStatusReasonRequest(null)
  }

  const closeStatusReasonDialog = () => {
    if (!holds.namedHoldBusy) setStatusReasonRequest(null)
  }

  return (
    <section className="card named-holds-shell">
      <div className="named-holds-heading">
        <div>
          <h3>Holds</h3>
          <p>
            {holds.namedHoldTotals.active || 0} active of {holds.namedHoldTotals.holds || 0} total holds.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="icon-button"
            title="Refresh holds"
            aria-label="Refresh holds"
            onClick={holds.loadNamedHolds}
            disabled={holds.namedHoldsLoading}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          {!isReadOnly && (
            <button type="button" className="btn" onClick={openCreate}>
              <Plus size={16} aria-hidden="true" /> New Hold
            </button>
          )}
        </div>
      </div>

      {holds.namedHoldsError && <div role="alert" className="alert error">{holds.namedHoldsError}</div>}
      {holds.namedHoldsLoading && !holds.namedHolds.length && <p>Loading holds...</p>}

      <CaseDetailHoldSelector
        holds={holds.namedHolds}
        selectedHoldId={selectedHold?.id}
        onSelect={holdId => { if (!holds.namedHoldBusy) setSelectedHoldId(holdId) }}
        ariaLabel="Select Hold workspace"
      />

      <div className="named-holds-list">
        {visibleNamedHolds.map(hold => (
          <section className="named-hold-section" key={hold.id}>
            <div className="named-hold-section__header">
              <div className="named-hold-section__heading">
                <div className="named-hold-title-line">
                  <h4>{hold.name}</h4>
                  <StatusBadge status={hold.status}>{hold.status}</StatusBadge>
                  <span className="muted">{hold.custodian_count} custodians</span>
                </div>
                {hold.description && <p>{hold.description}</p>}
              </div>
              {!isReadOnly && (
                <div className="row named-hold-section__actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="icon-button" title="Edit hold" aria-label={'Edit ' + hold.name} onClick={() => openEdit(hold)}>
                    <Pencil size={17} aria-hidden="true" />
                  </button>
                  <button type="button" className="icon-button" title="Delete hold" aria-label={'Delete ' + hold.name} onClick={() => { setDeleteError(''); setDeleteHold(hold) }} disabled={holds.namedHoldBusy}>
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                  <button type="button" className="icon-button" title="Assign custodians" aria-label={'Assign custodians to ' + hold.name} onClick={() => openMembers(hold)}>
                    <UsersRound size={17} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <HoldWorkflowSummary hold={hold} onSendNtp={onSendNtp} ntpBusy={ntpBusy} />

            <details className="named-hold-workspace-details" open>
              <summary>Hold workspace details</summary>
              <h5>Preservation</h5>
              <div className="named-hold-preservation-summary">
                <SourceTotals totals={hold.source_totals} />
                <HoldTemplateLabel label="Preservation template" name={hold.preservation_template_name || hold.preservation_plan?.name} />
              </div>
              <div className="hold-bulk-toolbar">
                <h5>Custodians</h5>
                {!isReadOnly && !!hold.custodians?.length && <div className="hold-bulk-toolbar__actions">
                  <span className="muted" aria-live="polite">{bulkMembers.length} selected</span>
                  {!!bulkMembers.length && <button type="button" className="btn secondary" disabled={holds.namedHoldBusy} onClick={() => setBulkCustodianIds([])}>Clear</button>}
                  <button type="button" className="btn secondary" disabled={!bulkMembers.length || holds.namedHoldBusy} onClick={() => setBulkOpen(true)}>Update selected</button>
                </div>}
              </div>
              <div className="table-scroll named-hold-members">
              <table className="table named-hold-status-table" aria-label="Custodian hold statuses">
                <thead>
                  <tr>
                    <th scope="col" className="named-hold-status-table__person">
                      <div className="hold-custodian-select">
                        {!isReadOnly && <input type="checkbox" aria-label={'Select all custodians in ' + hold.name}
                          checked={allMembersSelected} ref={input => { if (input) input.indeterminate = !!bulkMembers.length && !allMembersSelected }}
                          disabled={holds.namedHoldBusy || !hold.custodians?.length}
                          onChange={event => setBulkCustodianIds(event.target.checked ? hold.custodians.map(member => member.custodian_id) : [])} />}
                        Custodian
                      </div>
                    </th>
                    <th scope="col">NTP</th>
                    {sourceColumns.map(source => <th scope="col" key={source.source_key}>{source.source_label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(hold.custodians || []).map(member => (
                    <tr key={member.membership_id}>
                      <td className="named-hold-status-table__person">
                        <div className="hold-custodian-select">
                          {!isReadOnly && <input type="checkbox" aria-label={'Select ' + (member.name || member.email || 'custodian')}
                            checked={bulkCustodianIds.includes(member.custodian_id)} disabled={holds.namedHoldBusy}
                            onChange={event => {
                              const checked = event.target.checked
                              setBulkCustodianIds(current => checked ? [...new Set([...current, member.custodian_id])] : current.filter(id => id !== member.custodian_id))
                            }} />}
                          <div><strong>{member.name || member.email || 'Unnamed custodian'}</strong>
                            <div className="muted">{member.email || '-'}</div></div>
                        </div>
                      </td>
                      <td>
                        <CompactStatusButton value={normalizeNtpStatus(member.ntp_status)} options={NTP_STATUS_OPTIONS}
                          label={'NTP for ' + (member.name || member.email)} readOnly={isReadOnly}
                          disabled={holds.namedHoldBusy} onChange={value => updateNtpStatus(hold, member, value)} />
                      </td>
                      {sourceColumns.map(column => {
                        const source = (member.preservation_sources || []).find(item => item.source_key === column.source_key)
                        return <td key={column.source_key}>
                          {source ? <CompactStatusButton value={source.status} options={SOURCE_STATUS_OPTIONS}
                            label={column.source_label + ' preservation for ' + (member.name || member.email)}
                            readOnly={isReadOnly} disabled={holds.namedHoldBusy}
                            onChange={value => holds.updateNamedHoldPreservation(hold.id, member.custodian_id, source.source_key, value)} />
                            : <span className="muted" aria-label="Not tracked">-</span>}
                        </td>
                      })}
                    </tr>
                  ))}
                  {!hold.custodians?.length && (
                    <tr><td colSpan={2 + sourceColumns.length}>No custodians are assigned to this hold.</td></tr>
                  )}
                </tbody>
              </table>
              </div>
            </details>
          </section>
        ))}
      </div>

      {bulkOpen && selectedHold && !isReadOnly && <HoldBulkStatusModal hold={selectedHold} members={bulkMembers}
        sources={sourceColumns} sourceStatusOptions={SOURCE_STATUS_OPTIONS} busy={holds.namedHoldBusy}
        onClose={() => setBulkOpen(false)} onApply={async payload => {
          const result = await holds.bulkUpdateNamedHoldStatus({ ...payload, holdId: selectedHold.id, custodianIds: bulkMembers.map(member => member.custodian_id) })
          if (result) setBulkCustodianIds(result.failed.map(failure => failure.custodianId))
          return result
        }} />}

      <Modal
        open={createOpen || !!editHold}
        title={editHold ? 'Edit Hold' : 'New Hold'}
        onClose={() => { setCreateOpen(false); setEditHold(null) }}
        width={540}
        footer={(
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={() => { setCreateOpen(false); setEditHold(null) }}>Cancel</button>
            <button type="submit" form="named-hold-form" className="btn" disabled={holds.namedHoldBusy}>Save</button>
          </div>
        )}
      >
        {templatesError && <div className="alert error">{templatesError}</div>}
        <form id="named-hold-form" onSubmit={editHold ? submitEdit : submitCreate} className="named-hold-form">
          <label>
            Hold Name
            <input className="input" value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="Leave blank for Hold A, Hold B, and so on" />
          </label>
          <label>
            Purpose / Description
            <textarea className="input" rows={3} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} />
          </label>
          {editHold && (
            <label>
              Status
              <select className="input" value={form.status} onChange={event => setForm(current => ({ ...current, status: event.target.value }))}>
                <option value="active">Active</option>
                <option value="released">Released</option>
                <option value="closed">Closed</option>
              </select>
            </label>
          )}
          <label>
            NTP Template
            <TemplateSelect templateType="ntp" className="input" value={form.ntp_template_name} disabled={templatesLoading} onChange={event => setForm(current => ({ ...current, ntp_template_name: event.target.value }))}>
              <option value="">{templatesLoading ? 'Loading templates...' : 'No template selected'}</option>
              {form.ntp_template_name && !ntpTemplates.some(template => template.name === form.ntp_template_name) && <option value={form.ntp_template_name}>{form.ntp_template_name} (saved selection)</option>}
              {ntpTemplates.map(template => <option key={template.id} value={template.name}>{template.name}</option>)}
            </TemplateSelect>
          </label>
          <label>
            Preservation Template
            <TemplateSelect templateType="preservation" className="input" value={form.preservation_template_name} disabled={templatesLoading} onChange={event => setForm(current => ({ ...current, preservation_template_name: event.target.value }))}>
              <option value="">{templatesLoading ? 'Loading templates...' : 'No template selected'}</option>
              {form.preservation_template_name && !preservationTemplates.some(template => template.name === form.preservation_template_name) && <option value={form.preservation_template_name}>{form.preservation_template_name} (saved selection)</option>}
              {preservationTemplates.map(template => <option key={template.id} value={template.name}>{template.name}</option>)}
            </TemplateSelect>
          </label>
        </form>
      </Modal>

      <Modal open={!!deleteHold} title="Delete Hold" onClose={() => { if (!holds.namedHoldBusy) setDeleteHold(null) }} width={480}
        footer={<div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn secondary" disabled={holds.namedHoldBusy} onClick={() => setDeleteHold(null)}>Cancel</button>
          <button type="button" className="btn danger" disabled={holds.namedHoldBusy} onClick={async () => {
            setDeleteError('')
            if (await holds.deleteNamedHold(deleteHold.id)) { setDeleteHold(null); setSelectedHoldId(null) }
            else setDeleteError('The hold was not deleted. Check the error above and try again.')
          }}>{holds.namedHoldBusy ? 'Deleting...' : 'Delete Hold'}</button>
        </div>}>
        {deleteError && <div role="alert" className="alert error">{holds.namedHoldsError || deleteError}</div>}
        <p>Delete <strong>{deleteHold?.name}</strong>? This cannot be undone.</p>
        <p className="muted">Remove its custodian and search assignments first. The matter must retain at least one hold. This does not release preservation in connected services.</p>
      </Modal>

      <CaseDetailStatusReasonModal
        request={statusReasonRequest}
        onClose={closeStatusReasonDialog}
        onSubmit={submitStatusReason}
        busy={holds.namedHoldBusy}
      />

      <Modal
        open={!!memberHold}
        title={memberHold ? 'Custodians for ' + memberHold.name : 'Assign Custodians'}
        onClose={() => setMemberHold(null)}
        width={620}
        footer={(
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={() => setMemberHold(null)}>Cancel</button>
            <button type="button" className="btn" onClick={saveMembers} disabled={holds.namedHoldBusy}>Save Assignments</button>
          </div>
        )}
      >
        <div className="named-hold-checkbox-list">
          {(custodians || []).map(custodian => (
            <label key={custodian.id}>
              <input
                type="checkbox"
                checked={selectedCustodians.includes(Number(custodian.id))}
                onChange={event => setSelectedCustodians(current => (
                  event.target.checked
                    ? [...new Set([...current, Number(custodian.id)])]
                    : current.filter(id => id !== Number(custodian.id))
                ))}
              />
              <span>
                <strong>{custodian.name || custodian.email || 'Unnamed custodian'}</strong>
                <small>{custodian.email || custodianById.get(Number(custodian.id))?.email || ''}</small>
              </span>
            </label>
          ))}
        </div>
      </Modal>

    </section>
  )
}
