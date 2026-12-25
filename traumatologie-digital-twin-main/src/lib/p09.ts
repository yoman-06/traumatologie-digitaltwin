export const P09_SERVER = 'http://localhost:5000'

export type P09Status = {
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
}
