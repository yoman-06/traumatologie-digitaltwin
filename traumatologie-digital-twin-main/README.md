# Traumatologie Digital Twin — ORTHOALIGN AI

Digital Twin 3D original du projet **ORTHOALIGN AI** : salle d'intervention,
maquette hexapode P6, navigation, panneaux de contrôle, workflows, module
d'automatisation et historique de session. L'identité visuelle, les composants
React, la scène Three.js, la salle 3D et les GLB d'origine sont conservés.

Depuis l'intégration `integration/orthoalign-gpu-live`, l'application reçoit la
télémétrie temps réel du contrôleur Jetson et synchronise la maquette avec les
consignes du banc **OA6-P09** (120–180° pour S7, hexapode six axes), via ROS 2/
rosbridge, WebSocket ou SSE. Le Twin est servi sur le **PC de visualisation**
(sans DGX) et son rendu WebGL s'exécute dans un navigateur Windows affiché par
**Sunshine/Moonlight** ; **le serveur WSL d'interface ne déporte pas le rendu
WebGL**.

![Campagne en mode synthétique](docs/screenshots/live-campaign-synthetic.png)

*Capture du test navigateur en mode synthétique explicite : aucun matériel,
aucun mouvement physique. La capture réelle sera réalisée sur la Jetson.*

## Ce qui est conservé

- `src/components/ThreeViewport.tsx` : salle 3D, maquette P6 et GLB
  `ORTHOALIGN_AI_P6_Hexapode_Fixe_XZ_optimized.glb` + `ORTHOALIGN_AI_ROOM.glb`,
  caméras, éclairage, GTAO, navigation, vues et contrôles.
- Les composants de navigation et de panneaux (Maquette, Paramètres, Modèle IA,
  Workflows, Résultats), la charte graphique et les couleurs.
- Les workflows et le module d'automatisation existants.
- Le panneau **Banc P09** historique pour l'ancien serveur P09_REAL ; il est
  remplacé à l'écran par la campagne intégrée dès que le serveur annonce
  `orthoalign_live`.
- Les serveurs et tests de recherche dans `hybrid/` (SEG+POSE, banc P09).

## Session OA6 et workflows

Utiliser le contrôleur OA6 avec `orthoalign_live/workflows.py`. La salle et la
maquette sont chargées une fois. Les vues Simulation et Démo suivent la même
session et les mêmes consignes. Le passage en Démo affiche le direct des caméras
zénithale et latérale sur le mur. Le panneau Banc P09 propose le direct et
les captures d’analyse. La télémétrie décrit les consignes envoyées au banc.

Configurer les cinq destinations sur la Jetson suivant `docs/WORKFLOWS_OA6.md`
du backend. En transport SSH, le lanceur transfère aussi le port de rappel
`ORTHO_CALLBACK_PORT` (8000 par défaut). Depuis WSL, pointer ngrok uniquement
sur ce port. Les statuts WF1 et leurs détails proviennent des réponses reçues.
Le clic sur un statut ouvre les données de la session ou des deux flux.

## Trois fractures préréglées

Ouvrir **Banc P09**. Le contrôleur OA6 de la Jetson choisit F1, F2 ou F3
et affiche les consignes absolues de fracture et d’alignement. Pour ajuster
une solution entre les cycles, modifier `alignment` dans
`config/fracture_presets.json` sur la Jetson. Les mesures image restent
indépendantes. Les commandes sont désactivées si l’API OA6 ne prend pas
en charge cette campagne. Sous WSL, `START_DGX.sh` utilise rsync et un cache
Linux pour préserver les dépendances Windows. Relancer le script après une
modification des sources du Bureau.

## Fonctionnement de la campagne

- `src/hooks/useP09Status.ts` : polling 350 ms du contrôleur (heartbeat HTTP).
- `src/hooks/useLiveTelemetry.ts` : réception `/ortho/twin/state` par ROS 2
  (rosbridge), repli WebSocket direct puis SSE ; messages placés dans une ref
  sans rendu React à 10 Hz ; canal WebSocket `/heartbeat` indépendant du thread
  principal.
