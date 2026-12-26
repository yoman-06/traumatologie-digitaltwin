import { useEffect, useState } from 'react'
import type { SimulationPlan } from '../types/simulation'
import { GATEWAY_BASE } from '../lib/endpoints'

/** Charge le plan virtuel calculé par Mounir (scénario de simulation). */
export function useSimulationPlan(enabled = true) {
  const [plan, setPlan] = useState<SimulationPlan | null>(null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: number | undefined
    const load = async () => {
      try {
        const response = await fetch(`${GATEWAY_BASE}/api/simulation_plan`, { cache: 'no-store' })
        if (!response.ok) return false
        const data = await response.json()
        if (!cancelled && data?.kind === 'orthoalign_simulation_plan') {
          setPlan(data as SimulationPlan)
          return true
        }
      } catch { /* gateway momentanément indisponible */ }
      return false
    }
    const run = async () => {
      const ok = await load()
      if (!ok && !cancelled) timer = window.setTimeout(run, 3000)
    }
    timer = window.setTimeout(run, 1000)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [enabled])
  return enabled ? plan : null
}
