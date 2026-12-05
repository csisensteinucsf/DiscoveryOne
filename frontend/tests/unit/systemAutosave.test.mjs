import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as systemUtils from '../../src/pages/systemUtils.js'
import { normalizeCaseNamingMode } from '../../src/pages/setupCatalog.js'
import { preservationSourceKey } from '../../src/pages/preservationCatalog.js'
import { normalizeTicketWorkflowMetadataSchema } from '../../src/pages/ticketWorkflowCatalog.js'

test('routine system settings write only after hydration and persist the selected change', async () => {
  const source = readFileSync(new URL('../../src/pages/useSystemConfigurationWorkflow.js', import.meta.url), 'utf8')
    .replace(/import[\s\S]*?from ['"][^'"]+['"]/g, '').replace('export function useSystemConfigurationWorkflow', 'function useSystemConfigurationWorkflow')
  let cursor = 0
  const slots = []
  const useState = initial => {
    const i = cursor++
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
    return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
  }
  const requests = []
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    requests.push({ url, body })
    return { ok: true, json: async () => ({ ...body, case_naming: { mode: body.mode }, case_status: body }) }
  }
  const context = {
    ...systemUtils, normalizeCaseNamingMode, preservationSourceKey, normalizeTicketWorkflowMetadataSchema,
    useState, useMemo: fn => fn(), useCallback: fn => fn, fetch, invalidateSystemSettingsCache: () => {},
  }
  const hook = new Function(...Object.keys(context), source + '\nreturn useSystemConfigurationWorkflow;')(...Object.values(context))
  const render = () => { cursor = 0; return hook({ apiBase: '/api', isSysAdmin: true }) }
  await render().savePreservationSources([])
  assert.equal(requests.length, 0)
  render().applyConfigurationSettings({
    case_naming: { mode: 'legal_case_name' }, case_status: { ntp_ack_days: 7, consent_received_days: 12 },
    preservation_sources: systemUtils.BUILT_IN_PRESERVATION.map(([key, label, enabled]) => ({ key, label, enabled, built_in: true })),
  })
  assert.equal(requests.length, 0)
  const next = render().preservationSourcePayload.map(item => item.key === 'gdrive' ? { ...item, enabled: true } : item)
  assert.equal(await render().savePreservationSources(next), true)
  assert.equal(render().preservationSourcePayload.find(item => item.key === 'gdrive').enabled, true)
  await render().saveCaseNaming('created_date')
  assert.equal(render().caseNamingMode, 'created_date')
  render().updateCaseStatusSetting('ntp_ack_days', '')
  await render().saveCaseStatusSettings()
  assert.equal(requests.length, 2)
  render().updateCaseStatusSetting('ntp_ack_days', '15')
  await render().saveCaseStatusSettings()
  assert.deepEqual(requests.at(-1).body, { ntp_ack_days: 15, consent_received_days: 12 })
})
