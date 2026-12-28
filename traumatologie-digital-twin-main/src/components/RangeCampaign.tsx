import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import type { Decision } from '../hooks/useOrthoBridge'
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
  camera_paused: boolean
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
  OUT: ['correct', 'reject', 'cancel', 'home'],
  RECOVER: ['correct', 'reject', 'cancel', 'home'],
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
  correct: 'Valider · Aligner',
  reject: 'Rejeter et recalculer',
  cancel: 'Annuler',
  camera_on: 'Ouvrir les caméras',
  camera_off: 'Fermer les caméras',
  home: 'Home',
}

export type RangeControls = { start: () => void; acquisition: () => void; decide: (decision: Decision) => void }

export default function RangeCampaign({ initialized, ref }: { initialized: boolean; ref?: Ref<RangeControls> }) {
  const [state, setState] = useState<State | null>(null)
  const [approval, setApproval] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState('')
  const [sending, setSending] = useState(false)
  const [stamp, setStamp] = useState(0)

  useEffect(() => {
    if (!initialized) { setState(null); setApproval(null); setOffline(''); return }
    let live = true
    let timer = 0
    async function poll() {
      try {
        const next: State = await rangeRequest('/api/range6/event', { a: 'beat' }, 1500)
        if (live) {
          setState(next)
          setOffline('')
          setStamp(Date.now())
          if (!next.live) setApproval(null)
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
  }, [initialized])

  async function act(action: string, confirmed = !!state && approval === state.gen) {
    setError('')
    setSending(true)
    setApproval(null)
    try {
      if (action === 'begin') {
        await rangeRequest('/api/profile/range6', {}, 60000)
        const current = await rangeRequest('/api/range6/event', { a: 'beat' })
        setState(await rangeRequest('/api/range6/event', { a: 'session', g: current.gen }, 60000))
      } else if (action === 'stop' || action === 'cancel') {
        const reply = await rangeRequest('/api/action/' + action, {}, 5000)
        if (!reply.ok) throw new Error('STOP non confirmé')
      } else if (state) {
        await rangeRequest('/api/range6/event', { a: action, g: state.gen, ok: confirmed })
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setSending(false)
    }
  }

  useImperativeHandle(ref, () => ({
    start() { void act(initialized ? 'session' : 'begin') },
    acquisition() {
      void rangeRequest('/api/range6/event', { a: 'acquisition' }).catch(e => setError(String(e)))
    },
    decide(decision) {
      if (!state || !['OUT', 'RECOVER'].includes(state.phase) || sending || offline) return
      if (decision === 'VALIDER') {
        const confirmed = window.confirm('Valider le plan et lancer le mouvement du plateau et de S7 ? Vérifiez les deux vues et le dégagement du banc.')
        if (confirmed) void act('correct', confirmed)
      } else {
        void act(decision === 'REJETER' ? 'reject' : 'cancel')
      }
    },
  }))

  const actions = state?.acquiring ? choices[state.phase] || [] : ['session']
  const confirm = state?.phase === 'OFF'
    ? 'Banc dégagé, arrêt matériel vérifié, plateau soutenu, S7 à 180°. Je supervise les autotests et la course 120–180°.'
    : state?.phase === 'READY'
      ? 'Je confirme le retrait physique de S7 et la référence HOME avant la fracture.'
      : 'J’ai vérifié les deux vues et le dégagement du banc. Je supervise le mouvement.'
  const ready = state?.live && state.ready && !offline && !sending
  return <section aria-label="Campagne Range6" className="range-campaign">
    <header>
      <button className="range-stop" onClick={() => void act('stop')}>STOP</button>
    </header>
    {offline && <p role="alert">{offline}</p>}
    {error && <p role="alert">{error}</p>}
    {!initialized && <button disabled={sending} onClick={() => void act('begin')}>Démarrer la session</button>}
    {initialized && state && <>
      <p><b>{state.phase}</b> · {state.note}</p>
      {state.acquiring && <>
        {state.phase === 'OFF' && <button disabled={sending || !!offline}
          onClick={() => void act(state.camera_paused ? 'camera_on' : 'camera_off')}>
          {labels[state.camera_paused ? 'camera_on' : 'camera_off']}</button>}
        <p>SEG · {state.accel.yolo} {state.rail != null && ' · S7 ' + state.rail + '°'}</p>
        {!state.ready && <p role="status">Le modèle de segmentation se prépare. Vous pouvez confirmer le banc. L’armement sera disponible après le chargement et l’analyse des vues.</p>}
        {!state.live && <p role="alert">Caméras en attente · {state.cams.join(' / ')}</p>}
        <div className="p09-views">{['TOP', 'SIDE'].map((view, i) => <div key={view}>
          <span>{view} · {state.snap ? 'Analyse' : 'Direct'}</span>
          {state.live && <img className="p09-view-image" alt={view}
            src={P09_SERVER + '/p09/' + (state.snap ? 'ai' : 'live') + '/' + i + '?t=' + stamp} />}
        </div>)}</div>
        {state.score != null && <p>Écart observé {state.score} px équiv.</p>}
        {state.summary && <p>{state.summary}</p>}
        {actions.length > 0 && <label>
          <input type="checkbox" disabled={!state.live || !!offline || sending} checked={approval === state.gen}
            onChange={e => setApproval(e.target.checked ? state.gen : null)} /> {confirm}
        </label>}
      </>}
      <div className="range-buttons">{actions.map(action => {
        const motion = !['session', 'swap', 'preview', 'reject', 'cancel'].includes(action)
        const disabled = action !== 'cancel' && (sending || !!offline || (action !== 'session' && !ready)
          || (motion && approval !== state.gen))
        return <button key={action} disabled={disabled} onClick={() => void act(action)}>{labels[action]}</button>
      })}</div>
    </>}
  </section>
}
