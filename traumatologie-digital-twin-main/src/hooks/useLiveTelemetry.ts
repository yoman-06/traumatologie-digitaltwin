import { useEffect, useRef, useState } from 'react'
import * as ROSLIB from 'roslib'
import {
  ROSBRIDGE_URL,
  HEARTBEAT_WS_URL,
  TELEMETRY_SSE_URL,
  TELEMETRY_WS_URL,
  USE_ROSBRIDGE,
} from '../lib/endpoints'
import type {
  LiveTelemetry,
  LiveTelemetryEnvelope,
  TelemetryConnection,
  TelemetrySource,
} from '../types/telemetry'

const STALE_MS = 1700
const FIRST_MESSAGE_MS = 1500
const RESTART_MS = 2400

const initialConnection: TelemetryConnection = {
  online: false,
  stale: true,
  source: 'offline',
  lastMessageAt: 0,
  everConnected: false,
  attempts: 0,
}

function parseTelemetry(raw: string): LiveTelemetry | null {
  try {
    const data = JSON.parse(raw) as Partial<LiveTelemetry>
    if (!data || data.schema !== 'orthoalign.live.telemetry.v1') return null
    if (typeof data.phase !== 'string' || typeof data.sequence !== 'number') return null
    if (data.q !== null && data.q !== undefined && !Array.isArray(data.q)) return null
    if (data.commanded_transform !== null && data.commanded_transform !== undefined
      && typeof data.commanded_transform !== 'object') return null
    return data as LiveTelemetry
  } catch {
    return null
  }
}

/**
 * Télémétrie temps réel du contrôleur, en lecture seule.
 *
 * Ordre de préférence : topic ROS 2 /ortho/twin/state via rosbridge, puis
 * WebSocket natif, puis Server-Sent Events. Les messages sont déposés dans une
 * ref sans provoquer de rendu React à 10 Hz ; seul l'état de liaison est exposé.
 * La perte du flux laisse figer la dernière pose dans ThreeViewport.
 */
