import { useId, useState } from 'react'
import { ChevronUp, Pencil } from 'lucide-react'
import TemplateSwitch from '../components/TemplateSwitch.jsx'

export function SystemSmtpPanel({
  isSysAdmin,
  adminOnlyCard,
  titleStyle,
  smtpForm,
  updateSmtpField,
  saveSmtpSettings,
  smtpSaving,
  smtpStatus,
  testEmail,
  setTestEmail,
  sendTestEmail,
  testBusy,
  testStatus,
}) {
  if (!isSysAdmin) {
    return adminOnlyCard('Only system administrators can update SMTP settings.')
  }

  return (
    <div className="card system-settings-panel" style={{ marginBottom: 16, display: 'grid', gap: 12 }}>
      <div style={titleStyle}>SMTP Settings</div>

      <div className="form-grid">
        <label className="system-field">
          Host
          <input value={smtpForm.host} onChange={e => updateSmtpField('host', e.target.value)} placeholder="smtp.corp.local"  className="input"/>
        </label>
        <label className="system-field">
          Port
          <input
            type="number"
            value={smtpForm.port}
            onChange={e => updateSmtpField('port', e.target.value)}
            min="1"
           className="input"/>
        </label>
        <label className="system-field">
          Timeout Seconds
          <input
            type="number"
            value={smtpForm.timeout_seconds ?? 15}
            onChange={e => updateSmtpField('timeout_seconds', e.target.value)}
            min="1"
            max="300"
           className="input"/>
        </label>
        <label className="system-field">
          From Address
          <input type="email" value={smtpForm.from_address} onChange={e => updateSmtpField('from_address', e.target.value)} placeholder="ediscovery@company.com"  className="input"/>
        </label>
        <label className="system-field">
          Username
          <input value={smtpForm.username} onChange={e => updateSmtpField('username', e.target.value)} placeholder="SMTP username"  className="input"/>
        </label>
        <label className="system-field">
          Password
          <input type="password" value={smtpForm.password} onChange={e => updateSmtpField('password', e.target.value)} placeholder="Leave blank to keep saved password"  className="input"/>
        </label>
        <label  className="system-toggle-field">
          <input type="checkbox" checked={!!smtpForm.use_tls && !smtpForm.use_ssl} onChange={e => updateSmtpField('use_tls', e.target.checked)} disabled={!!smtpForm.use_ssl} />
          Use STARTTLS
        </label>
        <label  className="system-toggle-field">
          <input type="checkbox" checked={!!smtpForm.use_ssl} onChange={e => updateSmtpField('use_ssl', e.target.checked)} />
          Use SMTP over SSL
        </label>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn secondary" onClick={saveSmtpSettings} disabled={smtpSaving}>
          {smtpSaving ? 'Saving' : 'Save Settings'}
        </button>
        {smtpStatus && <span style={{ color: 'var(--muted,#6b7280)' }}>{smtpStatus}</span>}
      </div>
      <div style={{ marginTop: 12 }}>
        <label style={{ display: 'block', marginBottom: 8 }}>Send Test Email</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="email"
            value={testEmail}
            onChange={e => setTestEmail(e.target.value)}
            placeholder="recipient@company.com"
            style={{ flex: '1 1 240px' }}
           className="input"/>
          <button className="btn" onClick={sendTestEmail} disabled={testBusy}>
            {testBusy ? 'Sending' : 'Send Test'}
          </button>
        </div>
        {testStatus && <div style={{ marginTop: 6, color: 'var(--muted,#6b7280)' }}>{testStatus}</div>}
      </div>
    </div>
  )
}

