# Traumatologie Digital Twin

Digital twin 3D du projet **ORTHOALIGN AI** : salle d'intervention, maquette hexapode, vision hybride SEG + POSE, calcul d'alignement et commande du banc P09 (six servos).

## Aperçu

- Vue d'ensemble : la salle opératoire 3D est affichée dans les deux modes.
- **Simulation** : la caméra démarre aussi ; les modèles SEG+POSE mesurent la fracture réelle, la maquette se cale sur la pose réelle puis le réalignement vers HOME démarre automatiquement en 3D. Plus de fracture aléatoire.
- **Démo** : `Focus écran` ouvre la caméra et l'écran mural affiche segmentation + pose. La caméra est disponible dans les deux modes.
- **Banc P09** : panneau dédié avec les deux caméras TOP/SIDE, l'état des servos, le calcul d'alignement et les commandes réelles.
- Le pied de page expose les statuts `SESSION STATUS`, `ACQUISITION STATUS` et `PLAN DE RÉALIGNEMENT` reçus des workflows.

![Vue d'ensemble de la salle](docs/screenshots/simulation-overview-room.png)

![Focus maquette](docs/screenshots/simulation-focus-maquette.png)

## Stack

- React 19, Vite 7, TypeScript, Three.js, roslib
- Serveur Python/Flask : `server.py`
- Vision : `hybrid/vision.py` — modèle **SEG** (3 classes) + modèle **POSE** (T01/T02, 7 repères par fragment)
- Alignement : `hybrid/control.py` + `hybrid/station.py` (identification des axes, asservissement visuel, gardes d'enveloppe)
- Géométrie du twin : `hybrid/cad.py` + `hybrid/cad/` (pose plateforme, écart os/plateforme, plan 3D réel)
- Servos : ESP32 **P09_REAL** (`firmware/P09_REAL/`), liaison série `hybrid/station.py`
- Modèles ONNX : `models/seg/best.onnx`, `models/pose/best.onnx`
- Modèles 3D : `public/models/`
- Image de l'écran mural : `public/images/maquette-screen.png`

L'ancien modèle de segmentation YOLO (`best.pt`) et le serveur `ultralytics`/`torch` sont supprimés.
Le seul moteur d'inférence est `onnxruntime` (CPU).

## Prérequis

- Node.js 20+ (22 recommandé)
- Python 3.11 pour le serveur caméra/banc
- ROS 2 Jazzy + le workspace backend [orthoalign-ai](https://github.com/yoman-06/orthoalign-ai) pour le gateway, les workflows et la simulation M3/M3T/M4
- Un banc P09 réel : deux caméras MJPG et un ESP32 flashé avec `firmware/P09_REAL`

Le twin se connecte par défaut à :
- Rosbridge : `ws://localhost:9090`
- Gateway HTTP : `http://localhost:8000`
- Serveur caméra/banc : `http://localhost:5000`

## Lancer le twin

```bash
npm install
npm run dev
```

Pour le mode production, construire puis servir `dist/` :

```bash
npm run build
python3 -m http.server 8080 --directory dist
```

Le twin est alors disponible sur http://localhost:8080/.

## Lancer la vision + le banc P09

```bash
pip install -r requirements.txt
python server.py
```

Le serveur remplace l'ancien flux YOLO. Il expose :

| Route | Rôle |
|---|---|
| `GET /frame` | flux mural TOP avec annotation SEG + POSE |
| `GET /stop` | arrête la capture caméra (sans envoyer `stop` au banc) |
| `GET /p09/status` | phase, note, pose plateforme, position os, écart os/plateforme, flags, devices, heartbeat |
| `GET /p09/alignment-plan` | plan 3D réel : pose mesurée → HOME, utilisé automatiquement en mode Simulation |
| `GET /p09/live/<0\|1>` | image brute TOP/SIDE |
| `GET /p09/ai/<0\|1>` | image annotée SEG + POSE |
| `POST /p09/action/<cmd>` | `vision`, `arm`, `probe`, `home`, `auto`, `reference`, `cal`, `estimate`, `align`, `approach`, `stop` |

Les réglages de caméras et de port série sont dans `config/banc.env` :

```bash
TOP=/dev/v4l/by-path/...-video-index0   # ou 0 sous Windows
SIDE=/dev/v4l/by-path/...-video-index0  # ou 1 sous Windows
ESP=/dev/esp32_hexapod                  # ou COM5 sous Windows
P09_HOST=127.0.0.1
P09_PORT=5000
```

Valeurs vides = recherche automatique. Sous Windows, les caméras USB
(`USB`/`UVC`) sont priorisées et la caméra intégrée est écartée (pygrabber) ;
forcer `TOP`/`SIDE` si nécessaire.

Le panneau **Banc P09** du twin :

1. affiche TOP et SIDE en direct ou en analyse ;
2. lance `SEG + POSE` puis `Armer à HOME`, `Tester X +1 mm`, `Retour HOME` ;
3. enregistre la référence HOME et identifie les axes (`Identifier les axes`) ;
4. calcule (`Analyser`, sans mouvement) puis envoie les corrections (`ALIGN · mouvement réel`) ;
5. affiche la consigne plateforme, la position de l'os mesurée par SEG+POSE et l'état des six servos.

La cinématique et les gardes d'enveloppe sont dans le firmware P09_REAL ; le
calcul d'alignement ne contourne pas la validation opérateur (cases « banc
vérifié » et « X+ vérifié », heartbeat du dashboard). `STOP` fige les sorties
côté ESP32 ; il ne supprime pas le couple. En cas de doute, utiliser l'arrêt
matériel.

## Simulation : la fracture réelle, pas une fracture aléatoire

En mode **Simulation**, le twin interroge en continu `GET /p09/status` (la
caméra démarre donc aussi dans ce mode) et lit :

- la pose plateforme `q` du ESP32 ;
- l'écart os/plateforme estimé par SEG+POSE :

      os = plateforme + écart,  cible os = HOME,  cible plateforme = -écart

L'écart os/plateforme est calculé à partir des 28 repères (2 fragments × 7 points
× 2 vues) et de la matrice d'axes identifiée sur le banc. Il faut donc avoir
enregistré la référence HOME et lancé `Identifier les axes` dans le panneau
Banc P09. Sans cette calibration, le twin affiche la pose plateforme (fracture
solidaire de la plateforme) et le signale.

Le serveur construit alors `GET /p09/alignment-plan` à partir de la géométrie CAO
(`hybrid/cad/`) : transformations initiales de la plateforme et des os, puis
trajectoire vers HOME. Le twin applique ces transformations initiales à la
maquette et **démarre automatiquement** l'animation de réalignement 3D. La
commande des servos réels reste `ALIGN · mouvement réel` (et `Analyser` pour un
calcul sans mouvement), avec les gardes du banc.

Le bouton « Simuler fracture » et le tirage aléatoire ont été retirés du panneau
P09, du gateway, du mode Simulation et du générateur `sim_plan.py`.


## Modèles et firmware

- `models/seg/best.onnx` : segmentation fracture transversale / oblique_30 / chevron.
- `models/pose/best.onnx` : rôles T01/T02 et 7 repères par fragment.
- `firmware/P09_REAL/P09_REAL.ino` + `Banc.h`, `Geometrie.h`, `Path.h`.
- Consignes de sécurité : `docs/P09_REAL_LIRE_AVANT_ESSAI.md`.

Le modèle POSE est entraîné et évalué sur du synthétique ; les aperçus réels
restent qualitatifs. Les repères ne prouvent pas une visibilité physique et la
pose 3D n'est pas validée par la commande des servos.

## Backend et workflows

Ce dépôt contient l'interface du digital twin et le serveur de vision/banc. Le
gateway ROS 2, les calculs M3/M3T/M4, les services d'acquisition et les webhooks
F-Automation sont dans le dépôt backend [orthoalign-ai](https://github.com/yoman-06/orthoalign-ai).
Sans ce backend, la salle et la maquette s'affichent et le banc P09 reste
utilisable, mais les sessions et statuts workflow ne sont pas alimentés.

## Validation

```bash
npm run build
python3 -m pytest -q tests
```

Le serveur caméra nécessite deux caméras accessibles (ou une seule pour le flux
mural) et un ESP32 flashé pour les mouvements. Les tests hors ligne valident le
décodage SEG/POSE, l'appariement T01/T02 et la convergence de l'asservissement
sans matériel.
