import useTemplateCreationRequest from '../components/useTemplateCreationRequest.js'
import { useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import Modal from '../components/Modal.jsx'

export default function SystemPreservationTemplatesPanel({ apiBase, sources = [] }) {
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
  return <section className="card system-settings-panel" style={{ marginBottom: 16 }}>
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <h3>Preservation Templates</h3>
      <button type="button" className="btn" onClick={() => { setError(''); setEditing({ name: '', description: '', sources: [] }) }}><Plus size={16} /> New Template</button>
    </div>

    {error && !editing && <div className="alert error">{error}</div>}
    <div className="table-scroll"><table className="table"><thead><tr><th>Name</th><th>Sources</th><th>Description</th><th>Actions</th></tr></thead>
      <tbody>{templates.map(template => <tr key={template.id}>
        <td>{template.name}</td><td>{template.sources.map(key => sources.find(source => source.key === key)?.label || key).join(', ')}</td><td>{template.description || '�'}</td>
        <td><button type="button" className="icon-button" aria-label={'Edit ' + template.name} onClick={() => { setError(''); setEditing({ ...template, sources: [...template.sources] }) }}><Pencil size={17} /></button></td>
      </tr>)}{!templates.length && <tr><td colSpan={4}>No preservation templates yet.</td></tr>}</tbody></table></div>
    <Modal open={!!editing} title={editing?.id ? 'Edit Preservation Template' : 'New Preservation Template'} width={620} onClose={() => { if (!busy) setEditing(null) }}
      footer={<div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}><button type="button" className="btn secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</button><button type="submit" form="preservation-template-form" className="btn" disabled={busy || !editing?.sources.length}>{busy ? 'Saving...' : 'Save Template'}</button></div>}>
      {editing && <form id="preservation-template-form" className="named-hold-form" onSubmit={save}>
        <label className="system-field">Template name<input className="input" required maxLength={255} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
        <label className="system-field">Instructions / description<textarea className="input" rows={3} value={editing.description} onChange={event => setEditing({ ...editing, description: event.target.value })} /></label>
        <fieldset><legend>Preservation sources</legend>
          {sources.filter(source => source.enabled || editing.sources.includes(source.key)).map(source => <label key={source.key} style={{ marginBottom: 8 }} className="system-toggle-field">
            <input type="checkbox" checked={editing.sources.includes(source.key)} onChange={event => setEditing({ ...editing, sources: event.target.checked ? [...editing.sources, source.key] : editing.sources.filter(key => key !== source.key) })} />{source.label}{!source.enabled ? ' (disabled � remove before saving)' : ''}
          </label>)}
        </fieldset>
        {error && <div className="alert error">{error}</div>}
      </form>}
    </Modal>
  </section>
}
