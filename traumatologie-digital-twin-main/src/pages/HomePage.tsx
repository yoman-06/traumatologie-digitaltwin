import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import BottomControlPanel, { type PanelSection } from '../components/BottomControlPanel'
import ThreeViewport, { type ThreeViewportHandle } from '../components/ThreeViewport'
import RangeCampaign, { rangeRequest } from '../components/RangeCampaign'
import TopNavigation, { type TopSection } from '../components/TopNavigation'
import ViewportToolbar from '../components/ViewportToolbar'
import WorkflowFooter from '../components/WorkflowFooter'
import type { OrthoMode, SimulationExecution } from '../types/simulation'
import { useOrthoBridge } from '../hooks/useOrthoBridge'
import { useSimulationPlan } from '../hooks/useSimulationPlan'
import { useP09Status } from '../hooks/useP09Status'
import { useLivePlan } from '../hooks/useLivePlan'
import { useBenchSession } from '../hooks/useBenchSession'
import { useLiveTelemetry } from '../hooks/useLiveTelemetry'

const topToPanel: Record<TopSection, PanelSection> = {
  Accueil: 'Paramètres', 'Digital Twin': 'Maquette', 'Banc P09': 'Banc P09', Automatisation: 'Workflows', 'Modèle IA': 'Modèle IA', Résultats: 'Résultats',
}

