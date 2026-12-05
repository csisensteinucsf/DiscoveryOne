import { useRef, useState } from 'react'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { BUILT_IN_PRESERVATION, CASE_NAMING_OPTIONS } from './systemUtils.js'

export function SystemPreservationPanel({
  isSysAdmin,
  adminOnlyCard,
  titleStyle,
  preservationSourcePayload,
  preservationSources,
  configurationReady,
  customPreservationInput,
  setCustomPreservationInput,
  customPreservationSources,
  savePreservationSources,
  preservationSaving,
  preservationStatus,
}) {
  const confirm = useConfirm()
  const pending = useRef(false)
  const [confirming, setConfirming] = useState(false)
  const [failedPayload, setFailedPayload] = useState(null)
  const disabled = !configurationReady || preservationSaving || confirming
  const commit = async next => {
    if (pending.current || !configurationReady) return
    pending.current = true
    setConfirming(true)
    try {
      const removed = preservationSources.filter(source => source.enabled && !next.some(item => item.key === source.key && item.enabled))
      if (removed.length && !await confirm({ title: 'Disable preservation sources?', description: 'These sources will no longer be offered in preservation settings: ' + removed.map(item => item.label).join(', ') + '. Existing hold records are retained.', confirmLabel: 'Continue' })) {
        setCustomPreservationInput(preservationSources.filter(item => !item.built_in).map(item => item.label || item.key).join('\n'))
        return
      }
      setFailedPayload(await savePreservationSources(next) ? null : next)
    } finally { pending.current = false; setConfirming(false) }
  }
  const saveCustom = () => {
    const signature = items => JSON.stringify(items.map(item => [item.key, item.label, !!item.enabled]))
    if (signature(preservationSourcePayload) !== signature(preservationSources)) void commit(preservationSourcePayload)
  }
  if (!isSysAdmin) {
    return adminOnlyCard('Only system administrators can configure preservation sources.')
  }

  return (
    <div className="card system-settings-panel" style={{ marginBottom: 16 }}>
      <div style={titleStyle}>Preservation Sources</div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 14 }}>
        {BUILT_IN_PRESERVATION.map(([key, label]) => {
          const item = preservationSourcePayload.find(source => source.key === key)
          return (
            <label key={key}  className="system-toggle-field">
              <input type="checkbox" checked={!!item?.enabled} disabled={disabled} onChange={() => commit(preservationSourcePayload.map(source => source.key === key ? { ...source, enabled: !source.enabled } : source))} />
              {label}
            </label>
          )
        })}
      </div>
      <label  className="system-field">
        Additional preservation sources
        <textarea
          className="input"
          rows={4}
          value={customPreservationInput}
          onChange={e => { setFailedPayload(null); setCustomPreservationInput(e.target.value) }}
          onBlur={saveCustom}
          disabled={disabled}
          placeholder=""

        />
      </label>

      {customPreservationSources.length > 0 && (
        <div style={{ color: 'var(--muted,#6b7280)', marginTop: 10 }}>
          Additional sources: {customPreservationSources.map(item => item.label).join(', ')}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
        <span role="status" className="muted">{preservationSaving ? 'Saving...' : !preservationStatus ? 'Changes save automatically' : ''}</span>
        {preservationStatus && !preservationStatus.endsWith('saved.') && <button type="button" className="btn secondary compact" disabled={disabled} onClick={() => commit(failedPayload || preservationSourcePayload)}>Retry</button>}
        {preservationStatus && (
          <span style={{ color: preservationStatus.toLowerCase().includes('unable') ? '#b91c1c' : 'var(--muted,#6b7280)' }}>
            {preservationStatus}
          </span>
        )}
      </div>
    </div>
  )
}

