import TemplateSwitch from '../components/TemplateSwitch.jsx'
import useTemplateCreationRequest from '../components/useTemplateCreationRequest.js'
import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import Modal from '../components/Modal.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { DeleteIconButton, EditIconButton } from '../components/RowActionIconButton.jsx'

export default function SystemPreservationTemplatesPanel({ apiBase, sources = [] }) {
  const confirm = useConfirm()
  const [templates, setTemplates] = useState([])
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useTemplateCreationRequest('preservation_templates', () => { setError(''); setEditing({ name: '', description: '', sources: [] }) })
  const load = async () => {
    try {
      const response = await fetch(apiBase + '/preservation/templates', { credentials: 'include' })
      if (!response.ok) throw new Error('Unable to load preservation templates.')
      setTemplates(await response.json())
    } catch (err) { setError(err.message) }
  }
  useEffect(() => { load() }, [apiBase])
  const save = async event => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(apiBase + '/preservation/templates' + (editing.id ? '/' + editing.id : ''), {
        method: editing.id ? 'PUT' : 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editing),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Unable to save preservation template.')
      setEditing(null)
      await load()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const deleteTemplate = async template => {
    if (!await confirm({ title: 'Delete preservation template', description: 'Delete "' + template.name + '"? Templates assigned to holds cannot be deleted.', destructive: true, confirmLabel: 'Delete' })) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(apiBase + '/preservation/templates/' + encodeURIComponent(template.id), { method: 'DELETE', credentials: 'include' })
      const result = await response.json()
      if (!response.ok || !result.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Unable to delete preservation template.')
      setTemplates(current => current.filter(item => item.id !== template.id))
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const sourceOptions = [...sources, ...(editing?.sources || []).filter(key => !sources.some(source => source.key === key)).map(key => ({ key, label: key, enabled: false }))]
  const invalidSources = editing?.sources.some(key => !sourceOptions.some(source => source.key === key && source.enabled))
  return <section className="card system-template-panel">
    <div className="system-panel-heading">
      <h3>Preservation Templates</h3>
      <button type="button" className="btn primary" onClick={() => { setError(''); setEditing({ name: '', description: '', sources: [] }) }}><Plus size={16} /> New Template</button>
    </div>
    {error && !editing && <div className="alert error">{error}</div>}
    <div className="system-template-list" role="list">
      {templates.map(template => <div className="system-template-row" key={template.id} role="listitem">
        <div className="system-template-row__content">
          <div className="system-template-row__title"><strong>{template.name}</strong></div>
          {template.description && <div className="system-template-row__subject">{template.description}</div>}
          <div className="system-template-row__meta">{template.sources.map(key => sources.find(source => source.key === key)?.label || key).join(', ')}</div>
        </div>
        <div className="system-template-row__actions">
          <EditIconButton label={'Edit ' + template.name} disabled={busy} onClick={() => { setError(''); setEditing({ ...template, sources: [...template.sources] }) }} />
          <DeleteIconButton label={'Delete ' + template.name} disabled={busy} onClick={() => deleteTemplate(template)} />
        </div>
      </div>)}
      {!templates.length && <p className="muted">No preservation templates yet.</p>}
    </div>
    <Modal open={!!editing} title={editing?.id ? 'Edit Preservation Template' : 'New Preservation Template'} width={760} dismissOnBackdrop={false}
      bodyStyle={{ maxHeight: '72vh', overflowY: 'auto' }} onClose={() => { if (!busy) setEditing(null) }}
      footer={<><button type="button" className="btn secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</button><button type="submit" form="preservation-template-form" className="btn primary" disabled={busy || !editing?.sources.length || invalidSources}>{busy ? 'Saving...' : 'Save Template'}</button></>}>
      {editing && <form id="preservation-template-form" className="system-template-editor" onSubmit={save}>
        <div className="system-template-fields">
          <label className="system-template-fields__full">Template name<input className="input" required maxLength={255} value={editing.name} disabled={busy} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
          <label className="system-template-fields__full">Description<textarea className="input" rows={3} value={editing.description} disabled={busy} onChange={event => setEditing({ ...editing, description: event.target.value })} /></label>
        </div>
        <section className="system-template-section" aria-label="Preservation sources">
          <h4>Preservation sources</h4>
          <div className="system-template-switches">
            {sourceOptions.filter(source => source.enabled || editing.sources.includes(source.key)).map(source => <TemplateSwitch key={source.key} disabled={busy} checked={editing.sources.includes(source.key)}
              onChange={checked => setEditing(current => ({ ...current, sources: checked ? [...current.sources, source.key] : current.sources.filter(key => key !== source.key) }))}>
              {source.label}{!source.enabled ? ' (disabled - remove before saving)' : ''}
            </TemplateSwitch>)}
          </div>
          {!sourceOptions.some(source => source.enabled) && <p className="muted">Enable preservation sources in System before creating a template.</p>}
        </section>
        {error && <div className="alert error">{error}</div>}
      </form>}
    </Modal>
  </section>
}
