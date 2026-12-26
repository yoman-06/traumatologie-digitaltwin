import { P09_SERVER } from './endpoints'

export { P09_SERVER }

export type P09Action = {
  command: string
  label: string
  requires_confirm: boolean
}

export type P09Feature = {
  view: string
  message: string
  valid: boolean
  s: number[] | null
  tips?: number[][]
  axes?: Array<{ fragment: string; slope: number; intercept: number }>
  confidence: number | null
  units?: { s: string[]; tips: string }
  synthetic?: boolean
  step?: string
  cause?: string
  aggregated?: number
  variation?: {
    gap_px?: number
    lateral_px?: number
    angle_deg?: number
    t01_px?: number
    t02_px?: number
  } | null
  method?: string
}

export type P09CameraInfo = {
  role: string
  node: string
  connected: boolean
  width: number
  height: number
  fps_driver: number
  fps_measured: number
  error: string
}

export type P09Runtime = {
  ready: boolean
  loading: boolean
  backend: string
  engine: string
  device: string
  precision: string
  error: string
  gpu_active: boolean
  last_inference_ms: number | null
  synthetic?: boolean
}

type Fields = Record<string, unknown>
export type P09Status = {
  alignment_profile?: "preset" | "range6"
  workflows?: {
    active: boolean
    session_id: string
    missing: string[]
    error: string
    session: Fields
    acquisition: Record<string, Fields>
    plan: (Fields & { plan_id: string }) | null
    reply_plan: Fields
    decision: string
    validation: Record<string, Fields>
  }
  note: string
  phase: string
  busy: boolean
  stop: boolean
  ports: string[]
  live: boolean
  pose: number[] | null
  platform_pose: number[] | null
  bone_pose: number[] | null
  bone_offset: number[] | null
  bone_pose_source: 'vision' | 'firmware' | null
  visual_ready: boolean
  visual_q: number[] | null
  res: string
  ref: boolean
  cal: boolean
  armed: boolean
  cls: number
  esp: string | null
  models: boolean
  probe_ok: boolean
  devices: { TOP: string | null; SIDE: string | null; ESP: string | null }
  // Contrôleur intégré OA6-P09
  server?: string
  protocol?: string
  synthetic?: boolean
  source?: string
  synthetic_notice?: string
  generation?: number
  percent?: number
  q?: number[] | null
  rail?: number | null
  rail_direction?: string
  gap_mm?: number | null
  target?: number[] | null
  target_index?: number | null
  features?: P09Feature[]
  analysis_age_s?: number | null
  vision?: P09Runtime
  cameras?: { live?: boolean; mode_ok?: boolean; cameras?: P09CameraInfo[] }
  campaign?: {
    preset?: { id: number; name: string; fracture: number[]; alignment: number[] } | null
    target_pose_source?: string
    total: number
    remaining_epoch: number
    cycles: number
    last_target: number | null
    target_pose: number[] | null
    trajectory_ready: boolean
    base_measured: boolean
    park_measured: boolean
  }
  trajectory?: {
    valid: boolean
    percent: number
    forward: number[][]
    return: number[][]
    ik_preview?: { delta_deg: number[]; servo_angles_deg: number[]; ticks: number[] } | null
    errors?: Array<{ edge: string; reason: string }>
  } | null
  actions?: P09Action[]
  primary_action?: P09Action | null
  secondary_actions?: P09Action[]
  reverse?: boolean
  swap_available?: boolean
  link?: { connected?: boolean; armed?: boolean; port?: string | null }
  heartbeat_age_s?: number | null
  safety?: string
  action?: string
  error?: string
  residual?: {
    available: boolean
    step: string
    message: string
    views: Array<{
      view: string
      s: number[]
      base_s: number[]
      delta: { gap_px: number; lateral_px: number; angle_deg: number }
      cause: string
    }>
  } | null
  measurement_checks?: Array<{ step: string; attempt: number; accepted: boolean; cause: string; at: string }>
}
