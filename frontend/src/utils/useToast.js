import { useCallback, useEffect, useRef, useState } from 'react'

const SHOWN_MS = 2700

export function useToast() {
  const [message, setMessage] = useState('')
  const timer = useRef(null)
  const toast = useCallback((next) => {
    window.clearTimeout(timer.current)
    setMessage(next)
    timer.current = window.setTimeout(() => setMessage(''), SHOWN_MS)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { message, toast }
}