export function SystemCaseNamingPanel({
  isSysAdmin,
  adminOnlyCard,
  titleStyle,
  configurationReady,
  caseNamingMode,
  saveCaseNaming,
  caseNamingSaving,
  caseNamingStatus,
  caseClosureSettings,
  updateCaseClosureSetting,
  saveCaseClosureSettings,
  caseClosureSaving,
  caseClosureStatus,
  caseStatusSettings,
  updateCaseStatusSetting,
  saveCaseStatusSettings,
  caseStatusSaving,
  caseStatusStatus,
  caseRequestSettings,
  updateCaseRequestSetting,
  saveCaseRequestSettings,
  caseRequestSaving,
  caseRequestStatus,
}) {
  const slaOriginal = useRef('')
  const saveSlaOnBlur = event => {
    if (event.currentTarget.value !== slaOriginal.current && event.currentTarget.value && event.currentTarget.checkValidity()) void saveCaseStatusSettings()
    else if (!event.currentTarget.value || !event.currentTarget.checkValidity()) {
      event.currentTarget.reportValidity()
      void saveCaseStatusSettings()
    }
  }
  if (!isSysAdmin) {
    return adminOnlyCard('Only system administrators can configure case naming.')
  }

  return (
    <div className="card system-settings-panel" style={{ marginBottom: 16 }}>
      <div style={titleStyle}>eDiscovery Matter Naming</div>

      <div style={{ display: 'grid', gap: 12 }}>
        {CASE_NAMING_OPTIONS.map(([mode, label, description]) => (
          <label
            key={mode}

           className="system-toggle-field system-choice-row">
            <input
              type="radio"
              name="case_naming_mode"
              checked={caseNamingMode === mode}
              onChange={() => saveCaseNaming(mode)}
              disabled={!configurationReady || caseNamingSaving}
              style={{ marginTop: 3 }}
            />
            <span>
              <strong>{label}</strong>
              <span style={{ display: 'block', color: 'var(--muted,#6b7280)', fontSize: 13, fontWeight: 400, lineHeight: 1.35, marginTop: 4 }}>
                {description}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
        <span role="status" className="muted">{caseNamingSaving ? 'Saving...' : !caseNamingStatus ? 'Changes save automatically' : ''}</span>
        {caseNamingStatus && (
          <span style={{ color: caseNamingStatus.toLowerCase().includes('unable') ? '#b91c1c' : 'var(--muted,#6b7280)' }}>
            {caseNamingStatus}
          </span>
        )}
      </div>

      <div style={{ borderTop: '1px solid var(--border,#d1d5db)', marginTop: 22, paddingTop: 18 }}>
        <div style={titleStyle}>Matter Status SLA Thresholds</div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <label  className="system-field" title="Number of days after an NTP is sent before an unacknowledged custodian is marked overdue on the matter SLA tab.">
            NTP acknowledgment days
            <input
              className="input"
              type="number"
              min="1"
              max="3650"
              step="1"
              value={caseStatusSettings?.ntp_ack_days ?? 7}
              onChange={e => updateCaseStatusSetting('ntp_ack_days', e.target.value)}
              onFocus={e => { slaOriginal.current = e.currentTarget.value }}
              onBlur={saveSlaOnBlur} required disabled={!configurationReady || caseStatusSaving}

            />

          </label>
          <label  className="system-field" title="Number of days after a consent request is sent before an incomplete consent is marked overdue on the matter SLA tab.">
            Consent completion days
            <input
              className="input"
              type="number"
              min="1"
              max="3650"
              step="1"
              value={caseStatusSettings?.consent_received_days ?? 7}
              onChange={e => updateCaseStatusSetting('consent_received_days', e.target.value)}
              onFocus={e => { slaOriginal.current = e.currentTarget.value }}
              onBlur={saveSlaOnBlur} required disabled={!configurationReady || caseStatusSaving}

            />

          </label>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
          <span role="status" className="muted">{caseStatusSaving ? 'Saving...' : !caseStatusStatus ? 'Changes save automatically' : ''}</span>
          {caseStatusStatus && !caseStatusStatus.endsWith('saved.') && <button type="button" className="btn secondary compact" onClick={saveCaseStatusSettings} disabled={caseStatusSaving}>Retry</button>}
          {caseStatusStatus && (
            <span style={{ color: caseStatusStatus.toLowerCase().includes('unable') ? '#b91c1c' : 'var(--muted,#6b7280)' }}>
              {caseStatusStatus}
            </span>
          )}
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--border,#d1d5db)', marginTop: 22, paddingTop: 18 }}>
        <div style={titleStyle}>Matter Request Policy</div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          <label  className="system-toggle-field">
            <input
              type="checkbox"
              checked={!!caseRequestSettings?.requestor_stats_show_global}
              onChange={e => updateCaseRequestSetting('requestor_stats_show_global', e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              Show global pending count to requestors

            </span>
          </label>
          <label  className="system-toggle-field">
            <input
              type="checkbox"
              checked={!!caseRequestSettings?.hold_automation_allow_override}
              onChange={e => updateCaseRequestSetting('hold_automation_allow_override', e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              Allow automated holds for manually overridden custodians
              <span style={{ display: 'block', color: 'var(--muted,#6b7280)', fontSize: 13, fontWeight: 400, marginTop: 4 }}>
                When off, custodians with overridden or unmatched lookup data require manual review before automation proceeds.
              </span>
            </span>
          </label>
          <label  className="system-toggle-field">
            <input
              type="checkbox"
              checked={!!caseRequestSettings?.auto_rubrik_restore_for_separated_email_holds}
              onChange={e => updateCaseRequestSetting('auto_rubrik_restore_for_separated_email_holds', e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              Auto-create Rubrik restore preservation for separated email custodians
              <span style={{ display: 'block', color: 'var(--muted,#6b7280)', fontSize: 13, fontWeight: 400, marginTop: 4 }}>
                Off by default for universal deployments. Enable only if your organization uses Rubrik restore tickets for separated custodians with email preservation.
              </span>
            </span>
          </label>
          <label  className="system-field">
            Pending cleanup days
            <input className="input" type="number" min="1" max="3650" value={caseRequestSettings?.pending_cleanup_days ?? 30} onChange={e => updateCaseRequestSetting('pending_cleanup_days', e.target.value)}  />
          </label>
          <label  className="system-field">
            Cleanup interval hours
            <input className="input" type="number" min="1" max="168" value={caseRequestSettings?.pending_cleanup_interval_hours ?? 12} onChange={e => updateCaseRequestSetting('pending_cleanup_interval_hours', e.target.value)}  />
          </label>
          <label  className="system-field">
            Preservation status email delay seconds
            <input className="input" type="number" min="0" max="86400" value={caseRequestSettings?.hold_status_email_delay_seconds ?? 300} onChange={e => updateCaseRequestSetting('hold_status_email_delay_seconds', e.target.value)}  />
          </label>
          <label  className="system-field">
            Preservation auto-apply attempts
            <input className="input" type="number" min="1" max="20" value={caseRequestSettings?.preservation_auto_apply_max_attempts ?? 3} onChange={e => updateCaseRequestSetting('preservation_auto_apply_max_attempts', e.target.value)}  />
          </label>
          <label  className="system-field">
            Preservation retry delay seconds
            <input className="input" type="number" min="0" max="3600" value={caseRequestSettings?.preservation_auto_apply_delay_seconds ?? 2} onChange={e => updateCaseRequestSetting('preservation_auto_apply_delay_seconds', e.target.value)}  />
          </label>
          <label  className="system-field">
            Preservation status wait seconds
            <input className="input" type="number" min="0" max="86400" value={caseRequestSettings?.preservation_status_max_seconds ?? 90} onChange={e => updateCaseRequestSetting('preservation_status_max_seconds', e.target.value)}  />
          </label>
          <label  className="system-field">
            Preservation status poll interval seconds
            <input className="input" type="number" min="1" max="3600" value={caseRequestSettings?.preservation_status_interval_seconds ?? 5} onChange={e => updateCaseRequestSetting('preservation_status_interval_seconds', e.target.value)}  />
          </label>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
          <button className="btn secondary" onClick={saveCaseRequestSettings} disabled={caseRequestSaving}>
            {caseRequestSaving ? 'Saving' : 'Save Matter Request Policy'}
          </button>
          {caseRequestStatus && (
            <span style={{ color: caseRequestStatus.toLowerCase().includes('unable') ? '#b91c1c' : 'var(--muted,#6b7280)' }}>
              {caseRequestStatus}
            </span>
          )}
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--border,#d1d5db)', marginTop: 22, paddingTop: 18 }}>
        <div style={titleStyle}>Matter Status Notifications</div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <label  className="system-field" title="Number of days after case creation, and between later notifications, before DiscoveryOne asks the requestor for a matter status update.">
            Default notification interval days
            <input
              className="input"
              type="number"
              min="1"
              max="3650"
              step="1"
              value={caseClosureSettings?.default_nag_days ?? 180}
              onChange={e => updateCaseClosureSetting('default_nag_days', e.target.value)}

            />

          </label>
          <label  className="system-field" title="How often the backend wakes up to look for matter status notifications that are due. The default is once per hour.">
            Scheduler interval seconds
            <input
              className="input"
              type="number"
              min="300"
              max="86400"
              step="60"
              value={caseClosureSettings?.loop_seconds ?? 3600}
              onChange={e => updateCaseClosureSetting('loop_seconds', e.target.value)}

            />

          </label>
          <label  className="system-field" title="Maximum number of matter status notification emails DiscoveryOne sends during one scheduler pass.">
            Notification batch size
            <input
              className="input"
              type="number"
              min="1"
              max="500"
              step="1"
              value={caseClosureSettings?.batch_size ?? 25}
              onChange={e => updateCaseClosureSetting('batch_size', e.target.value)}

            />

          </label>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
          <button className="btn secondary" onClick={saveCaseClosureSettings} disabled={caseClosureSaving}>
            {caseClosureSaving ? 'Saving' : 'Save Matter Closure Settings'}
          </button>
          {caseClosureStatus && (
            <span style={{ color: caseClosureStatus.toLowerCase().includes('unable') ? '#b91c1c' : 'var(--muted,#6b7280)' }}>
              {caseClosureStatus}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