export function SystemNotificationsPanel({
  isSysAdmin, adminOnlyCard, titleStyle, notifications, updateTeamsWebhook, clearTeamsWebhook,
  updateEventEnabled, updateEventTemplate, updateEmailEventEnabled, updateEmailEventSubject,
  updateEmailEventBody, updateSearchDeliveryReminderSetting, updateConsentNotificationSetting,
  saveNotifications, notificationsSaving, notificationsStatus,
}) {
  if (!isSysAdmin) return adminOnlyCard('Only system administrators can configure notifications.')

  const teamsPlaceholdersByEvent = {
    case_request_submitted: '{request_type}, {case_label}, {requestor}, {status}, {link}',
    admin_help: '{identifier}, {ip}, {note}',
    registration_request: '{name}, {email}',
    malware_upload_detected: '{filename}, {user}, {ip}',
    consent_completed: '{case_label}, {custodian_name}, {custodian_email}, {status}, {case_link}, {envelope_id}',
    ticket_assigned: '{ticket}, {ticket_category}, {assigned_to}, {status}, {custodians}, {case_link}, {ticket_link}',
    ticket_completed: '{ticket}, {ticket_category}, {status}, {custodians}, {case_link}, {ticket_link}',
  }
  const emailPlaceholdersByEvent = {
    admin_help: '{app_name}, {identifier}, {ip}, {note}',
    registration_request_admins: '{app_name}, {name}, {email}',
    registration_invite: '{app_name}, {name}, {action_text}, {expires_hours}, {link}, {sso_display_name}',
    registration_ready: '{app_name}, {name}, {sso_display_name}, {login_link}',
    registration_decline: '{app_name}, {name}, {reason}',
    registration_existing_account: '{app_name}, {username}, {access_guidance}, {sso_display_name}',
  }
  const categoryOrder = ['Requests', 'Consent', 'Tickets', 'Accounts', 'Security', 'System', 'General']
  const groupEvents = (events = {}) => {
    const grouped = {}
    Object.entries(events || {}).forEach(([key, meta]) => {
      const category = (meta?.category || 'General') || 'General'
      if (!grouped[category]) grouped[category] = []
      grouped[category].push([key, meta])
    })
    Object.values(grouped).forEach(items => {
      items.sort((a, b) => {
        const aLabel = (a[1]?.label || a[0] || '').toString()
        const bLabel = (b[1]?.label || b[0] || '').toString()
        return aLabel.localeCompare(bLabel)
      })
    })
    return grouped
  }
  const sortedCategories = (grouped) => Object.keys(grouped).sort((a, b) => {
    const ai = categoryOrder.indexOf(a)
    const bi = categoryOrder.indexOf(b)
    if (ai === -1 && bi === -1) return a.localeCompare(b)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })
  const teamsGrouped = groupEvents(notifications.teams?.events || {})
  const emailGrouped = groupEvents(notifications.email?.events || {})
  const weekdayOptions = [
    ['0', 'Monday'],
    ['1', 'Tuesday'],
    ['2', 'Wednesday'],
    ['3', 'Thursday'],
    ['4', 'Friday'],
    ['5', 'Saturday'],
    ['6', 'Sunday'],
  ]

  return <section className="card system-template-panel system-notifications-panel">
    <div className="system-panel-heading">
      <h3 style={{ ...titleStyle, marginBottom: 0 }}>Notification Templates</h3>
      <button type="button" className="btn primary" onClick={saveNotifications} disabled={notificationsSaving}>
        {notificationsSaving ? 'Saving...' : 'Save Notification Settings'}
      </button>
    </div>
    {notificationsStatus && <div role="status" className={notificationsStatus.toLowerCase().includes('unable') ? 'system-template-error' : 'system-template-status'}>{notificationsStatus}</div>}
    <section className="system-template-section" aria-label="Search Delivery Reminders">
      <h4>Search Delivery Reminders</h4>
      <TemplateSwitch checked={notifications.search_delivery_reminders?.enabled !== false} disabled={notificationsSaving}
        onChange={checked => updateSearchDeliveryReminderSetting('enabled', checked)}>Enable search delivery reminders</TemplateSwitch>
      <div className="system-template-fields system-template-fields--numbers">
        <label className="system-field">Reminder interval (days)
          <input className="input" type="number" min="1" max="365" value={notifications.search_delivery_reminders?.interval_days ?? 7}
            onChange={e => updateSearchDeliveryReminderSetting('interval_days', e.target.value)} />
        </label>
        <label className="system-field">Scheduler check (seconds)
          <input className="input" type="number" min="300" max="86400" value={notifications.search_delivery_reminders?.loop_seconds ?? 3600}
            onChange={e => updateSearchDeliveryReminderSetting('loop_seconds', e.target.value)} />
        </label>
        <label className="system-field">Batch size
          <input className="input" type="number" min="1" max="500" value={notifications.search_delivery_reminders?.batch_size ?? 25}
            onChange={e => updateSearchDeliveryReminderSetting('batch_size', e.target.value)} />
        </label>
      </div>
    </section>
    <section className="system-template-section" aria-label="Consent Notifications">
      <h4>Consent Notifications</h4>
      <div className="system-template-switches">
        <TemplateSwitch checked={notifications.consent_notifications?.completed_email_enabled !== false} disabled={notificationsSaving}
          onChange={checked => updateConsentNotificationSetting('completed_email_enabled', checked)}>Email analyst on completion</TemplateSwitch>
        <TemplateSwitch checked={notifications.consent_notifications?.weekly_pending_enabled !== false} disabled={notificationsSaving}
          onChange={checked => updateConsentNotificationSetting('weekly_pending_enabled', checked)}>Weekly pending summary</TemplateSwitch>
      </div>
      <div className="system-template-fields">
        <label className="system-field">Weekly summary day
          <select className="input" value={String(notifications.consent_notifications?.weekly_weekday ?? 4)}
            onChange={e => updateConsentNotificationSetting('weekly_weekday', e.target.value)}>
            {weekdayOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="system-field">Timezone
          <input className="input" value={notifications.consent_notifications?.weekly_timezone || 'UTC'}
            onChange={e => updateConsentNotificationSetting('weekly_timezone', e.target.value)} />
        </label>
        <label className="system-field">Summary hour
          <input className="input" type="number" min="0" max="23" value={notifications.consent_notifications?.weekly_hour ?? 8}
            onChange={e => updateConsentNotificationSetting('weekly_hour', e.target.value)} />
        </label>
        <label className="system-field">Summary minute
          <input className="input" type="number" min="0" max="59" value={notifications.consent_notifications?.weekly_minute ?? 0}
            onChange={e => updateConsentNotificationSetting('weekly_minute', e.target.value)} />
        </label>
      </div>
    </section>
    <section className="system-template-section" aria-label="Email Templates">
      <h4>Email Templates</h4>
      {sortedCategories(emailGrouped).map(category => <div className="system-template-category" key={category}>
        <h5>{category}</h5>
        <div className="system-template-list">
          {emailGrouped[category].map(([key, meta]) => <NotificationTemplateRow key={key}
            label={meta?.label || key.replace(/_/g, ' ')} enabled={meta?.enabled !== false} disabled={notificationsSaving}
            onEnabledChange={checked => updateEmailEventEnabled(key, checked)}
            subject={meta?.subject || ''} onSubjectChange={value => updateEmailEventSubject(key, value)}
            body={meta?.body || ''} onBodyChange={value => updateEmailEventBody(key, value)}
            variables={emailPlaceholdersByEvent[key] || '{app_name}'} />)}
        </div>
      </div>)}
    </section>
    <section className="system-template-section" aria-label="Teams Messages">
      <h4>Teams Messages</h4>
      <label className="system-template-field system-field">Teams Webhook URL
        <div className="system-template-add">
          <input className="input" type="password" value={notifications.teams?.webhook_url || ''}
            onChange={e => updateTeamsWebhook(e.target.value)}
            placeholder={notifications.teams?.webhook_configured ? 'Saved webhook' : ''}
            disabled={notifications.teams?.has_env_override || notificationsSaving} />
          {notifications.teams?.webhook_configured && !notifications.teams?.has_env_override && <button type="button" className="btn secondary" disabled={notificationsSaving} onClick={clearTeamsWebhook}>Remove</button>}
        </div>
      </label>
      {notifications.teams?.has_env_override && <span className="system-template-status">Managed by server</span>}
      {sortedCategories(teamsGrouped).map(category => <div className="system-template-category" key={category}>
        <h5>{category}</h5>
        <div className="system-template-list">
          {teamsGrouped[category].map(([key, meta]) => <NotificationTemplateRow key={key}
            label={meta?.label || key.replace(/_/g, ' ')} enabled={!!meta?.enabled} disabled={notificationsSaving}
            onEnabledChange={checked => updateEventEnabled(key, checked)}
            body={meta?.template || ''} onBodyChange={value => updateEventTemplate(key, value)}
            variables={teamsPlaceholdersByEvent[key] || ''} />)}
        </div>
      </div>)}
    </section>
  </section>
}

function NotificationTemplateRow({ label, enabled, onEnabledChange, subject, onSubjectChange, body, onBodyChange, variables, disabled }) {
  const [expanded, setExpanded] = useState(false)
  const editorId = useId()
  return <div className="system-template-event">
    <div className="system-template-row">
      <div className="system-template-row__content">
        <TemplateSwitch checked={enabled} onChange={onEnabledChange} disabled={disabled}>{label}</TemplateSwitch>
        {subject !== undefined && <div className="system-template-row__subject system-template-row__subject--indent">{subject}</div>}
      </div>
      <button type="button" className="icon-button" aria-label={(expanded ? 'Collapse ' : 'Edit ') + label}
        title={(expanded ? 'Collapse ' : 'Edit ') + label} aria-expanded={expanded} aria-controls={editorId}
        onClick={() => setExpanded(current => !current)}>
        {expanded ? <ChevronUp size={17} aria-hidden="true" /> : <Pencil size={17} aria-hidden="true" />}
      </button>
    </div>
    {expanded && <div id={editorId} className="system-template-event__editor">
      {onSubjectChange && <label className="system-template-field system-field">Subject
        <input className="input" value={subject} disabled={disabled} onChange={e => onSubjectChange(e.target.value)} />
      </label>}
      <label className="system-template-field system-field">{onSubjectChange ? 'Body' : 'Message'}
        <textarea className="input" rows={onSubjectChange ? 5 : 3} value={body} disabled={disabled} onChange={e => onBodyChange(e.target.value)} />
      </label>
      {variables && <details className="system-template-variables"><summary>Variables</summary><code>{variables}</code></details>}
    </div>}
  </div>
}
