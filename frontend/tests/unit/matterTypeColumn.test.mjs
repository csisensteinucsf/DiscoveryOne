import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { firstToken, toSentenceCase, resolveCaseColumns } from '../../src/pages/casesUtils.js'

test('matter type is shown by default on existing layouts and can be explicitly hidden', () => {
  const defaults = ['matter_number', 'matter_type', 'analyst']
  assert.deepEqual(resolveCaseColumns(null, defaults), defaults)
  assert.deepEqual(resolveCaseColumns({ visible_columns: ['analyst'] }, defaults), ['matter_type', 'analyst'])
  assert.deepEqual(resolveCaseColumns({ visible_columns: ['analyst'], matter_type_column_initialized: true }, defaults), ['analyst'])
})

test('matter type sort and filter work for active and inactive matters, including custom types', () => {
  const source = readFileSync(new URL('../../src/pages/useCasesGrouping.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace('export function useCasesGrouping', 'function useCasesGrouping')
  const slots = []
  let cursor = 0
  const useState = initial => {
    const i = cursor++
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
    return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
  }
  const hook = new Function('useState', 'useMemo', 'useEffect', 'firstToken', 'toSentenceCase', source + '\nreturn useCasesGrouping;')(
    useState, fn => fn(), () => {}, firstToken, toSentenceCase)
  const rows = [
    { id: 1, matter_type: 'Subpoena Request' }, { id: 2, matter_type: 'Custom investigation' }, { id: 3, matter_type: 'General Litigation' },
  ]
  const render = () => { cursor = 0; return hook({ openCases: rows, closedCases: rows, stats: {}, analysts: [], analystsById: new Map() }) }
  render().setCaseSort({ key: 'matter_type', dir: 'asc' })
  assert.deepEqual(render().openFiltered.map(row => row.id), [2, 3, 1])
  render().toggleSort('matter_type')
  assert.deepEqual(render().closedFiltered.map(row => row.id), [1, 3, 2])
  render().setCaseFilters(prev => ({ ...prev, matterType: 'INVESTIGATION' }))
  assert.deepEqual(render().openFiltered.map(row => row.id), [2])
  assert.deepEqual(render().closedFiltered.map(row => row.id), [2])
  render().resetCaseFilters()
  assert.equal(render().openFiltered.length, 3)
})
