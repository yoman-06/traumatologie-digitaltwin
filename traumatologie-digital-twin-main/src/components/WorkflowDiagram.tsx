import { useId, type ReactNode } from 'react'
import { FileSpreadsheet, GitBranch, GitMerge, Globe, Leaf, RefreshCw, Slack, Split, Webhook, type LucideIcon } from 'lucide-react'

type NodeKind = 'trigger' | 'function' | 'router' | 'if' | 'merge' | 'mongo' | 'http' | 'sheet' | 'slack' | 'update'
type GraphNode = { id: string; label: string; x: number; y: number; kind: NodeKind }
type GraphEdge = {
  from: string
  to: string
  via?: [number, number][]
  fromPort?: 'right' | 'bottom'
  toPort?: 'left' | 'top'
}
type Graph = { width: number; height: number; nodes: GraphNode[]; edges: GraphEdge[] }

const NODE_W = 152
const NODE_H = 74
const TRUNK_GAP = 22
const CORNER_RADIUS = 10

const iconByKind: Record<Exclude<NodeKind, 'function'>, LucideIcon> = {
  trigger: Webhook,
  router: Split,
  if: GitBranch,
  merge: GitMerge,
  mongo: Leaf,
  http: Globe,
  sheet: FileSpreadsheet,
  slack: Slack,
  update: RefreshCw,
}

function graph(width: number, height: number, nodes: GraphNode[], edges: GraphEdge[]): Graph {
  return { width, height, nodes, edges }
}

