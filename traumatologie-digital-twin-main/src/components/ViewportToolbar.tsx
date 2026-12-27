import { Box, Crosshair, Focus, Monitor, Move, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { useState, type RefObject } from 'react'
import type { ThreeViewportHandle } from './ThreeViewport'
import type { OrthoMode } from '../types/simulation'

type Props = { viewport: RefObject<ThreeViewportHandle | null>; ready: boolean; mode: OrthoMode; onAcquisition?: () => void }
export default function ViewportToolbar({ viewport, ready, mode: viewMode, onAcquisition }: Props) {
  const [mode, setMode] = useState<'rotate' | 'move'>('rotate')
  const setNavigationMode = (next: 'rotate' | 'move') => {
    setMode(next)
    viewport.current?.setNavigationMode(next)
  }
  const allControls = [
    { label: 'Mode rotation · glisser pour tourner', icon: RotateCw, selected: mode === 'rotate', action: () => setNavigationMode('rotate') },
    { label: 'Mode déplacement · glisser pour déplacer', icon: Move, selected: mode === 'move', action: () => setNavigationMode('move') },
    { label: 'Zoom avant', icon: ZoomIn, action: () => viewport.current?.zoom(0.8) },
    { label: 'Zoom arrière', icon: ZoomOut, action: () => viewport.current?.zoom(1.25) },
    { label: 'Focus sur la jambe et l\'hexapode', icon: Crosshair, action: () => viewport.current?.focusPatientLeg() },
    { label: 'Focus écran', icon: Monitor, action: () => { viewport.current?.focusScreen(); onAcquisition?.() } },
    { label: 'Réinitialiser la caméra', icon: Focus, action: () => { viewport.current?.reset(); onAcquisition?.() } },
    { label: 'Vue d\'ensemble (salle)', icon: Box, action: () => { setNavigationMode('rotate'); viewport.current?.reset() } },
  ]
  const controls = allControls
  return <aside className="viewport-toolbar" aria-label="Outils de navigation 3D">
    {controls.map(({ label, icon: Icon, selected, action }) => <button key={label} className={`tool-button ${selected ? 'tool-selected' : ''}`} aria-label={label} aria-pressed={selected} title={label} disabled={!ready} onClick={action}><Icon size={21} /></button>)}
    <span className="toolbar-hint">{viewMode === 'demo' ? 'Caméra' : 'Salle / Maquette'}</span>
  </aside>
}
