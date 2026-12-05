export function compactStatusTone(value) {
  if (['active', 'acknowledged', 'performed'].includes(value)) return 'success'
  if (value === 'pending' || value === 'sent') return 'pending'
  if (value === 'failed') return 'danger'
  return 'neutral'
}

export function compactStatusMenuPosition(rect, optionCount, viewportWidth, viewportHeight) {
  const width = Math.min(180, Math.max(0, viewportWidth - 16))
  const maxHeight = Math.max(0, viewportHeight - 16)
  const height = Math.min(optionCount * 34 + 10, maxHeight)
  const top = rect.bottom + 5 + height <= viewportHeight - 8
    ? rect.bottom + 5
    : Math.max(8, rect.top - height - 5)
  return {
    top: Math.min(top, Math.max(8, viewportHeight - height - 8)),
    left: Math.max(8, Math.min(rect.left, viewportWidth - width - 8)),
    width,
    maxHeight,
  }
}

export function compactStatusNextIndex(key, index, count) {
  if (!count) return null
  if (key === 'ArrowDown') return (index + 1) % count
  if (key === 'ArrowUp') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}
