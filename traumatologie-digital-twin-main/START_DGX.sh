#!/usr/bin/env bash
# ORTHOALIGN AI — lancement du Digital Twin original sur PC (sans DGX).
# Le rendu WebGL s'effectue dans le navigateur de ce PC (Sunshine/Moonlight
# ou session locale) ; ce script n'ouvre aucun port série et aucune caméra.
#
# Deux liaisons configurables :
# Sans DGX : le Twin est servi sur ce PC ; demain la Jetson expose l'API et ROS 2.
#   ORTHO_TRANSPORT=direct  ROS 2 / rosbridge et API sur le réseau (principal)
#   ORTHO_TRANSPORT=ssh     tunnel SSH local (secours, automatique si le direct échoue)
#   ORTHO_TRANSPORT=auto    direct puis repli SSH si ORTHO_JETSON_SSH est défini
# Exemple :
#   ORTHO_JETSON_HOST=192.168.1.42 ORTHO_JETSON_SSH=myi@192.168.1.42 ./START_DGX.sh
set -uo pipefail
cd -- "$(dirname -- "$0")" || exit 1
mkdir -p logs/run logs/dgx
# shellcheck disable=SC1091
source tools/env_defaults.sh
# .env.local a priorité sur .env, comme pour Vite.
load_env_defaults .env.local .env

DEV_MODE=0
NO_OPEN=0
for arg in "$@"; do
  case "$arg" in
    --dev) DEV_MODE=1 ;;
    --no-open) NO_OPEN=1 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $arg" >&2; exit 2 ;;
  esac
done

exec 8>logs/run/start_dgx.lock
if ! flock -n 8; then
  echo "Un démarrage du Digital Twin est déjà en cours." >&2
  exit 1
fi
if [[ -f logs/run/dgx_vite.pid ]] && kill -0 "$(cat logs/run/dgx_vite.pid)" 2>/dev/null; then
  echo "Le serveur Vite tourne déjà (PID $(cat logs/run/dgx_vite.pid))." >&2
  exit 1
fi

