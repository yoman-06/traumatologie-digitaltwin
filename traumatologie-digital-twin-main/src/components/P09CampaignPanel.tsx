import { useCallback, useEffect, useState } from 'react'
import {
  Activity, ArrowLeftRight, Camera, Play, RotateCcw, ShieldCheck, Square,
  TriangleAlert, Wrench,
} from 'lucide-react'
import { P09_SERVER, type P09Action, type P09Status } from '../lib/p09'

type Props = {
  status: P09Status | null
  online: boolean
  telemetryOnline?: boolean
  telemetrySource?: string
}

type ViewMode = 'ai' | 'live'
const AXIS_LABELS = ['X', 'Y', 'Z', 'R', 'P', 'Yaw']
const AXIS_UNITS = ['mm', 'mm', 'mm', '°', '°', '°']
function shortLabel(a: P09Action) {
  const names: Record<string,string> = { arm: 'Armer', simulate: 'Simuler une fracture', return: 'Valider', stop: 'STOP' }
  return names[a.command] ?? a.label
}

function LiveView({ index, mode }: { index: 0 | 1; mode: ViewMode }) {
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
  return <img className="p09-view-image" src={src || undefined} alt={`Vue ${index === 0 ? 'TOP' : 'SIDE'}`} />
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`p09-pill ${ok ? 'is-ok' : 'is-off'}`}>{label}</span>
}

function ActionIcon({ command }: { command: string }) {
  if (command === 'arm') return <ShieldCheck size={14} />
  if (command === 'return') return <RotateCcw size={14} />
  if (command === 'measure') return <Activity size={14} />
  if (command === 'simulate' || command === 'resume') return <Play size={13} />
  return <Play size={13} />
}

