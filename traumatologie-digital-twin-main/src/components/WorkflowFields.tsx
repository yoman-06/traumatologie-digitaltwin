import type { JsonRecord } from '../types/workflow'

export type WorkflowSection = 'session' | 'acquisition' | 'plan' | 'validation'
const fields: Record<string, string[]> = {
  SESSION_STARTED: ['session_id', 'session_status', 'acquisition_status', 'start_timestamp'],
  SESSION_COMPLETED: ['session_id', 'session_status', 'acquisition_status', 'stream_status', 'total_frames_received', 'completion_status', 'end_timestamp'],
  ACQUISITION_STARTED: ['session_id', 'stream_id', 'acquisition_status', 'stream_status', 'started_at'],
  ACQUISITION_UPDATED: ['session_id', 'stream_id', 'stream_status', 'frames_received', 'fps', 'quality_status'],
  ACQUISITION_ERROR: ['session_id', 'stream_id', 'error_type', 'stream_status', 'error_message', 'error_timestamp', 'error_status'],
  ACQUISITION_RESUMED: ['session_id', 'stream_id', 'stream_status', 'acquisition_status', 'frames_received', 'error_status', 'resumed_at'],
  CORRECTION_PLAN_PENDING: ['event', 'session_id', 'plan_id', 'plan_status', 'current_position', 'target_position', 'proposed_movement'],
  FINAL_VALIDATION: ['event', 'session_id', 'final_status', 'results', 'failed_axes', 'timestamp'],
}
const axes = ['x', 'y', 'z', 'yaw', 'pitch', 'roll']
const resultFields = ['axis', 'actual', 'min', 'max', 'status']
const record = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}

function Value({ name, value }: { name: string; value: unknown }) {
  if (Array.isArray(value)) {
    if (!value.length) return <>Aucun</>
    return <div className="workflow-field-items">{value.map((item, index) =>
      typeof item === 'object' && item !== null
        ? <Fields key={index} data={record(item)} names={resultFields} />
        : <span key={index}>{String(item)}</span>)}</div>
  }
  if (value && typeof value === 'object') {
    const names = name === 'proposed_movement' ? axes.map(axis => 'delta_' + axis) : axes
    return <Fields data={record(value)} names={names} />
  }
  return <>{value == null ? '—' : String(value)}</>
}

function Fields({ data, names }: { data: JsonRecord; names: string[] }) {
  return <dl className="workflow-fields">{names.filter(name => name in data).map(name =>
    <div className="workflow-field" key={name}>
      <dt>{name}</dt><dd><Value name={name} value={data[name]} /></dd>
    </div>)}</dl>
}

function eventOf(data: JsonRecord, section: WorkflowSection): string {
  if (section === 'session') return data.session_status === 'COMPLETED' ? 'SESSION_COMPLETED' : 'SESSION_STARTED'
  if (section === 'plan') return 'CORRECTION_PLAN_PENDING'
  if (section === 'validation') return 'FINAL_VALIDATION'
  if (data.event_type) return String(data.event_type)
  if (data.error_status === 'OPEN') return 'ACQUISITION_ERROR'
  if (data.resumed_at) return 'ACQUISITION_RESUMED'
  if ('quality_status' in data || 'fps' in data) return 'ACQUISITION_UPDATED'
  return 'ACQUISITION_STARTED'
}

export default function WorkflowFields({ section, data }: { section: WorkflowSection; data: JsonRecord | null }) {
  let body = record(data)
  if (section === 'validation') body = record(body.FINAL_VALIDATION || (body.event === 'FINAL_VALIDATION' ? body : null))
  if (section === 'plan' && body.WF2) body = record(body.WF2)
  const streams = section === 'acquisition' && !body.stream_id
    ? Object.entries(body).filter(([name]) => ['TOP', 'SIDE'].includes(name))
    : [['', body] as const]
  const visible = streams.filter(([, value]) => {
    const row = record(value)
    return (fields[eventOf(row, section)] || []).some(name => name in row)
  })
  if (!visible.length) return <p className="workflow-empty">Aucune donnée reçue pour le moment.</p>
  return <>{visible.map(([name, value]) => {
    const row = record(value)
    return <section key={name} className="workflow-field-group">
      {name && <h3>{name}</h3>}
      <Fields data={row} names={fields[eventOf(row, section)] || []} />
    </section>
  })}</>
}
