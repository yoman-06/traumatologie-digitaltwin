import { useId, type ReactNode } from 'react'
import { FileSpreadsheet, GitBranch, GitMerge, Globe, Leaf, Webhook, Waypoints, type LucideIcon } from 'lucide-react'

type NodeKind = 'trigger' | 'function' | 'router' | 'if' | 'merge' | 'mongo' | 'http' | 'sheet' | 'slack' | 'update'
type PortColor = 'blue' | 'green' | 'red' | 'amber'
type GraphNode = { id: string; label: string; x: number; y: number; kind: NodeKind }
type GraphEdge = {
  from: string
  to: string
  via?: [number, number][]
  fromPort?: 'right' | 'bottom'
  toPort?: 'left' | 'top'
}
type Graph = { width: number; height: number; nodes: GraphNode[]; edges: GraphEdge[] }

// Un nœud est centré sur (x, y) : icône 38×38, libellé en dessous, comme dans Fusion AI.
const BOX = 42
const HALF = BOX / 2
const TRUNK_GAP = 64
const CORNER_RADIUS = 9

const iconByKind: Record<Exclude<NodeKind, 'function' | 'slack'>, LucideIcon> = {
  trigger: Webhook,
  router: Waypoints,
  if: GitBranch,
  merge: GitMerge,
  mongo: Leaf,
  http: Globe,
  sheet: FileSpreadsheet,
  update: Leaf,
}

const portsByKind: Record<NodeKind, { left: PortColor[]; right: PortColor[] }> = {
  trigger: { left: [], right: ['green', 'red'] },
  function: { left: ['blue'], right: ['green', 'red'] },
  router: { left: ['blue'], right: ['blue', 'blue', 'blue', 'blue', 'blue'] },
  if: { left: ['blue'], right: ['blue', 'green', 'red'] },
  merge: { left: ['blue', 'green'], right: ['green', 'red'] },
  mongo: { left: ['blue'], right: ['green', 'red'] },
  http: { left: ['red'], right: ['green', 'red'] },
  sheet: { left: ['green'], right: ['green', 'red'] },
  slack: { left: ['amber'], right: ['green', 'red'] },
  update: { left: ['blue'], right: ['green', 'red'] },
}

function graph(width: number, height: number, nodes: GraphNode[], edges: GraphEdge[]): Graph {
  return { width, height, nodes, edges }
}

