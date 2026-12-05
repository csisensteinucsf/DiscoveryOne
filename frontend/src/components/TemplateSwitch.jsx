export default function TemplateSwitch({ checked, onChange, disabled = false, children }) {
  return <button type="button" role="switch" aria-checked={!!checked} disabled={disabled}
    className="system-template-switch" onClick={() => onChange(!checked)}>
    <span className="system-template-switch__track" aria-hidden="true"><span /></span>
    <span>{children}</span>
  </button>
}
