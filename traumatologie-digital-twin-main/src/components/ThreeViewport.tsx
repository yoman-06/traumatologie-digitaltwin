import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Box, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { OrthoMode, SimulationExecution, SimulationPlan } from '../types/simulation'
import type { LiveTelemetryEnvelope } from '../types/telemetry'
import { CAMERA_SERVER } from '../lib/endpoints'

const roomModelPath = '/models/ORTHOALIGN_AI_ROOM.glb'
const wallImagePath = '/images/maquette-screen.png'
const wallImageAspect = 565 / 334
const maquetteModelPath = '/models/ORTHOALIGN_AI_P6_Hexapode_Fixe_XZ_optimized.glb'
type MedicalFinish = { color: string; roughness: number; metalness: number }
type SimulationBaseTransform = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
type CameraView = {
  position: THREE.Vector3
  target: THREE.Vector3
  near: number
  far: number
  minDistance: number
  maxDistance: number
}

function finishForMaterial(name: string): MedicalFinish | null {
  if (/^Main Walls\b/i.test(name)) return { color: '#F3F5F2', roughness: 0.94, metalness: 0 }
  if (/^Warm White Matte Hospital Ceiling$/i.test(name)) return { color: '#FAFBFC', roughness: 0.97, metalness: 0 }
  if (/^Warm Light Grey Anti-Slip Hospital Flooring$/i.test(name)) return { color: '#E1E7E9', roughness: 0.96, metalness: 0 }
  if (/^West Cabinet \| Soft White Fronts$/i.test(name)) return { color: '#DCE8E4', roughness: 0.68, metalness: 0 }
  if (/^West Cabinet \| Porcelain Grey$/i.test(name)) return { color: '#E3EBE8', roughness: 0.72, metalness: 0 }
  if (/^West Cabinet \| Solid Surface Countertop$/i.test(name)) return { color: '#E1E7E9', roughness: 0.7, metalness: 0 }
  if (/^vinyle_bleu\.001$/i.test(name)) return { color: '#63869A', roughness: 0.9, metalness: 0 }
  if (/Clinical Green Detail|Clinical Soft Green Accent|Soft Green Controls|^teal(?:\.\d+)?$|sterile teal drape|folded blue green textile/i.test(name)) {
    return { color: '#55AEB5', roughness: 0.72, metalness: 0 }
  }
  if (/HD \| Coton casaques|tenue turquoise sombre/i.test(name)) return { color: '#07536B', roughness: 0.88, metalness: 0 }
  if (/brushed stainless|satin stainless|stainless steel|satin alloy|anodized equipment rail|metal poli|polished metal|\bsteel(?:\.\d+)?$|\bchrome(?:\.\d+)?$/i.test(name)) {
    return { color: '#B8C8CF', roughness: 0.5, metalness: 0.32 }
  }
  if (/porcelain white|clinical white housing|warm white powder coat|matte white trim/i.test(name)) {
    return { color: '#F3F5F2', roughness: 0.68, metalness: 0 }
  }
  return null
}

function applyMedicalPalette(root: THREE.Object3D, createdMaterials: Set<THREE.Material>) {
  const clones = new WeakMap<THREE.Material, THREE.Material>()
  const cloneWithFinish = (material: THREE.Material, finish: MedicalFinish) => {
    const clone = material.clone()
    if (clone instanceof THREE.MeshStandardMaterial) {
      clone.color.set(finish.color)
      clone.roughness = finish.roughness
      clone.metalness = finish.metalness
      clone.needsUpdate = true
    }
    createdMaterials.add(clone)
    return clone
  }

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const objectFinish = object.name === 'Zone_bleue_table_arrondie'
      ? { color: '#63869A', roughness: 0.93, metalness: 0 }
      : object.name === 'Wall_Right_East_Dashboard'
        ? { color: '#C7D0D5', roughness: 0.86, metalness: 0 }
        : null
    const apply = (material: THREE.Material) => {
      if (objectFinish) return cloneWithFinish(material, objectFinish)
      const finish = finishForMaterial(material.name)
      if (!finish) return material
      const existingClone = clones.get(material)
      if (existingClone) return existingClone
      const clone = cloneWithFinish(material, finish)
      clones.set(material, clone)
      return clone
    }
    object.material = Array.isArray(object.material) ? object.material.map(apply) : apply(object.material)
  })
}

