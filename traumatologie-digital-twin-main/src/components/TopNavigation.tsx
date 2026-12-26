import { Bell, Box, Boxes, ChartNoAxesColumn, Cpu, Home, Network, Settings, UserRound, Video, Wrench } from 'lucide-react'
import type { OrthoMode } from '../types/simulation'

export type TopSection = 'Accueil' | 'Digital Twin' | 'Banc P09' | 'Automatisation' | 'Modèle IA' | 'Résultats'
const links: { label: TopSection; icon: typeof Home }[] = [
  { label: 'Accueil', icon: Home }, { label: 'Digital Twin', icon: Box }, { label: 'Banc P09', icon: Wrench }, { label: 'Automatisation', icon: Network }, { label: 'Modèle IA', icon: Cpu }, { label: 'Résultats', icon: ChartNoAxesColumn },
]
type Props = {
  active: TopSection
  onSelect: (section: TopSection) => void
  real: boolean
  profileDisabled: boolean
  onProfile: () => void
  running: boolean
  mode: OrthoMode
  onModeChange: (mode: OrthoMode) => void
}

export default function TopNavigation({ active, onSelect, running, mode, onModeChange, real, profileDisabled, onProfile }: Props) {
  return (
    <header className="top-navigation">
      <a className="brand-lockup" href="#accueil" onClick={(event) => { event.preventDefault(); onSelect('Accueil') }}>
        <img className="brand-logo" src="/assets/Technical%20Navy%20OrthoAlign%20AI%20Logo.png" alt="Logo ORTHOALIGN AI" />
        <span className="brand-copy"><strong>ORTHO<span>ALIGN</span> AI</strong><small>Digital Twin for Orthopedic Realignment</small></span>
      </a>
      <nav className="primary-nav" aria-label="Navigation principale">
        {links.map(({ label, icon: Icon }) => <button key={label} className={`nav-link ${active === label ? 'is-active' : ''}`} onClick={() => onSelect(label)}><Icon size={20} strokeWidth={2} /><span>{label}</span></button>)}
      </nav>
      <div className="top-actions">
        <div className={`mode-switch ${running ? 'mode-switch-busy' : ''}`} role="group" aria-label="Mode du jumeau numérique">
          <button type="button" className={mode === 'simulation' ? 'is-active' : ''} aria-pressed={mode === 'simulation'} onClick={() => onModeChange('simulation')} title="Maquette 3D et alignement virtuel">
            <Boxes size={15} /><span>Simulation</span>
          </button>
          <button type="button" className={mode === 'demo' ? 'is-active' : ''} aria-pressed={mode === 'demo'} onClick={() => onModeChange('demo')} title="Caméra et segmentation osseuse">
            <Video size={15} /><span>Démo</span>
          </button>
        </div>
        <button className="icon-button notification-button" aria-label="Notifications"><Bell size={21} /><i /></button>
        <button className="icon-button settings-button" aria-label="Paramètres"><Settings size={21} /></button>
        <button className={'profile-button '+(real ? 'profile-real' : 'profile-preset')} aria-label={real ? 'Alignement réel Range6' : 'Alignement préréglé'} title={real ? 'Profil actif : Range6 · cliquer pour revenir aux fractures F1/F2/F3' : 'Profil actif : fractures F1/F2/F3 · cliquer pour activer Range6'} aria-pressed={real} disabled={profileDisabled} onClick={onProfile}><UserRound size={21} fill="currentColor" /></button>
      </div>
    </header>
  )
}
