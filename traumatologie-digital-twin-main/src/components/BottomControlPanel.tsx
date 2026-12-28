import type { P09Status } from '../lib/p09'
import { Boxes, BrainCircuit, ChevronRight, Monitor, SlidersHorizontal, Workflow, Wrench, X } from 'lucide-react'
import ParameterControls from './ParameterControls'
import WorkflowPanel from './WorkflowPanel'
import AIModelPanel from './AIModelPanel'
import ResultsPanel from './ResultsPanel'
import P09BenchPanel from './P09BenchPanel'
import type { OrthoSessionInfo } from '../hooks/useOrthoBridge'
import type { OrthoMode, SimulationPlan } from '../types/simulation'
import type { WorkflowDetails } from '../types/workflow'

export type PanelSection = 'Maquette' | 'Paramètres' | 'Banc P09' | 'Modèle IA' | 'Workflows' | 'Résultats'
type Props = {
  isOpen: boolean
  onClose: () => void
  active: PanelSection
  onSelect: (section: PanelSection) => void
  mode: OrthoMode
  plan: SimulationPlan | null
  running: boolean
  onStart: () => void
  onStop: () => void
  onReset: () => void
  onCameraReset: () => void
  onSimulationReset: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onFocusScreen: () => void
  session: OrthoSessionInfo
  workflow: WorkflowDetails
  p09: { status: P09Status | null; online: boolean }
  telemetryOnline: boolean
  telemetrySource: string
}
const sections: { label: PanelSection; icon: typeof Boxes }[] = [
  { label: 'Maquette', icon: Boxes }, { label: 'Paramètres', icon: SlidersHorizontal }, { label: 'Banc P09', icon: Wrench }, { label: 'Modèle IA', icon: BrainCircuit }, { label: 'Workflows', icon: Workflow },
]

