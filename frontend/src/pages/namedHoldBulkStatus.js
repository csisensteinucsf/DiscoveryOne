export function holdStatusRequest({ holdId, custodianId, sourceKey, status, reason = null }) {
  const base = `/${holdId}/custodians/${custodianId}`
  if (!sourceKey) return {
    path: base + '/workflow',
    method: 'PUT',
    body: JSON.stringify({ ntp_status: status, ntp_not_required_reason: reason }),
  }
  const automated = status === 'pending' || status === 'released'
  return {
    path: base + '/preservation/' + encodeURIComponent(sourceKey) + (automated ? '/automation' : ''),
    method: automated ? 'POST' : 'PUT',
    body: JSON.stringify(automated ? { enabled: status === 'pending' } : { status }),
  }
}

// Limit concurrent provider operations, collect individual failures, and refresh the workspace once.
export async function applyBulkHoldStatus({ apiBase, caseId, holdId, custodianIds, sourceKey, status, reason, request = fetch }) {
  const ids = [...new Set(custodianIds)]
  const results = new Array(ids.length)
  let next = 0
  async function worker() {
    while (next < ids.length) {
      const index = next++
      const custodianId = ids[index]
      try {
        const { path, ...options } = holdStatusRequest({ holdId, custodianId, sourceKey, status, reason })
        const response = await request(`${apiBase}/cases/${caseId}/holds${path}`, {
          ...options, credentials: 'include', headers: { 'Content-Type': 'application/json' },
        })
        if (!response.ok) {
          const payload = await response.json().catch(() => null)
          const detail = payload?.detail
          throw new Error(typeof detail === 'string' ? detail : detail?.message || `Update failed (HTTP ${response.status})`)
        }
        results[index] = { custodianId, ok: true }
      } catch (error) {
        results[index] = { custodianId, ok: false, error: error?.message || 'Update failed' }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker))
  return { updated: results.filter(result => result.ok), failed: results.filter(result => !result.ok) }
}


// Make mixed statuses explicit instead of showing only the dominant status count.
export function summarizeHoldPreservation(source) {
  const entries = [
    ['active', 'active'], ['pending', 'pending'], ['failed', 'failed'],
    ['released', 'released'], ['not_started', 'not started'],
  ]
  const counts = Object.fromEntries(entries.map(([key]) => [key, Number(source[key] || 0)]))
  const status = ['failed', 'pending', 'active', 'released'].find(key => counts[key] > 0) || 'not_started'
  const breakdown = entries.filter(([key]) => counts[key] > 0).map(([key, label]) => counts[key] + ' ' + label).join(', ')
  return { status, breakdown: breakdown || '0' }
}


// The assigned plan controls the actionable workspace; keep historical rows in the
// API for preservation detail, exports, and audit tracking.
export function visibleHoldPreservation(hold) {
  const sources = new Map()
  for (const source of hold?.source_totals || []) sources.set(source.source_key, source)
  for (const member of hold?.custodians || []) {
    for (const source of member.preservation_sources || []) sources.set(source.source_key, source)
  }
  const planKeys = Array.isArray(hold?.preservation_plan?.sources)
    ? new Set(hold.preservation_plan.sources) : null
  const options = hold?.preservation_source_options
  const allowed = Array.isArray(options) ? new Set(options.map(source => source.source_key)) : planKeys
  for (const option of options || []) {
    if (!sources.has(option.source_key)) sources.set(option.source_key, option)
  }
  const visible = source => !allowed || allowed.has(source.source_key)
  return {
    totals: (hold?.source_totals || []).filter(visible),
    columns: [...sources.values()].filter(visible).sort((a, b) => a.source_label.localeCompare(b.source_label)),
  }
}