- `src/components/P09CampaignPanel.tsx` gère **Démarrer la session**, **Armer**,
  **Simuler une fracture**, puis **Valider**, **Rejeter** ou **Annuler**.
  Rejeter renouvelle les mesures et le plan sans mouvement. Annuler clôt la
  session et verrouille STOP. Confirmation obligatoire, aucun
  sélecteur d'amplitude, aucun choix manuel de scénario. STOP reste toujours
  cliquable, même pendant une requête.
- `src/components/ThreeViewport.tsx` : applique les matrices 4×4 de
  `commanded_transform` aux groupes T01/chariot, T02/plateforme, palonniers et
  bielles ; interpolation des positions, SLERP des rotations, `requestAnimationFrame`,
  rejet des messages périmés, gel de la dernière pose en cas de déconnexion.
  Le moteur d'animation M4 est désactivé pendant le mode synchronisé.
- `src/lib/endpoints.ts` : toutes les URL (`VITE_P09_SERVER`,
  `VITE_ROSBRIDGE_URL`, `VITE_TELEMETRY_WS`, etc.) sont configurables.
- `server.py` : passerelle HTTP facultative en lecture seule vers le
  contrôleur Jetson. **Il n'ouvre plus de caméra ni de port série.**

Le détail des topics, unités et QoS est dans le dépôt backend :
`docs/ARCHITECTURE_ROS2.md`. Les guides d'installation, de lancement, de
démonstration et de dépannage sont dans `orthoalign-ai/docs/`.

## Installation et lancement

Prérequis : Node.js 20+ (22 recommandé), npm, accès réseau ou SSH à la Jetson.

```bash
npm ci
cp .env.example .env.local
# direct :
# ORTHO_TRANSPORT=direct
# ORTHO_JETSON_HOST=192.168.1.42
# ORTHO_JETSON_SSH=utilisateur@192.168.1.42
# ou tunnel de secours :
# ORTHO_TRANSPORT=ssh
# ORTHO_JETSON_SSH=utilisateur@192.168.1.42
./START_DGX.sh
```

Le script historique s'appelle `START_DGX.sh` ; il vérifie la liaison, construit
l'application, lance Vite et ouvre le navigateur Windows via `cmd.exe` (sauf
`--no-open`). Le service `SunshineService` est déjà actif sur ce PC ; se
connecter en Moonlight et ouvrir le navigateur dans la session Windows sur
`http://127.0.0.1:5173/`. Pour le mode développement :
`./START_DGX.sh --dev` ou `npm run dev`.

### Variables d'environnement

Voir `.env.example` : points d'accès Vite, liaison Jetson, port du proxy,
option Playwright. Aucun secret n'est versionné. Ne pas committer `.env.local`.

## Test navigateur synthétique

Le test Playwright exige un contrôleur explicitement synthétique ; il refuse de
s'exécuter sur le matériel réel.

```bash
# sur la Jetson / la machine du contrôleur
cd ~/orthoalign-ai && ./START_JETSON.sh --synthetic
# sur le poste du twin
npx playwright install chromium
npm run test:e2e:synthetic
```

Il ouvre l'interface, arme (12 autotests + COMBO, sans sélecteur d'amplitude),
clique **Générer une fracture**, **Réaligner les os**, vérifie le trajet inverse des consignes et les
résidus non bloquants (`data-live-*`), puis vérifie les trois préréglages sans
réarmer. La capture par défaut est `/tmp/ortho-e2e-synthetic.png`.

Tests unitaires Python et API :

```bash
python3 -m pytest -q tests
```

## Ancien mode P09_REAL (legacy)

Le panneau d'origine (SEG+POSE, calibration visuelle, boutons `SEG+POSE`,
`Tester X+1`, etc.) reste disponible lorsque le serveur répond avec l'ancien
contrat. Il ne faut jamais le lancer en parallèle du contrôleur OA6-P09. Le
serveur historique est dans le dépôt backend
`hybrid_bench/server.py` et exige le même verrou matériel exclusif. Les
webhooks et le gateway de workflows historiques restent optionnels.

La caméra et le banc ne doivent pas être ouverts par ce dépôt : seul
`orthoalign_live` sur la Jetson possède l'ESP32 et les deux caméras.