export default function P09CampaignPanel({ status, online, telemetryOnline = false, telemetrySource = 'offline' }: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>('live')
  const [confirm, setConfirm] = useState(false)
  const [sending, setSending] = useState<string | null>(null)
  const [submittedPlan, setSubmittedPlan] = useState('')
  const [error, setError] = useState('')


  useEffect(() => {
    if (status?.phase === 'STOP' || status?.stop || !status?.workflows?.active) setConfirm(false)
  }, [status?.phase, status?.stop, status?.workflows?.active])

  const send = useCallback(async (command: string, requiresConfirm: boolean, payload: Record<string, unknown> = {}) => {
    if (sending && command !== 'stop' && command !== 'cancel') return
    setError('')
    if (requiresConfirm && !confirm) {
      setError('Cochez la confirmation du banc avant de continuer.')
      return
    }
    setSending(command)
    try {
      const response = await fetch(`${P09_SERVER}/api/action/${command}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ok: confirm,
          g: status?.generation,
          plan_id: status?.workflows?.plan?.plan_id,
          ...payload,
        }),
      })
      const body = await response.json().catch(() => ({})) as { ok?: boolean; error?: string }
      if (!response.ok || body.ok === false) throw new Error(body.error || `HTTP ${response.status}`)
      if (command === 'reject' || command === 'return') setSubmittedPlan(status?.workflows?.plan?.plan_id || '')
      if (command !== 'swap') setViewMode(command === 'simulate' || command === 'reject' ? 'ai' : 'live')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible')
    } finally {
      setSending(null)
    }
  }, [confirm, sending, status?.generation, status?.workflows?.plan?.plan_id])

  const wf = status?.workflows
  const primary: P09Action | null = !wf?.active
    ? { command: 'session', label: 'Démarrer la session', requires_confirm: false }
    : status?.primary_action ?? null
  const secondary: P09Action[] = status?.secondary_actions ?? []
  const blocked = !online || (status?.busy ?? false) || (status?.stop ?? false)
  const busy = sending !== null || (status?.busy ?? false)
  const notReady = !(status?.vision?.ready ?? false)
  const synthetic = Boolean(status?.synthetic)
  const linkDetected = !synthetic && Boolean(status?.devices?.ESP)
  const noCameras = !(status?.cameras?.live ?? status?.live ?? false)
  const modeOk = status?.cameras?.mode_ok ?? true
  const q = status?.q ?? status?.platform_pose ?? null
  const poseText = q
    ? q.map((value, index) => `${AXIS_LABELS[index]} ${value.toFixed(2)}${AXIS_UNITS[index]}`).join('  ')
    : 'aucune consigne avant armement'
  const railText = status?.rail != null ? `${status.rail.toFixed(0)}°` : '—'
  const engineText = status?.vision?.synthetic
    ? 'Moteur synthétique · aucune inférence'
    : status?.vision?.device === 'GPU'
      ? String(status.vision.engine || 'GPU')
      : `${status?.vision?.engine || status?.vision?.backend || 'moteur inconnu'} · aucune accélération GPU`
  const runtimeClass = status?.vision?.device === 'GPU' ? 'is-ok' : ''
  const features = status?.features ?? []
  const trajectory = status?.trajectory ?? null
  const preset = status?.campaign?.preset
  const presetsEnabled = status?.campaign?.target_pose_source === 'preset' && status.campaign.total === 3
  const residual = status?.residual ?? null
  const sourceLabel = telemetrySource === 'ros2' ? 'ROS 2' : telemetrySource === 'websocket' ? 'WebSocket'
    : telemetrySource === 'sse' ? 'SSE' : 'hors ligne'

  const disabledFor = (action: P09Action) => {
    if (action.command === 'session' && status?.stop) return !wf || !online || busy
    if (action.command === 'stop') return !online
    if (blocked || busy || !presetsEnabled || !wf) return true
    if (action.command === 'return' && (!preset || !wf.plan || wf.decision || submittedPlan === wf.plan.plan_id)) return true
    if (action.requires_confirm && (!confirm || notReady || noCameras)) return true
    if (action.requires_confirm && status?.server === 'orthoalign_live' && !telemetryOnline) return true
    return false
  }

  return <div className="p09-panel">
    <div className="panel-heading">
      <Wrench size={19} /><h2>Banc P09 · campagne</h2>
      <span className="demo-data-label">{synthetic ? 'SYNTHÉTIQUE' : 'TEMPS RÉEL'}</span>
    </div>

    <div className="p09-hero">
      <div className={`p09-online ${online ? 'is-online' : ''}`}><span className="p09-dot" />{online ? 'Contrôleur connecté' : 'Contrôleur hors ligne'}</div>
      <div className="p09-phase">{status?.phase ?? 'INIT'}</div>
      <p className="p09-note">{status?.note ?? 'En attente du contrôleur OrthoAlign.'}</p>
      {status?.error ? <p className="p09-error">{status.error}</p> : null}
      <div className="p09-pose"><Activity size={14} />Consigne plateau : {poseText}</div>
      <div className="p09-pose"><Activity size={14} />S7 : {railText}{status?.gap_mm != null ? ` · jeu table ${status.gap_mm.toFixed(1)} mm` : ''}</div>
      <div className="p09-pills">
        <StatusPill ok={status?.vision?.ready ?? false} label="SEG" />
        <StatusPill ok={!noCameras} label="Caméras" />
        <StatusPill ok={status?.armed ?? false} label="Armé" />
        <StatusPill ok={status?.campaign?.base_measured ?? false} label="Réf. proche" />
        <StatusPill ok={status?.campaign?.park_measured ?? false} label="Départ vérifié" />
        <StatusPill ok={status?.campaign?.trajectory_ready ?? false} label={status?.campaign?.trajectory_ready ? (status?.phase === 'NEAR' ? 'Trajet terminé' : 'Retour prêt') : 'Retour IK'} />
        <StatusPill ok={linkDetected} label={synthetic ? 'ESP simulé' : linkDetected ? 'ESP détecté' : 'ESP non détecté'} />
        <StatusPill ok={telemetryOnline} label={`Liaison ${sourceLabel}`} />
      </div>
      {synthetic ? <div className="p09-warning">
        <TriangleAlert size={15} />
        <span>{status?.synthetic_notice || 'TÉLÉMÉTRIE SYNTHÉTIQUE DE TEST · aucun ESP32, aucune caméra, aucun mouvement physique.'}</span>
      </div> : null}
      {!online ? <div className="p09-warning">
        <ShieldCheck size={15} />
        <span>Serveur local absent. Lancer le contrôleur sur la Jetson puis vérifier VITE_P09_SERVER.</span>
      </div> : null}
      {wf?.active && !synthetic && (noCameras || !modeOk) ? <div className="p09-warning">
        <TriangleAlert size={15} />
        <span>{noCameras ? 'Caméras TOP/SIDE indisponibles.' : 'Mode 2560×1440 MJPG 15 fps non confirmé sur les deux caméras.'}</span>
      </div> : null}
      {notReady ? <div className="p09-warning">
        <TriangleAlert size={15} />
        <span>Moteur SEG en préparation. L’armement reste désactivé tant que le modèle n’est pas prêt.</span>
      </div> : null}
      {status?.server === 'orthoalign_live' && !telemetryOnline ? <div className="p09-warning">
        <TriangleAlert size={15} />
        <span>Flux de synchronisation absent ({sourceLabel}). La maquette ne suit pas encore le banc.</span>
      </div> : null}
      <p className={`p09-engine ${runtimeClass}`}>{engineText}{status?.vision?.last_inference_ms != null ? ` · ${status.vision.last_inference_ms} ms` : ''}</p>
    </div>

    {wf?.missing.length ? <p className="p09-warning">Webhooks non configurés · {wf.missing.join(', ')}</p> : null}
    {wf?.error && <p className="p09-error">{wf.error}</p>}
    {wf?.active && !wf.session_id && <p className="p09-note">En attente de l’identifiant WF1…</p>}
    {wf?.active && <>    <div className="p09-toolbar">
      <div className="p09-view-toggle">
        <button className={viewMode === 'ai' ? 'is-active' : ''} onClick={() => setViewMode('ai')}>Analyse</button>
        <button className={viewMode === 'live' ? 'is-active' : ''} onClick={() => setViewMode('live')}>Direct</button>
      </div>
      {status?.swap_available ? <button
        className="p09-swap"
        disabled={busy || !online}
        onClick={() => void send('swap', false)}
      ><ArrowLeftRight size={13} />{status?.reverse ? 'Vues inversées' : 'Inverser TOP/SIDE'}</button> : null}
    </div>

    <div className="p09-views">
      <div><span>TOP · Zénithale</span><LiveView index={0} mode={viewMode} /></div>
      <div><span>SIDE · Latérale</span><LiveView index={1} mode={viewMode} /></div>
    </div>

    </>}
    {preset && wf?.plan && <section className="p09-live-section" data-preset-id={preset.id} data-plan-id={wf.plan.plan_id}>
      <div className="p09-section-head"><RotateCcw size={14} /><strong>F{preset.id} · {preset.name}</strong></div>
      <div className="p09-pose">X, Y, Z (mm) · roulis, tangage, lacet (°)</div>
      <div className="p09-pose">Consigne de fracture · {preset.fracture.join(' / ')}</div>
      <div className="p09-pose">Cible du banc · {preset.alignment.join(' / ')}</div>
      <div className="p09-pose">Déplacement calculé · {['x','y','z','roll','pitch','yaw'].map(axis => (wf.plan!.proposed_movement as Record<string, number>)['delta_' + axis]).join(' / ')}</div>
    </section>}

    {wf?.active && !status?.stop && <div className="p09-checks">
      <label><input type="checkbox" checked={confirm} disabled={status?.phase === 'STOP' || status?.stop} onChange={(event) => setConfirm(event.target.checked)} /> Banc dégagé, arrêt matériel vérifié, plateau soutenu au démarrage, S7 initialement à 180° et course 120–180° vérifiée. Je supervise le retrait automatique de S7 et le mouvement de T02.</label>
    </div>}

    <div className="p09-actions">
      {primary ? <button
        className="action-button action-primary"
        disabled={disabledFor(primary)}
        onClick={() => void send(primary.command, primary.requires_confirm)}
      ><ActionIcon command={primary.command} />{sending === primary.command ? 'En cours…' : shortLabel(primary)}</button> : <button className="action-button action-primary" disabled>{status?.busy ? 'Action en cours' : 'Aucune action disponible'}</button>}
      <button
        className="action-button"
        onClick={() => void send('stop', false)}
      ><Square size={13} />STOP</button>
      {status?.phase === 'OUT' && <button className="action-button" disabled={busy || !online || !wf?.plan || submittedPlan === wf.plan.plan_id}
        onClick={() => void send('reject', false)}>Rejeter</button>}
      {wf?.active && <button className="action-button" onClick={() => void send('cancel', false)}>Annuler</button>}
      {secondary.map((action) => <button
        key={action.command}
        className="action-button"
        disabled={disabledFor(action)}
        onClick={() => void send(action.command, action.requires_confirm)}
      ><ActionIcon command={action.command} />{sending === action.command ? 'En cours…' : shortLabel(action)}</button>)}
    </div>

    {status?.action === 'stop' || status?.stop ? <p className="p09-safety">STOP verrouillé. Le logiciel ne garantit pas la suppression du couple. Inspecter le banc, soutenir la mécanique et redémarrer le service après vérification.</p> : null}
    {error ? <p className="p09-error">{error}</p> : null}

    <section className="p09-live-section" aria-label="Trajectoire de retour préparée">
      <div className="p09-section-head"><RotateCcw size={14} /><strong>Trajet de retour</strong></div>
      {trajectory ? <p className="p09-result">
        {trajectory.valid ? 'Trajet inverse des consignes · IK validée.' : 'Trajectoire refusée : ' + (trajectory.errors ?? []).map((item) => `${item.edge} ${item.reason}`).join(', ')}
        {trajectory.valid ? ' Pose → axe X → HOME → consigne d’alignement absolue.' : ''}
      </p> : <p className="p09-note">Le trajet sera vérifié avant la fracture.</p>}
      {trajectory?.ik_preview ? <p className="p09-devices">Aperçu IK six axes : {trajectory.ik_preview.delta_deg.map((value) => value.toFixed(1) + '°').join(' · ')}</p> : null}
    </section>

    {residual ? <section className="p09-live-section" aria-label="Résidus de retour">
      <div className="p09-section-head"><Activity size={14} /><strong>Résidus de retour · non bloquants</strong></div>
      {residual.available ? residual.views.map((entry) => <div key={`residual-${entry.view}`} className="p09-feature">
        <b>{entry.view}</b>
        <span>{`Δ jeu ${entry.delta.gap_px >= 0 ? '+' : ''}${entry.delta.gap_px.toFixed(1)} px · Δ latéral ${entry.delta.lateral_px >= 0 ? '+' : ''}${entry.delta.lateral_px.toFixed(1)} px · Δ angle ${entry.delta.angle_deg >= 0 ? '+' : ''}${entry.delta.angle_deg.toFixed(2)}°`}</span>
        <small>{'observé'}</small>
        <p>{entry.cause}</p>
      </div>) : <p className="p09-note">Mesure finale indisponible · aucune valeur inventée.</p>}
      <p className="p09-safety">Résidus affichés à titre de contrôle ; ils ne bloquent pas un essai déjà revenu en sécurité. Aucun asservissement visuel : le trajet est une suite de consignes firmware.</p>
    </section> : null}

    <section className="p09-live-section" aria-label="Mesures image">
      <div className="p09-section-head"><Camera size={14} /><strong>Mesures image · YOLO SEG + OpenCV</strong></div>
      {features.length === 0 ? <p className="p09-note">Aucune mesure image disponible pour le moment.</p> : features.map((feature, index) => <div key={`${feature.view}-${index}`} className="p09-feature">
        <b>{feature.view}</b>
        {feature.s ? <span>{feature.step ? `${feature.step} · ` : ''}{`X ${feature.s[0].toFixed(1)} px · décalage ${feature.s[1] >= 0 ? '+' : ''}${feature.s[1].toFixed(1)} px · angle ${feature.s[2] >= 0 ? '+' : ''}${feature.s[2].toFixed(2)}°`}</span> : <span>{feature.step ? `${feature.step} · ` : ''}incomplet</span>}
        {feature.confidence != null ? <small>{Math.round(feature.confidence * 100)} %</small> : null}
        <p>{feature.message}{feature.cause ? ` · ${feature.cause}` : ''}</p>
        {feature.variation ? <p className="p09-variation">{`Variation ${feature.variation.gap_px != null ? `jeu ${feature.variation.gap_px >= 0 ? '+' : ''}${feature.variation.gap_px.toFixed(1)} px` : ''}${feature.variation.lateral_px != null ? ` · latéral ${feature.variation.lateral_px >= 0 ? '+' : ''}${feature.variation.lateral_px.toFixed(1)} px` : ''}${feature.variation.angle_deg != null ? ` · angle ${feature.variation.angle_deg >= 0 ? '+' : ''}${feature.variation.angle_deg.toFixed(2)}°` : ''}${feature.variation.t01_px != null ? ` · T01 ${feature.variation.t01_px.toFixed(1)} px` : ''}${feature.variation.t02_px != null ? ` · T02 ${feature.variation.t02_px.toFixed(1)} px` : ''}`}</p> : null}
      </div>)}
      <p className="p09-safety">Mesures en pixels et degrés projetés. Aucune conversion métrique sans calibration géométrique. Les images valident les étapes ; elles ne calculent pas la consigne 6D. Le firmware recalcule l’IK du trajet inverse.</p>
    </section>
  </div>
}
