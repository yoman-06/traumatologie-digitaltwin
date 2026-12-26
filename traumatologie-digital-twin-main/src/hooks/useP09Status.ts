import { useEffect, useState } from 'react'
import { P09_SERVER, type P09Status } from '../lib/p09'

/** Interroge le banc P09 en continu : heartbeat partagé entre les deux vues. */
export function useP09Status() {
  const [status, setStatus] = useState<P09Status | null>(null)
  const [checked, setChecked] = useState(false)
  const [online, setOnline] = useState(false)
  useEffect(() => {
    let alive = true
    let timer = 0
    const tick = async () => {
      try {
        const response = await fetch(`${P09_SERVER}/p09/status`, { cache: 'no-store' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const next = await response.json() as P09Status
        if (!alive) return
        setStatus(next)
        setOnline(true)
      } catch {
        if (alive) setOnline(false)
      } finally {
        if (alive) setChecked(true)
        if (alive) timer = window.setTimeout(tick, 350)
      }
    }
    void tick()
    return () => { alive = false; window.clearTimeout(timer) }
  }, [])
  return { status, online, checked }
}