const GRAPHS: Record<string, Graph> = {
  'WF-01': graph(1600, 740, [
    { id: 'trigger', label: 'Webhook Trigger', x: 130, y: 330, kind: 'trigger' },
    { id: 'reception', label: 'Event Reception & Normalization', x: 270, y: 330, kind: 'function' },
    { id: 'classification', label: 'Event Classification', x: 410, y: 330, kind: 'function' },
    { id: 'router', label: 'Event Type Router', x: 550, y: 330, kind: 'router' },
    { id: 'initSession', label: 'MQI Session Initializer', x: 720, y: 60, kind: 'function' },
    { id: 'sessionValidator', label: 'Session Data Validator', x: 870, y: 60, kind: 'function' },
    { id: 'ifElse', label: 'If-Else', x: 1010, y: 60, kind: 'if' },
    { id: 'mongoInit', label: 'MongoDB Action', x: 1150, y: 30, kind: 'mongo' },
    { id: 'httpInit', label: 'HTTP Request', x: 1150, y: 90, kind: 'http' },
    { id: 'acqInit', label: 'Acquisition Initializer', x: 720, y: 180, kind: 'function' },
    { id: 'mongo1', label: 'MongoDB Action1', x: 1150, y: 150, kind: 'mongo' },
    { id: 'http1', label: 'HTTP Request1', x: 1150, y: 210, kind: 'http' },
    { id: 'quality', label: 'Acquisition Quality Analyzer', x: 720, y: 300, kind: 'function' },
    { id: 'mongo2', label: 'MongoDB Action2', x: 1150, y: 270, kind: 'mongo' },
    { id: 'http2', label: 'HTTP Request2', x: 1150, y: 330, kind: 'http' },
    { id: 'completion', label: 'Session Completion Processor', x: 720, y: 420, kind: 'function' },
    { id: 'mongo3', label: 'MongoDB Action3', x: 1150, y: 390, kind: 'mongo' },
    { id: 'http3', label: 'HTTP Request3', x: 1150, y: 450, kind: 'http' },
    { id: 'error', label: 'Acquisition Error Processor', x: 720, y: 540, kind: 'function' },
    { id: 'mongo4', label: 'MongoDB Action4', x: 1150, y: 510, kind: 'mongo' },
    { id: 'http4', label: 'HTTP Request4', x: 1150, y: 570, kind: 'http' },
    { id: 'resumed', label: 'Acquisition Resumed Processor', x: 720, y: 660, kind: 'function' },
    { id: 'mongo5', label: 'MongoDB Action5', x: 1150, y: 630, kind: 'mongo' },
    { id: 'http5', label: 'HTTP Request5', x: 1150, y: 690, kind: 'http' },
  ], [
    { from: 'trigger', to: 'reception' },
    { from: 'reception', to: 'classification' },
    { from: 'classification', to: 'router' },
    { from: 'router', to: 'initSession' },
    { from: 'router', to: 'acqInit' },
    { from: 'router', to: 'quality' },
    { from: 'router', to: 'completion' },
    { from: 'router', to: 'error' },
    { from: 'router', to: 'resumed' },
    { from: 'initSession', to: 'sessionValidator' },
    { from: 'sessionValidator', to: 'ifElse' },
    { from: 'ifElse', to: 'mongoInit' },
    { from: 'ifElse', to: 'httpInit' },
    { from: 'acqInit', to: 'mongo1' },
    { from: 'acqInit', to: 'http1' },
    { from: 'quality', to: 'mongo2' },
    { from: 'quality', to: 'http2' },
    { from: 'completion', to: 'mongo3' },
    { from: 'completion', to: 'http3' },
    { from: 'error', to: 'mongo4' },
    { from: 'error', to: 'http4' },
    { from: 'resumed', to: 'mongo5' },
    { from: 'resumed', to: 'http5' },
  ]),
  'WF-02': graph(1600, 670, [
    { id: 'trigger', label: 'Webhook Trigger', x: 330, y: 140, kind: 'trigger' },
    { id: 'planValidation', label: 'Plan Validation', x: 470, y: 140, kind: 'function' },
    { id: 'mongoPlan', label: 'MongoDB Action', x: 690, y: 55, kind: 'mongo' },
    { id: 'payloadBuilder', label: 'Digital Twin Payload Builder', x: 690, y: 140, kind: 'function' },
    { id: 'http3', label: 'HTTP Request3', x: 910, y: 100, kind: 'http' },
    { id: 'trigger1', label: 'Webhook Trigger1', x: 330, y: 430, kind: 'trigger' },
    { id: 'decisionValidation', label: 'Decision Validation', x: 470, y: 430, kind: 'function' },
    { id: 'humanRouter', label: 'Human Decision Router', x: 690, y: 430, kind: 'router' },
    { id: 'mongoMain', label: 'MongoDB Action', x: 970, y: 310, kind: 'mongo' },
    { id: 'update', label: 'update', x: 1150, y: 310, kind: 'update' },
    { id: 'httpMain', label: 'HTTP Request', x: 970, y: 370, kind: 'http' },
    { id: 'mongo1', label: 'MongoDB Action1', x: 970, y: 430, kind: 'mongo' },
    { id: 'http1', label: 'HTTP Request1', x: 970, y: 490, kind: 'http' },
    { id: 'mongo2', label: 'MongoDB Action2', x: 970, y: 550, kind: 'mongo' },
    { id: 'http2', label: 'HTTP Request2', x: 970, y: 610, kind: 'http' },
  ], [
    { from: 'trigger', to: 'planValidation' },
    { from: 'planValidation', to: 'mongoPlan' },
    { from: 'planValidation', to: 'payloadBuilder' },
    { from: 'payloadBuilder', to: 'http3' },
    { from: 'trigger1', to: 'decisionValidation' },
    { from: 'decisionValidation', to: 'humanRouter' },
    { from: 'humanRouter', to: 'mongoMain' },
    { from: 'humanRouter', to: 'httpMain' },
    { from: 'humanRouter', to: 'mongo1' },
    { from: 'humanRouter', to: 'http1' },
    { from: 'humanRouter', to: 'mongo2' },
    { from: 'humanRouter', to: 'http2' },
    { from: 'mongoMain', to: 'update' },
  ]),
  'WF-03': graph(1600, 400, [
    { id: 'trigger', label: 'Webhook Trigger', x: 260, y: 180, kind: 'trigger' },
    { id: 'extract', label: 'Extract Final Measurements', x: 385, y: 180, kind: 'function' },
    { id: 'sheets', label: 'Google Sheets - Values', x: 510, y: 180, kind: 'sheet' },
    { id: 'compute', label: 'Compute Final Measurements', x: 635, y: 180, kind: 'function' },
    { id: 'fElse', label: 'F-Else', x: 760, y: 180, kind: 'if' },
    { id: 'mongo', label: 'MongoDB Action', x: 900, y: 70, kind: 'mongo' },
    { id: 'payload', label: 'Prepare Digital Twin Payload', x: 900, y: 150, kind: 'function' },
    { id: 'http3', label: 'HTTP Request3', x: 1100, y: 110, kind: 'http' },
    { id: 'identify', label: 'Identify Failed Axes', x: 900, y: 240, kind: 'function' },
    { id: 'prepareRecalc', label: 'Prepare Recalculation', x: 1040, y: 240, kind: 'function' },
    { id: 'http4', label: 'HTTP Request4', x: 1180, y: 240, kind: 'http' },
    { id: 'prepareSlack', label: 'Prepare Slack Notification', x: 1040, y: 330, kind: 'function' },
    { id: 'slack', label: 'Slack Action', x: 1180, y: 330, kind: 'slack' },
  ], [
    { from: 'trigger', to: 'extract' },
    { from: 'extract', to: 'sheets' },
    { from: 'sheets', to: 'compute' },
    { from: 'compute', to: 'fElse' },
    { from: 'fElse', to: 'mongo' },
    { from: 'fElse', to: 'payload' },
    { from: 'fElse', to: 'identify' },
    { from: 'payload', to: 'http3' },
    { from: 'identify', to: 'prepareRecalc' },
    { from: 'prepareRecalc', to: 'http4' },
    { from: 'prepareRecalc', to: 'prepareSlack', fromPort: 'bottom', toPort: 'top' },
    { from: 'prepareSlack', to: 'slack' },
  ]),
  'WF-04': graph(1600, 480, [
    { id: 'trigger', label: 'Webhook Trigger', x: 180, y: 200, kind: 'trigger' },
    { id: 'extract', label: 'Extract Final Data', x: 310, y: 200, kind: 'function' },
    { id: 'calculate', label: 'Calculate Residual Error', x: 440, y: 200, kind: 'function' },
    { id: 'saturation', label: 'Get Saturation Limits', x: 590, y: 100, kind: 'sheet' },
    { id: 'criteria', label: 'Get Validation Criteria', x: 590, y: 300, kind: 'sheet' },
    { id: 'merge', label: 'Merge', x: 720, y: 200, kind: 'merge' },
    { id: 'prepareUnified', label: 'Prepare Unified Validation Data', x: 850, y: 200, kind: 'function' },
    { id: 'mergeFinal', label: 'Merge Final Inputs', x: 980, y: 300, kind: 'merge' },
    { id: 'find', label: 'Find Verification', x: 1110, y: 300, kind: 'function' },
    { id: 'generate', label: 'Generate Final Report', x: 1240, y: 300, kind: 'function' },
    { id: 'mongo', label: 'MongoDB Action', x: 1360, y: 120, kind: 'mongo' },
    { id: 'professional', label: 'Generate Professional Report', x: 1240, y: 390, kind: 'function' },
    { id: 'slack', label: 'Slack Action', x: 1360, y: 390, kind: 'slack' },
  ], [
    { from: 'trigger', to: 'extract' },
    { from: 'extract', to: 'calculate' },
    { from: 'calculate', to: 'saturation' },
    { from: 'calculate', to: 'criteria' },
    { from: 'calculate', to: 'mergeFinal', via: [[475, 365], [958, 365], [958, 300]] },
    { from: 'saturation', to: 'merge' },
    { from: 'criteria', to: 'merge' },
    { from: 'merge', to: 'prepareUnified' },
    { from: 'prepareUnified', to: 'mergeFinal' },
    { from: 'mergeFinal', to: 'find' },
    { from: 'find', to: 'generate' },
    { from: 'generate', to: 'mongo' },
    { from: 'generate', to: 'professional', fromPort: 'bottom', toPort: 'top' },
    { from: 'professional', to: 'slack' },
  ]),
}

