import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

export default function useTemplateCreationRequest(view, openEditor, enabled = true) {
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (!enabled || searchParams.get('view') !== view || searchParams.get('create') !== '1') return
    openEditor()
    const next = new URLSearchParams(searchParams)
    next.delete('create')
    setSearchParams(next, { replace: true })
  }, [enabled, view, searchParams, setSearchParams, openEditor])
}
