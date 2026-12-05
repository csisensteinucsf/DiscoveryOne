export default function SystemInstitutionPanel({
  isSysAdmin,
  adminOnlyCard,
  titleStyle,
  institutionSettings,
  institutionSaving,
  institutionStatus,
  updateInstitutionSetting,
  saveInstitutionSettings,
}) {
  if (!isSysAdmin) {
    return adminOnlyCard('Only system administrators can configure institution policy.')
  }

  const statusIsError = institutionStatus && !institutionStatus.toLowerCase().includes('saved')

  return (
    <div className="card system-settings-panel" style={{ marginBottom: 16 }}>
      <div style={titleStyle}>Institution Policy</div>

      <div className="form-grid" style={{ alignItems: 'start' }}>
        <label className="system-field" title="The full institution or system name used in organization-facing labels and policy language.">
          Organization Name
          <input className="input" value={institutionSettings.org_name || ''} onChange={event => updateInstitutionSetting('org_name', event.target.value)} placeholder="example: University of California" />

        </label>
        <label className="system-field" title="The shorter campus or unit name used where the full organization name would be too long.">
          Short Name
          <input className="input" value={institutionSettings.org_short_name || ''} onChange={event => updateInstitutionSetting('org_short_name', event.target.value)} placeholder="example: UCSF" />

        </label>
        <label className="system-field" title="Requests from these email domains are treated as organization-owned; leave this empty to allow any domain.">
          Allowed Requestor Domains
          <textarea className="input" rows={3} value={institutionSettings.allowed_requestor_email_domains || ''} onChange={event => updateInstitutionSetting('allowed_requestor_email_domains', event.target.value)} placeholder="example.edu&#10;law.example.edu" />

        </label>
        <label className="system-field" title="These complete email addresses may submit requests even when their domains are not in the allowed list.">
          Requestor Email Exceptions
          <textarea className="input" rows={3} value={institutionSettings.requestor_email_exceptions || ''} onChange={event => updateInstitutionSetting('requestor_email_exceptions', event.target.value)} placeholder="outside.counsel@example.com" />

        </label>
        <label className="system-field" title="The support contact shown to users for access and workflow assistance.">
          Support Email
          <input className="input" type="email" value={institutionSettings.support_email || ''} onChange={event => updateInstitutionSetting('support_email', event.target.value)} placeholder="support@example.edu" />

        </label>        <label className="system-field" title="The label used for your organization's attorney field on matter forms and matter lists, such as UC Attorney or Agency Counsel.">
          Internal Counsel Label
          <input className="input" value={institutionSettings.internal_counsel_label || ''} onChange={event => updateInstitutionSetting('internal_counsel_label', event.target.value)} placeholder="Internal Counsel" />

        </label>
        <label className="system-field" title="The user-facing name displayed for the configured OIDC single sign-on option.">
          SSO Display Name
          <input className="input" value={institutionSettings.sso_display_name || ''} onChange={event => updateInstitutionSetting('sso_display_name', event.target.value)} placeholder="Organization SSO" />

        </label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
        <button className="btn secondary" type="button" onClick={saveInstitutionSettings} disabled={institutionSaving}>
          {institutionSaving ? 'Saving' : 'Save Institution Settings'}
        </button>
        {institutionStatus && (
          <span style={{ color: statusIsError ? '#b91c1c' : 'var(--muted,#6b7280)' }}>{institutionStatus}</span>
        )}
      </div>
    </div>
  )
}