function applySurgeonExaminationLean(root: THREE.Object3D) {
  const staticAssembly = root.getObjectByName('21_MEDECIN_CHIRURGIEN | deplacer ensemble')
  const armature = root.getObjectByName('ARM_SURGEON')
  const skinnedAssembly = root.getObjectByName('RIGCOPY | 21_MEDECIN_CHIRURGIEN | deplacer ensemble')
  const doctorPoseGroup = root.getObjectByName('ORTHOALIGN_SURGEON_RUNTIME_GROUP')
  if (!staticAssembly || !armature || !skinnedAssembly || !doctorPoseGroup) return false
  // The static GLB copy overlaps the animated surgeon. Keep it hidden even if IK validation fails.
  staticAssembly.visible = false

  // Exact bone names from ORTHOALIGN_AI_ROOM.glb. Keep the 3x lateral lean separate
  // from the independently tuned forward trunk inclination.
  const lateralLean3x = new Map([
    ['spine.01', -0.21],
    ['spine.02', -0.105],
    ['chest', 0.42],
    ['clavicle.L', 0.15],
    ['upper_arm.L', 0.36],
    ['forearm.L', 0.36],
  ])
  const forwardInclination = new Map([
    ['spine.01', -0.22],
    ['spine.02', -0.20],
    ['chest', -0.12],
    ['clavicle.L', -0.04],
  ])
  const requiredBones = [...lateralLean3x.keys(), 'hand.L', 'middle.03.L']
  const bones = requiredBones.map((name) => armature.getObjectByName(name))
  let hasBoundRig = false
  skinnedAssembly.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && bones.every((bone) => bone && object.skeleton.bones.includes(bone as THREE.Bone))) {
      hasBoundRig = true
    }
  })
  if (bones.some((bone) => !(bone instanceof THREE.Bone)) || !hasBoundRig) return false

  staticAssembly.visible = false
  const localX = new THREE.Vector3(1, 0, 0)
  const localZ = new THREE.Vector3(0, 0, 1)
  const applyPose = (adjustments: Map<string, number>, axis: THREE.Vector3) => {
    for (const [name, radians] of adjustments) {
      const bone = armature.getObjectByName(name)
      if (bone instanceof THREE.Bone) {
        bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, radians))
      }
    }
  }
  applyPose(lateralLean3x, localX)
  applyPose(forwardInclination, localZ)
  root.updateMatrixWorld(true)

  const patientFocus = getPatientLegAndHexapodBounds(root)
  if (!patientFocus) return false
  const hexapodBounds = new THREE.Box3()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh && /^Hexapod\b/i.test(object.name.replace(/_/g, ' '))) {
      hexapodBounds.union(new THREE.Box3().setFromObject(object))
    }
  })
  if (hexapodBounds.isEmpty()) return false

  const shoulder = armature.getObjectByName('upper_arm.L') as THREE.Bone
  const elbow = armature.getObjectByName('forearm.L') as THREE.Bone
  const wrist = armature.getObjectByName('hand.L') as THREE.Bone
  const middleTip = armature.getObjectByName('middle.03.L') as THREE.Bone
  const legBounds = patientFocus.legBounds
  const legCenter = legBounds.getCenter(new THREE.Vector3())
  const shoulderWorld = shoulder.getWorldPosition(new THREE.Vector3())
  const oppositeShoulder = armature.getObjectByName('upper_arm.R')
  if (!(oppositeShoulder instanceof THREE.Bone)) return false
  const oppositeShoulderWorld = oppositeShoulder.getWorldPosition(new THREE.Vector3())
  const handSideX = Math.sign(shoulderWorld.x - legCenter.x) || -1
  const target = new THREE.Vector3(
    handSideX < 0
      ? Math.min(legBounds.min.x - 0.12, hexapodBounds.min.x - 0.08)
      : Math.max(legBounds.max.x + 0.12, hexapodBounds.max.x + 0.08),
    legBounds.max.y + 0.09,
    legBounds.max.z - 0.02,
  )

  // Rotate the one visible animated doctor hierarchy once around its shared vertical pivot.
  // The static source copy stays hidden; armature and skinned meshes share this group.
  if (staticAssembly.parent !== root || armature.parent !== doctorPoseGroup || skinnedAssembly.parent !== doctorPoseGroup || doctorPoseGroup.parent !== root) return false
  const chest = armature.getObjectByName('chest')
  if (!(chest instanceof THREE.Bone)) return false
  const anatomicalLeft = shoulderWorld.clone().sub(oppositeShoulderWorld).setY(0).normalize()
  const currentForward = chest.localToWorld(new THREE.Vector3(1, 0, 0)).sub(chest.getWorldPosition(new THREE.Vector3())).setY(0).normalize()
  if (anatomicalLeft.lengthSq() < 1e-8 || currentForward.lengthSq() < 1e-8) return false
  const turnSign = Math.sign(new THREE.Vector3().crossVectors(currentForward, anatomicalLeft).y) || 1
  const rootTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turnSign * Math.PI / 2)
  doctorPoseGroup.quaternion.premultiply(rootTurn).normalize()
  root.updateMatrixWorld(true)
  const turnedShoulderWorld = shoulder.getWorldPosition(new THREE.Vector3())

  // Move only the surgeon assembly toward the target enough to keep the arm reachable
  // with a slight elbow bend; patient, bed, and Hexapod transforms remain untouched.
  const elbowWorld = elbow.getWorldPosition(new THREE.Vector3())
  const wristWorld = wrist.getWorldPosition(new THREE.Vector3())
  const armReach = turnedShoulderWorld.distanceTo(elbowWorld) + elbowWorld.distanceTo(wristWorld)
  const desiredReach = Math.min(0.36, armReach - 0.035)
  const toTarget = target.clone().sub(turnedShoulderWorld)
  const horizontalToTarget = new THREE.Vector3(toTarget.x, 0, toTarget.z)
  const desiredHorizontalReach = Math.sqrt(Math.max(0, desiredReach * desiredReach - toTarget.y * toTarget.y))
  const approachDistance = Math.max(0, horizontalToTarget.length() - desiredHorizontalReach)
  if (!Number.isFinite(approachDistance) || approachDistance > 0.32) return false
  if (approachDistance > 0.001) {
    const worldShift = horizontalToTarget.normalize().multiplyScalar(approachDistance)
    const originLocal = root.worldToLocal(new THREE.Vector3())
    const shiftedLocal = root.worldToLocal(worldShift.clone())
    const localShift = shiftedLocal.sub(originLocal)
    if (doctorPoseGroup.parent !== root) return false
    doctorPoseGroup.position.add(localShift)
  }
  root.updateMatrixWorld(true)

  const chain = ['forearm.L', 'upper_arm.L', 'clavicle.L']
  const maxStepRadians = 0.22
  for (let iteration = 0; iteration < 28; iteration += 1) {
    for (const name of chain) {
      root.updateMatrixWorld(true)
      const joint = armature.getObjectByName(name)
      if (!(joint instanceof THREE.Bone) || !joint.parent) continue
      const jointPosition = joint.getWorldPosition(new THREE.Vector3())
      const wristPosition = wrist.getWorldPosition(new THREE.Vector3())
      const toWrist = wristPosition.sub(jointPosition)
      const toGoal = target.clone().sub(jointPosition)
      if (toWrist.lengthSq() < 1e-8 || toGoal.lengthSq() < 1e-8) continue
      const delta = new THREE.Quaternion().setFromUnitVectors(toWrist.normalize(), toGoal.normalize())
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(delta.w, -1, 1))
      if (angle > maxStepRadians) {
        delta.slerp(new THREE.Quaternion(), 1 - maxStepRadians / angle)
      }
      const desiredWorld = delta.multiply(joint.getWorldQuaternion(new THREE.Quaternion()))
      const parentWorldInverse = joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
      joint.quaternion.copy(parentWorldInverse.multiply(desiredWorld)).normalize()
    }
    root.updateMatrixWorld(true)
    if (wrist.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 0.008) break
  }

  // Aim the extended fingers toward the nearest point on the treated-leg bounds.
  root.updateMatrixWorld(true)
  const wristPosition = wrist.getWorldPosition(new THREE.Vector3())
  const nearestLegPoint = legBounds.clampPoint(wristPosition, new THREE.Vector3())
  const fingerDirection = middleTip.getWorldPosition(new THREE.Vector3()).sub(wristPosition)
  const examinationDirection = nearestLegPoint.sub(wristPosition)
  if (fingerDirection.lengthSq() > 1e-8 && examinationDirection.lengthSq() > 1e-8 && wrist.parent) {
    const wristDelta = new THREE.Quaternion().setFromUnitVectors(fingerDirection.normalize(), examinationDirection.normalize())
    const desiredWristWorld = wristDelta.multiply(wrist.getWorldQuaternion(new THREE.Quaternion()))
    const parentWorldInverse = wrist.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
    wrist.quaternion.copy(parentWorldInverse.multiply(desiredWristWorld)).normalize()
  }

  root.updateMatrixWorld(true)
  const finalHandPosition = wrist.getWorldPosition(new THREE.Vector3())
  return finalHandPosition.distanceTo(target) < 0.035
}
function easeInOut(t: number) {
  return t * t * (3 - 2 * t)
}

function matrixFromRows(rows: number[][]): THREE.Matrix4 | null {
  const a = rows.flat()
  if (a.length !== 16) return null
  const matrix = new THREE.Matrix4()
  matrix.set(
    a[0], a[1], a[2], a[3],
    a[4], a[5], a[6], a[7],
    a[8], a[9], a[10], a[11],
    a[12], a[13], a[14], a[15],
  )
  return matrix
}

type PatientFocusBounds = { bounds: THREE.Box3; legBounds: THREE.Box3 }
type CameraTween = { startedAt: number; duration: number; startPosition: THREE.Vector3; startTarget: THREE.Vector3; endPosition: THREE.Vector3; endTarget: THREE.Vector3 }

