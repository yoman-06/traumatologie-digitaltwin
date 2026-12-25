import { useEffect, useRef, useState } from 'react'
import { P09_SERVER, type P09Status } from '../lib/p09'
import type { SimulationPlan } from '../types/simulation'

export type LivePlan = { plan: SimulationPlan; id: number }

const ROUND = (value: number) => Math.round(value * 10) / 10
const SIX = [0, 0, 0, 0, 0, 0]

function keyOf(status: P09Status) {
  const platform = (status.platform_pose ?? status.pose ?? SIX).map(ROUND)
  const offset = (status.bone_offset ?? SIX).map(ROUND)
  return JSON.stringify([platform, offset])
}

/** Plan 3D du réalignement réel, calculé par le serveur P09 à partir de la pose mesurée. */
export function useLivePlan(status: P09Status | null, online: boolean, enabled: boolean): LivePlan | null {
  const [live, setLive] = useState<LivePlan | null>(null)
  const lastKey = useRef('')
  const sequence = useRef(0)

  const key = status ? keyOf(status) : ''
  const busy = status?.busy ?? true
  const stopped = status?.stop ?? false

  useEffect(() => {
    if (!enabled || !online || !key || busy || stopped) return
    if (key === lastKey.current) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${P09_SERVER}/p09/alignment-plan`, { cache: 'no-store' })
        if (!response.ok) return
        const plan = await response.json() as SimulationPlan
        if (cancelled || plan?.kind !== 'orthoalign_simulation_plan') return
        lastKey.current = key
        sequence.current += 1
        setLive({ plan, id: sequence.current })
      } catch { /* le twin garde le dernier plan */ }
    }, 450)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [enabled, online, key, busy, stopped])

  return live
}