export default function HomePage() {
  const [topSection, setTopSection] = useState<TopSection>('Accueil')
  const [panelSection, setPanelSection] = useState<PanelSection>('Paramètres')
  const [panelOpen, setPanelOpen] = useState(false)
  const [mode, setMode] = useState<OrthoMode>('simulation')
  const [legacyRunning, setRunning] = useState(false)
  const [modelReady, setModelReady] = useState(false)
  const bridge = useOrthoBridge()
  const p09 = useP09Status()
  const real = p09.status?.alignment_profile === 'range6'
  const [switching, setSwitching] = useState(false)
  const [profileError, setProfileError] = useState('')
  async function switchProfile() {
    if (!p09.online) {
      setProfileError('Backend Jetson indisponible. Vérifie le tunnel SSH et relance run dtwin.ps1.')
      return
    }
    setSwitching(true)
    setProfileError('')
    try {
      await rangeRequest('/api/profile/' + (real ? 'preset' : 'range6'))
      setPanelOpen(false)
    } catch (e) {
      setProfileError(String(e))
    } finally {
      setSwitching(false)
    }
  }
  const liveServer = p09.status?.server === 'orthoalign_live'
  const planFromGateway = useSimulationPlan(p09.checked && !liveServer)
  // La télémétrie démarre après le chargement des GLB : le parsing de la salle
  // ne doit pas déclencher un faux repli de la liaison ROS 2.
  const telemetry = useLiveTelemetry(liveServer && modelReady)
  const livePlan = useLivePlan(p09.status, p09.online, mode === 'simulation' && !liveServer)
  const live = livePlan
  const plan = live?.plan ?? bridge.simulationPlan ?? planFromGateway
  const liveExecution = useMemo<SimulationExecution | null>(() => (
    live && mode === 'simulation' && !liveServer
      ? { id: live.id, sessionId: 'P09', planId: 'P09-LIVE', steps: live.plan.steps }
      : null
  ), [live, mode, liveServer])
  const liveSync = liveServer
  const bench = useBenchSession(p09.status, p09.online, telemetry.connection.online)
  const running = liveServer ? bench.running : legacyRunning
  const workflow = liveServer ? bench.workflow : bridge.workflow
  const session = liveServer ? { ...bridge.session, connected: p09.online,
    sessionId: p09.status?.workflows?.session_id || '',
    state: !real && bench.pending ? 'WAIT_DECISION' : p09.status?.phase || '',
    status: workflow.sessionStatus } : bridge.session
  // En mode synchronisé, le moteur d'animation de simulation est désactivé :
  // seules les consignes reçues du contrôleur déplacent la maquette.
  const execution = liveSync ? null : liveExecution ?? bridge.simulationExecution
  const viewportRef = useRef<ThreeViewportHandle>(null)
  const liveFocused = useRef(false)
  const reportModelReady = useCallback((ready: boolean) => setModelReady(ready), [])
  const navigate = (section: TopSection) => { setTopSection(section); setPanelSection(topToPanel[section]); setPanelOpen(section === 'Banc P09') }
  const selectPanel = (section: PanelSection) => {
    if (panelOpen && panelSection === section) {
      setPanelOpen(false)
      return
    }
    setPanelSection(section)
    setPanelOpen(true)
    const matchingTop: Partial<Record<PanelSection, TopSection>> = {
      Maquette: 'Digital Twin', 'Banc P09': 'Banc P09', Workflows: 'Automatisation', 'Modèle IA': 'Modèle IA', Résultats: 'Résultats', Paramètres: 'Accueil',
    }
    setTopSection(matchingTop[section] ?? 'Accueil')
  }

  // Pendant une campagne réelle, afficher la maquette dès le premier mouvement
  // confirmé. Le reflet 3D reste piloté par le flux temps réel, pas par le plan M4.
  useEffect(() => {
    if (!liveServer || mode !== 'simulation') {
      liveFocused.current = false
      return
    }
    if (!modelReady || !p09.status) return
    const phase = p09.status.phase
    if (!liveFocused.current && phase !== 'OFF' && phase !== 'STOP') {
      liveFocused.current = true
      viewportRef.current?.focusScreen()
    }
  }, [liveServer, mode, modelReady, p09.status])

  const changeMode = (next: OrthoMode) => {
    if (next === mode) return
    setMode(next)
  }
  const startSession = () => {
    if (running || !p09.checked) return
    if (liveServer) {
      navigate('Banc P09')
      void bench.send('session')
      return
    }
    if (mode === 'demo') viewportRef.current?.focusScreen()
    bridge.startSession(mode)
    setRunning(true)
  }
  const stopSession = () => {
    if (liveServer) void bench.send('cancel')
    else { bridge.stopSession(); setRunning(false) }
  }
  const reset = () => {
    if (mode === 'simulation') viewportRef.current?.resetSimulation()
    viewportRef.current?.reset()
  }

  return (
    <main className="app-shell">
      <ThreeViewport
        ref={viewportRef}
        acquiring={!liveServer || running || real}
        mode={mode}
        plan={plan}
        execution={execution}
        telemetryRef={telemetry.telemetryRef}
        liveSync={liveSync}
        onReadyChange={reportModelReady}
        onCameraStart={liveServer ? undefined : bridge.startAcquisition}
        onCameraStats={liveServer ? undefined : bridge.publishAcquisitionFrames}
      />
      <div className="scene-vignette" aria-hidden="true" />
      <TopNavigation real={real} onProfile={() => void switchProfile()}
        profileDisabled={!p09.online || switching}
        active={topSection} onSelect={navigate} running={running} mode={mode} onModeChange={changeMode} />
      <ViewportToolbar viewport={viewportRef} ready={modelReady} mode={mode}
        onAcquisition={liveServer ? () => {
          setProfileError('')
          void rangeRequest('/api/workflows/acquisition').catch(e => setProfileError(String(e)))
        } : undefined} />
      {liveServer ? <LiveSyncBadge
        connection={telemetry.connection}
        synthetic={Boolean(p09.status?.synthetic)}
        phase={p09.status?.phase ?? ''}
      /> : null}
      {p09.status?.workflows?.error && <p className="range-error" role="alert">{p09.status.workflows.error}</p>}
      {profileError && <p className="range-error" role="alert">{profileError}</p>}
      {real && <RangeCampaign />}
      {liveServer && !real && <div className="bench-quick">
        {bench.error && <span role="alert">{bench.error}</span>}
        {!p09.status?.workflows && <span role="alert">Mettre à jour le contrôleur OA6 sur la Jetson</span>}
        {!running && <button disabled={!p09.status?.workflows || !modelReady || !p09.online} onClick={startSession}>Démarrer la session</button>}
        {running && <button onClick={() => navigate('Banc P09')}>Commandes du banc</button>}
        <button className="bench-stop" onClick={() => void bench.send('stop')}>STOP</button>
      </div>}
      <WorkflowFooter mode={mode} session={session} workflow={workflow} onDecision={real ? undefined : liveServer ? bench.decide : bridge.sendDecision} />
      {!real && <BottomControlPanel
        p09={p09}
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        active={panelSection}
        onSelect={selectPanel}
        mode={mode}
        plan={plan}
        running={running}
        onStart={startSession}
        onStop={stopSession}
        onReset={reset}
        onCameraReset={() => viewportRef.current?.reset()}
        onSimulationReset={() => viewportRef.current?.resetSimulation()}
        onZoomIn={() => viewportRef.current?.zoom(0.8)}
        onZoomOut={() => viewportRef.current?.zoom(1.25)}
        onFocusScreen={() => viewportRef.current?.focusScreen()}
        session={session}
        workflow={workflow}
        telemetryOnline={telemetry.connection.online}
        telemetrySource={telemetry.connection.source}
      />}
    </main>
  )
}


function LiveSyncBadge({ connection, synthetic, phase }: {
  connection: ReturnType<typeof useLiveTelemetry>['connection']
  synthetic: boolean
  phase: string
}) {
  const source = connection.source === 'ros2' ? 'ROS 2' : connection.source === 'websocket' ? 'WebSocket'
    : connection.source === 'sse' ? 'SSE' : 'hors ligne'
  const tone = !connection.online
    ? (connection.everConnected ? 'is-lost' : 'is-waiting')
    : synthetic ? 'is-synthetic' : 'is-online'
  const label = !connection.online
    ? (connection.everConnected
      ? 'DÉCONNEXION · DERNIÈRE POSE FIGÉE'
      : 'SYNCHRONISATION EN ATTENTE')
    : synthetic
      ? 'TÉLÉMÉTRIE SYNTHÉTIQUE · AUCUN MATÉRIEL'
      : `MAQUETTE SYNCHRONISÉE · CONSIGNES · ${source}`
  return <div className={`live-sync-badge ${tone}`} role="status" aria-live="polite" data-online={connection.online ? 'true' : 'false'} data-source={connection.source}>
    <span className="live-sync-dot" />
    <strong>{label}</strong>
    <small>{phase || '—'}</small>
  </div>
}