export function useLiveTelemetry(enabled = true) {
  const telemetryRef = useRef<LiveTelemetryEnvelope | null>(null)
  const [connection, setConnection] = useState<TelemetryConnection>(initialConnection)

  useEffect(() => {
    if (!enabled) {
      telemetryRef.current = null
      setConnection(initialConnection)
      return
    }

    let disposed = false
    let session = 0
    let attempt = 0
    let currentCleanup: (() => void) | null = null
    let firstTimer: number | undefined
    let restartTimer: number | undefined
    let watchdog: number | undefined
    let active = false
    let sourceActive: TelemetrySource | null = null
    let lastMessageAt = 0

    // Canal de sécurité indépendant du rendu WebGL et du thread principal :
    // le serveur horodate le heartbeat tant que l'onglet du Digital Twin est
    // ouvert. Aucune télémétrie n'y transite.
    let heartbeatSocket: WebSocket | null = null
    let heartbeatTimer: number | undefined
    const connectHeartbeat = () => {
      if (disposed) return
      let socket: WebSocket
      try {
        socket = new WebSocket(HEARTBEAT_WS_URL)
      } catch {
        heartbeatTimer = window.setTimeout(connectHeartbeat, 2000)
        return
      }
      heartbeatSocket = socket
      socket.onmessage = () => { /* canal de sécurité uniquement */ }
      socket.onerror = () => { /* onclose relance */ }
      socket.onclose = () => {
        if (heartbeatSocket === socket) heartbeatSocket = null
        if (!disposed) heartbeatTimer = window.setTimeout(connectHeartbeat, 2000)
      }
    }
    connectHeartbeat()

    const setOnline = (source: TelemetrySource) => {
      if (disposed) return
      active = true
      sourceActive = source
      lastMessageAt = Date.now()
      setConnection((previous) => {
        if (previous.online && previous.source === source) return previous
        return { ...previous, online: true, stale: false, source, lastMessageAt,
          everConnected: true, attempts: attempt }
      })
    }

    const setOffline = (stale: boolean) => {
      if (disposed) return
      if (!active && !stale) return
      active = false
      setConnection((previous) => {
        if (!previous.online && previous.source === 'offline' && previous.stale === stale) return previous
        return { ...previous, online: false, stale, source: 'offline', lastMessageAt, attempts: attempt }
      })
    }

    const clearFirstTimer = () => {
      if (firstTimer !== undefined) {
        window.clearTimeout(firstTimer)
        firstTimer = undefined
      }
    }

    const closeCurrent = () => {
      const cleanup = currentCleanup
      currentCleanup = null
      clearFirstTimer()
      if (cleanup) {
        try { cleanup() } catch { /* déjà fermé */ }
      }
    }

    const ingest = (raw: string, source: TelemetrySource) => {
      if (disposed) return
      const parsed = parseTelemetry(raw)
      if (!parsed) return
      const wasActive = active && sourceActive === source
      telemetryRef.current = { data: parsed, receivedAt: performance.now(), source }
      lastMessageAt = Date.now()
      if (!wasActive) setOnline(source)
    }

    const scheduleRestart = (delay = RESTART_MS) => {
      if (disposed || restartTimer !== undefined) return
      // Invalide les événements tardifs de la source précédente.
      session += 1
      closeCurrent()
      setOffline(true)
      if (watchdog !== undefined) {
        window.clearInterval(watchdog)
        watchdog = undefined
      }
      restartTimer = window.setTimeout(() => {
        restartTimer = undefined
        if (!disposed) beginAttempt()
      }, delay)
    }

    const startWatchdog = () => {
      if (watchdog !== undefined) window.clearInterval(watchdog)
      let previousTick = Date.now()
      watchdog = window.setInterval(() => {
        if (disposed) return
        const now = Date.now()
        const drift = now - previousTick - 500
        previousTick = now
        // Un chargement GLB / un rendu WebGL peut bloquer le thread principal
        // plusieurs secondes. Les trames WebSocket en attente ne doivent pas
        // provoquer une fausse déconnexion : on ignore ce tour de watchdog.
        if (drift > 900) return
        if (active && now - lastMessageAt > STALE_MS) scheduleRestart(1200)
      }, 500)
    }

    const openSse = (token: number) => {
      const source: TelemetrySource = 'sse'
      let terminal = false
      sourceActive = null
      const eventSource = new EventSource(TELEMETRY_SSE_URL)
      const cleanup = () => {
        eventSource.onmessage = null
        eventSource.onerror = null
        eventSource.close()
      }
      currentCleanup = cleanup
      firstTimer = window.setTimeout(() => {
        if (disposed || terminal || token !== session || sourceActive) return
        terminal = true
        scheduleRestart()
      }, FIRST_MESSAGE_MS * 1.8)
      eventSource.onmessage = (event) => {
        if (disposed || terminal || token !== session) return
        clearFirstTimer()
        ingest(String(event.data), source)
      }
      eventSource.onerror = () => {
        if (disposed || terminal || token !== session) return
        setOffline(true)
        // EventSource se reconnecte seul ; le watchdog relance la cascade
        // complète après STALE_MS sans nouvelle trame.
      }
    }

    const openWebSocket = (token: number) => {
      const source: TelemetrySource = 'websocket'
      let hasData = false
      let terminal = false
      sourceActive = null
      let socket: WebSocket
      try {
        socket = new WebSocket(TELEMETRY_WS_URL)
      } catch {
        openSse(token)
        return
      }
      const cleanup = () => {
        socket.onopen = null
        socket.onmessage = null
        socket.onerror = null
        socket.onclose = null
        try { socket.close() } catch { /* déjà fermé */ }
      }
      const fallbackToSse = () => {
        if (terminal) return
        terminal = true
        closeCurrent()
        openSse(token)
      }
      currentCleanup = cleanup
      firstTimer = window.setTimeout(() => {
        if (disposed || terminal || token !== session || hasData) return
        fallbackToSse()
      }, FIRST_MESSAGE_MS)
      socket.onmessage = (event) => {
        if (disposed || terminal || token !== session) return
        const parsedRaw = String(event.data)
        if (!parseTelemetry(parsedRaw)) return
        hasData = true
        clearFirstTimer()
        ingest(parsedRaw, source)
      }
      socket.onerror = () => {
        if (disposed || terminal || token !== session) return
        if (!hasData) fallbackToSse()
        else scheduleRestart()
      }
      socket.onclose = () => {
        if (disposed || terminal || token !== session) return
        if (!hasData) fallbackToSse()
        else scheduleRestart()
      }
    }

    const openRos = (token: number) => {
      const source: TelemetrySource = 'ros2'
      let hasData = false
      let terminal = false
      sourceActive = null
      const ros = new ROSLIB.Ros({ url: ROSBRIDGE_URL })
      const topic = new ROSLIB.Topic<{ data: string }>({
        ros,
        name: '/ortho/twin/state',
        messageType: 'std_msgs/msg/String',
      })
      const cleanup = () => {
        try { topic.unsubscribe() } catch { /* déjà désabonné */ }
        try { ros.close() } catch { /* déjà fermé */ }
      }
      const fallbackToWs = () => {
        if (terminal) return
        terminal = true
        closeCurrent()
        openWebSocket(token)
      }
      currentCleanup = cleanup
      firstTimer = window.setTimeout(() => {
        if (disposed || terminal || token !== session || hasData) return
        fallbackToWs()
      }, FIRST_MESSAGE_MS)
      ros.on('error', () => {
        if (disposed || terminal || token !== session) return
        if (!hasData) fallbackToWs()
        else scheduleRestart()
      })
      ros.on('close', () => {
        if (disposed || terminal || token !== session) return
        if (!hasData) fallbackToWs()
        else scheduleRestart()
      })
      topic.subscribe((message) => {
        if (disposed || terminal || token !== session) return
        const raw = String(message?.data ?? '')
        if (!parseTelemetry(raw)) return
        hasData = true
        clearFirstTimer()
        ingest(raw, source)
      })
    }

    const beginAttempt = () => {
      if (disposed) return
      attempt += 1
      session += 1
      const token = session
      startWatchdog()
      if (USE_ROSBRIDGE) openRos(token)
      else openWebSocket(token)
    }

    beginAttempt()

    return () => {
      disposed = true
      session += 1
      closeCurrent()
      if (firstTimer !== undefined) window.clearTimeout(firstTimer)
      if (restartTimer !== undefined) window.clearTimeout(restartTimer)
      if (watchdog !== undefined) window.clearInterval(watchdog)
      if (heartbeatTimer !== undefined) window.clearTimeout(heartbeatTimer)
      if (heartbeatSocket !== null) {
        heartbeatSocket.onmessage = null
        heartbeatSocket.onerror = null
        heartbeatSocket.onclose = null
        try { heartbeatSocket.close() } catch { /* déjà fermé */ }
        heartbeatSocket = null
      }
    }
  }, [enabled])

  return { telemetryRef, connection }
}
