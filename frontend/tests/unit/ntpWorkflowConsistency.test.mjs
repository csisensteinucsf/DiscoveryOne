import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { defaultNtpTemplateId } from '../../src/pages/caseDetailNtpUtils.js'
import { summarizeHoldPreservation, visibleHoldPreservation } from '../../src/pages/namedHoldBulkStatus.js'

test('an unavailable hold template is never silently replaced with a default', () => {
  const options = [{ id: 1, name: 'Default', is_default: true }, { id: 2, name: 'Hold notice' }]
  assert.equal(defaultNtpTemplateId(options, { ntp_template_name: 'Hold notice' }), 2)
  assert.equal(defaultNtpTemplateId(options, { ntp_template_name: 'Deleted template' }), null)
  assert.equal(defaultNtpTemplateId(options, {}), 1)
})

test('preservation source summary accounts for all mixed statuses', () => {
  const summary = summarizeHoldPreservation({ active: 8, pending: 1, failed: 1, released: 2, not_started: 3 })
  assert.equal(summary.status, 'failed')
  assert.equal(summary.breakdown, '8 active, 1 pending, 1 failed, 2 released, 3 not started')
  assert.deepEqual(summarizeHoldPreservation({ not_started: 4 }), { status: 'not_started', breakdown: '4 not started' })
})

test('send notices initializes reminders from the fetched settings and refreshes the parent on success', async () => {
  const { readNtpOutsideCounselHistory, mergeNtpOutsideCounselHistory, NTP_VARIABLE_DEFAULTS } = await import('../../src/pages/caseDetailUtils.js')
  const helpers = await import('../../src/pages/caseDetailNtpUtils.js')
  const source = readFileSync(new URL('../../src/pages/useCaseDetailNtpWorkflow.js', import.meta.url), 'utf8')
    .replace(/import[\s\S]*?from ['"][^'"]+['"]/g, '')
    .replace('export function useCaseDetailNtpWorkflow', 'function useCaseDetailNtpWorkflow')
  const slots = []
  let cursor = 0, refreshed = 0, sentPayload
  const useState = initial => {
    const index = cursor++
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
    return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next }]
  }
  const useRef = initial => { const index = cursor++; return slots[index] ||= { current: initial } }
  const hold = { id: 7, status: 'active', ntp_template_name: 'Renamed', custodians: [{ custodian_id: 11, membership_id: 8, ntp_status: 'not sent' }] }
  const fetch = async (url, init) => {
    let data
    if (url.endsWith('/ntp/defaults')) data = { reminder_interval_days: 7, reminder_duration_days: 120 }
    else if (url.endsWith('/ntp/templates')) data = [{ id: 2, name: 'Renamed' }, { id: 3, name: 'Reminder', is_default_reminder: true }]
    else if (url.endsWith('/holds')) data = { holds: [hold] }
    else if (url.includes('/ntp/reminders')) data = []
    else if (url.endsWith('/ntp/send')) { sentPayload = JSON.parse(init.body); data = { sent: 1 } }
    else throw Error('Unexpected request ' + url)
    return { ok: true, json: async () => data }
  }
  const context = {
    useState, useRef, useEffect: () => {}, useMemo: fn => fn(), useCallback: fn => fn,
    NTP_VARIABLE_DEFAULTS, readNtpOutsideCounselHistory: () => [],
    mergeNtpOutsideCounselHistory, writeNtpOutsideCounselHistory: () => {},
    REMINDER_INTERVAL_DEFAULT: 14, REMINDER_DURATION_DEFAULT: 90,
    ...helpers, useCaseDetailNtpHistory: () => ({}), useCaseDetailNtpReminderWorkflow: () => ({}), fetch,
  }
  const hook = new Function(...Object.keys(context), source + '\nreturn useCaseDetailNtpWorkflow')( ...Object.values(context))
  const render = () => { cursor = 0; return hook({
    apiBase: '/api', caseId: 1, caseData: {}, custodians: [{ id: 11, name: 'Test' }],
    onNtpSent: async () => { refreshed++ }, isTech: false, showToast: () => {},
  }) }
  await render().openSendNtpForHold({ id: 7, ntp_template_name: 'Old name' })
  assert.equal(render().selectedTemplateId, 2)
  assert.equal(render().reminderIntervalDays, 7)
  assert.equal(render().reminderDurationDays, 120)
  render().toggleNtpSelection(11, true)
  await render().sendNtpNotices()
  assert.equal(sentPayload.case_hold_id, 7)
  assert.equal(sentPayload.reminder_interval_days, 7)
  assert.equal(sentPayload.reminder_duration_days, 120)
  assert.equal(refreshed, 1)
})