function getPatientLegAndHexapodBounds(root: THREE.Object3D): PatientFocusBounds | null {
  const patientMeshName = 'patient gow LP Material #469 0'
  const patientMeshes: THREE.Mesh[] = []
  const hexapodBounds = new THREE.Box3()
  root.updateMatrixWorld(true)
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const normalizedName = object.name.replace(/[_\s]+/g, ' ').trim()
    if (normalizedName === patientMeshName) patientMeshes.push(object)
    if (/^Hexapod\b/i.test(object.name.replace(/_/g, ' '))) hexapodBounds.union(new THREE.Box3().setFromObject(object))
  })
  const patientMesh = patientMeshes[0]
  const positions = patientMesh?.geometry.getAttribute('position')
  const indices = patientMesh?.geometry.index
  if (!patientMesh || !positions || !indices || indices.count < 3 || hexapodBounds.isEmpty()) return null
  const parents = Array.from({ length: positions.count }, (_, index) => index)
  const find = (index: number): number => { const parent = parents[index]; if (parent !== index) parents[index] = find(parent); return parents[index] }
  const join = (left: number, right: number) => { const leftRoot = find(left); const rightRoot = find(right); if (leftRoot !== rightRoot) parents[rightRoot] = leftRoot }
  for (let index = 0; index + 2 < indices.count; index += 3) { const a = indices.getX(index), b = indices.getX(index + 1), c = indices.getX(index + 2); join(a, b); join(b, c) }
  const components = new Map<number, THREE.Box3>()
  const point = new THREE.Vector3()
  for (let index = 0; index < indices.count; index += 1) {
    const vertex = indices.getX(index), key = find(vertex)
    let bounds = components.get(key)
    if (!bounds) { bounds = new THREE.Box3(); components.set(key, bounds) }
    point.fromBufferAttribute(positions, vertex)
    bounds.expandByPoint(patientMesh.localToWorld(point.clone()))
  }
  let legBounds: THREE.Box3 | null = null
  let smallestGap = Infinity
  for (const component of components.values()) {
    const dimensions = [component.max.x-component.min.x, component.max.y-component.min.y, component.max.z-component.min.z].sort((a,b)=>b-a)
    if (dimensions[0] < dimensions[1] * 2.4) continue
    const gapX = Math.max(0, hexapodBounds.min.x - component.max.x, component.min.x - hexapodBounds.max.x)
    const gapY = Math.max(0, hexapodBounds.min.y - component.max.y, component.min.y - hexapodBounds.max.y)
    const gapZ = Math.max(0, hexapodBounds.min.z - component.max.z, component.min.z - hexapodBounds.max.z)
    const gap = Math.hypot(gapX, gapY, gapZ)
    if (gap < smallestGap) { smallestGap = gap; legBounds = component }
  }
  if (!legBounds) return null

  return { legBounds, bounds: legBounds.clone().union(hexapodBounds) }
}

function chooseFocusCameraFrame(
  focus: PatientFocusBounds,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): { target: THREE.Vector3; direction: THREE.Vector3; distance: number } {
  // Vue « pied de table » : caméra basse côté pieds, regard vers la jambe et l'hexapode.
  // Le chirurgien apparaît à droite au premier plan, l'équipe à gauche en arrière-plan.
  const target = focus.bounds.getCenter(new THREE.Vector3())
  const direction = new THREE.Vector3(0.23, 0.49, 0.84).normalize()
  const verticalFov = THREE.MathUtils.degToRad(camera.fov)
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect)
  const fitHeight = 0.60 / Math.tan(verticalFov / 2)
  const fitWidth = 1.12 / Math.tan(horizontalFov / 2)
  const distance = Math.max(fitHeight, fitWidth, controls.minDistance * 1.1)
  return { target, direction, distance }
}

export type ThreeViewportHandle = {
  setNavigationMode: (mode: 'rotate' | 'move') => void
  zoom: (factor: number) => void
  reset: () => void
  focusScreen: () => void
  focusPatientLeg: () => void
  resetSimulation: () => void
}
type CameraStats = { frames_received: number; fps: number; last_frame_timestamp: string }
type LiveTarget = {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  scale: THREE.Vector3
}
type Props = {
  mode: OrthoMode
  acquiring?: boolean
  plan: SimulationPlan | null
  execution: SimulationExecution | null
  onReadyChange: (ready: boolean) => void
  onCameraStart?: () => void
  onCameraStats?: (stats: CameraStats) => void
  telemetryRef?: { current: LiveTelemetryEnvelope | null }
  liveSync?: boolean
}

