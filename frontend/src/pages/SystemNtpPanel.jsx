import { Copy, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DeleteIconButton, EditIconButton } from '../components/RowActionIconButton.jsx'
import TemplateSwitch from '../components/TemplateSwitch.jsx'

export default function SystemNtpPanel({
  titleStyle, isSysAdmin, canManageNtp, ntpSettings, setNtpSettings, saveNtpSettings,
  ntpSettingsSaving, ntpSettingsStatus, ntpTemplates, ntpTemplatesLoading,
  openTemplateModal, copyTemplate, deleteTemplate, templateAccessible, templateDeletable, formatGroupLabel,
}) {
  return <section className="card system-template-panel system-ntp-panel">
    <div className="system-panel-heading">
      <h3 style={{ ...titleStyle, marginBottom: 0 }}>NTP Templates</h3>
      <button type="button" className="btn primary" onClick={() => openTemplateModal(null)}>
        <Plus size={16} aria-hidden="true" /> New Template
      </button>
    </div>
    {isSysAdmin && <section className="system-template-section" aria-label="NTP Settings">
      <div className="system-template-section__heading">
        <h4>NTP Settings</h4>
        <button type="button" className="btn secondary" onClick={saveNtpSettings} disabled={ntpSettingsSaving}>
          {ntpSettingsSaving ? 'Saving...' : 'Save NTP Settings'}
        </button>
      </div>
      <Link to="/system?section=organization&view=branding" className="system-template-status">Public URL settings</Link>
      <div className="system-template-fields">
        <label>Archive BCC address
          <input className="input" type="email" value={ntpSettings.archive_bcc_address || ''}
            onChange={e => setNtpSettings(prev => ({ ...prev, archive_bcc_address: e.target.value }))} />
        </label>
      </div>
      <TemplateSwitch checked={!!ntpSettings.archive_copy_required}
        onChange={checked => setNtpSettings(prev => ({ ...prev, archive_copy_required: checked }))}>
        Require archive copy delivery
      </TemplateSwitch>
      <div className="system-template-fields system-template-fields--numbers">
        <label>Reminder interval (days)
          <input className="input" type="number" min="1" max="365" value={ntpSettings.reminder_interval_days ?? 14}
            onChange={e => setNtpSettings(prev => ({ ...prev, reminder_interval_days: e.target.value }))} />
        </label>
        <label>Reminder duration (days)
          <input className="input" type="number" min="1" max="3650" value={ntpSettings.reminder_duration_days ?? 90}
            onChange={e => setNtpSettings(prev => ({ ...prev, reminder_duration_days: e.target.value }))} />
        </label>
        <label>Scheduler check (seconds)
          <input className="input" type="number" min="30" max="86400" value={ntpSettings.reminder_loop_seconds ?? 900}
            onChange={e => setNtpSettings(prev => ({ ...prev, reminder_loop_seconds: e.target.value }))} />
        </label>
      </div>
      {ntpSettingsStatus && <div className="system-template-status" role="status">{ntpSettingsStatus}</div>}
    </section>}
    <section className="system-template-section" aria-label="Saved NTP templates" aria-busy={ntpTemplatesLoading}>
      {ntpTemplatesLoading && <span className="muted" role="status">Loading...</span>}
      {!ntpTemplates.length && !ntpTemplatesLoading && <p className="muted">
        {canManageNtp ? 'No templates created yet.' : 'No templates are currently assigned to your group.'}
      </p>}
      <div className="system-template-list" role="list">
        {ntpTemplates.map(tpl => <div className="system-template-row" key={tpl.id} role="listitem">
          <div className="system-template-row__content">
            <div className="system-template-row__title"><strong>{tpl.name}</strong>
              {tpl.is_default && <span className="system-template-default">Default</span>}
            </div>
            <div className="system-template-row__subject">{tpl.subject}</div>
            <div className="system-template-row__meta">
              {canManageNtp && <span>{tpl.groups?.length ? tpl.groups.map(formatGroupLabel).join(', ') : 'Admins/analysts only'}</span>}
              {tpl.updated_at && <time dateTime={tpl.updated_at}>{new Date(tpl.updated_at).toLocaleString()}</time>}
            </div>
          </div>
          <div className="system-template-row__actions">
            {templateAccessible(tpl) && <>
              <EditIconButton label={'Edit ' + tpl.name} onClick={() => openTemplateModal(tpl)} />
              <button type="button" className="icon-button" aria-label={'Copy ' + tpl.name} title={'Copy ' + tpl.name} onClick={() => copyTemplate(tpl)}><Copy size={17} aria-hidden="true" /></button>
            </>}
            {templateDeletable(tpl) && <DeleteIconButton label={'Delete ' + tpl.name} onClick={() => deleteTemplate(tpl)} />}
            {!templateAccessible(tpl) && !templateDeletable(tpl) && <span className="muted">No access</span>}
          </div>
        </div>)}
      </div>
    </section>
  </section>
}