test('saving a template without an acknowledgment link requires acceptance and preserves the draft on cancel', async () => {
  const source = readFileSync(new URL('../../src/pages/useSystemNtpTemplates.js', import.meta.url), 'utf8')
    .replace(/import[\s\S]*?from ['"][^'"]+['"]/g, '')
    .replace('export function useSystemNtpTemplates', 'function useSystemNtpTemplates')
  const slots = []
  let cursor = 0, accepted = false, prompts = 0
  const writes = []
  const context = {
    useState: initial => {
      const i = cursor++
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
    },
    useRef: initial => { const i = cursor++; return slots[i] ||= { current: initial } },
    useCallback: fn => fn,
    useEffect: () => {},
    useConfirm: () => async () => { prompts++; return accepted },
    fetch: async (_url, init) => {
      if (init.method === 'POST' || init.method === 'PUT') writes.push(JSON.parse(init.body))
      return { ok: true, json: async () => [] }
    },
  }
  const hook = new Function(...Object.keys(context), source + '\nreturn useSystemNtpTemplates')(...Object.values(context))
  const render = () => { cursor = 0; return hook({
    apiBase: '/api', canManageNtp: true, isRequestor: false,
    normalizeGroupValue: value => value, showToast: () => {},
  }) }
  const fill = body => {
    render().openTemplateModal()
    render().setTemplateForm(form => ({ ...form, name: 'Notice', subject: 'Preservation', body }))
  }
  fill('<p>Preserve records</p>')
  await render().saveTemplate()
  assert.equal(prompts, 1)
  assert.equal(writes.length, 0)
  assert.equal(render().showTemplateModal, true)
  assert.equal(render().templateSaving, false)
  assert.equal(render().templateForm.body, '<p>Preserve records</p>')
  accepted = true
  await render().saveTemplate()
  assert.equal(writes[0].body, '<p>Preserve records</p>')
  fill('<p>{{ack_link}}</p>')
  await render().saveTemplate()
  assert.equal(prompts, 2)
  assert.equal(writes[1].body, '<p>{{ack_link}}</p>')
})


test('hold workspace uses only assigned template sources and restores columns when the plan changes', () => {
  const sources = [
    { source_key: 'box', source_label: 'Box', active: 1 },
    { source_key: 'email', source_label: 'Email', pending: 1 },
    { source_key: 'onedrive', source_label: 'OneDrive', not_started: 1 },
    { source_key: 'slack', source_label: 'Slack', pending: 1 },
  ]
  const hold = { source_totals: sources, custodians: [{ preservation_sources: sources }], preservation_plan: { sources: ['email', 'slack'] } }
  const keys = items => items.map(item => item.source_key)
  assert.deepEqual(keys(visibleHoldPreservation(hold).columns), ['email', 'slack'])
  assert.deepEqual(keys(visibleHoldPreservation(hold).totals), ['email', 'slack'])
  hold.preservation_plan.sources.push('box')
  assert.deepEqual(keys(visibleHoldPreservation(hold).columns), ['box', 'email', 'slack'])
  assert.deepEqual(keys(visibleHoldPreservation({ ...hold, preservation_plan: null }).columns), ['box', 'email', 'onedrive', 'slack'])
  const emptyHold = { preservation_source_options: [sources[1], sources[3]] }
  assert.deepEqual(keys(visibleHoldPreservation(emptyHold).columns), ['email', 'slack'])
  assert.equal(sources[0].active, 1)
})
