export const CREATE_TEMPLATE_VALUE = '__create_new_template__'

const templateViews = {
  ntp: 'ntp',
  preservation: 'preservation_templates',
  matter: 'case_templates',
}

export async function selectTemplateOption({ value, templateType, onSelect, confirm, navigate }) {
  if (value !== CREATE_TEMPLATE_VALUE) {
    onSelect()
    return
  }
  const view = templateViews[templateType]
  if (!view) throw new Error(`Unknown template type: ${templateType}`)
  const accepted = await confirm({
    title: 'Create new template',
    description: 'Would you like to leave this screen to create a new template?',
    confirmLabel: 'Yes',
    cancelLabel: 'No',
  })
  if (accepted) navigate(`/system?section=templates&view=${view}&create=1`)
}
