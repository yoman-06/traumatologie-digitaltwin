import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, Square, Workflow, X } from 'lucide-react'
import type { OrthoSessionInfo } from '../hooks/useOrthoBridge'
import type { OrthoMode, SimulationPlan } from '../types/simulation'
import WorkflowDiagram from './WorkflowDiagram'

type WorkflowDefinition = {
  id: string
  name: string
}

const workflows: WorkflowDefinition[] = [
  { id: 'WF-01', name: 'Session Management & Data Quality Control' },
  { id: 'WF-02', name: 'Human Validation & Approval' },
  { id: 'WF-03', name: 'Monitoring, Évaluation & Ajustement' },
  { id: 'WF-04', name: 'Vérification Finale & Rapport' },
]

type Props = {
  acquisitionStatus?: string
  stopped?: boolean
  session: OrthoSessionInfo
  onStart: () => void
  onStop: () => void
  mode: OrthoMode
  running: boolean
  plan: SimulationPlan | null
}

const fmt = (value: number | undefined | null, digits = 2) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—'
)
const signed = (value: number | undefined | null, digits = 2) => (
  typeof value === 'number' && Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(digits)}` : '—'
)

export default function WorkflowPanel({ acquisitionStatus, stopped, session, onStart, onStop, mode, running, plan }: Props) {
  const [previewWorkflow, setPreviewWorkflow] = useState<WorkflowDefinition | null>(null)
  const titleId = useId()
  const bench = acquisitionStatus !== undefined

  // Fermeture de l'image du workflow avec Échap.
  useEffect(() => {
    if (!previewWorkflow) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewWorkflow(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewWorkflow])

  return <div className="workflow-panel">
    <div className="panel-heading"><Workflow size={19} /><h3>Fusion AI Workflows</h3></div>
    <p className="workflow-intro">Clique sur <strong>Open</strong> pour afficher le schéma du workflow.</p>

    <section className="live-session-card" aria-label="Session en cours">
      <div className="live-session-top">
        <span className={`live-session-dot ${session.connected ? 'is-online' : ''}`} />
        <strong>{session.connected ? 'Connecté' : 'Déconnecté'}</strong>
        <em>{session.state}</em>
      </div>
      <div className="live-session-grid">
        <div><span>Session</span><strong>{session.sessionId || '—'}</strong></div>
        <div><span>{bench ? 'Acquisition' : mode === 'simulation' ? 'Étapes' : 'Frames'}</span><strong>{bench ? acquisitionStatus || '—' : mode === 'simulation' ? (plan?.steps.length ?? '—') : session.frames}</strong></div>
        <div><span>Statut</span><strong>{session.status || '—'}</strong></div>
      </div>
      {mode === 'simulation' && plan && <div className="live-session-plan">
        <span>{plan?.source === 'REAL_HYBRID' ? 'PLAN RÉEL · P09' : 'PLAN M4 · SIMULATION'}</span>
        <strong>Gap {fmt(plan.initial_gap_mm)} → {fmt(plan.final_gap_mm)} mm · Chariot {signed(plan.carriage_x_mm)} mm · Plateforme {signed(plan.platform_target_offset_mm.x_mm)} mm</strong>
      </div>}
      {!bench && session.lastEvent && <p className="live-session-event">Dernier événement : <strong>{session.lastEvent}</strong></p>}
      <div className="live-session-actions">
        <button className="action-button action-primary" onClick={onStart} disabled={running || stopped || (bench && !session.connected)}><Play size={13} />{!bench && mode === 'demo' ? 'Démarrer la démo' : 'Démarrer la session'}</button>
        <button className="action-button" onClick={onStop} disabled={!running}><Square size={12} />{bench ? 'Annuler' : 'Arrêter'}</button>
      </div>
      {mode === 'simulation' && <p className="live-session-hint">La décision humaine se prend dans le popup du <strong>plan de réalignement</strong>, dans le pied de page.</p>}
    </section>

    <section className="automation-workflow-grid" aria-label="Fusion AI workflows">
      {workflows.map((workflow) => <article className="automation-workflow-card" key={workflow.id}>
        <div className="automation-workflow-card-top">
          <span className="automation-workflow-icon"><Workflow size={18} /></span>
          <span className="automation-workflow-id">{workflow.id}</span>
        </div>
        <strong>{workflow.name}</strong>
        <div className="automation-card-actions">
          <button
            className="automation-open-button"
            type="button"
            aria-label={`Open ${workflow.id} ${workflow.name}`}
            onClick={() => setPreviewWorkflow(workflow)}
          >
            Open
          </button>
        </div>
      </article>)}
    </section>

    {previewWorkflow && createPortal(
      <div
        className="workflow-image-overlay"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewWorkflow(null) }}
      >
        <section className="workflow-image-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
          <header className="workflow-image-header">
            <div>
              <span className="drawer-kicker">{previewWorkflow.id}</span>
              <h3 id={titleId}>{previewWorkflow.name}</h3>
            </div>
            <button type="button" className="workflow-image-close" onClick={() => setPreviewWorkflow(null)} aria-label="Fermer l'image du workflow">
              <X size={20} />
            </button>
          </header>
          <div className="workflow-image-body">
            <WorkflowDiagram workflowId={previewWorkflow.id} title={previewWorkflow.name} />
          </div>
        </section>
      </div>,
      document.body,
    )}
  </div>
}
