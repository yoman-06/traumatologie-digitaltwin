import { useEffect, useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import WorkflowFields, { type WorkflowSection } from './WorkflowFields'
import type { JsonRecord } from '../types/workflow'

type Props = {
  section: WorkflowSection
  title: string
  subtitle?: string
  data: JsonRecord | null
  onClose: () => void
  actions?: ReactNode
  children?: ReactNode
  hideDefaultData?: boolean
}

export default function WorkflowDetailModal({ section, title, subtitle, data, onClose, actions, children, hideDefaultData = false }: Props) {
  const titleId = useId()
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const popover = (
    <section className="workflow-modal workflow-popover" role="dialog" aria-labelledby={titleId}>
        <header className="workflow-modal-header">
          <div>
            <span className="drawer-kicker">WORKFLOW OUTPUT</span>
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="workflow-modal-close" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </header>
        {actions ? <div className="workflow-modal-actions">{actions}</div> : null}
        <div className="workflow-modal-body">
          {!hideDefaultData && <WorkflowFields section={section} data={data} />}
          {children}
        </div>
    </section>
  )
  return popover
}
