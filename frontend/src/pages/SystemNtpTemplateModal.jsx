import { X } from 'lucide-react'
import Modal from '../components/Modal.jsx'
import RichTextEditor from '../components/RichTextEditor.jsx'
import TemplateSwitch from '../components/TemplateSwitch.jsx'

export default function SystemNtpTemplateModal({
  open, editingTemplate, closeTemplateModal, saveTemplate, templateSaving,
  templateForm, setTemplateForm, canManageNtp, formatGroupLabel, ntpGroupOptions,
  removeTemplateGroup, ntpSelectedGroup, setNtpSelectedGroup, addSelectedTemplateGroup,
  userGroup, captureTemplateSelection, setShowVarModal, templateBodyRef,
  templateSelectionRef, templateStatus,
}) {
  if (!open) return null
  const availableGroups = ntpGroupOptions.filter(option => !templateForm.groups.includes(option))
  const canAddGroup = availableGroups.includes(ntpSelectedGroup)
  return <Modal open title={editingTemplate ? 'Edit NTP Template' : 'New NTP Template'}
    onClose={templateSaving ? undefined : closeTemplateModal} dismissOnBackdrop={false}
    width={900} bodyStyle={{ maxHeight: '72vh', overflowY: 'auto' }}
    footer={<>
      <button type="button" className="btn secondary" onClick={closeTemplateModal} disabled={templateSaving}>Cancel</button>
      <button type="button" className="btn primary" onClick={saveTemplate} disabled={templateSaving}>{templateSaving ? 'Saving...' : 'Save Template'}</button>
    </>}>
    <div className="ntp-template-editor system-template-editor">
      <div className="system-template-fields">
        <label>Template name
          <input className="input" value={templateForm.name} disabled={templateSaving} onChange={e => setTemplateForm(prev => ({ ...prev, name: e.target.value }))} />
        </label>
        <label>Subject
          <input className="input" value={templateForm.subject} disabled={templateSaving} onChange={e => setTemplateForm(prev => ({ ...prev, subject: e.target.value }))} />
        </label>
        <label className="system-template-fields__full">Description
          <textarea className="input" rows={2} value={templateForm.description} disabled={templateSaving}
            onChange={e => setTemplateForm(prev => ({ ...prev, description: e.target.value }))} />
        </label>
        <label className="system-template-fields__full">CC recipients (comma separated)
          <input className="input" value={templateForm.cc} disabled={templateSaving} onChange={e => setTemplateForm(prev => ({ ...prev, cc: e.target.value }))} />
        </label>
      </div>
      <div className="system-template-switches">
        <TemplateSwitch checked={!!templateForm.is_default} disabled={templateSaving}
          onChange={checked => setTemplateForm(prev => ({ ...prev, is_default: checked }))}>Default template</TemplateSwitch>
        <TemplateSwitch checked={!!templateForm.high_importance} disabled={templateSaving}
          onChange={checked => setTemplateForm(prev => ({ ...prev, high_importance: checked }))}>High importance</TemplateSwitch>
      </div>
      <section className="system-template-section" aria-label="Template access">
        <h4>Group access</h4>
        {canManageNtp ? <>
          {!!templateForm.groups.length && <div className="system-template-selected-groups" role="list" aria-label="Groups with template access">
            {templateForm.groups.map(option => <span key={option} className="system-template-selected-group" role="listitem">
              {formatGroupLabel(option)}
              <button type="button" className="icon-button" disabled={templateSaving}
                aria-label={'Remove access for ' + formatGroupLabel(option)} title={'Remove access for ' + formatGroupLabel(option)}
                onClick={() => removeTemplateGroup(option)}><X size={14} aria-hidden="true" /></button>
            </span>)}
          </div>}
          <div className="system-template-add">
            <select className="input" aria-label="Existing group" value={canAddGroup ? ntpSelectedGroup : ''}
              disabled={templateSaving || !availableGroups.length} onChange={e => setNtpSelectedGroup(e.target.value)}>
              <option value="">{availableGroups.length ? 'Select existing group' : (ntpGroupOptions.length ? 'All groups added' : 'No existing groups')}</option>
              {availableGroups.map(option => <option key={option} value={option}>{formatGroupLabel(option)}</option>)}
            </select>
            <button type="button" className="btn secondary" disabled={templateSaving || !canAddGroup} onClick={addSelectedTemplateGroup}>Add Group</button>
          </div>
        </> : <span className="muted">{formatGroupLabel(userGroup) || 'Your group'}</span>}
      </section>
      <section className="system-template-section ntp-template-editor__message" aria-label="Notice message">
        <div className="system-template-section__heading">
          <h4>Notice message</h4>
          <button type="button" className="btn secondary" disabled={templateSaving} onClick={e => {
            e.preventDefault(); captureTemplateSelection(); setShowVarModal(true)
          }}>Insert variable</button>
        </div>
        <RichTextEditor value={templateForm.body} ariaLabel="Notice message" placeholder=""
          onChange={html => setTemplateForm(prev => ({ ...prev, body: html }))}
          editorRef={templateBodyRef} onSelectionChange={range => { templateSelectionRef.current = range }} />
      </section>
      {templateStatus && <p role="alert" className="system-template-error">{templateStatus}</p>}
    </div>
  </Modal>
}
