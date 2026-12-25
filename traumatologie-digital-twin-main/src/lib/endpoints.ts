/**
 * Points d'accès configurables du Digital Twin.
 *
 * Aucune adresse n'est imposée en dur : les variables VITE_* du fichier .env
 * (ou de l'environnement Vite) surchargent les valeurs déduites de l'hôte
 * courant. Un tunnel SSH local fonctionne donc sans modification du code.
 */

const clean = (value: string) => value.replace(/\/+$/, '')
const trimEnv = (value: string | undefined) => (value ?? '').trim()

const browserHost = typeof window !== 'undefined' && window.location.hostname
  ? window.location.hostname
  : 'localhost'
const browserProtocol = typeof window !== 'undefined' && window.location.protocol === 'https:'
  ? 'https:'
  : 'http:'
const httpBase = `${browserProtocol}//${browserHost}`

export const P09_SERVER = clean(trimEnv(import.meta.env.VITE_P09_SERVER) || `${httpBase}:5000`)
export const GATEWAY_BASE = clean(trimEnv(import.meta.env.VITE_GATEWAY_URL) || `${httpBase}:8000`)
export const CAMERA_SERVER = clean(trimEnv(import.meta.env.VITE_CAMERA_SERVER) || P09_SERVER)
export const ROSBRIDGE_URL = trimEnv(import.meta.env.VITE_ROSBRIDGE_URL) || `ws://${browserHost}:9090`
export const USE_ROSBRIDGE = trimEnv(import.meta.env.VITE_USE_ROSBRIDGE) !== '0'
export const TELEMETRY_WS_URL = trimEnv(import.meta.env.VITE_TELEMETRY_WS) || (() => {
  try {
    const url = new URL(P09_SERVER)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.port = trimEnv(import.meta.env.VITE_WS_PORT) || '8765'
    url.pathname = '/ws'
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return `ws://${browserHost}:8765/ws`
  }
})()
export const TELEMETRY_SSE_URL = `${P09_SERVER}/telemetry/stream`
export const TELEMETRY_WS_PORT = trimEnv(import.meta.env.VITE_WS_PORT) || '8765'
export const HEARTBEAT_WS_URL = trimEnv(import.meta.env.VITE_HEARTBEAT_WS) || (() => {
  try {
    const url = new URL(TELEMETRY_WS_URL)
    url.pathname = '/heartbeat'
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return `ws://${browserHost}:8765/heartbeat`
  }
})()
