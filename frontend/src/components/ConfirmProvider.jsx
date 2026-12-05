import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'

const ConfirmContext = createContext({ confirm: async () => false })

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const [inputText, setInputText] = useState('')
  const pending = useRef(false)

  const confirm = useCallback((options = {}) => {
    if (pending.current) return Promise.resolve(options.input ? null : false)
    pending.current = true
    return new Promise((resolve) => {
      setInputText(options.input?.initialValue || '')
      setDialog({
        ...options,
        resolve: (result) => {
          pending.current = false
          setDialog(null)
          resolve(result)
        },
      })
    })
  }, [])

  const value = useMemo(() => ({ confirm }), [confirm])

  const close = () => {
    dialog?.resolve(dialog.input ? null : false)
  }

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {dialog && (
        <Modal
          open
          title={dialog.title || 'Confirm action'}
          onClose={close}
          width={dialog.width || 420}
          footer={(
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {!dialog.hideCancel && <button type="button" className="btn ghost" onClick={close}>
                {dialog.cancelLabel || 'Cancel'}
              </button>}
              <button
                type="button"
                className={`btn ${dialog.destructive ? 'danger' : ''}`}
                disabled={!!dialog.input && ((dialog.input.required && !inputText.trim()) || (dialog.input.expectedValue !== undefined && inputText.trim() !== dialog.input.expectedValue))}
                onClick={() => dialog.resolve(dialog.input ? inputText.trim() : true)}
              >
                {dialog.confirmLabel || 'Continue'}
              </button>
            </div>
          )}
        >
          {dialog.description ? (
            <p style={{ margin: 0, color: 'var(--text, #1f2937)', lineHeight: 1.5 }}>{dialog.description}</p>
          ) : null}
          {dialog.input && <label className="d1-form-field" style={{ marginTop: 14 }}>
            <span className="d1-form-field__label">{dialog.input.label}</span>
            <input className="input d1-form-input" value={inputText} placeholder={dialog.input.placeholder}
              onChange={event => setInputText(event.target.value)} autoFocus />
          </label>}
          {dialog.extras || null}
        </Modal>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) {
    throw new Error('useConfirm must be used inside ConfirmProvider')
  }
  return ctx.confirm
}
