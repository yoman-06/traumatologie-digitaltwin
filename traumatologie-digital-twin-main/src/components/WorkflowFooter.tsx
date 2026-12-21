import { useCallback, useEffect, useState } from 'react'
import { Activity, Camera, CheckCircle2, ChevronUp, ClipboardList, RotateCcw, XCircle } from 'lucide-react'
import type { Decision, OrthoSessionInfo } from '../hooks/useOrthoBridge'
import type { JsonRecord, WorkflowDetails } from '../types/workflow'
import type { OrthoMode } from '../types/simulation'
import WorkflowDetailModal from './WorkflowDetailModal'

type Props = {
  mode: OrthoMode
  session: OrthoSessionInfo
  workflow: WorkflowDetails
  onDecision: (decision: Decision) => void
}

type PanelKey = 'session' | 'acquisition' | 'plan' | 'validation' | null

const SESSION_FIELDS = [
  'session_id', 'session_status', 'acquisition_status',
  'start_timestamp', 'stream_status', 'total_frames_received', 'completion_status', 'end_timestamp',
]
const ACQUISITION_FIELDS = [
  'session_id', 'stream_id', 'acquisition_status', 'stream_status',
  'started_at', 'frames_received', 'fps', 'quality_status',
  'error_type', 'error_message', 'error_timestamp', 'error_status', 'resumed_at',
]

const pickFields = (data: JsonRecord | null, keys: string[]): JsonRecord | null => {
  if (!data) return null
  const result: JsonRecord = {}
  for (const key of keys) {
    if (data[key] !== undefined) result[key] = data[key]
  }
  return Object.keys(result).length > 0 ? result : null
}

const toneOf = (value: string) => {
  const normalized = value.trim().toUpperCase()
  if (['COMPLETED', 'SUCCESS', 'OK'].includes(normalized)) return 'is-ok'
  if (['STARTED', 'RUNNING', 'EXECUTING', 'RESUMED', 'ACTIVE', 'VALIDATED'].includes(normalized)) return 'is-active'
  if (['ERROR', 'FAILED'].includes(normalized)) return 'is-error'
  if (['PENDING', 'NOT_STARTED', 'INITIALIZED', 'WAITING', 'UNKNOWN', 'REJECTED', 'CANCELLED'].includes(normalized)) return 'is-neutral'
  return 'is-neutral'
}

const display = (value: string) => value || '—'

export default function WorkflowFooter({ mode, session, workflow, onDecision }: Props) {
  const [open, setOpen] = useState<PanelKey>(null)
  const closePanel = useCallback(() => setOpen(null), [])
  const togglePanel = (panel: Exclude<PanelKey, null>) => setOpen((current) => current === panel ? null : panel)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.workflow-footer-slot')) setOpen(null)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const sessionData = pickFields(workflow.session, SESSION_FIELDS)
  const acquisitionData = pickFields(workflow.acquisition, ACQUISITION_FIELDS)
  const planData = workflow.plan
  const validationData = workflow.validation
  const sessionValue = display(workflow.sessionStatus)
  const acquisitionValue = display(workflow.acquisitionStatus)
  const planValue = display(workflow.planStatus)
  const validationValue = display(String(validationData?.final_status ?? ''))
  const canDecide = mode === 'simulation' && session.state === 'WAIT_DECISION'

  const decide = (decision: Decision) => {
    onDecision(decision)
    setOpen(null)
  }

  return <footer className="workflow-footer" aria-label="Statuts des workflows">
    <div className="workflow-footer-slot">
      <button type="button" className={`workflow-footer-item ${toneOf(sessionValue)}`} onClick={() => togglePanel('session')} aria-haspopup="dialog" aria-expanded={open === 'session'} title="Voir les champs session_status">
        <span className="workflow-footer-icon"><Activity size={18} /></span>
        <span className="workflow-footer-copy"><small>SESSION STATUS</small><strong>{sessionValue}</strong></span>
        <ChevronUp size={14} />
      </button>
      {open === 'session' && <WorkflowDetailModal title="Session status" subtitle="Champs WF1 · session_status" data={sessionData} onClose={closePanel} />}
    </div>

    <div className="workflow-footer-slot">
      <button type="button" className={`workflow-footer-item ${toneOf(acquisitionValue)}`} onClick={() => togglePanel('acquisition')} aria-haspopup="dialog" aria-expanded={open === 'acquisition'} title="Voir les champs acquisition_status">
        <span className="workflow-footer-icon"><Camera size={18} /></span>
        <span className="workflow-footer-copy"><small>ACQUISITION STATUS</small><strong>{acquisitionValue}</strong></span>
        <ChevronUp size={14} />
      </button>
      {open === 'acquisition' && <WorkflowDetailModal title="Acquisition status" subtitle="Champs WF1 · acquisition_status" data={acquisitionData} onClose={closePanel} />}
    </div>

    <div className="workflow-footer-slot">
      <button type="button" className={`workflow-footer-item workflow-footer-plan ${toneOf(planValue)}`} onClick={() => togglePanel('plan')} aria-haspopup="dialog" aria-expanded={open === 'plan'} title="Voir WF2 — Plan de Réalignement">
        <span className="workflow-footer-icon"><ClipboardList size={18} /></span>
        <span className="workflow-footer-copy"><small>PLAN DE RÉALIGNEMENT</small><strong>{planValue}</strong></span>
        <ChevronUp size={14} />
      </button>
      {open === 'plan' && <WorkflowDetailModal
        title="WF2 — Plan de Réalignement"
        subtitle="Field: plan_status"
        data={planData}
        onClose={closePanel}
        actions={planData ? <div className="workflow-decision">
          <span className="workflow-decision-label">DÉCISION HUMAINE</span>
          <div className="workflow-decision-buttons">
            <button type="button" className="action-button action-primary" disabled={!canDecide} onClick={() => decide('VALIDER')}><CheckCircle2 size={14} />Valider</button>
            <button type="button" className="action-button" disabled={!canDecide} onClick={() => decide('REJETER')}><XCircle size={14} />Rejeter</button>
            <button type="button" className="action-button" disabled={!canDecide} onClick={() => decide('ANNULER')}><RotateCcw size={14} />Annuler</button>
          </div>
          {!canDecide && <span className="workflow-decision-note">Aucune validation n’est actuellement attendue.</span>}
        </div> : undefined}
      />}
    </div>

    <div className="workflow-footer-slot">
      <button type="button" className={`workflow-footer-item workflow-footer-validation ${toneOf(validationValue)}`} onClick={() => togglePanel('validation')} aria-haspopup="dialog" aria-expanded={open === 'validation'} title="Voir WF3 — Final Validation">
        <span className="workflow-footer-icon"><CheckCircle2 size={18} /></span>
        <span className="workflow-footer-copy"><small>FINAL VALIDATION</small><strong>{validationValue}</strong></span>
        <ChevronUp size={14} />
      </button>
      {open === 'validation' && <WorkflowDetailModal
        title="WF3 — Final Validation"
        subtitle="Field: final_status"
        data={validationData}
        onClose={closePanel}
      />}
    </div>
  </footer>
}