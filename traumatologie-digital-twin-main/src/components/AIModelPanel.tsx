import { BrainCircuit, Crosshair, ScanLine, Sparkles } from 'lucide-react'
import type { OrthoMode, SimulationPlan } from '../types/simulation'

type Props = { plan: SimulationPlan | null; mode: OrthoMode }

const fmt = (value: number | undefined | null, digits = 1) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—'
)
const signed = (value: number | undefined | null, digits = 1) => (
  typeof value === 'number' && Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(digits)}` : '—'
)

export default function AIModelPanel({ plan, mode }: Props) {
  const simulation = mode === 'simulation'
  const realPlan = plan?.source === 'REAL_HYBRID'
  const modelName = simulation ? (realPlan ? 'SEG + POSE · Banc P09' : 'M3T / M4 · Mounir') : 'OrthoAlign Hybrid · SEG + POSE'
  const tag = simulation ? (plan ? (realPlan ? 'PLAN RÉEL' : 'PLAN SIMULÉ') : 'IA PRÊTE') : 'VISION CAMÉRA'
  const segmentation = simulation
    ? (plan ? (realPlan ? 'Position des os mesurée' : `Classe ${plan.class_name}`) : 'Analyse prête')
    : 'Caméra et masques en direct'
  const detection = simulation
    ? (plan ? (realPlan ? (plan.admissible ? 'Réalignement vers HOME' : 'Cible hors enveloppe') : (plan.admissible ? 'Plan admissible' : 'Plan à vérifier')) : 'En attente de la session')
    : '2 rôles T01/T02 · 7 repères'
  const note = simulation
    ? (plan
      ? (realPlan
        ? `SEG+POSE : os ${fmt(plan.initial_gap_mm, 2)} → ${fmt(plan.final_gap_mm, 2)} mm · plateforme ${signed(plan.platform_target_offset_mm.x_mm)} mm · 6 axes ${plan.servo_horn_delta_deg.map((v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`).join(' / ')}`
        : `Plan M4 : gap ${fmt(plan.initial_gap_mm, 2)} → ${fmt(plan.final_gap_mm, 2)} mm · chariot ${signed(plan.carriage_x_mm)} mm · plateforme ${signed(plan.platform_target_offset_mm.x_mm)} mm · servos 6 axes ${plan.servo_horn_delta_deg.map((v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`).join(' / ')}`)
      : 'Le moteur M3T/M4 prépare le plan de la maquette.')
    : 'La segmentation hybride détecte les 3 classes (transversale, oblique_30, chevron) et la pose associe T01/T02 avec 7 repères par fragment. Le calcul d’alignement et la commande des servos sont dans le panneau Banc P09.'
  return <div className="panel-detail"><div className="panel-heading"><BrainCircuit size={19} /><h2>Modèle IA</h2><span className="demo-data-label">{tag}</span></div>
    <div className="ai-overview">
      <div className="ai-model-name"><span className="ai-icon"><Sparkles size={20} /></span><span><small>MODÈLE</small><strong>{modelName}</strong></span><em>{simulation ? (plan ? 'Plan prêt' : 'Prêt') : 'Actif'}</em></div>
      <div className="ai-placeholder"><ScanLine size={20} /><span><strong>Segmentation</strong><small>{segmentation}</small></span></div>
      <div className="ai-placeholder"><Crosshair size={20} /><span><strong>Détection osseuse</strong><small>{detection}</small></span></div>
      <div className="ai-note">{note}</div>
    </div>
  </div>
}
