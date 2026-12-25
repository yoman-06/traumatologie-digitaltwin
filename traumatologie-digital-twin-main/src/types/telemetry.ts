import type { P09Feature, P09Runtime } from '../lib/p09'

export type TelemetrySource = 'ros2' | 'websocket' | 'sse'

export type LiveTelemetry = {
  schema: 'orthoalign.live.telemetry.v1'
  source: string
  synthetic?: boolean
  synthetic_notice?: string
  sequence: number
  stamp_ns: number
  stamp_iso: string
  session_id: string
  phase: string
  armed: boolean
  busy: boolean
  stop: boolean
  note: string
  q: number[] | null
  rail: number | null
  rail_direction?: string
  target: number[] | null
  target_index: number | null
  percent: number
  features: P09Feature[]
  vision?: P09Runtime
  analysis_age_s?: number | null
  commanded_transform: {
    transforms: Record<string, number[][]>
    carriage_x_mm: number
    s7_angle_deg: number
    s7_direction: string
    s7_gap_mm: number
    s7_gap_source: string
    platform_theta_deg: number[]
    source_kind: string
  } | null
  transform_error?: string
  campaign?: {
    total: number
    remaining_epoch: number
    cycles: number
    target_index: number | null
  }
  link?: { connected?: boolean; port?: string | null }
  cameras?: { live?: boolean; mode_ok?: boolean }
  reverse?: boolean
}

/** Enveloppe locale : l'horodatage de réception vient de la machine du navigateur. */
export type LiveTelemetryEnvelope = {
  data: LiveTelemetry
  receivedAt: number
  source: TelemetrySource
}

export type TelemetryConnection = {
  online: boolean
  stale: boolean
  source: TelemetrySource | 'offline'
  lastMessageAt: number
  everConnected: boolean
  attempts: number
}