const GRAPHS: Record<string, Graph> = {
  'WF-01': graph(1640, 670, [
    { id: 'trigger', label: 'Webhook Trigger', x: 20, y: 300, kind: 'trigger' },
    { id: 'reception', label: 'Event Reception & Normalization', x: 190, y: 300, kind: 'function' },
    { id: 'classification', label: 'Event Classification', x: 360, y: 300, kind: 'function' },
    { id: 'router', label: 'Event Type Router', x: 530, y: 300, kind: 'router' },
    { id: 'initSession', label: 'Init Session Initializer', x: 720, y: 20, kind: 'function' },
    { id: 'sessionValidator', label: 'Session Data Validator', x: 910, y: 20, kind: 'function' },
    { id: 'ifElse', label: 'If-Else', x: 1100, y: 20, kind: 'if' },
    { id: 'mongoInit', label: 'MongoDB Action', x: 1300, y: 20, kind: 'mongo' },
    { id: 'httpInit', label: 'HTTP Request', x: 1470, y: 20, kind: 'http' },
    { id: 'acqInit', label: 'Acquisition Initializer', x: 720, y: 130, kind: 'function' },
    { id: 'mongo1', label: 'MongoDB Action1', x: 1300, y: 130, kind: 'mongo' },
    { id: 'http1', label: 'HTTP Request1', x: 1470, y: 130, kind: 'http' },
    { id: 'quality', label: 'Acquisition Quality Analyzer', x: 720, y: 240, kind: 'function' },
    { id: 'mongo2', label: 'MongoDB Action2', x: 1300, y: 240, kind: 'mongo' },
    { id: 'http2', label: 'HTTP Request2', x: 1470, y: 240, kind: 'http' },
    { id: 'completion', label: 'Session Completion Processor', x: 720, y: 350, kind: 'function' },
    { id: 'mongo3', label: 'MongoDB Action3', x: 1300, y: 350, kind: 'mongo' },
    { id: 'http3', label: 'HTTP Request3', x: 1470, y: 350, kind: 'http' },
    { id: 'error', label: 'Acquisition Error Processor', x: 720, y: 460, kind: 'function' },
    { id: 'mongo4', label: 'MongoDB Action4', x: 1300, y: 460, kind: 'mongo' },
    { id: 'http4', label: 'HTTP Request4', x: 1470, y: 460, kind: 'http' },
    { id: 'resumed', label: 'Acquisition Resumed Processor', x: 720, y: 570, kind: 'function' },
    { id: 'mongo5', label: 'MongoDB Action5', x: 1300, y: 570, kind: 'mongo' },
    { id: 'http5', label: 'HTTP Request5', x: 1470, y: 570, kind: 'http' },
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
    { from: 'ifElse', to: 'httpInit', via: [[1274, 108], [1456, 108], [1456, 57]] },
    { from: 'acqInit', to: 'mongo1' },
    { from: 'acqInit', to: 'http1', via: [[894, 217], [1458, 217], [1458, 167]] },
    { from: 'quality', to: 'mongo2' },
    { from: 'quality', to: 'http2', via: [[894, 327], [1458, 327], [1458, 277]] },
    { from: 'completion', to: 'mongo3' },
    { from: 'completion', to: 'http3', via: [[894, 437], [1458, 437], [1458, 387]] },
    { from: 'error', to: 'mongo4' },
    { from: 'error', to: 'http4', via: [[894, 547], [1458, 547], [1458, 497]] },
    { from: 'resumed', to: 'mongo5' },
    { from: 'resumed', to: 'http5', via: [[894, 657], [1458, 657], [1458, 607]] },
  ]),
  'WF-02': graph(1040, 730, [
    { id: 'trigger', label: 'Webhook Trigger', x: 20, y: 80, kind: 'trigger' },
    { id: 'planValidation', label: 'Plan Validation', x: 190, y: 80, kind: 'function' },
    { id: 'mongoPlan', label: 'MongoDB Action', x: 420, y: 10, kind: 'mongo' },
    { id: 'payloadBuilder', label: 'Digital Twin Payload Builder', x: 420, y: 120, kind: 'function' },
    { id: 'http3', label: 'HTTP Request3', x: 650, y: 65, kind: 'http' },
    { id: 'trigger1', label: 'Webhook Trigger1', x: 20, y: 380, kind: 'trigger' },
    { id: 'decisionValidation', label: 'Decision Validation', x: 190, y: 380, kind: 'function' },
    { id: 'humanRouter', label: 'Human Decision Router', x: 400, y: 380, kind: 'router' },
    { id: 'mongoMain', label: 'MongoDB Action', x: 650, y: 220, kind: 'mongo' },
    { id: 'update', label: 'update', x: 850, y: 220, kind: 'update' },
    { id: 'httpMain', label: 'HTTP Request', x: 650, y: 304, kind: 'http' },
    { id: 'mongo1', label: 'MongoDB Action1', x: 650, y: 388, kind: 'mongo' },
    { id: 'http1', label: 'HTTP Request1', x: 650, y: 472, kind: 'http' },
    { id: 'mongo2', label: 'MongoDB Action2', x: 650, y: 556, kind: 'mongo' },
    { id: 'http2', label: 'HTTP Request2', x: 650, y: 640, kind: 'http' },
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
  'WF-03': graph(1460, 470, [
    { id: 'trigger', label: 'Webhook Trigger', x: 20, y: 170, kind: 'trigger' },
    { id: 'extract', label: 'Extract Final Measurements', x: 190, y: 170, kind: 'function' },
    { id: 'sheets', label: 'Google Sheets - Values', x: 360, y: 170, kind: 'sheet' },
    { id: 'compute', label: 'Compute Final Measurements', x: 530, y: 170, kind: 'function' },
    { id: 'fElse', label: 'F-Else', x: 700, y: 170, kind: 'if' },
    { id: 'mongo', label: 'MongoDB Action', x: 880, y: 20, kind: 'mongo' },
    { id: 'payload', label: 'Prepare Digital Twin Payload', x: 880, y: 115, kind: 'function' },
    { id: 'http3', label: 'HTTP Request3', x: 1290, y: 70, kind: 'http' },
    { id: 'identify', label: 'Identify Failed Axes', x: 880, y: 250, kind: 'function' },
    { id: 'prepareRecalc', label: 'Prepare Recalculation', x: 1090, y: 230, kind: 'function' },
    { id: 'http4', label: 'HTTP Request4', x: 1290, y: 230, kind: 'http' },
    { id: 'prepareSlack', label: 'Prepare Slack Notification', x: 1090, y: 370, kind: 'function' },
    { id: 'slack', label: 'Slack Action', x: 1290, y: 370, kind: 'slack' },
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
  'WF-04': graph(1680, 470, [
    { id: 'trigger', label: 'Webhook Trigger', x: 20, y: 190, kind: 'trigger' },
    { id: 'extract', label: 'Extract Final Data', x: 180, y: 190, kind: 'function' },
    { id: 'calculate', label: 'Calculate Residual Error', x: 340, y: 190, kind: 'function' },
    { id: 'saturation', label: 'Get Saturation Limits', x: 520, y: 40, kind: 'sheet' },
    { id: 'criteria', label: 'Get Validation Criteria', x: 520, y: 300, kind: 'sheet' },
    { id: 'merge', label: 'Merge', x: 700, y: 170, kind: 'merge' },
    { id: 'prepareUnified', label: 'Prepare Unified Validation Data', x: 860, y: 170, kind: 'function' },
    { id: 'mergeFinal', label: 'Merge Final Inputs', x: 1040, y: 290, kind: 'merge' },
    { id: 'find', label: 'Find Verification', x: 1200, y: 290, kind: 'function' },
    { id: 'generate', label: 'Generate Final Report', x: 1360, y: 290, kind: 'function' },
    { id: 'mongo', label: 'MongoDB Action', x: 1520, y: 70, kind: 'mongo' },
    { id: 'professional', label: 'Generate Professional Report', x: 1360, y: 390, kind: 'function' },
    { id: 'slack', label: 'Slack Action', x: 1520, y: 390, kind: 'slack' },
  ], [
    { from: 'trigger', to: 'extract' },
    { from: 'extract', to: 'calculate' },
    { from: 'calculate', to: 'saturation' },
    { from: 'calculate', to: 'criteria' },
    { from: 'calculate', to: 'mergeFinal', via: [[492, 455], [1010, 455], [1010, 327]] },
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
  if (port === 'left') return { x: node.x, y: node.y + NODE_H / 2 }
  if (port === 'right') return { x: node.x + NODE_W, y: node.y + NODE_H / 2 }
  if (port === 'top') return { x: node.x + NODE_W / 2, y: node.y }
  return { x: node.x + NODE_W / 2, y: node.y + NODE_H }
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
  if (edge.via) {
    return roundedPath([start, ...edge.via.map(([x, y]) => ({ x, y })), end])
  }
  if (edge.fromPort === 'bottom' || edge.toPort === 'top') {
    return roundedPath([start, { x: start.x, y: end.y }, end])
  }
  if (Math.abs(start.y - end.y) < 1) return roundedPath([start, end])
  const trunkX = start.x + TRUNK_GAP
  return roundedPath([start, { x: trunkX, y: start.y }, { x: trunkX, y: end.y }, end])
}

function NodeIcon({ kind }: { kind: NodeKind }) {
  if (kind === 'function') return <span className="wf-fx">ƒx</span>
  const Icon = iconByKind[kind]
  return <Icon size={19} strokeWidth={2.1} />
}

function nodePorts(node: GraphNode): ReactNode {
  // Purely decorative connection points, like the original workflow editor.
  return <><i className="wf-port wf-port-in" /><i className={`wf-port wf-port-out ${node.kind === 'router' ? 'is-multi' : ''}`} /></>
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
      <marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="8.4" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#5b74ef" />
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
    {diagram.nodes.map((node) => <foreignObject key={node.id} x={node.x} y={node.y} width={NODE_W} height={NODE_H}>
      <div className={`wf-node wf-kind-${node.kind}`}>
        {nodePorts(node)}
        <span className="wf-node-icon"><NodeIcon kind={node.kind} /></span>
        <span className="wf-node-label">{node.label}</span>
      </div>
    </foreignObject>)}
  </svg>
}
