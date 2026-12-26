import { useCallback, useEffect, useState } from 'react'
import { Activity, Camera, Crosshair, Play, RotateCcw, ShieldCheck, Square, Wrench } from 'lucide-react'
import { P09_SERVER, type P09Status } from '../lib/p09'
import P09CampaignPanel from './P09CampaignPanel'

type Action = 'vision' | 'arm' | 'probe' | 'home' | 'auto' | 'reference' | 'cal'
  | 'estimate' | 'align' | 'approach' | 'stop'

const MOTION_CONFIRM = new Set<Action>(['arm', 'probe', 'home', 'auto', 'cal', 'align', 'approach'])
const CLASSES = ['Transversale', 'Oblique 30°', 'Chevron']
const AXIS_LABELS = ['X', 'Y', 'Z', 'R', 'P', 'Yw']
const AXIS_UNITS = ['mm', 'mm', 'mm', '°', '°', '°']

function LiveView({ index, mode }: { index: 0 | 1; mode: 'ai' | 'live' }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let alive = true
    const load = () => {
      if (!alive) return
      setSrc(`${P09_SERVER}/p09/${mode}/${index}?t=${Date.now()}`)
    }
    load()
    const timer = window.setInterval(load, mode === 'ai' ? 600 : 250)
    return () => { alive = false; window.clearInterval(timer) }
  }, [index, mode])
  return <img className="p09-view-image" src={src} alt={`Vue ${index === 0 ? 'TOP' : 'SIDE'}`} />
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`p09-pill ${ok ? 'is-ok' : 'is-off'}`}>{label}</span>
}

