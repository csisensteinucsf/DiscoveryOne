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
