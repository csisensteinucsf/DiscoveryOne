import { useCallback, useEffect, useRef, useState } from 'react'
import { applyBulkHoldStatus, holdStatusRequest } from './namedHoldBulkStatus.js'

async function responseError(response, fallback) {
  const body = await response.json().catch(() => null)
  const detail = body?.detail
  if (typeof detail === 'string') return detail
  if (detail?.message) return detail.message
  return fallback + ' (HTTP ' + response.status + ')'
}

export function useCaseDetailNamedHolds({ apiBase, caseId, showToast, onMutationComplete, refreshVersion = 0 }) {
  const requestVersion = useRef(0)
  const deletedHoldIds = useRef(new Set())
  const [namedHolds, setNamedHolds] = useState([])
  const [namedHoldTotals, setNamedHoldTotals] = useState({})
  const [namedHoldsLoading, setNamedHoldsLoading] = useState(false)
  const [namedHoldsError, setNamedHoldsError] = useState('')
  const [namedHoldBusy, setNamedHoldBusy] = useState(false)

  const loadNamedHolds = useCallback(async () => {
    if (!caseId) return
    const version = ++requestVersion.current
    setNamedHoldsLoading(true)
    setNamedHoldsError('')
    try {
      const response = await fetch(apiBase + '/cases/' + caseId + '/holds', { credentials: 'include', cache: 'no-store' })
      if (!response.ok) throw new Error(await responseError(response, 'Unable to load holds'))
      const data = await response.json()
      if (version !== requestVersion.current) return
      const list = (Array.isArray(data?.holds) ? data.holds : []).filter(hold => !deletedHoldIds.current.has(String(hold.id)))
      setNamedHolds(list)
      setNamedHoldTotals({ ...data?.totals, holds: list.length, active: list.filter(hold => hold.status === 'active').length })
    } catch (error) {
      if (version === requestVersion.current) setNamedHoldsError(error?.message || 'Unable to load holds')
    } finally {
      if (version === requestVersion.current) setNamedHoldsLoading(false)
    }
  }, [apiBase, caseId])

  useEffect(() => {
    loadNamedHolds()
  }, [loadNamedHolds, refreshVersion])

  const mutate = useCallback(async (path, options, successMessage) => {
    setNamedHoldBusy(true)
    setNamedHoldsError('')
    ++requestVersion.current
    try {
      const response = await fetch(apiBase + '/cases/' + caseId + '/holds' + path, {
        credentials: 'include',
        headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
        ...options,
      })
      if (!response.ok) throw new Error(await responseError(response, 'Hold update failed'))
      await Promise.all([
        loadNamedHolds(),
        typeof onMutationComplete === 'function' ? onMutationComplete() : Promise.resolve(),
      ])
      if (successMessage) showToast(successMessage, { variant: 'success' })
      return true
    } catch (error) {
      setNamedHoldsError(error?.message || 'Hold update failed')
      showToast(error?.message || 'Hold update failed', { variant: 'error' })
      return false
    } finally {
      setNamedHoldBusy(false)
      setNamedHoldsLoading(false)
    }
  }, [apiBase, caseId, loadNamedHolds, onMutationComplete, showToast])

  const deleteNamedHold = useCallback(async holdId => {
    if (namedHoldBusy) return false
    setNamedHoldBusy(true)
    setNamedHoldsError('')
    ++requestVersion.current
    try {
      const response = await fetch(apiBase + '/cases/' + caseId + '/holds/' + holdId, {
        method: 'DELETE', credentials: 'include',
      })
      if (!response.ok) throw new Error(await responseError(response, 'Unable to delete hold'))
      const result = await response.json()
      if (result?.ok !== true) throw new Error('The server did not confirm that the hold was deleted.')
      // A response from a GET started before DELETE must not restore this row.
      deletedHoldIds.current.add(String(holdId))
      const list = namedHolds.filter(hold => String(hold.id) !== String(holdId))
      setNamedHolds(list)
      setNamedHoldTotals(current => ({ ...current, holds: list.length, active: list.filter(hold => hold.status === 'active').length }))
      await loadNamedHolds()
      try { await onMutationComplete?.() } catch {
        setNamedHoldsError('Hold deleted. Refresh the matter to reload related views.')
      }
      showToast('Hold deleted.', { variant: 'success' })
      return true
    } catch (error) {
      setNamedHoldsError(error?.message || 'Unable to delete hold')
      return false
    } finally {
      setNamedHoldBusy(false)
      setNamedHoldsLoading(false)
    }
  }, [apiBase, caseId, loadNamedHolds, namedHoldBusy, namedHolds, onMutationComplete, showToast])

  const createNamedHold = useCallback(payload => mutate('', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, 'Hold created.'), [mutate])

  const updateNamedHold = useCallback((holdId, payload) => mutate('/' + holdId, {
    method: 'PUT',
    body: JSON.stringify(payload),
  }, 'Hold updated.'), [mutate])

  const addNamedHoldCustodians = useCallback((holdId, custodianIds) => mutate('/' + holdId + '/custodians', {
    method: 'POST',
    body: JSON.stringify({ custodian_ids: custodianIds }),
  }, 'Custodians assigned to hold.'), [mutate])

  const removeNamedHoldCustodian = useCallback((holdId, custodianId) => mutate(
    '/' + holdId + '/custodians/' + custodianId,
    { method: 'DELETE' },
    'Custodian removed from hold.',
  ), [mutate])

  const updateNamedHoldPreservation = useCallback((holdId, custodianId, sourceKey, status) => {
    const { path, ...options } = holdStatusRequest({ holdId, custodianId, sourceKey, status })
    const useAutomation = status === 'pending' || status === 'released'
    return mutate(
      path,
      options,
      useAutomation
        ? (status === 'pending' ? 'Preservation hold started.' : 'Preservation hold released.')
        : 'Preservation status updated.',
    )
  }, [mutate])

  const bulkUpdateNamedHoldStatus = useCallback(async payload => {
    if (namedHoldBusy) return null
    setNamedHoldBusy(true)
    setNamedHoldsError('')
    ++requestVersion.current
    try {
      const result = await applyBulkHoldStatus({ apiBase, caseId, ...payload })
      await loadNamedHolds()
      try { await onMutationComplete?.() } catch {
        setNamedHoldsError('Status updates saved. Refresh the matter to reload related views.')
      }
      const message = `${result.updated.length} custodian${result.updated.length === 1 ? '' : 's'} updated${result.failed.length ? `; ${result.failed.length} failed` : ''}.`
      showToast(message, { variant: result.failed.length ? 'error' : 'success' })
      return result
    } finally {
      setNamedHoldBusy(false)
    }
  }, [apiBase, caseId, loadNamedHolds, namedHoldBusy, onMutationComplete, showToast])

  const updateNamedHoldWorkflow = useCallback((holdId, custodianId, payload) => mutate(
    '/' + holdId + '/custodians/' + custodianId + '/workflow',
    { method: 'PUT', body: JSON.stringify(payload) },
    'Hold workflow status updated.',
  ), [mutate])

  const setNamedHoldSearches = useCallback((holdId, searchIds) => mutate(
    '/' + holdId + '/searches',
    { method: 'PUT', body: JSON.stringify({ search_ids: searchIds }) },
    'Hold searches updated.',
  ), [mutate])

  return {
    namedHolds,
    namedHoldTotals,
    namedHoldsLoading,
    namedHoldsError,
    namedHoldBusy,
    loadNamedHolds,
    createNamedHold,
    updateNamedHold,
    deleteNamedHold,
    addNamedHoldCustodians,
    removeNamedHoldCustodian,
    updateNamedHoldPreservation,
    bulkUpdateNamedHoldStatus,
    updateNamedHoldWorkflow,
    setNamedHoldSearches,
  }
}
