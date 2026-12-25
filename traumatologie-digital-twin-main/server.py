"""Passerelle HTTP en lecture seule vers le contrôleur OrthoAlign de la Jetson.

Le Digital Twin ne possède plus l'ESP32 ni les caméras : le seul propriétaire
matériel est le processus ``orthoalign_live`` sur la Jetson. Ce serveur ne
charge plus OpenCV, NumPy, pyserial ni les anciens modules ``hybrid`` ; il relaie
les routes historiques vers ce contrôleur distant.

Utilisation (PC de visualisation, sans DGX) :

    ORTHO_JETSON_API=http://192.168.1.42:5000 python server.py

Le port local par défaut est 5000 et peut être changé avec
``ORTHO_TWIN_PROXY_PORT``. Ne pas lancer ce serveur sur la Jetson quand le
contrôleur y écoute déjà sur le même port : utiliser directement l'API distante
ou un tunnel SSH. Ne jamais ouvrir le port série sur le poste de visualisation.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict, Iterable, Optional

from flask import Flask, Response, jsonify, request, stream_with_context
from flask_cors import CORS

ROOT = os.path.dirname(os.path.abspath(__file__))
DEFAULT_TIMEOUT = float(os.environ.get("ORTHO_PROXY_TIMEOUT", "6.0"))

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

# /frame et /stop restent appelables pour l'ancienne interface. Le contrôleur
# distant ne fait rien du GET /stop (seul POST /api/action/stop arrête).
PROXY_GET = {
    "/frame", "/stop", "/p09/status", "/api/status", "/api/health", "/api/version",
    "/api/diagnostic", "/api/telemetry", "/telemetry", "/p09/calibration",
    "/p09/alignment-plan",
}
PROXY_IMAGE_PREFIXES = ("/p09/live/", "/p09/ai/", "/api/cameras/")


def _base() -> str:
    value = os.environ.get("ORTHO_JETSON_API", "").strip().rstrip("/")
    if not value:
        raise RuntimeError("ORTHO_JETSON_API non configuré (exemple : http://192.168.1.42:5000)")
    return value


def _opener() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _forward(path: str, *, method: str = "GET", body: Optional[bytes] = None,
             timeout: float = DEFAULT_TIMEOUT) -> Response:
    query = request.query_string.decode("utf-8", errors="replace")
    url = _base() + path + (("?" + query) if query else "")
    headers: Dict[str, str] = {}
    content_type = request.headers.get("Content-Type")
    if content_type:
        headers["Content-Type"] = content_type
    if body is None:
        data = None
    else:
        data = body
    request_object = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with _opener().open(request_object, timeout=timeout) as response:
            content = response.read()
            response_type = response.headers.get("Content-Type", "application/octet-stream")
            status = response.status
    except urllib.error.HTTPError as error:
        return Response(error.read(), status=error.code,
                        mimetype=error.headers.get("Content-Type", "application/json"))
    except (OSError, urllib.error.URLError) as error:
        return jsonify(ok=False, error=f"contrôleur Jetson injoignable : {error}"), 503
    response_out = Response(content, status=status, mimetype=response_type)
    response_out.headers["Cache-Control"] = "no-store"
    return response_out


@app.get("/")
def root() -> Response:
    return jsonify({
        "service": "Digital Twin · passerelle de visualisation",
        "role": "relais HTTP en lecture seule vers le contrôleur Jetson",
        "hardware_owner": "orthoalign_live sur la Jetson",
        "upstream_configured": bool(os.environ.get("ORTHO_JETSON_API")),
        "routes": sorted(PROXY_GET),
        "action": "POST /api/action/<arm|simulate|return|resume|measure|swap|stop>",
        "note": "Aucune caméra ni aucun port série n'est ouvert par ce serveur.",
    })


@app.route("/p09/status")
def status() -> Response:
    return _forward("/api/status")


@app.route("/api/action/<path:action>", methods=["POST", "OPTIONS"])
@app.route("/p09/action/<path:action>", methods=["POST", "OPTIONS"])
def action(action: str) -> Response:
    if request.method == "OPTIONS":
        return ("", 204)
    if not os.environ.get("ORTHO_JETSON_API"):
        return jsonify(ok=False, error="ORTHO_JETSON_API non configuré"), 503
    return _forward(f"/api/action/{action}", method="POST", body=request.get_data(),
                    timeout=10.0)


@app.route("/telemetry/stream")
def telemetry_stream() -> Response:
    """Relais SSE : le navigateur peut utiliser la même cascade que sur la Jetson."""
    if not os.environ.get("ORTHO_JETSON_API"):
        return jsonify(ok=False, error="ORTHO_JETSON_API non configuré"), 503
    url = _base() + "/telemetry/stream"

    def generate() -> Iterable[bytes]:
        try:
            with _opener().open(url, timeout=30.0) as upstream:
                while True:
                    line = upstream.readline()
                    if not line:
                        break
                    yield line
        except (OSError, urllib.error.URLError) as error:
            payload = json.dumps({"type": "error", "message": str(error)})
            yield ("event: error\ndata: " + payload + "\n\n").encode()

    response = Response(stream_with_context(generate()), mimetype="text/event-stream")
    response.headers["Cache-Control"] = "no-cache"
    response.headers["X-Accel-Buffering"] = "no"
    return response


@app.route("/stop")
def stop() -> Response:
    # Compatibilité : ce GET n'arrête pas le banc, comme sur le contrôleur.
    return jsonify(ok=True, ignored=True, message="utiliser POST /api/action/stop")


@app.before_request
def _guard() -> Optional[Response]:
    if request.path in ("/", "/telemetry/stream", "/stop") or request.method == "OPTIONS":
        return None
    if not os.environ.get("ORTHO_JETSON_API"):
        return jsonify(ok=False, error=(
            "ORTHO_JETSON_API non configuré. Exemple : "
            "ORTHO_JETSON_API=http://192.168.1.42:5000 python server.py")), 503
    return None


@app.errorhandler(404)
def not_found(_error: Any) -> Response:
    return jsonify(ok=False, error="route inconnue"), 404


# Les routes GET explicites ci-dessus ont la priorité. Le relais générique
# couvre les images et les autres GET sans dupliquer la logique d'accès.
@app.route("/p09/calibration")
def calibration() -> Response:
    return _forward("/p09/calibration")


@app.route("/api/diagnostic")
def diagnostic() -> Response:
    return _forward("/api/diagnostic")


@app.route("/telemetry")
def telemetry() -> Response:
    return _forward("/telemetry")


@app.route("/<path:path>", methods=["GET"])
def generic_get(path: str) -> Response:
    full = "/" + path
    if full in PROXY_GET or any(full.startswith(prefix) for prefix in PROXY_IMAGE_PREFIXES):
        return _forward(full, timeout=10.0 if full.startswith(PROXY_IMAGE_PREFIXES) else DEFAULT_TIMEOUT)
    return jsonify(ok=False, error="route inconnue"), 404


@app.route("/p09/live/<int:index>")
def live(index: int) -> Response:
    return _forward(f"/p09/live/{index}", timeout=10.0)


@app.route("/p09/ai/<int:index>")
def annotated(index: int) -> Response:
    return _forward(f"/p09/ai/{index}", timeout=10.0)


@app.route("/frame")
def frame() -> Response:
    return _forward("/frame", timeout=10.0)


@app.route("/p09/alignment-plan")
def alignment_plan() -> Response:
    return _forward("/p09/alignment-plan")


@app.route("/api/status")
def api_status() -> Response:
    return _forward("/api/status")


@app.route("/api/telemetry")
def api_telemetry() -> Response:
    return _forward("/api/telemetry")


@app.route("/api/health")
def api_health() -> Response:
    return _forward("/api/health")


@app.route("/api/version")
def api_version() -> Response:
    return _forward("/api/version")


def main() -> int:
    if not os.environ.get("ORTHO_JETSON_API"):
        print("ORTHO_JETSON_API non configuré, exemple : "
              "ORTHO_JETSON_API=http://192.168.1.42:5000 python server.py", flush=True)
        return 2
    host = os.environ.get("ORTHO_TWIN_PROXY_HOST", "127.0.0.1")
    port = int(os.environ.get("ORTHO_TWIN_PROXY_PORT", "5000"))
    print(f"Passerelle Digital Twin · upstream {os.environ['ORTHO_JETSON_API']} · "
          f"local http://{host}:{port}", flush=True)
    print("Aucun matériel local: seul le contrôleur Jetson possède ESP32 et caméras.", flush=True)
    app.run(host=host, port=port, threaded=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
