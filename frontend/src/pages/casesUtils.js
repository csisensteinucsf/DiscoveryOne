export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i
export const isValidEmail = (value) => EMAIL_REGEX.test((value || '').trim())
export const defaultCaseForm = (closureNagDays = 180) => ({
  case_template_id: '',
  name: '',
  legal_case_name: '',
  servicenow_inc_number: '',
  claimant: '',
  matter_number: '',
  campus: '',
  matter_type: '',
  matter_type_other: '',
  internal_counsel: '',
  outside_counsel: '',
  description: '',
  start_date: '',
  requestor: '',
  analyst_id: '',
  additional_requestors: '',
  closure_nag_days: closureNagDays,
  closed: false,
  is_private: false,
  is_test_case: false,
  custom_fields: {},
})
const formControls = (formElement) => Array.from(formElement?.elements || [])
  .filter(control => typeof control?.checkValidity === 'function')

export const findMissingRequiredControls = (formElement) => formControls(formElement)
  .filter(control => control.required && !control.disabled && control.validity?.valueMissing)

export const findInvalidFormControls = (formElement) => formControls(formElement)
  .filter(control => !control.disabled && !control.checkValidity())

export const optionalDateValue = (value) => {
  const normalized = String(value ?? '').trim()
  return normalized || null
}


export const looksLikeEmail = (value) => EMAIL_REGEX.test((value || '').trim())

export const toSentenceCase = (value) => {
  const t = (value || '').trim()
  if (!t) return ''
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
}

export const firstToken = (value) => {
  const v = (value || '').trim()
  if (!v) return ''
  const [token] = v.split(/[.@\s_-]+/).filter(Boolean)
  return token || v
}

export const nameFromEmail = (value) => {
  const email = (value || '').trim()
  if (!email) return ''
  const local = (email.split('@')[0] || '').trim()
  if (!local) return ''
  const parts = local.split(/[._\s-]+/).filter(Boolean)
  if (!parts.length) return ''
  const [first, ...rest] = parts
  const firstName = toSentenceCase(first)
  const lastName = rest.map(toSentenceCase).join(' ')
  return [firstName, lastName].filter(Boolean).join(' ')
}

export const normalizeGroupValue = (value) => (value || '').trim().toLowerCase()
export const formatGroupLabel = (value) => {
  const normalized = normalizeGroupValue(value)
  if (!normalized) return ''
  return normalized
    .split(' ')
    .filter(Boolean)
    .map(part => (part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ')
}

export const formatUserName = (person) => {
  if (!person) return ''
  const first = toSentenceCase(person.first_name || '')
  const last = toSentenceCase(person.last_name || '')
  if (first && last) return `${first} ${last}`
  if (first) return first
  if (last) return last
  const username = (person.username || '').trim()
  if (username && !looksLikeEmail(username)) return toSentenceCase(username)
  const fromEmail = nameFromEmail(person.email || username)
  return fromEmail
}

export const displayNameFromEmail = (email, lookup) => {
  const key = (email || '').trim().toLowerCase()
  if (!key) return ''
  const user = lookup.get(key)
  const name = formatUserName(user)
  if (name) return name
  const derived = nameFromEmail(key)
  return derived || ''
}



// Show the new column once for existing saved layouts; respect explicit choices thereafter.
export function resolveCaseColumns(preferences, defaults) {
  const saved = preferences?.visible_columns
  if (!Array.isArray(saved)) return defaults
  if (preferences.matter_type_column_initialized || saved.includes('matter_type')) return saved
  return defaults.filter(key => key === 'matter_type' || saved.includes(key))
}
