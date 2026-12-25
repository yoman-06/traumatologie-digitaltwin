/**
 * Test navigateur du Digital Twin original contre le MODE SYNTHÉTIQUE.
 *
 * Sécurité : refuse de démarrer si /api/health n'annonce pas synthetic=true.
 * Ce test ne doit jamais être lancé sur le banc physique : il clique sur
 * Armer, Fracture, Valider, STOP (sans sélecteur d’amplitude).
 *
 * Prérequis :
 *   - contrôleur : ./START_JETSON.sh --synthetic (sans matériel)
 *   - interface  : ./START_DGX.sh, PC local sans DGX
 *   - navigateur : npx playwright install chromium
 *   - URLs       : ORTHO_E2E_URL (défaut http://127.0.0.1:5173)
 *                  ORTHO_E2E_API (défaut http://127.0.0.1:5000)
 *   - quatre actions principales : Armer, Fracture, Valider, STOP
 */
import { chromium } from 'playwright'

const appUrl = (process.env.ORTHO_E2E_URL || 'http://127.0.0.1:5173').replace(/\/+$/, '')
const apiUrl = (process.env.ORTHO_E2E_API || 'http://127.0.0.1:5000').replace(/\/+$/, '')

const healthResponse = await fetch(`${apiUrl}/api/health`)
if (!healthResponse.ok) throw new Error(`contrôleur injoignable (${healthResponse.status})`)
const health = await healthResponse.json()
if (health.synthetic !== true) {
  console.error('REFUS : ce test clique sur des commandes physiques et exige synthetic=true.')
  process.exit(2)
}

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const consoleErrors = []
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`))

const waitPrimary = (label, timeout = 120000) => page.waitForFunction((text) => {
  const button = document.querySelector('.p09-actions button.action-primary')
  return button && button.textContent && button.textContent.includes(text) && !button.disabled
}, label, { timeout })
const dataset = () => page.locator('.viewport-host').evaluate((el) => ({ ...el.dataset }))
const waitLive = (rail) => page.waitForFunction((expected) => {
  const host = document.querySelector('.viewport-host')
  return host?.getAttribute('data-live-rail') === expected && host?.getAttribute('data-live-t01-x') !== ''
}, rail, { timeout: 120000 })
const check = (condition, message) => { if (!condition) throw new Error(message) }
// Le rendu WebGL logiciel (SwiftShader) peut rendre le bouton « instable »
// pour Playwright ; le clic DOM réel reste celui du bouton.
const clickPrimary = () => page.locator('.p09-actions button.action-primary').click({ force: true })

try {
  await page.goto(`${appUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('.live-sync-badge[data-online="true"]') !== null,
    null, { timeout: 120000 })
  await page.waitForFunction(() => document.querySelector('.viewport-message') === null,
    null, { timeout: 120000 })
  const source = await page.locator('.live-sync-badge').getAttribute('data-source')
  console.log('liaison télémétrie :', source)
  await page.locator('.primary-nav .nav-link', { hasText: 'Banc P09' }).click({ force: true })
  await page.waitForSelector('text=Banc P09 · campagne', { timeout: 30000 })
  await page.locator('.p09-checks input[type="checkbox"]').first().check({ force: true })
  await waitPrimary('Armer')
  const before = await page.locator('.p09-panel').innerText()
  check(before.includes('ESP simulé'), 'le panneau ne signale pas ESP simulé')
  check(!before.includes('Mode 2560×1440 MJPG'), 'avertissement caméra physique affiché en synthétique')
  check(!before.includes('Amplitude des poses'), 'sélecteur d’amplitude encore présent')
  check(!before.includes('30 %') && !before.includes('65 %') && !before.includes('100 %'),
    'choix d’amplitude encore visible')
  check((await page.locator('.p09-panel select').count()) === 0, 'liste déroulante résiduelle')
  await clickPrimary()
  check(await page.locator('.p09-actions button', { hasText: 'STOP' }).isEnabled(),
    'STOP doit rester actif pendant l’armement')
  await waitPrimary('Fracture')
  check((await page.locator('.p09-actions button').count()) === 2,
    'actions normales : Fracture + STOP uniquement')
  await waitLive('180')
  const armData = await dataset()
  check(armData.liveT01X === '-0.0060', `T01 attendu à -0.0060 m, reçu ${armData.liveT01X}`)
  await clickPrimary()
  await waitPrimary('Valider')
  check((await page.locator('.p09-actions button').count()) === 2,
    'actions normales : Valider + STOP uniquement')
  await clickPrimary()
  await waitPrimary('Fracture')
  check((await page.locator('.p09-actions button').count()) === 2,
    'actions normales : Fracture + STOP uniquement')
  await waitLive('120')
  check((await dataset()).liveT01X === '0.0100', 'T01 attendu à +0.0100 m après retour')
  const panel = await page.locator('.p09-panel').innerText()
  check(panel.includes('Retour validé'), 'le retour IK n’est pas marqué validé')
  check(panel.includes('Trajet inverse des consignes'), 'statut de retour explicite absent')
  check((await page.locator('.p09-live-section', { hasText: 'Trajet de retour' }).count()) === 1,
    'section trajet absente')
  check((await page.locator('.p09-live-section', { hasText: 'Résidus de retour' }).count()) === 1,
    'section résidus absente')
  check(panel.includes('non bloquants'), 'les résidus doivent être annoncés non bloquants')
  check(!panel.includes('Scénario suivant'), 'bouton Scénario suivant interdit')
  check(!panel.includes('Démo'), 'libellé Démo dans la campagne')
  check((await page.locator('.p09-view-image').count()) === 2, 'deux vues caméra attendues')
  // Deuxième cycle sans réarmer, exigence explicite du cahier des charges.
  await clickPrimary()
  await waitPrimary('Valider')
  check((await page.locator('.p09-actions button').count()) === 2,
    'actions normales : Valider + STOP uniquement')
  await clickPrimary()
  await waitPrimary('Fracture')
  check((await page.locator('.p09-actions button').count()) === 2,
    'actions normales : Fracture + STOP uniquement')
  await waitLive('120')
  console.log('deux cycles terminés · source', source, '· console', consoleErrors.length, 'erreurs (gateway non lancé ignoré)')
  await page.screenshot({ path: process.env.ORTHO_E2E_SCREENSHOT || '/tmp/ortho-e2e-synthetic.png', timeout: 30000 })
  console.log('E2E SYNTHÉTIQUE OK')
} finally {
  await fetch(`${apiUrl}/api/action/stop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  }).catch(() => {})
  await browser.close()
}
