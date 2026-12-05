import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

import { compactStatusTone as statusTone, compactStatusMenuPosition, compactStatusNextIndex } from './compactStatusUtils.js'

export default function CompactStatusButton({ value, options, label, onChange, disabled = false, readOnly = false, prefix }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const trigger = useRef(null)
  const list = useRef(null)
  const listId = useId()
  const selected = options.find(option => option.value === value)
  const text = selected?.label || String(value || '').replaceAll('_', ' ')
  const tone = statusTone(value)

  useLayoutEffect(() => {
    if (!open) return
    const rect = trigger.current.getBoundingClientRect()
    setPosition(compactStatusMenuPosition(rect, options.length, window.innerWidth, window.innerHeight))
  }, [open, options.length])

  useLayoutEffect(() => {
    if (!open || !position) return
    const buttons = list.current?.querySelectorAll('[role="option"]')
    const index = Math.max(0, options.findIndex(option => option.value === value))
    buttons?.[index]?.focus()
  }, [open, position, options, value])

  useEffect(() => {
    if (!open) return
    const outside = event => {
      if (!trigger.current?.contains(event.target) && !list.current?.contains(event.target)) setOpen(false)
    }
    const close = event => { if (!list.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  useEffect(() => { if (disabled || readOnly) setOpen(false) }, [disabled, readOnly])

  const choose = option => {
    setOpen(false)
    trigger.current?.focus()
    if (option.value !== value) onChange?.(option.value)
  }
  const navigate = event => {
    const buttons = [...list.current.querySelectorAll('[role="option"]')]
    const index = buttons.indexOf(document.activeElement)
    const next = compactStatusNextIndex(event.key, index, buttons.length)
    if (next !== null) { event.preventDefault(); buttons[next]?.focus() }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus() }
    if (event.key === 'Tab') { event.stopPropagation(); setOpen(false); trigger.current?.focus() }
  }

  if (readOnly) return <span className={'compact-status is-' + tone} title={label + ': ' + text}><span className="compact-status__dot" aria-hidden="true" />{prefix ? prefix + ': ' : ''}{text}</span>
  return <>
    <button ref={trigger} type="button" className={'compact-status compact-status--button is-' + tone}
      aria-label={label + ': ' + text} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      disabled={disabled} onClick={() => { setPosition(null); setOpen(current => !current) }}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true) } }}>
      <span className="compact-status__dot" aria-hidden="true" /><span>{text}</span><ChevronDown size={12} aria-hidden="true" />
    </button>
    {open && position && createPortal(<div ref={list} id={listId} role="listbox" aria-label={label}
      className="compact-status-menu" style={position} onKeyDown={navigate}>
      {options.map(option => <button type="button" role="option" aria-selected={option.value === value}
        key={option.value} onClick={() => choose(option)} className="compact-status-menu__option">
        <span className={'compact-status__dot is-' + statusTone(option.value)} aria-hidden="true" />
        <span>{option.label}</span>{option.value === value && <Check size={14} aria-hidden="true" />}
      </button>)}
    </div>, document.body)}
  </>
}