# Sous WSL, garder les modules natifs Windows et Linux séparés.
# Le cache ne contient que les sources de cette copie du bureau et ses dépendances.
if [[ "$PWD" == /mnt/[a-z]/* && "$(uname -s)" == Linux ]]; then
  key="$(printf '%s' "$PWD" | sha256sum | cut -c1-16)"
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/orthoalign-twin/$key"
  mkdir -p "$cache" || exit 1
  if ! cmp -s package-lock.json "$cache/package-lock.json"; then
    install_deps=1
  fi
  rsync -a --delete src public tests "$cache/" || exit 1
  cp index.html package*.json tsconfig*.json vite.config.ts "$cache/" || exit 1
  ln -sfn "$PWD/logs" "$cache/logs" || exit 1
  cd "$cache" || exit 1
fi

if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
else
  NODE_MAJOR=0
fi
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  echo "Node.js 20+ requis (Node 22 recommandé). Installer Node puis relancer." >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "npm introuvable." >&2
  exit 1
fi
if [[ ! -f package.json ]]; then
  echo "package.json introuvable : lancer ce script depuis le dépôt Digital Twin." >&2
  exit 1
fi

API_PORT="${ORTHO_JETSON_API_PORT:-5000}"
WS_PORT="${ORTHO_JETSON_WS_PORT:-8765}"
ROS_PORT="${ORTHO_JETSON_ROSBRIDGE_PORT:-9090}"
JETSON_HOST="${ORTHO_JETSON_HOST:-}"
JETSON_HOST_ONLY="${JETSON_HOST#*@}"
JETSON_HOST_ONLY="${JETSON_HOST_ONLY%%/*}"
CALLBACK_PORT="${ORTHO_CALLBACK_PORT:-8000}"
SSH_TARGET="${ORTHO_JETSON_SSH:-$JETSON_HOST}"
TRANSPORT="${ORTHO_TRANSPORT:-auto}"
TWIN_PORT="${ORTHO_TWIN_PORT:-5173}"
TWIN_HOST="${ORTHO_TWIN_HOST:-0.0.0.0}"

api_ok() {
  local url="$1"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "${url}/api/health" >/dev/null 2>&1
  else
    python3 -c "import urllib.request,sys; urllib.request.urlopen(sys.argv[1]+'/api/health',timeout=2)" "$url" >/dev/null 2>&1
  fi
}

wait_api() {
  local url="$1" attempts="${2:-20}"
  for _attempt in $(seq 1 "$attempts"); do
    if api_ok "$url"; then return 0; fi
    sleep 0.5
  done
  return 1
}

TUNNEL_PID=""
VITE_PID=""
cleanup() {
  local code=$?
  trap - EXIT INT TERM
  for pid in "$VITE_PID" "$TUNNEL_PID"; do
    [[ -n "$pid" ]] || continue
    kill -TERM "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  rm -f logs/run/dgx_vite.pid logs/run/dgx_tunnel.pid
  exit "$code"
}

choose_ssh() {
  if [[ -z "$SSH_TARGET" ]]; then
    echo "Liaison SSH demandée mais ORTHO_JETSON_SSH/ORTHO_JETSON_HOST est vide." >&2
    return 1
  fi
  echo "== Tunnel SSH vers ${SSH_TARGET} =="
  echo "Les ports locaux ${API_PORT} (API), ${WS_PORT} (WS) , ${ROS_PORT} (rosbridge) et ${CALLBACK_PORT} (callbacks)"
  echo "sont redirigés vers la Jetson. Garder cette session ouverte."
  ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ConnectTimeout=10 \
    -L "127.0.0.1:${API_PORT}:127.0.0.1:${API_PORT}" \
    -L "127.0.0.1:${WS_PORT}:127.0.0.1:${WS_PORT}" \
    -L "127.0.0.1:${CALLBACK_PORT}:127.0.0.1:${CALLBACK_PORT}" \
    -L "127.0.0.1:${ROS_PORT}:127.0.0.1:${ROS_PORT}" \
    "$SSH_TARGET" >logs/dgx/ssh_tunnel.log 2>&1 8>&- &
  TUNNEL_PID=$!
  echo "$TUNNEL_PID" > logs/run/dgx_tunnel.pid
  VITE_P09_SERVER="http://127.0.0.1:${API_PORT}"
  VITE_TELEMETRY_WS="ws://127.0.0.1:${WS_PORT}/ws"
  VITE_ROSBRIDGE_URL="ws://127.0.0.1:${ROS_PORT}"
  export VITE_P09_SERVER VITE_TELEMETRY_WS VITE_ROSBRIDGE_URL
  local ready=0
  for _attempt in $(seq 1 60); do
    if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then break; fi
    if api_ok "$VITE_P09_SERVER"; then ready=1; break; fi
    sleep 0.4
  done
  if [[ "$ready" != "1" ]]; then
    echo "Tunnel SSH et/ou contrôleur Jetson injoignable." >&2
    tail -n 20 logs/dgx/ssh_tunnel.log >&2 || true
    return 1
  fi
  echo "Tunnel SSH opérationnel."
  return 0
}

LINK_MODE=""
if [[ "$TRANSPORT" == "ssh" ]]; then
  choose_ssh || { cleanup; exit 1; }
  LINK_MODE="ssh"
elif [[ "$TRANSPORT" == "direct" ]]; then
  if [[ -z "$JETSON_HOST_ONLY" ]]; then
    echo "ORTHO_TRANSPORT=direct exige ORTHO_JETSON_HOST (ex. 192.168.1.42)." >&2
    exit 1
  fi
  VITE_P09_SERVER="${VITE_P09_SERVER:-http://${JETSON_HOST_ONLY}:${API_PORT}}"
  VITE_TELEMETRY_WS="${VITE_TELEMETRY_WS:-ws://${JETSON_HOST_ONLY}:${WS_PORT}/ws}"
  VITE_ROSBRIDGE_URL="${VITE_ROSBRIDGE_URL:-ws://${JETSON_HOST_ONLY}:${ROS_PORT}}"
  export VITE_P09_SERVER VITE_TELEMETRY_WS VITE_ROSBRIDGE_URL
  if ! wait_api "$VITE_P09_SERVER" 20; then
    echo "Connexion directe impossible sur ${VITE_P09_SERVER}." >&2
    if [[ -n "$SSH_TARGET" ]]; then
      echo "Repli sur le tunnel SSH." >&2
      choose_ssh || { cleanup; exit 1; }
      LINK_MODE="ssh"
    else
      echo "Vérifier le réseau, le pare-feu et START_JETSON.sh. Sinon :" >&2
      echo "  ORTHO_TRANSPORT=ssh ORTHO_JETSON_SSH=utilisateur@jetson ./START_DGX.sh" >&2
      exit 1
    fi
  else
    LINK_MODE="direct"
  fi
else
  if [[ -n "$JETSON_HOST_ONLY" ]] && wait_api "http://${JETSON_HOST_ONLY}:${API_PORT}" 6; then
    VITE_P09_SERVER="${VITE_P09_SERVER:-http://${JETSON_HOST_ONLY}:${API_PORT}}"
    VITE_TELEMETRY_WS="${VITE_TELEMETRY_WS:-ws://${JETSON_HOST_ONLY}:${WS_PORT}/ws}"
    VITE_ROSBRIDGE_URL="${VITE_ROSBRIDGE_URL:-ws://${JETSON_HOST_ONLY}:${ROS_PORT}}"
    export VITE_P09_SERVER VITE_TELEMETRY_WS VITE_ROSBRIDGE_URL
    LINK_MODE="direct"
  elif [[ -n "$SSH_TARGET" ]]; then
    choose_ssh || { cleanup; exit 1; }
    LINK_MODE="ssh"
  elif [[ -n "${VITE_P09_SERVER:-}" ]] && wait_api "$VITE_P09_SERVER" 6; then
    LINK_MODE="direct"
  elif wait_api "http://127.0.0.1:${API_PORT}" 6; then
    # Tunnel SSH déjà établi à la main ou contrôleur local.
    VITE_P09_SERVER="${VITE_P09_SERVER:-http://127.0.0.1:${API_PORT}}"
    VITE_TELEMETRY_WS="${VITE_TELEMETRY_WS:-ws://127.0.0.1:${WS_PORT}/ws}"
    VITE_ROSBRIDGE_URL="${VITE_ROSBRIDGE_URL:-ws://127.0.0.1:${ROS_PORT}}"
    export VITE_P09_SERVER VITE_TELEMETRY_WS VITE_ROSBRIDGE_URL
    LINK_MODE="local"
  else
    echo "Aucun contrôleur OrthoAlign joignable." >&2
    echo "Définir ORTHO_JETSON_HOST (direct), ORTHO_JETSON_SSH (tunnel)," >&2
    echo "ou VITE_P09_SERVER (URL déjà accessible)." >&2
    exit 1
  fi
fi

# La télémétrie ROS 2 / rosbridge est prioritaire ; le WebSocket direct et le
# SSE restent des replis automatiques dans useLiveTelemetry.ts. Ici, on fixe
# les points d'accès pour que Vite et le navigateur visent la bonne machine.
if [[ "$LINK_MODE" == "ssh" || "$LINK_MODE" == "local" ]]; then
  export VITE_P09_SERVER="http://127.0.0.1:${API_PORT}"
  export VITE_TELEMETRY_WS="ws://127.0.0.1:${WS_PORT}/ws"
  export VITE_ROSBRIDGE_URL="ws://127.0.0.1:${ROS_PORT}"
fi
export VITE_USE_ROSBRIDGE="${VITE_USE_ROSBRIDGE:-1}"
export VITE_WS_PORT="${VITE_WS_PORT:-${WS_PORT}}"

if [[ ! -x node_modules/.bin/vite || "${install_deps:-0}" == 1 ]]; then
  echo "Installation des dépendances npm (npm ci)…"
  if ! npm ci --prefer-offline --cache "${ORTHO_NPM_CACHE:-/tmp/orthoalign-npm-cache}" --no-audit --no-fund; then
    echo "npm ci a échoué. Vérifier le réseau, le registre et les droits du cache npm." >&2
    cleanup || true
    exit 1
  fi
fi

if [[ "$DEV_MODE" == "1" ]]; then
  echo "Démarrage Vite en mode développement (HMR)."
  node node_modules/vite/bin/vite.js --host "$TWIN_HOST" --port "$TWIN_PORT" --strictPort >logs/dgx/vite.log 2>&1 8>&- &
else
  echo "Construction de l'application (Vite + TypeScript)…"
  if ! npm run build >logs/dgx/build.log 2>&1; then
    echo "Build React/Vite en échec. Journal : logs/dgx/build.log" >&2
    tail -n 30 logs/dgx/build.log >&2 || true
    cleanup || true
    exit 1
  fi
  echo "Serveur de production Vite."
  node node_modules/vite/bin/vite.js preview --host "$TWIN_HOST" --port "$TWIN_PORT" --strictPort >logs/dgx/vite.log 2>&1 8>&- &
fi
VITE_PID=$!
echo "$VITE_PID" > logs/run/dgx_vite.pid
trap cleanup EXIT INT TERM

ready=0
for _attempt in $(seq 1 80); do
  if ! kill -0 "$VITE_PID" 2>/dev/null; then break; fi
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS --max-time 1 "http://127.0.0.1:${TWIN_PORT}/" >/dev/null 2>&1; then ready=1; break; fi
  else
    if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${TWIN_PORT}/', timeout=1)" >/dev/null 2>&1; then ready=1; break; fi
  fi
  sleep 0.4
done
if [[ "$ready" != "1" ]]; then
  echo "Le serveur Vite n'a pas répondu sur le port ${TWIN_PORT}." >&2
  tail -n 30 logs/dgx/vite.log >&2 || true
  cleanup || true
  exit 1
fi

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "======================================================================"
echo " OrthoAlign Digital Twin · HTTP ${LINK_MODE}"
echo "======================================================================"
echo "Contrôleur : ${VITE_P09_SERVER}"
echo "ROS 2      : ${VITE_ROSBRIDGE_URL} (puis WebSocket ${VITE_TELEMETRY_WS}, puis SSE)"
echo "Interface  : http://127.0.0.1:${TWIN_PORT}/"
if [[ -n "$LAN_IP" ]]; then
  echo "Depuis un navigateur du PC : http://127.0.0.1:${TWIN_PORT}/"
  echo "Depuis un client Moonlight : partager le bureau Windows où ce navigateur est ouvert"
fi
echo
echo "IMPORTANT : héberger ce serveur ne déporte pas le rendu WebGL."
echo "Sur ce PC, ouvrir le navigateur (session locale ou Sunshine/Moonlight) sur"
echo "http://127.0.0.1:${TWIN_PORT}/. Le serveur WSL ne rend pas la 3D."
echo "Les commandes du banc passent par le contrôleur Jetson ; aucun matériel local."

if [[ "$NO_OPEN" == "0" ]]; then
  if command -v cmd.exe >/dev/null 2>&1; then
    cmd.exe /c start "" "http://127.0.0.1:${TWIN_PORT}/" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://127.0.0.1:${TWIN_PORT}/" >/dev/null 2>&1 || true
  fi
fi
echo "Garder ce terminal ouvert. Ctrl-C arrête le serveur et le tunnel SSH."
echo "======================================================================"

if [[ -t 1 ]] && command -v tail >/dev/null 2>&1; then
  tail --pid="$VITE_PID" -n 0 -f logs/dgx/vite.log &
  TAIL_PID=$!
  wait "$VITE_PID"
  kill "$TAIL_PID" 2>/dev/null || true
else
  wait "$VITE_PID"
fi