function pointFor(node: GraphNode, port: 'left' | 'right' | 'top' | 'bottom') {
  if (port === 'left') return { x: node.x - HALF, y: node.y }
  if (port === 'right') return { x: node.x + HALF, y: node.y }
  if (port === 'top') return { x: node.x, y: node.y - HALF }
  return { x: node.x, y: node.y + HALF }
}

function roundedPath(points: { x: number; y: number }[], radius = CORNER_RADIUS) {
  if (points.length < 2) return ''
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`
  let path = `M ${points[0].x} ${points[0].y}`
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    const next = points[index + 1]
    const inLength = Math.hypot(previous.x - current.x, previous.y - current.y)
    const outLength = Math.hypot(next.x - current.x, next.y - current.y)
    if (inLength === 0 || outLength === 0) continue
    const r = Math.min(radius, inLength / 2, outLength / 2)
    const before = {
      x: current.x + ((previous.x - current.x) / inLength) * r,
      y: current.y + ((previous.y - current.y) / inLength) * r,
    }
    const after = {
      x: current.x + ((next.x - current.x) / outLength) * r,
      y: current.y + ((next.y - current.y) / outLength) * r,
    }
    path += ` L ${before.x} ${before.y} Q ${current.x} ${current.y} ${after.x} ${after.y}`
  }
  const last = points[points.length - 1]
  return `${path} L ${last.x} ${last.y}`
}

function buildEdgePath(edge: GraphEdge, from: GraphNode, to: GraphNode) {
  const start = pointFor(from, edge.fromPort === 'bottom' ? 'bottom' : 'right')
  const end = pointFor(to, edge.toPort === 'top' ? 'top' : 'left')
  if (edge.via) return roundedPath([start, ...edge.via.map(([x, y]) => ({ x, y })), end])
  if (edge.fromPort === 'bottom' || edge.toPort === 'top') return roundedPath([start, { x: start.x, y: end.y }, end])
  if (Math.abs(start.y - end.y) < 1) return roundedPath([start, end])
  const trunkX = start.x + TRUNK_GAP
  return roundedPath([start, { x: trunkX, y: start.y }, { x: trunkX, y: end.y }, end])
}

function SlackLogo() {
  return <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
    <rect x="10.6" y="2" width="2.9" height="8.2" rx="1.45" fill="#36c5f0" />
    <circle cx="7.2" cy="7.7" r="1.7" fill="#36c5f0" />
    <rect x="13.8" y="10.6" width="8.2" height="2.9" rx="1.45" fill="#2eb67d" />
    <circle cx="16.3" cy="7.2" r="1.7" fill="#2eb67d" />
    <rect x="10.5" y="13.8" width="2.9" height="8.2" rx="1.45" fill="#ecb22e" />
    <circle cx="16.8" cy="16.3" r="1.7" fill="#ecb22e" />
    <rect x="2" y="10.5" width="8.2" height="2.9" rx="1.45" fill="#e01e5a" />
    <circle cx="7.7" cy="16.8" r="1.7" fill="#e01e5a" />
  </svg>
}

function NodeIcon({ kind }: { kind: NodeKind }) {
  if (kind === 'function') return <span className="wf-fx">ƒx</span>
  if (kind === 'slack') return <SlackLogo />
  const Icon = iconByKind[kind]
  return <Icon size={21} strokeWidth={2.15} />
}

function Ports({ kind }: { kind: NodeKind }) {
  const { left, right } = portsByKind[kind]
  return <>
    {left.length > 0 && <span className="wf-ports wf-ports-left">{left.map((color, index) => <i key={`l-${index}`} className={`wf-port is-${color}`} />)}</span>}
    {right.length > 0 && <span className="wf-ports wf-ports-right">{right.map((color, index) => <i key={`r-${index}`} className={`wf-port is-${color}`} />)}</span>}
  </>
}

function NodeTools(): ReactNode {
  return <span className="wf-node-tools" aria-hidden="true"><i /><i /><i /><i /></span>
}

export default function WorkflowDiagram({ workflowId, title }: { workflowId: string; title: string }) {
  const rawId = useId()
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '')
  const diagram = GRAPHS[workflowId]
  if (!diagram) return null
  const nodeById = Object.fromEntries(diagram.nodes.map((node) => [node.id, node]))
  return <svg
    className="workflow-diagram"
    viewBox={`0 0 ${diagram.width} ${diagram.height}`}
    role="img"
    aria-label={`Schéma du workflow ${workflowId} — ${title}`}
  >
    <defs>
      <pattern id={`${id}-dots`} width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1.2" cy="1.2" r="1.05" fill="#c9d5e4" />
      </pattern>
      <marker id={`${id}-arrow`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0.6 1.1 L 7.2 4 L 0.6 6.9 z" fill="#4f6fe6" />
      </marker>
    </defs>
    <rect width={diagram.width} height={diagram.height} fill="#f7f9fc" />
    <rect width={diagram.width} height={diagram.height} fill={`url(#${id}-dots)`} />
    <g className="wf-edges">
      {diagram.edges.map((edge, index) => {
        const from = nodeById[edge.from]
        const to = nodeById[edge.to]
        if (!from || !to) return null
        return <path key={`${edge.from}-${edge.to}-${index}`} d={buildEdgePath(edge, from, to)} className="wf-edge" markerEnd={`url(#${id}-arrow)`} />
      })}
    </g>
    {diagram.nodes.map((node) => <foreignObject key={node.id} x={node.x - 80} y={node.y - 32} width={160} height={100}>
      <div className={`wf-node wf-kind-${node.kind}`}>
        <NodeTools />
        <div className="wf-node-box">
          <Ports kind={node.kind} />
          <span className="wf-node-icon"><NodeIcon kind={node.kind} /></span>
        </div>
        <span className="wf-node-label">{node.label}</span>
      </div>
    </foreignObject>)}
  </svg>
}
