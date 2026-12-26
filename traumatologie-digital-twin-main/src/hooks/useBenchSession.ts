import { useState } from 'react'
import { P09_SERVER, type P09Status } from '../lib/p09'
import type { Decision } from './useOrthoBridge'
import type { WorkflowDetails } from '../types/workflow'

export function useBenchSession(status: P09Status | null, online: boolean, synced: boolean) {
  const [error, setError] = useState('')
  const wf = status?.workflows
  const running = Boolean(wf?.active)
  const pending = Boolean(running && online && synced && status?.phase === 'OUT'
    && !status.busy && wf?.plan?.plan_id && !wf.decision)
  const streams = wf?.acquisition ?? {}
  const values = Object.values(streams)
  const final = wf?.validation.FINAL_VALIDATION
  const workflow: WorkflowDetails = {
    session: wf?.session && Object.keys(wf.session).length ? wf.session : null,
    acquisition: values.length ? streams : null,
    plan: wf?.plan ? { ...wf.plan, session_id: wf.session_id, source: 'Consignes OA6 · mm / degrés',
      ...(wf.decision ? { decision: wf.decision } : {}),
      ...(Object.keys(wf.reply_plan).length ? { WF2: wf.reply_plan } : {}) } : null,
    validation: wf && Object.keys(wf.validation).length ? { ...wf.validation,
      final_status: wf.validation.RECALCULATION_REQUEST ? 'À REVOIR' : final?.final_status } : null,
    sessionStatus: String(wf?.session.session_status ?? ''),
    acquisitionStatus: String(wf?.session.session_status === 'COMPLETED' ? wf.session.acquisition_status ?? ''
      : values.some(v => v.stream_status === 'ERROR') ? 'ERROR'
      : values.map(v => v.acquisition_status ?? v.stream_status).filter(Boolean).join(' / ')
        || wf?.session.acquisition_status || ''),
    planStatus: String(wf?.decision || wf?.reply_plan.plan_status || wf?.plan?.plan_status || ''),
  }
  async function send(command: string) {
    setError('')
    if (command === 'return' && (!pending || !window.confirm(
      'Valider le mouvement du banc ? Vérifiez le dégagement, la consigne et l’arrêt matériel.'))) return
    try {
      const response = await fetch(P09_SERVER + '/api/action/' + command, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ g: status?.generation, plan_id: wf?.plan?.plan_id, ok: command === 'return' }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Commande refusée')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Contrôleur indisponible')
    }
  }
  const decide = (choice: Decision) => send(({ VALIDER: 'return', REJETER: 'reject', ANNULER: 'cancel' })[choice])
  return { workflow, running, pending, error, send, decide }
}
