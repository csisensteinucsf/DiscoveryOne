import test from 'node:test'
import assert from 'node:assert/strict'
import { compactStatusMenuPosition, compactStatusNextIndex, compactStatusTone } from '../../src/components/compactStatusUtils.js'

test('status menu opens below the trigger when space permits', () => {
  const result = compactStatusMenuPosition({ top: 100, bottom: 126, left: 500 }, 5, 1440, 900)
  assert.equal(result.top, 131)
  assert.equal(result.left, 500)
  assert.equal(result.width, 180)
})

test('status menu flips above low triggers and stays inside narrow viewports', () => {
  for (const width of [1440, 390, 160]) {
    const result = compactStatusMenuPosition({ top: 780, bottom: 806, left: width - 40 }, 5, width, 844)
    assert.ok(result.top < 780)
    assert.ok(result.left >= 8)
    assert.ok(result.left + result.width <= width - 8)
  }
  const short = compactStatusMenuPosition({ top: 30, bottom: 56, left: 10 }, 5, 390, 120)
  assert.equal(short.top, 8)
  assert.equal(short.maxHeight, 104)
})

test('status menu keyboard navigation wraps and supports Home and End', () => {
  assert.equal(compactStatusNextIndex('ArrowDown', 4, 5), 0)
  assert.equal(compactStatusNextIndex('ArrowUp', 0, 5), 4)
  assert.equal(compactStatusNextIndex('Home', 3, 5), 0)
  assert.equal(compactStatusNextIndex('End', 1, 5), 4)
  assert.equal(compactStatusNextIndex('Enter', 1, 5), null)
  assert.equal(compactStatusNextIndex('ArrowDown', 0, 0), null)
})

test('preservation and NTP use consistent status colors', () => {
  assert.equal(compactStatusTone('pending'), 'pending')
  assert.equal(compactStatusTone('active'), 'success')
  assert.equal(compactStatusTone('acknowledged'), 'success')
  assert.equal(compactStatusTone('not sent'), 'neutral')
  assert.equal(compactStatusTone('sent'), 'pending')
  assert.equal(compactStatusTone('failed'), 'danger')
})