export default function BottomControlPanel({
  isOpen, onClose, active, onSelect, mode, plan, running, onStart, onStop, onReset,
  onCameraReset, onSimulationReset, onZoomIn, onZoomOut, onFocusScreen, session, workflow,
  p09, telemetryOnline, telemetrySource,
}: Props) {
  const simulation = mode === 'simulation'
  const bench = p09.status?.workflows
  const displayedSection = active
  return (
    <aside className={`control-drawer ${isOpen ? 'drawer-open' : ''}`} aria-label="Panneau de contrôle">
      {isOpen && <header className="drawer-header">
        <div><span className="drawer-kicker">ESPACE DE CONTRÔLE</span><h2>{displayedSection}</h2></div>
        <button className="drawer-close" onClick={onClose} aria-label="Fermer le panneau"><X size={19} /><span>Fermer</span></button>
      </header>}
      <nav className="drawer-navigation" aria-label="Sections du panneau">
        {sections.map(({ label, icon: Icon }) => <button key={label} className={`drawer-nav-item ${isOpen && displayedSection === label ? 'drawer-nav-active' : ''}`} onClick={() => onSelect(label)} aria-current={isOpen && displayedSection === label ? 'page' : undefined} aria-expanded={isOpen && displayedSection === label}>
          <Icon size={17} /><span>{label}</span><ChevronRight className="drawer-nav-chevron" size={14} />
        </button>)}
      </nav>
      {isOpen && <div className="drawer-content">
        {displayedSection === 'Paramètres' && bench && <>
          <div className="panel-heading"><SlidersHorizontal size={19} /><h3>Session OA6</h3></div>
          <p className="plan-note">Les deux vues suivent le même banc. Simulation affiche les consignes en 3D. Démo affiche les caméras TOP et SIDE.</p>
          <button className="action-button action-primary" onClick={running ? () => onSelect('Banc P09') : onStart}
            disabled={!p09.online || p09.status?.busy}>{running ? 'Commandes du banc' : 'Démarrer la session'}</button>
        </>}
        {displayedSection === 'Paramètres' && !bench && <>
          <div className="panel-heading"><SlidersHorizontal size={19} /><h3>{simulation ? 'Plan de correction' : 'Mode démo vision'}</h3><span className="demo-data-label">{simulation ? 'PLAN M4' : 'CAMÉRA'}</span></div>
          {simulation ? <>
            <ParameterControls plan={plan} />
            <p className="plan-note">Chiffres calculés par les fonctions M4 de Mounir à partir de la géométrie de la maquette. La validation humaine reste requise avant le mouvement.</p>
          </> : <>
            <div className="mode-intro-card">
              <Monitor size={20} />
              <div><strong>Caméra et segmentation hybride</strong><span>Le mode démo ouvre la caméra : segmentation 3 classes + pose T01/T02 (7 repères). Le banc P09 calcule l’alignement et commande les servos.</span></div>
            </div>
            <button className="action-button action-primary" onClick={onFocusScreen}><Monitor size={15} />Ouvrir la caméra et la segmentation</button>
          </>}
          <div className="action-buttons">
            <button className={`action-button action-primary ${running ? 'is-running' : ''}`} onClick={onStart} disabled={running}><span className="play-triangle" />{simulation ? 'Démarrer' : 'Démarrer la démo'}</button>
            <button className="action-button" onClick={onStop} disabled={!running}><span className="stop-square" />Arrêter</button>
            <button className="action-button" onClick={onReset}><span className="reset-symbol">↻</span>Réinitialiser</button>
          </div>
        </>}
        {displayedSection === 'Maquette' && <div className="panel-detail">
          <div className="panel-heading"><Boxes size={19} /><h3>{simulation ? 'Vue de la maquette' : 'Vue de la salle'}</h3><span className="demo-data-label">{simulation ? 'MAQUETTE 3D' : 'CAMÉRA 3D'}</span></div>
          <p className="scene-control-intro">{bench ? 'Les pièces mobiles suivent les consignes du contrôleur OA6.' : simulation ? 'La maquette hexapode est manipulable pendant l’ouverture de ce panneau. Les pièces mobiles suivent le plan M4.' : 'La scène reste manipulable pendant l’ouverture de ce panneau.'}</p>
          <div className="camera-shortcuts">
            <div className="camera-shortcut"><span className="shortcut-key">Glisser</span><span>Tourner librement à 360°</span></div>
            <div className="camera-shortcut"><span className="shortcut-key">Clic droit + glisser</span><span>Déplacer la caméra</span></div>
            <div className="camera-shortcut"><span className="shortcut-key">Molette</span><span>Zoom avant / arrière</span></div>
          </div>
          <div className="camera-actions">
            {simulation
              ? <button className="action-button action-primary" onClick={onSimulationReset}><span className="reset-symbol">↻</span>Recentrer la maquette</button>
              : <button className="action-button action-primary" onClick={onFocusScreen}><Monitor size={15} />Focus écran</button>}
            <button className="action-button" onClick={onZoomIn}><span>＋</span>Zoom avant</button>
            <button className="action-button" onClick={onZoomOut}><span>−</span>Zoom arrière</button>
            <button className="action-button action-primary" onClick={onCameraReset}><span className="reset-symbol">↻</span>Réinitialiser la caméra</button>
          </div>
          <p className="camera-view-note">{simulation ? 'Vue perspective · maquette hexapode, servos et fragments osseux.' : 'Vue perspective · vous pouvez regarder au-dessus et sous la salle.'}</p>
        </div>}
        {displayedSection === 'Banc P09' && p09.status?.synthetic === false && <p>Les commandes de la session et les deux vues sont affichées à gauche.</p>}
        {displayedSection === 'Banc P09' && p09.status?.synthetic !== false && <P09BenchPanel {...p09} telemetryOnline={telemetryOnline} telemetrySource={telemetrySource} />}
        {displayedSection === 'Workflows' && <WorkflowPanel acquisitionStatus={bench ? workflow.acquisitionStatus : undefined} stopped={bench ? p09.status?.busy : p09.status?.stop} session={session} onStart={onStart} onStop={onStop} mode={mode} running={running} plan={plan} />}
        {displayedSection === 'Modèle IA' && <AIModelPanel plan={plan} mode={mode} />}
        {displayedSection === 'Résultats' && bench && <section className="panel-detail">
          <div className="panel-heading"><Workflow size={19} /><h3>Résultats OA6</h3></div>
          <div className="live-session-grid">
            <div><span>Session</span><strong>{workflow.sessionStatus || '—'}</strong></div>
            <div><span>Acquisition</span><strong>{workflow.acquisitionStatus || '—'}</strong></div>
            <div><span>Validation finale</span><strong>{String(workflow.validation?.final_status ?? '—')}</strong></div>
          </div>
          <p className="p09-note">{p09.status?.note}</p>
          {p09.status?.residual?.views.map(({ view, delta }) => <div key={view} className="p09-feature">
            <b>{view}</b><span>Δ jeu {delta.gap_px.toFixed(1)} px · Δ latéral {delta.lateral_px.toFixed(1)} px · Δ angle {delta.angle_deg.toFixed(2)}°</span>
          </div>)}
        </section>}
        {displayedSection === 'Résultats' && !bench && <ResultsPanel plan={plan} mode={mode} session={session} workflow={workflow} />}
      </div>}
    </aside>
  )
}
