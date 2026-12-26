import { useEffect, useState } from 'react'
import { P09_SERVER } from '../lib/p09'

const key = 'oa-range6-owner'
function newOwner() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  sessionStorage.setItem(key, token)
  return token
}

export async function rangeRequest(path: string, payload = {}, timeout = 15000) {
  const owner = sessionStorage.getItem(key) || newOwner()
  const response = await fetch(P09_SERVER + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session': owner },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeout),
  })
  const result = await response.json()
  if (!response.ok || result.error) throw new Error(result.error || 'Contrôleur indisponible')
  return result
}

type State = {
  phase: string
  gen: number
  live: boolean
  ready: boolean
  acquiring: boolean
  note: string
  score: number | null
  summary: string
  snap: boolean
  rail: number | null
  accel: { yolo: string }
  cams: string[]
}
const choices: Record<string, string[]> = {
  OFF: ['preview', 'swap', 'arm'],
  READY: ['simulate'],
  OUT: ['correct', 'home'],
  RECOVER: ['correct', 'home'],
  RETRAIT: ['home'],
  HALT: ['home'],
  FIN: ['home', 'simulate'],
  PARTIAL: ['home', 'simulate'],
}
const labels: Record<string, string> = {
  session: 'Démarrer la session',
  preview: 'Analyser les vues',
  swap: 'Inverser TOP/SIDE',
  arm: 'Armer',
  simulate: 'Fracture',
  correct: 'Start · Aligner',
  home: 'Home',
}

export default function RangeCampaign() {
  const [state, setState] = useState<State | null>(null)
  const [approval, setApproval] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState('')
  const [sending, setSending] = useState(false)
  const [stamp, setStamp] = useState(0)

  useEffect(() => {
    let live = true
    let timer = 0
    async function poll() {
      try {
        const next: State = await rangeRequest('/api/range6/event', { a: 'beat' }, 1500)
        if (live) {
          setState(next)
          setOffline('')
          setStamp(Date.now())
          if (!next.live || !next.ready) setApproval(null)
        }
      } catch (e) {
        if (live) {
          setApproval(null)
          setOffline(String(e))
        }
      }
      if (live) timer = window.setTimeout(poll, 250)
    }
    void poll()
    return () => { live = false; clearTimeout(timer) }
  }, [])

  async function act(action: string) {
    setError('')
    setSending(true)
    setApproval(null)
    try {
      if (action === 'stop') {
        const reply = await rangeRequest('/api/action/stop', {}, 3000)
        if (!reply.ok) throw new Error('STOP non confirmé')
      } else if (state) {
        await rangeRequest('/api/range6/event', { a: action, g: state.gen, ok: approval === state.gen })
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setSending(false)
    }
  }

  const actions = state?.acquiring ? choices[state.phase] || [] : ['session']
  const confirm = state?.phase === 'OFF'
    ? 'Banc dégagé, arrêt matériel vérifié, plateau soutenu, S7 à 180°. Je supervise les autotests et la course 120–180°.'
    : state?.phase === 'READY'
      ? 'Je confirme le retrait physique de S7 et la référence HOME avant la fracture.'
      : 'J’ai vérifié les deux vues et le dégagement du banc. Je supervise le mouvement.'
  const ready = state?.live && state.ready && !offline && !sending
  return <section aria-label="Campagne Range6" className="range-campaign">
    <header>
      <strong>Alignement réel · Range6</strong>
      <button className="range-stop" onClick={() => void act('stop')}>STOP</button>
    </header>
    {offline && <p role="alert">{offline}</p>}
    {error && <p role="alert">{error}</p>}
    {state && <>
      <p><b>{state.phase}</b> · {state.note}</p>
      {state.acquiring && <>
        <p>SEG · {state.accel.yolo} {state.rail != null && ' · S7 ' + state.rail + '°'}</p>
        {!state.live && <p role="alert">Caméras en attente · {state.cams.join(' / ')}</p>}
        <div className="p09-views">{['TOP', 'SIDE'].map((view, i) => <div key={view}>
          <span>{view} · {state.snap ? 'Analyse' : 'Direct'}</span>
          {state.live && <img className="p09-view-image" alt={view}
            src={P09_SERVER + '/p09/' + (state.snap ? 'ai' : 'live') + '/' + i + '?t=' + stamp} />}
        </div>)}</div>
        {state.score != null && <p>Écart observé {state.score} px équiv.</p>}
        {state.summary && <p>{state.summary}</p>}
        {actions.length > 0 && <label>
          <input type="checkbox" disabled={!ready} checked={approval === state.gen}
            onChange={e => setApproval(e.target.checked ? state.gen : null)} /> {confirm}
        </label>}
      </>}
      <div className="range-buttons">{actions.map(action => {
        const motion = !['session', 'swap', 'preview'].includes(action)
        const disabled = sending || !!offline || (action !== 'session' && !ready)
          || (motion && approval !== state.gen)
        return <button key={action} disabled={disabled} onClick={() => void act(action)}>{labels[action]}</button>
      })}</div>
    </>}
  </section>
}
