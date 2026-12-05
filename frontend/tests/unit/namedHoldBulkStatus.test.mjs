import test from 'node:test'
import assert from 'node:assert/strict'
import { applyBulkHoldStatus } from '../../src/pages/namedHoldBulkStatus.js'

test('bulk preservation updates only the selected custodians and hold, with bounded concurrency', async () => {
  const calls = []
  let inFlight = 0
  let peak = 0
  const result = await applyBulkHoldStatus({ apiBase: '/api', caseId: 9, holdId: 22,
    custodianIds: [1, 2, 3, 4, 5, 1], sourceKey: 'email', status: 'active',
    request: async (url, options) => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise(resolve => setImmediate(resolve))
      calls.push({ url, options })
      inFlight--
      return { ok: true }
    } })
  assert.equal(result.updated.length, 5)
  assert.deepEqual(result.failed, [])
  assert.equal(peak, 3)
  assert.deepEqual(calls.map(call => call.url).sort(), [1, 2, 3, 4, 5].map(id => `/api/cases/9/holds/22/custodians/${id}/preservation/email`).sort())
  for (const { options } of calls) {
    assert.equal(options.method, 'PUT')
    assert.equal(options.credentials, 'include')
    assert.deepEqual(JSON.parse(options.body), { status: 'active' })
  }
})

test('bulk updates report individual failures and still attempt every selected custodian', async () => {
  const attempted = []
  const result = await applyBulkHoldStatus({ apiBase: '/api', caseId: 1, holdId: 2,
    custodianIds: [11, 12, 13, 14], sourceKey: 'box', status: 'active',
    request: async url => {
      attempted.push(url)
      if (url.includes('/12/')) return { ok: false, status: 403, json: async () => ({ detail: 'Not editable' }) }
      if (url.includes('/13/')) throw new Error('Connection lost')
      return { ok: true }
    } })
  assert.equal(attempted.length, 4)
  assert.deepEqual(result.updated.map(row => row.custodianId), [11, 14])
  assert.deepEqual(result.failed, [
    { custodianId: 12, ok: false, error: 'Not editable' },
    { custodianId: 13, ok: false, error: 'Connection lost' },
  ])
})

test('bulk Pending and Released use the same automation actions as individual statuses', async () => {
  for (const status of ['pending', 'released']) {
    await applyBulkHoldStatus({ apiBase: '/api', caseId: 1, holdId: 2, custodianIds: [3], sourceKey: 'email', status,
      request: async (url, options) => {
        assert.equal(url, '/api/cases/1/holds/2/custodians/3/preservation/email/automation')
        assert.equal(options.method, 'POST')
        assert.deepEqual(JSON.parse(options.body), { enabled: status === 'pending' })
        return { ok: true }
      } })
  }
})

test('bulk NTP tracking carries Silent reasons and does not call notice sending', async () => {
  await applyBulkHoldStatus({ apiBase: '/api', caseId: 1, holdId: 2, custodianIds: [3, 4], sourceKey: null, status: 'silent', reason: 'Outside scope',
    request: async (url, options) => {
      assert.match(url, /^\/api\/cases\/1\/holds\/2\/custodians\/[34]\/workflow$/)
      assert.deepEqual(JSON.parse(options.body), { ntp_status: 'silent', ntp_not_required_reason: 'Outside scope' })
      return { ok: true }
    } })
})

test('empty selection performs no writes', async () => {
  const result = await applyBulkHoldStatus({ custodianIds: [], request: () => assert.fail('unexpected write') })
  assert.deepEqual(result, { updated: [], failed: [] })
})