function LegacyP09Panel({ status, online }: { status: P09Status | null; online: boolean }) {
  const [viewMode, setViewMode] = useState<'ai' | 'live'>('ai')
  const [classId, setClassId] = useState(0)
  const [benchOk, setBenchOk] = useState(false)
  const [verified, setVerified] = useState(false)
  const [sending, setSending] = useState<Action | null>(null)
  const [error, setError] = useState('')


  const send = useCallback(async (action: Action) => {
    setError('')
    if (action !== 'stop') {
      if (MOTION_CONFIRM.has(action) && !window.confirm('Mouvement physique · zone libre et arrêt matériel accessible ?')) return
      if (action === 'approach' && !window.confirm('Pas de −1 mm. Jeu axial mesuré ≥ 4 mm, pointes dégagées et alignement vérifié ?')) return
    }
    setSending(action)
    try {
      const response = await fetch(`${P09_SERVER}/p09/action/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cls: classId, ok: benchOk, verified }),
      })
      const payload = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok || payload.error) throw new Error(payload.error || `HTTP ${response.status}`)
      if (['vision', 'estimate', 'align'].includes(action)) setViewMode('ai')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible')
    } finally {
      setSending(null)
    }
  }, [benchOk, classId, verified])

  const platformPose = status?.platform_pose ?? status?.pose
  const poseText = platformPose
    ? platformPose.map((value, index) => `${AXIS_LABELS[index]} ${value.toFixed(2)}${AXIS_UNITS[index]}`).join('  ')
    : 'ESP32 non armé'
  const boneText = status?.bone_pose
    ? status.bone_pose.map((value, index) => `${AXIS_LABELS[index]} ${value.toFixed(2)}${AXIS_UNITS[index]}`).join('  ')
    : '—'
  const boneSource = status?.bone_pose_source === 'vision'
    ? 'mesuré SEG+POSE'
    : status?.bone_pose_source === 'firmware' ? 'solidaire de la plateforme' : 'en attente'
  const atHome = status?.pose ? Math.max(...status.pose.map(Math.abs)) < 0.001 : false
  const blocked = !online || (status?.busy ?? false) || (status?.stop ?? false)
  const noCamera = !(status?.live ?? false)
  const noModels = !(status?.models ?? false)
  const unavailable = sending !== null
  const disabled = (action: Action, condition = false) => action === 'stop' ? !online : blocked || unavailable || condition
  const errorClass = 'p09-error'

  return <div className="p09-panel">
    <div className="panel-heading"><Wrench size={19} /><h2>Banc P09 · SEG + POSE</h2><span className="demo-data-label">TEMPS RÉEL</span></div>
    <div className="p09-hero">
      <div className={`p09-online ${online ? 'is-online' : ''}`}><span className="p09-dot" />{online ? 'Banc connecté' : 'Serveur P09 hors ligne'}</div>
      <div className="p09-phase">{status?.phase ?? 'INIT'}</div>
      <p className="p09-note">{status?.note ?? 'Lancez python server.py sur le poste des caméras.'}</p>
      {status?.res ? <p className="p09-result">{status.res}</p> : null}
      <div className="p09-pose"><Activity size={14} />Plateforme : {poseText}</div>
      <div className="p09-pose"><Activity size={14} />Os : {boneText} <small>({boneSource})</small></div>
      <div className="p09-pills">
        <StatusPill ok={status?.models ?? false} label="SEG+POSE" />
        <StatusPill ok={status?.live ?? false} label="Caméras" />
        <StatusPill ok={status?.armed ?? false} label="Armé" />
        <StatusPill ok={status?.ref ?? false} label="HOME réf." />
        <StatusPill ok={status?.cal ?? false} label="Axes ID" />
        <StatusPill ok={status?.probe_ok ?? false} label="X+ vérifié" />
        <StatusPill ok={status?.visual_ready ?? false} label="Vision os" />
      </div>
      {online && status && !status.visual_ready ? <div className="p09-warning">
        <ShieldCheck size={15} />
        <span>Enregistrer HOME puis Identifier les axes pour mesurer la position réelle des os par SEG+POSE.</span>
      </div> : null}
      {!online || noCamera || noModels ? <div className="p09-warning">
        <ShieldCheck size={15} />
        <span>{!online ? 'Serveur de vision absent.' : noModels ? 'Modèles ONNX absents (models/seg et models/pose).' : 'Les deux caméras TOP/SIDE ne sont pas disponibles.'}</span>
      </div> : null}
      {status?.devices ? <p className="p09-devices">TOP {status.devices.TOP ?? '—'} · SIDE {status.devices.SIDE ?? '—'} · ESP {status.devices.ESP ?? status.esp ?? '—'}</p> : null}
    </div>

    <div className="p09-toolbar">
      <label>Classe <select value={classId} disabled={blocked} onChange={(event) => setClassId(Number(event.target.value))}>
        {CLASSES.map((name, index) => <option key={name} value={index}>{name}</option>)}
      </select></label>
      <div className="p09-view-toggle">
        <button className={viewMode === 'ai' ? 'is-active' : ''} onClick={() => setViewMode('ai')}>Analyse</button>
        <button className={viewMode === 'live' ? 'is-active' : ''} onClick={() => setViewMode('live')}>Direct</button>
      </div>
    </div>

    <div className="p09-views">
      <div><span>TOP · Zénithale</span><LiveView index={0} mode={viewMode} /></div>
      <div><span>SIDE · Latérale</span><LiveView index={1} mode={viewMode} /></div>
    </div>

    <div className="p09-checks">
      <label><input type="checkbox" checked={benchOk} onChange={(event) => setBenchOk(event.target.checked)} /> AU et OE vérifiés, S7 absent, P31/P32 retirés, support stable, P11 près du HOME, jeu axial 5 mm vérifié.</label>
      <label><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} /> J’ai observé X+ et le retour HOME ; toutes les trajectoires sont dégagées.</label>
    </div>

    <div className="p09-actions">
      <button className="action-button action-primary" disabled={disabled('vision', noCamera || noModels)} onClick={() => void send('vision')}><Camera size={14} />SEG + POSE</button>
      <button className="action-button" disabled={disabled('stop', false)} onClick={() => void send('stop')}><Square size={13} />STOP</button>
      <button className="action-button" disabled={disabled('arm', noCamera || (status?.armed ?? false))} onClick={() => void send('arm')}><ShieldCheck size={14} />Armer à HOME</button>
      <button className="action-button" disabled={disabled('probe', noCamera || !status?.armed || !atHome)} onClick={() => void send('probe')}><Crosshair size={14} />Tester X +1 mm</button>
      <button className="action-button" disabled={disabled('home', noCamera || !status?.armed)} onClick={() => void send('home')}><RotateCcw size={14} />Retour HOME</button>
      <button className="action-button" disabled={disabled('auto', noCamera || !status?.armed || !atHome)} onClick={() => void send('auto')}><Play size={13} />Hexapode Start</button>
      <button className="action-button" disabled={disabled('reference', noCamera || !status?.armed || !atHome)} onClick={() => void send('reference')}><Activity size={14} />Enregistrer HOME</button>
      <button className="action-button" disabled={disabled('cal', noCamera || !status?.armed || !atHome || !status?.ref)} onClick={() => void send('cal')}><Crosshair size={14} />Identifier les axes</button>
      <button className="action-button action-primary" disabled={disabled('estimate', noCamera || !status?.armed || !status?.cal || !status?.ref)} onClick={() => void send('estimate')}><Activity size={14} />Analyser</button>
      <button className="action-button action-primary" disabled={disabled('align', noCamera || !status?.armed || !status?.cal || !status?.ref)} onClick={() => void send('align')}><Play size={13} />ALIGN · mouvement réel</button>
      <button className="action-button" disabled={disabled('approach', noCamera || !status?.armed || !status?.cal || !status?.ref || !['ALIGNÉ VISUELLEMENT', 'APPROCHE VÉRIFIÉE'].includes(status?.phase ?? ''))} onClick={() => void send('approach')}><RotateCcw size={14} />Approche −1 mm</button>
    </div>
    {unavailable ? <p className="p09-busy">Action en cours : {String(sending)}</p> : null}
    {error ? <p className={errorClass}>{error}</p> : null}
    <p className="p09-safety">Le calcul renvoie les repères à la commande cinématique du banc, puis l’ESP32 P09_REAL vérifie l’enveloppe et anime les six servos. STOP logiciel fige les consignes ; il ne supprime pas le couple. Utiliser l’arrêt matériel en urgence.</p>
  </div>
}

/**
 * Le panneau Banc P09 garde le contrôleur SEG+POSE d'origine pour l'ancien
 * serveur P09_REAL. Avec le contrôleur intégré OA6-P09, il affiche le cycle
 * opérateur Armer / Fracture / Valider / STOP.
 */
export default function P09BenchPanel({ status, online, telemetryOnline = false, telemetrySource = 'offline' }: {
  status: P09Status | null
  online: boolean
  telemetryOnline?: boolean
  telemetrySource?: string
}) {
  if (!status) return <p className="p09-note">En attente du contrôleur…</p>
  if (status?.server === 'orthoalign_live') {
    return <P09CampaignPanel status={status} online={online} telemetryOnline={telemetryOnline} telemetrySource={telemetrySource} />
  }
  return <LegacyP09Panel status={status} online={online} />
}
