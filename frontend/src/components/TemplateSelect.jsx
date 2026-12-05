import { useNavigate } from 'react-router-dom'
import { useConfirm } from './ConfirmProvider.jsx'
import { CREATE_TEMPLATE_VALUE, selectTemplateOption } from './templateNavigation.js'

export default function TemplateSelect({ templateType, children, onChange, ...props }) {
  const confirm = useConfirm()
  const navigate = useNavigate()

  return (
    <select {...props} onChange={event => {
      const value = event.target.value
      // Keep the previous selection while the confirmation is open or cancelled.
      event.target.value = String(props.value ?? '')
      void selectTemplateOption({
        value, templateType, confirm, navigate,
        onSelect: () => {
          event.target.value = value
          onChange?.(event)
        },
      })
    }}>
      {children}
      <option value={CREATE_TEMPLATE_VALUE}>Create new...</option>
    </select>
  )
}
