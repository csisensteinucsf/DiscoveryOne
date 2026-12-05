import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyBulkHoldStatus, holdStatusRequest } from '../../src/pages/namedHoldBulkStatus.js'

const source = readFileSync(new URL('../../src/pages/useCaseDetailNamedHolds.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace('export function useCaseDetailNamedHolds', 'function useCaseDetailNamedHolds')

function harness(fetch) {
  const slots = []
  let cursor = 0
  const useState = initial => {
    const index = cursor++
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
    return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }]
  }
  const useRef = initial => { const index = cursor++; return slots[index] ||= { current: initial } }
  const hook = new Function('useState', 'useRef', 'useCallback', 'useEffect', 'fetch', 'applyBulkHoldStatus', 'holdStatusRequest', source + '\nreturn useCaseDetailNamedHolds;')(
    useState, useRef, fn => fn, () => {}, fetch, options => applyBulkHoldStatus({ ...options, request: fetch }), holdStatusRequest)
  return () => { cursor = 0; return hook({ apiBase: '/api', caseId: 1, showToast: () => {} }) }
}
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
const list = { holds: [{ id: 1, status: 'active' }, { id: 2, status: 'active' }], totals: { holds: 2, active: 2 } }

test('deleting a hold removes it and its totals even if an older response arrives afterward', async () => {
  let resolveStale
  let gets = 0
  const render = harness(async (url, init) => {
    if (init.method === 'DELETE') return response({ ok: true })
    assert.equal(init.cache, 'no-store')
    if (++gets === 2) return new Promise(resolve => { resolveStale = resolve })
    // Simulate a stale server/cache list on refresh too.
    return response(list)
  })
  await render().loadNamedHolds()
  const staleLoad = render().loadNamedHolds()
  assert.equal(await render().deleteNamedHold(1), true)
  resolveStale(response(list))
  await staleLoad
  assert.deepEqual(render().namedHolds.map(hold => hold.id), [2])
  assert.equal(render().namedHoldTotals.holds, 1)
  assert.equal(render().namedHoldTotals.active, 1)
})

test('failed deletion retains the row and exposes the server error', async () => {
  const render = harness(async (url, init) => init.method === 'DELETE'
    ? response({ detail: 'Remove assignments first' }, 409) : response(list))
  await render().loadNamedHolds()
  assert.equal(await render().deleteNamedHold(1), false)
  assert.deepEqual(render().namedHolds.map(hold => hold.id), [1, 2])
  assert.equal(render().namedHoldsError, 'Remove assignments first')
})

test('a bulk update refreshes holds once after all writes and reports partial failures', async () => {
  let writes = 0
  let reloads = 0
  const render = harness(async (url, init) => {
    if (!init.method) {
      reloads++
      assert.equal(writes, 3)
      return response(list)
    }
    writes++
    return url.includes('/12/') ? response({ detail: 'Provider unavailable' }, 502) : response({ ok: true })
  })
  const result = await render().bulkUpdateNamedHoldStatus({ holdId: 2, custodianIds: [11, 12, 13], sourceKey: 'email', status: 'active' })
  assert.deepEqual(result.updated.map(row => row.custodianId), [11, 13])
  assert.deepEqual(result.failed.map(row => row.custodianId), [12])
  assert.equal(reloads, 1)
  assert.equal(render().namedHoldBusy, false)
})