const ThreeViewport = forwardRef<ThreeViewportHandle, Props>(function ThreeViewport(
  { mode, acquiring = true, plan, execution, onReadyChange, onCameraStart, onCameraStats, telemetryRef, liveSync = false }, ref,
) {
  const modeRef = useRef(mode)
  modeRef.current = mode
  const acquiringRef = useRef(acquiring)
  acquiringRef.current = acquiring
  const hostRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const initialPosition = useRef(new THREE.Vector3())
  const initialTarget = useRef(new THREE.Vector3())
  const patientFocusBoundsRef = useRef<PatientFocusBounds | null>(null)
  const cameraTweenRef = useRef<CameraTween | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState('Chargement de la salle opératoire…')

  const cameraStartRef = useRef(onCameraStart)
  cameraStartRef.current = onCameraStart
  const cameraStatsRef = useRef(onCameraStats)
  cameraStatsRef.current = onCameraStats
  const stopCameraRef = useRef<(() => void) | null>(null)
  const focusScreenRef = useRef<(() => void) | null>(null)
  const resetViewRef = useRef<(() => void) | null>(null)
  const simNodesRef = useRef<Record<string, THREE.Object3D>>({})
  const simHomeRef = useRef<Record<string, SimulationBaseTransform>>({})
  const simFrameRef = useRef<number | null>(null)
  const simTokenRef = useRef(0)
  const startedExecutionRef = useRef<string | null>(null)
  const telemetrySourceRef = useRef(telemetryRef)
  telemetrySourceRef.current = telemetryRef
  const liveSyncRef = useRef(liveSync)
  liveSyncRef.current = liveSync
  const liveTargetsRef = useRef<Record<string, LiveTarget>>({})
  const liveLastKeyRef = useRef('')

  const resetSimulation = useCallback(() => {
    simTokenRef.current += 1
    if (simFrameRef.current !== null) {
      cancelAnimationFrame(simFrameRef.current)
      simFrameRef.current = null
    }
    for (const [name, base] of Object.entries(simHomeRef.current)) {
      const object = simNodesRef.current[name]
      if (!object) continue
      object.position.copy(base.position)
      object.quaternion.copy(base.quaternion)
      object.scale.copy(base.scale)
    }
  }, [])

  useImperativeHandle(ref, () => ({
    setNavigationMode: (navigationMode) => { cameraTweenRef.current = null; const controls = controlsRef.current; if (controls) controls.mouseButtons.LEFT = navigationMode === 'rotate' ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN },
    zoom: (factor) => { cameraTweenRef.current = null; const camera = cameraRef.current; const controls = controlsRef.current; if (camera && controls) { camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target); controls.update() } },
    focusPatientLeg: () => {
      const camera = cameraRef.current, controls = controlsRef.current, focus = patientFocusBoundsRef.current
      if (!camera || !controls || !focus) return
      const { target, direction, distance } = chooseFocusCameraFrame(focus, camera, controls)
      cameraTweenRef.current = {
        startedAt: performance.now(),
        duration: 900,
        startPosition: camera.position.clone(),
        startTarget: controls.target.clone(),
        endPosition: target.clone().addScaledVector(direction, distance),
        endTarget: target,
      }
    },
    reset: () => {
      cameraTweenRef.current = null
      if (resetViewRef.current) {
        resetViewRef.current()
      } else {
        stopCameraRef.current?.()
        const camera = cameraRef.current
        const controls = controlsRef.current
        if (camera && controls) { camera.position.copy(initialPosition.current); controls.target.copy(initialTarget.current); controls.update() }
      }
    },
    focusScreen: () => { focusScreenRef.current?.() },
    resetSimulation: () => liveSyncRef.current ? focusScreenRef.current?.() : resetSimulation(),
  }), [resetSimulation, mode])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    setStatus('loading')
    setMessage('Chargement de la salle et de la maquette 3D…')
    onReadyChange(false)
    simNodesRef.current = {}
    simHomeRef.current = {}
    liveTargetsRef.current = {}
    liveLastKeyRef.current = ''
    simTokenRef.current += 1
    if (simFrameRef.current !== null) { cancelAnimationFrame(simFrameRef.current); simFrameRef.current = null }
    startedExecutionRef.current = null

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#EAF0F1')
    const initialFov = 48
    const camera = new THREE.PerspectiveCamera(initialFov, 1, 0.01, 10000)
    cameraRef.current = camera
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.domElement.className = 'room-canvas'
    renderer.domElement.setAttribute('aria-label', 'Vue 3D de la salle et de la maquette hexapode')
    host.appendChild(renderer.domElement)
    const composer = new EffectComposer(renderer)
    const renderPass = new RenderPass(scene, camera)
    const gtaoPass = new GTAOPass(scene, camera, Math.max(host.clientWidth, 1), Math.max(host.clientHeight, 1))
    gtaoPass.updateGtaoMaterial({ radius: 0.16, samples: 16 })
    gtaoPass.updatePdMaterial({ samples: 16, rings: 2 })
    gtaoPass.blendIntensity = 0.22
    const outputPass = new OutputPass()
    composer.addPass(renderPass)
    composer.addPass(gtaoPass)
    composer.addPass(outputPass)
    const controls = new OrbitControls(camera, renderer.domElement)
    controlsRef.current = controls
    controls.addEventListener('start', () => { cameraTweenRef.current = null })
    controls.enableDamping = true
    controls.dampingFactor = 0.075
    controls.screenSpacePanning = true
    controls.enableRotate = true
    controls.enableZoom = true
    controls.enablePan = true
    controls.rotateSpeed = 0.8
    controls.zoomSpeed = 0.9
    controls.panSpeed = 0.85
    controls.minPolarAngle = 0.001
    controls.maxPolarAngle = Math.PI - 0.001
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE
    controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY
    controls.mouseButtons.RIGHT = THREE.MOUSE.PAN
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    scene.add(new THREE.HemisphereLight(0xf8fbfa, 0xbecbca, 1.15))
    scene.add(new THREE.AmbientLight(0xffffff, 0.12))
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1)
    keyLight.castShadow = true
    keyLight.shadow.intensity = 0.6
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.radius = 1.8
    keyLight.shadow.bias = -0.0001
    keyLight.shadow.normalBias = 0.004
    keyLight.position.set(4, 7, 7)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight(0xdaf0f1, 0.3)
    fillLight.position.set(-6, 4, -3)
    scene.add(fillLight)
    const frontFillLight = new THREE.DirectionalLight(0xffffff, 0.18)
    frontFillLight.position.set(-1, 4, 8)
    scene.add(frontFillLight)
    const shadowAssemblyRootNames = new Set([
      'POSTE PATIENT ET HEXAPODE | deplacer ensemble',
      '03_Console_Imagerie_ASSEMBLAGE',
      '09_Moniteur_Mobile_ASSEMBLAGE',
      '11_Chariot_Instruments_ASSEMBLAGE',
      'ANESTHESIA_WORKSTATION_ROOT',
      'SURGICAL_LAMP_01_ROOT',
      'SURGICAL_LAMP_02_ROOT',
    ])
    const shadowCasterNamePattern = /(?:Chariot|Console_Imagerie|Moniteur_Mobile|Anesthesia Machine|Patient Monitor|SURGICAL_LAMP|Cabinet|WEST Upper)/i
    const shadowReceiverNamePattern = /^(?:Room_Floor|Room_Ceiling|Bande_sol|Wall_|Mur ecran|Headwall|.*Cabinet|WEST Upper)/i
    const paletteMaterials = new Set<THREE.Material>()
    const countertopPropGeometries = new Set<THREE.BufferGeometry>()
    const countertopPropMaterials = new Set<THREE.Material>()

    let screenPlane: THREE.Mesh | null = null
    let imagePlane: THREE.Mesh | null = null
    let imageTexture: THREE.Texture | null = null
    let videoTexture: THREE.Texture | null = null
    let screenWidth = 0
    let screenHeight = 0
    let cameraActive = false
    let cameraSession = 0
    let frameCount = 0
    let lastTickCount = 0
    let lastTickTime = 0
    let lastFrameAt = 0
    const retryTimers: number[] = []
    const video = document.createElement('canvas')
    video.width = 1920
    video.height = 624
    const ctx = video.getContext('2d')!
    function drawView(index: number, image?: HTMLImageElement) {
      const x = index * 960
      ctx.fillStyle = '#091827'
      ctx.fillRect(x, 0, 960, 624)
      if (image) ctx.drawImage(image, x + 6, 75, 948, 533)
      ctx.fillStyle = image ? '#b8edff' : '#ffc286'
      ctx.font = 'bold 34px sans-serif'
      ctx.fillText((index ? 'SIDE  ·  LATÉRALE' : 'TOP  ·  ZÉNITHALE') + (image ? '' : '  ·  EN ATTENTE'), x + 25, 50)
      if (videoTexture) videoTexture.needsUpdate = true
    }
    let statsTimer: number | undefined
    let roomFrame: THREE.Group | null = null
    let maquetteFrame: THREE.Group | null = null
    let roomView: CameraView | null = null
    let maquetteView: CameraView | null = null

    const applyCameraView = (view: CameraView) => {
      const currentCamera = cameraRef.current
      const currentControls = controlsRef.current
      if (!currentCamera || !currentControls) return
      currentCamera.position.copy(view.position)
      currentCamera.near = view.near
      currentCamera.far = view.far
      currentCamera.updateProjectionMatrix()
      currentControls.target.copy(view.target)
      currentControls.minDistance = view.minDistance
      currentControls.maxDistance = view.maxDistance
      currentControls.update()
    }

    function pollCamera(id: number, index: number) {
      if (!cameraActive || id !== cameraSession) return
      const image = new Image()
      image.crossOrigin = 'anonymous'
      const finish = (ok: boolean) => {
        if (!cameraActive || id !== cameraSession) return
        drawView(index, ok ? image : undefined)
        if (ok && index === 0) {
          frameCount += 1
          lastFrameAt = Date.now()
        }
        retryTimers[index] = window.setTimeout(() => pollCamera(id, index), ok ? 100 : 800)
      }
      image.onload = () => finish(true)
      image.onerror = () => finish(false)
      image.src = CAMERA_SERVER + '/p09/live/' + index + '?t=' + Date.now()
    }

    function startCamera() {
      if (cameraActive || !screenPlane) return
      cameraActive = true
      cameraSession += 1
      const id = cameraSession
      frameCount = 0
      lastTickCount = 0
      lastTickTime = Date.now()
      lastFrameAt = Date.now()
      screenPlane.visible = true
      if (imagePlane) imagePlane.visible = false
      cameraStartRef.current?.()
      for (const index of [0, 1]) {
        drawView(index)
        pollCamera(id, index)
      }
      statsTimer = window.setInterval(() => {
        if (!cameraActive) return
        const now = Date.now()
        const dt = (now - lastTickTime) / 1000
        const fps = dt > 0 ? (frameCount - lastTickCount) / dt : 0
        lastTickCount = frameCount
        lastTickTime = now
        cameraStatsRef.current?.({
          frames_received: frameCount,
          fps: Math.round(fps * 10) / 10,
          last_frame_timestamp: new Date(lastFrameAt || now).toISOString(),
        })
      }, 1000)
    }

    function stopCamera() {
      cameraActive = false
      cameraSession += 1
      retryTimers.splice(0).forEach(timer => window.clearTimeout(timer))
      if (statsTimer !== undefined) { window.clearInterval(statsTimer); statsTimer = undefined }
      if (screenPlane) screenPlane.visible = false
      if (imagePlane) imagePlane.visible = true

    }

    function focusScreen() {
      const currentCamera = cameraRef.current
      const currentControls = controlsRef.current
      if (!currentCamera || !currentControls) return
      cameraTweenRef.current = null
      if (modeRef.current === 'simulation') {
        stopCamera()
        if (!maquetteFrame || !maquetteView) return
        if (roomFrame) roomFrame.visible = false
        if (imagePlane) imagePlane.visible = false
        maquetteFrame.visible = true
        applyCameraView(maquetteView)
        return
      }
      if (roomFrame) roomFrame.visible = true
      if (maquetteFrame) maquetteFrame.visible = false
      if (roomView) applyCameraView(roomView)
      if (!screenPlane || screenWidth <= 0 || screenHeight <= 0) return
      const target = screenPlane.position.clone()
      const verticalFov = THREE.MathUtils.degToRad(currentCamera.fov)
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * currentCamera.aspect)
      const distance = 1.15 * Math.max(
        screenHeight / (2 * Math.tan(verticalFov / 2)),
        screenWidth / (2 * Math.tan(horizontalFov / 2)),
      )
      currentCamera.position.set(target.x - distance, target.y, target.z)
      currentControls.target.copy(target)
      currentControls.update()
      if (acquiringRef.current) startCamera()
    }

    function showOverview() {
      stopCamera()
      if (roomFrame) roomFrame.visible = true
      if (maquetteFrame) maquetteFrame.visible = false
      if (roomView) applyCameraView(roomView)
    }

    stopCameraRef.current = stopCamera
    focusScreenRef.current = focusScreen
    resetViewRef.current = showOverview

    let frame = 0
    const resize = () => {
      const width = Math.max(host.clientWidth, 1)
      const height = Math.max(host.clientHeight, 1)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      composer.setSize(width, height)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    const liveMatrix = new THREE.Matrix4()
    const livePosition = new THREE.Vector3()
    const liveQuaternion = new THREE.Quaternion()
    const liveScale = new THREE.Vector3()
    let previousFrameAt = performance.now()
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const frameNow = performance.now()
      const deltaSeconds = Math.min(0.2, Math.max(0, (frameNow - previousFrameAt) / 1000))
      previousFrameAt = frameNow
      const envelope = telemetrySourceRef.current?.current
      const liveFresh = Boolean(
        liveSyncRef.current && envelope
        && frameNow - envelope.receivedAt < 1800
        && envelope.data.commanded_transform?.transforms,
      )
      if (liveFresh && envelope?.data.commanded_transform) {
        const transforms = envelope.data.commanded_transform.transforms
        const key = `${envelope.data.sequence}:${envelope.data.stamp_ns}`
        if (key !== liveLastKeyRef.current) {
          liveLastKeyRef.current = key
          host.dataset.liveSequence = String(envelope.data.sequence)
          host.dataset.liveTransforms = String(Object.keys(transforms).length)
          for (const [name, rows] of Object.entries(transforms)) {
            const object = simNodesRef.current[name]
            if (!object || rows.length !== 4) continue
            liveMatrix.set(
              rows[0][0], rows[0][1], rows[0][2], rows[0][3],
              rows[1][0], rows[1][1], rows[1][2], rows[1][3],
              rows[2][0], rows[2][1], rows[2][2], rows[2][3],
              rows[3][0], rows[3][1], rows[3][2], rows[3][3],
            )
            liveMatrix.decompose(livePosition, liveQuaternion, liveScale)
            const target = liveTargetsRef.current[name] ?? {
              position: new THREE.Vector3(),
              quaternion: new THREE.Quaternion(),
              scale: new THREE.Vector3(),
            }
            target.position.copy(livePosition)
            target.quaternion.copy(liveQuaternion)
            target.scale.copy(liveScale)
            liveTargetsRef.current[name] = target
          }
          host.dataset.liveRail = String(envelope.data.rail ?? '')
          const t01 = liveTargetsRef.current.T01
          host.dataset.liveT01X = t01 ? t01.position.x.toFixed(4) : ''
        }
        const alpha = 1 - Math.exp(-deltaSeconds * 14)
        for (const [name, target] of Object.entries(liveTargetsRef.current)) {
          const object = simNodesRef.current[name]
          if (!object) continue
          object.position.lerp(target.position, alpha)
          object.quaternion.slerp(target.quaternion, alpha)
          object.scale.lerp(target.scale, alpha)
        }
      }
      const tween = cameraTweenRef.current
      if (tween) {
        const raw = Math.min((frameNow-tween.startedAt)/tween.duration,1), progress=easeInOut(raw)
        camera.position.lerpVectors(tween.startPosition,tween.endPosition,progress)
        controls.target.lerpVectors(tween.startTarget,tween.endTarget,progress)
        if (raw>=1) cameraTweenRef.current=null
      }
      controls.update()
      if (cameraActive) renderer.render(scene, camera)
      else composer.render()
    }
    animate()

    const loadGltf = (path: string) => new Promise<THREE.Group>((resolve, reject) => {
      new GLTFLoader().load(path, (gltf) => resolve(gltf.scene), undefined, (error) => reject(error))
    })

    ;(async () => {
      try {
        // Let the development StrictMode cleanup cancel the first mount before fetching GLBs.
        await Promise.resolve()
        if (disposed) return
        const [roomModel, maquetteModel] = await Promise.all([
          loadGltf(roomModelPath),
          loadGltf(maquetteModelPath),
        ])
        if (disposed) return

        const isInShadowAssembly = (object: THREE.Object3D) => {
          let current: THREE.Object3D | null = object
          while (current && current !== roomModel) {
            if (shadowAssemblyRootNames.has(current.name)) return true
            current = current.parent
          }
          return false
        }
        roomModel.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const inRelevantAssembly = isInShadowAssembly(object)
          const isNamedCaster = shadowCasterNamePattern.test(object.name)
          object.castShadow = !(object instanceof THREE.SkinnedMesh) && (inRelevantAssembly || isNamedCaster)
          object.receiveShadow = inRelevantAssembly || isNamedCaster || shadowReceiverNamePattern.test(object.name)
        })
        const surgeonRootNames = [
          '21_MEDECIN_CHIRURGIEN | deplacer ensemble',
          'ARM_SURGEON',
          'RIGCOPY | 21_MEDECIN_CHIRURGIEN | deplacer ensemble',
        ]
        const surgeonTranslation = new THREE.Vector3(0.02, 0, -0.05)
        const surgeonRoots = surgeonRootNames
          .map((name) => roomModel.getObjectByName(name))
          .filter((object): object is THREE.Object3D => Boolean(object && object.parent === roomModel))
        if (surgeonRoots.length === surgeonRootNames.length) {
          surgeonRoots.forEach((surgeonRoot) => surgeonRoot.position.add(surgeonTranslation))
          const [staticDoctor, armature, skinnedAssembly] = surgeonRoots
          staticDoctor.visible = false
          roomModel.updateMatrixWorld(true)
          const animatedDoctorBounds = new THREE.Box3().setFromObject(armature)
          animatedDoctorBounds.union(new THREE.Box3().setFromObject(skinnedAssembly))
          const doctorPoseGroup = new THREE.Group()
          doctorPoseGroup.name = 'ORTHOALIGN_SURGEON_RUNTIME_GROUP'
          doctorPoseGroup.position.copy(roomModel.worldToLocal(animatedDoctorBounds.getCenter(new THREE.Vector3())))
          roomModel.add(doctorPoseGroup)
          roomModel.updateMatrixWorld(true)
          doctorPoseGroup.attach(armature)
          doctorPoseGroup.attach(skinnedAssembly)
          roomModel.updateMatrixWorld(true)
          if (!applySurgeonExaminationLean(roomModel)) {
            console.warn('La pose d’examen du chirurgien a été ignorée : squelette ou maillage lié manquant dans le GLB.')
          }
        } else {
          console.warn('Le déplacement du chirurgien a été ignoré : assemblage incomplet dans le GLB.')
        }

        applyMedicalPalette(roomModel, paletteMaterials)
        const countertop = roomModel.getObjectByName('WEST Long Cabinet | single continuous countertop')
        if (countertop) {
          roomModel.updateMatrixWorld(true)
          const countertopBounds = new THREE.Box3().setFromObject(countertop)
          const countertopSize = countertopBounds.getSize(new THREE.Vector3())
          if (countertopBounds.isEmpty() || countertopSize.x < 0.3 || countertopSize.z < 1) {
            console.warn('Countertop props skipped: invalid worktop bounds.')
          } else {
            const props = new THREE.Group()
            props.name = 'ORTHOALIGN_RUNTIME_COUNTERTOP_MEDICAL_PROPS'
            const centerX = countertopBounds.getCenter(new THREE.Vector3()).x
            const topY = countertopBounds.max.y
            const maxZ = countertopBounds.max.z
            const makeMaterial = (color: string, roughness: number, metalness = 0) => {
              const material = new THREE.MeshStandardMaterial({ color, roughness, metalness })
              countertopPropMaterials.add(material)
              return material
            }
            const steel = makeMaterial('#B8C8CF', 0.42, 0.32)
            const white = makeMaterial('#F3F5F2', 0.78)
            const sage = makeMaterial('#DCE8E4', 0.76)
            const opening = makeMaterial('#9DAFA7', 0.9)
            const addBox = (name: string, size: [number, number, number], material: THREE.Material, x: number, y: number, z: number) => {
              const geometry = new THREE.BoxGeometry(size[0], size[1], size[2])
              countertopPropGeometries.add(geometry)
              const mesh = new THREE.Mesh(geometry, material)
              mesh.name = name
              mesh.position.set(x, y, z)
              mesh.castShadow = true
              mesh.receiveShadow = true
              props.add(mesh)
              return mesh
            }

            // Stainless tray with a thin base, four low edges, and simple instruments.
            const trayWidth = 0.30, trayLength = 0.38, trayWall = 0.012, trayWallHeight = 0.025
            const trayZ = maxZ - 0.52
            addBox('Medical tray | base', [trayWidth, 0.014, trayLength], steel, centerX, topY + 0.007, trayZ)
            addBox('Medical tray | left rim', [trayWall, trayWallHeight, trayLength], steel, centerX - trayWidth / 2 + trayWall / 2, topY + 0.014 + trayWallHeight / 2, trayZ)
            addBox('Medical tray | right rim', [trayWall, trayWallHeight, trayLength], steel, centerX + trayWidth / 2 - trayWall / 2, topY + 0.014 + trayWallHeight / 2, trayZ)
            addBox('Medical tray | front rim', [trayWidth, trayWallHeight, trayWall], steel, centerX, topY + 0.014 + trayWallHeight / 2, trayZ + trayLength / 2 - trayWall / 2)
            addBox('Medical tray | back rim', [trayWidth, trayWallHeight, trayWall], steel, centerX, topY + 0.014 + trayWallHeight / 2, trayZ - trayLength / 2 + trayWall / 2)
            ;[-0.065, 0, 0.065].forEach((offset, index) => {
              const geometry = new THREE.CylinderGeometry(0.004, 0.004, 0.23, 8)
              countertopPropGeometries.add(geometry)
              const instrument = new THREE.Mesh(geometry, steel)
              instrument.name = `Medical tray | instrument ${index + 1}`
              instrument.position.set(centerX + offset, topY + 0.023, trayZ)
              instrument.rotation.x = Math.PI / 2
              instrument.castShadow = true
              instrument.receiveShadow = true
              props.add(instrument)
            })
            addBox('Medical tray | instrument handle', [0.026, 0.008, 0.045], steel, centerX - 0.065, topY + 0.023, trayZ + 0.13)

            // Compact white sanitizer bottle with a pump and a small sage detail.
            const dispenserWidth = 0.14, dispenserDepth = 0.15, dispenserHeight = 0.20
            const dispenserZ = trayZ - trayLength / 2 - 0.10 - dispenserDepth / 2
            addBox('Sanitizer dispenser | body', [dispenserWidth, dispenserHeight, dispenserDepth], white, centerX, topY + dispenserHeight / 2, dispenserZ)
            const pumpStemGeometry = new THREE.CylinderGeometry(0.012, 0.012, 0.035, 10)
            countertopPropGeometries.add(pumpStemGeometry)
            const pumpStem = new THREE.Mesh(pumpStemGeometry, steel)
            pumpStem.name = 'Sanitizer dispenser | pump'
            pumpStem.position.set(centerX, topY + dispenserHeight + 0.0175, dispenserZ)
            pumpStem.castShadow = true
            pumpStem.receiveShadow = true
            props.add(pumpStem)
            addBox('Sanitizer dispenser | nozzle', [0.055, 0.012, 0.014], steel, centerX + 0.025, topY + dispenserHeight + 0.032, dispenserZ)
            addBox('Sanitizer dispenser | sage mark', [0.003, 0.055, 0.055], sage, centerX + dispenserWidth / 2 + 0.0015, topY + 0.115, dispenserZ)

            // White glove carton with an inset top opening and subtle sage trim.
            const gloveWidth = 0.23, gloveDepth = 0.20, gloveHeight = 0.095
            const gloveZ = dispenserZ - dispenserDepth / 2 - 0.10 - gloveDepth / 2
            addBox('Glove box | carton', [gloveWidth, gloveHeight, gloveDepth], white, centerX, topY + gloveHeight / 2, gloveZ)
            addBox('Glove box | top opening', [0.12, 0.003, 0.075], opening, centerX, topY + gloveHeight + 0.0015, gloveZ)
            const rimHeight = 0.009, rimWidth = 0.009, rimY = topY + gloveHeight + rimHeight / 2
            addBox('Glove box | opening left rim', [rimWidth, rimHeight, 0.095], sage, centerX - 0.06, rimY, gloveZ)
            addBox('Glove box | opening right rim', [rimWidth, rimHeight, 0.095], sage, centerX + 0.06, rimY, gloveZ)
            addBox('Glove box | opening front rim', [0.12, rimHeight, rimWidth], sage, centerX, rimY, gloveZ + 0.043)
            addBox('Glove box | opening back rim', [0.12, rimHeight, rimWidth], sage, centerX, rimY, gloveZ - 0.043)
            addBox('Glove box | medical mark', [0.003, 0.012, 0.10], sage, centerX + gloveWidth / 2 + 0.0015, topY + 0.045, gloveZ)
            roomModel.add(props)
            roomModel.updateMatrixWorld(true)
          }
        }
        let wallScreen: THREE.Mesh | null = null
        roomModel.traverse((object) => {
          if (!wallScreen && object instanceof THREE.Mesh && /Mur.*ecran.*panneau.*blanc/i.test(object.name)) wallScreen = object
        })

        const roomBounds = new THREE.Box3().setFromObject(roomModel)
        const roomSize = roomBounds.getSize(new THREE.Vector3())
        const roomCenter = roomBounds.getCenter(new THREE.Vector3())
        const roomSphere = roomBounds.getBoundingSphere(new THREE.Sphere())
        const shadowCamera = keyLight.shadow.camera
        const shadowExtent = Math.max(roomSphere.radius * 1.1, 1)
        const lightTargetDistance = keyLight.position.length()
        shadowCamera.left = -shadowExtent
        shadowCamera.right = shadowExtent
        shadowCamera.top = shadowExtent
        shadowCamera.bottom = -shadowExtent
        shadowCamera.near = Math.max(0.1, lightTargetDistance - shadowExtent)
        shadowCamera.far = lightTargetDistance + shadowExtent
        shadowCamera.updateProjectionMatrix()
        const roomMaxDimension = Math.max(roomSize.x, roomSize.y, roomSize.z)
        if (!Number.isFinite(roomMaxDimension) || roomMaxDimension <= 0) throw new Error('Dimensions de la salle invalides')
        roomFrame = new THREE.Group()
        roomFrame.position.copy(roomCenter).negate()
        roomFrame.add(roomModel)
        scene.add(roomFrame)
        patientFocusBoundsRef.current = getPatientLegAndHexapodBounds(roomFrame)

        const roomVerticalFov = THREE.MathUtils.degToRad(initialFov)
        const roomHorizontalFov = 2 * Math.atan(Math.tan(roomVerticalFov / 2) * camera.aspect)
        const roomHorizontalDistance = roomSize.x / (2 * Math.tan(roomHorizontalFov / 2))
        const roomVerticalDistance = roomSize.y / (2 * Math.tan(roomVerticalFov / 2))
        const roomDistance = Math.max(roomHorizontalDistance, roomVerticalDistance) * 1.12 + roomSize.z * 0.1
        const roomTarget = new THREE.Vector3(0, -Math.min(roomSize.y * 0.2, 0.55), 0)
        const roomCameraHeight = Math.max(roomSize.y * 0.26, 0.45)
        roomView = {
          position: new THREE.Vector3(0, roomTarget.y + roomCameraHeight, roomDistance),
          target: roomTarget,
          near: Math.max(roomMaxDimension / 10000, 0.001),
          far: roomMaxDimension * 100,
          minDistance: Math.max(roomSize.y * 0.38, roomSphere.radius * 0.2),
          maxDistance: roomDistance * 3.5,
        }
        initialPosition.current.copy(roomView.position)
        initialTarget.current.copy(roomView.target)

        if (wallScreen) {
          roomFrame.updateMatrixWorld(true)
          const screenBox = new THREE.Box3().setFromObject(wallScreen)
          const screenSize = screenBox.getSize(new THREE.Vector3())
          const screenCenter = screenBox.getCenter(new THREE.Vector3())

          // Image fixe de la maquette sur l'écran mural (vue d'ensemble des deux modes).
          const imageHeight = screenSize.y * 0.9
          const imageWidth = Math.min(imageHeight * wallImageAspect, screenSize.z * 0.95)
          imageTexture = new THREE.TextureLoader().load(wallImagePath)
          imageTexture.colorSpace = THREE.SRGBColorSpace
          imageTexture.minFilter = THREE.LinearFilter
          imageTexture.generateMipmaps = false
          const imageMaterial = new THREE.MeshBasicMaterial({ map: imageTexture, toneMapped: false })
          imagePlane = new THREE.Mesh(new THREE.PlaneGeometry(imageWidth, imageHeight), imageMaterial)
          imagePlane.position.set(screenBox.min.x - 0.055, screenCenter.y, screenCenter.z)
          imagePlane.rotation.y = -Math.PI / 2
          imagePlane.visible = true
          scene.add(imagePlane)

          {
            screenWidth = Math.min(screenSize.y * 0.9 * video.width / video.height, screenSize.z * 0.95)
            screenHeight = screenWidth * video.height / video.width
            videoTexture = new THREE.CanvasTexture(video)
            videoTexture.colorSpace = THREE.SRGBColorSpace
            videoTexture.minFilter = THREE.LinearFilter
            videoTexture.generateMipmaps = false
            const screenMaterial = new THREE.MeshBasicMaterial({ map: videoTexture, toneMapped: false })
            screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(screenWidth, screenHeight), screenMaterial)
            screenPlane.position.set(screenBox.min.x - 0.05, screenCenter.y, screenCenter.z)
            screenPlane.rotation.y = -Math.PI / 2
            screenPlane.visible = false
            scene.add(screenPlane)
          }
        } else {
          console.warn('Écran mural introuvable dans le modèle de la salle.')
        }

        if (maquetteModel) {
          const nodes: Record<string, THREE.Object3D> = {}
          const home: Record<string, SimulationBaseTransform> = {}
          maquetteModel.traverse((object) => {
            if (!object.name) return
            nodes[object.name] = object
            home[object.name] = {
              position: object.position.clone(),
              quaternion: object.quaternion.clone(),
              scale: object.scale.clone(),
            }
          })
          const tint = (name: string, color: string, emissive: string, roughness: number, metalness: number, emissiveIntensity: number) => {
            const object = nodes[name]
            if (!(object instanceof THREE.Mesh)) return
            const apply = (material: THREE.Material) => {
              if (!(material instanceof THREE.MeshStandardMaterial)) return material
              const clone = material.clone()
              clone.color.set(color)
              clone.emissive.set(emissive)
              clone.emissiveIntensity = emissiveIntensity
              clone.roughness = roughness
              clone.metalness = metalness
              clone.needsUpdate = true
              paletteMaterials.add(clone)
              return clone
            }
            object.material = Array.isArray(object.material) ? object.material.map(apply) : apply(object.material)
          }
          // Os, palonniers et bielles sont les pièces qui doivent être lisibles pendant l'alignement.
          tint('T01', '#ead7a0', '#3b2b10', 0.55, 0.05, 0.35)
          tint('T02', '#ead7a0', '#3b2b10', 0.55, 0.05, 0.35)
          for (let i = 1; i <= 6; i++) {
            tint(`Palonnier_Stewart_${i}`, '#2cc7e9', '#073f4e', 0.35, 0.35, 0.35)
            tint(`P14_bielle_${i}`, '#55768d', '#0b1c26', 0.45, 0.5, 0.15)
            tint(`P15_bielle_${i}`, '#55768d', '#0b1c26', 0.45, 0.5, 0.15)
          }
          tint('Palonnier_translation', '#2cc7e9', '#073f4e', 0.35, 0.35, 0.35)
          simNodesRef.current = nodes
          simHomeRef.current = home

          const maquetteBounds = new THREE.Box3().setFromObject(maquetteModel)
          const maquetteSize = maquetteBounds.getSize(new THREE.Vector3())
          const maquetteCenter = maquetteBounds.getCenter(new THREE.Vector3())
          const maquetteSphere = maquetteBounds.getBoundingSphere(new THREE.Sphere())
          const maquetteMaxDimension = Math.max(maquetteSize.x, maquetteSize.y, maquetteSize.z)
          if (!Number.isFinite(maquetteMaxDimension) || maquetteMaxDimension <= 0) throw new Error('Dimensions de la maquette invalides')
          maquetteFrame = new THREE.Group()
          maquetteFrame.position.copy(maquetteCenter).negate()
          maquetteFrame.add(maquetteModel)
          maquetteFrame.visible = false
          scene.add(maquetteFrame)
          const maquetteDistance = maquetteMaxDimension * 1.5
          maquetteView = {
            position: new THREE.Vector3(maquetteDistance * 0.32, maquetteDistance * 0.33, maquetteDistance * 0.89),
            target: new THREE.Vector3(0, 0, 0),
            near: Math.max(maquetteMaxDimension / 10000, 0.001),
            far: maquetteMaxDimension * 100,
            minDistance: Math.max(maquetteSize.y * 0.35, maquetteSphere.radius * 0.2),
            maxDistance: maquetteDistance * 3.5,
          }
        }

        if (roomFrame) roomFrame.visible = true
        if (maquetteFrame) maquetteFrame.visible = false
        if (roomView) applyCameraView(roomView)
        setStatus('ready')
        onReadyChange(true)
      } catch (error) {
        if (disposed) return
        console.error('Unable to load the 3D models:', error)
        setMessage('Salle ou maquette 3D introuvable ou impossible à charger.')
        setStatus('error')
        onReadyChange(false)
      }
    })()

    return () => {
      disposed = true
      simTokenRef.current += 1
      if (simFrameRef.current !== null) { cancelAnimationFrame(simFrameRef.current); simFrameRef.current = null }
      stopCamera()
      cancelAnimationFrame(frame)
      observer.disconnect()
      if (screenPlane) {
        scene.remove(screenPlane)
        screenPlane.geometry.dispose()
        const material = screenPlane.material
        if (Array.isArray(material)) material.forEach((item) => item.dispose())
        else material.dispose()
      }
      if (imagePlane) {
        scene.remove(imagePlane)
        imagePlane.geometry.dispose()
        const material = imagePlane.material
        if (Array.isArray(material)) material.forEach((item) => item.dispose())
        else material.dispose()
      }
      imageTexture?.dispose()
      videoTexture?.dispose()
      stopCameraRef.current = null
      focusScreenRef.current = null
      patientFocusBoundsRef.current = null
      cameraTweenRef.current = null
      resetViewRef.current = null
      controls.dispose()
      paletteMaterials.forEach((material) => material.dispose())
      countertopPropGeometries.forEach((geometry) => geometry.dispose())
      countertopPropMaterials.forEach((material) => material.dispose())
      controlsRef.current = null
      cameraRef.current = null
      simNodesRef.current = {}
      simHomeRef.current = {}
      gtaoPass.dispose()
      gtaoPass.gtaoMaterial.dispose()
      gtaoPass.blendMaterial.dispose()
      outputPass.dispose()
      composer.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [onReadyChange])

  useEffect(() => {
    if (status !== 'ready') return
    if (mode === 'simulation' && acquiring && liveSync) {
      focusScreenRef.current?.()
    }
    if (mode === 'demo') {
      if (acquiring) focusScreenRef.current?.()
      else resetViewRef.current?.()
    }
  }, [acquiring, status, mode, liveSync])

  // Un nouveau plan (début de session) remet la maquette en position home.
  useEffect(() => {
    if (mode !== 'simulation' || liveSync) return
    startedExecutionRef.current = null
    resetSimulation()
  }, [mode, plan, resetSimulation, liveSync])

  // Rejoue la trajectoire M4 dès que la validation humaine est reçue.
  useEffect(() => {
    // Le moteur d'animation M4 ne doit jamais tourner en même temps que la
    // synchronisation temps réel : le flux reçu pilote directement les objets.
    if (mode !== 'simulation' || status !== 'ready' || !execution || liveSync) return
    const key = String(execution.id)
    if (startedExecutionRef.current === key) return
    const nodes = simNodesRef.current
    if (Object.keys(nodes).length === 0) return
    startedExecutionRef.current = key
    simTokenRef.current += 1
    const token = simTokenRef.current
    if (simFrameRef.current !== null) cancelAnimationFrame(simFrameRef.current)
    const steps = execution.steps
    const stepTargets = steps.map((step) => {
      const entries: Array<{ object: THREE.Object3D; endPosition: THREE.Vector3; endQuaternion: THREE.Quaternion; endScale: THREE.Vector3 }> = []
      for (const [name, rows] of Object.entries(step.transforms ?? {})) {
        const object = nodes[name]
        if (!object) continue
        const matrix = matrixFromRows(rows)
        if (!matrix) continue
        const endPosition = new THREE.Vector3()
        const endQuaternion = new THREE.Quaternion()
        const endScale = new THREE.Vector3()
        matrix.decompose(endPosition, endQuaternion, endScale)
        entries.push({ object, endPosition, endQuaternion, endScale })
      }
      return entries
    })
    let stepIndex = 0
    let starts: Array<{
      object: THREE.Object3D
      startPosition: THREE.Vector3
      startQuaternion: THREE.Quaternion
      startScale: THREE.Vector3
      endPosition: THREE.Vector3
      endQuaternion: THREE.Quaternion
      endScale: THREE.Vector3
    }> | null = null
    let stepStartedAt = 0
    const tick = (now: number) => {
      if (token !== simTokenRef.current) return
      if (stepIndex >= stepTargets.length) {
        simFrameRef.current = null
        return
      }
      if (!starts) {
        starts = stepTargets[stepIndex].map((entry) => ({
          ...entry,
          startPosition: entry.object.position.clone(),
          startQuaternion: entry.object.quaternion.clone(),
          startScale: entry.object.scale.clone(),
        }))
        stepStartedAt = now
      }
      const durationMs = Math.max(0, Number(steps[stepIndex]?.duration_s ?? 0) * 1000)
      const progress = durationMs <= 0 ? 1 : Math.min(1, (now - stepStartedAt) / durationMs)
      const eased = easeInOut(progress)
      for (const item of starts) {
        item.object.position.lerpVectors(item.startPosition, item.endPosition, eased)
        item.object.quaternion.slerpQuaternions(item.startQuaternion, item.endQuaternion, eased)
        item.object.scale.lerpVectors(item.startScale, item.endScale, eased)
      }
      if (progress >= 1) {
        for (const item of starts) {
          item.object.position.copy(item.endPosition)
          item.object.quaternion.copy(item.endQuaternion)
          item.object.scale.copy(item.endScale)
        }
        stepIndex += 1
        starts = null
      }
      simFrameRef.current = requestAnimationFrame(tick)
    }
    simFrameRef.current = requestAnimationFrame(tick)
    return () => {
      simTokenRef.current += 1
      if (simFrameRef.current !== null) { cancelAnimationFrame(simFrameRef.current); simFrameRef.current = null }
    }
  }, [mode, status, execution, liveSync])

  const loadingLabel = mode === 'simulation' ? 'Salle et maquette 3D' : 'Salle opératoire 3D'
  return <div className="viewport-host" ref={hostRef}>
    {status !== 'ready' && <div className={`viewport-message ${status === 'error' ? 'viewport-message-error' : ''}`} role="status">
      <span className="viewport-message-icon">{status === 'loading' ? <LoaderCircle className="spin" size={22} /> : status === 'error' ? <TriangleAlert size={23} /> : <Box size={23} />}</span>
      <strong>{status === 'loading' ? loadingLabel : 'Modèle 3D indisponible'}</strong>
      <span>{message}</span>
      {status === 'error' && <small>Placez le fichier GLB fourni dans public/models pour activer la vue 3D.</small>}
    </div>}
  </div>
})

export default ThreeViewport
