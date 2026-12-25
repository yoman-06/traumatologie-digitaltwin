/**
 * Test navigateur du Digital Twin original contre le MODE SYNTHÉTIQUE.
 *
 * Sécurité : refuse de démarrer si /api/health n'annonce pas synthetic=true.
 * Ce test ne doit jamais être lancé sur le banc physique : il clique sur
 * Armer, Simuler une fracture et Valider le retour IK.
 *
 * Prérequis :
 *   - contrôleur : ./START_JETSON.sh --synthetic (ou --no-ros selon le poste)
 *   - interface  : ./START_DGX.sh
 *   - navigateur : npx playwright install chromium
 *   - URLs       : ORTHO_E2E_URL (défaut http://127.0.0.1:5173)
 *                  ORTHO_E2E_API (défaut http://127.0.0.1:5000)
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

try {
  await page.goto(`${appUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('.live-sync-badge[data-online="true"]') !== null,
    null, { timeout: 120000 })
  await page.waitForFunction(() => document.querySelector('.viewport-message') === null,
    null, { timeout: 120000 })
  const source = await page.locator('.live-sync-badge').getAttribute('data-source')
  console.log('liaison télémétrie :', source)
  await page.locator('.primary-nav .nav-link', { hasText: 'Banc P09' }).click()
  await page.waitForSelector('text=Banc P09 · campagne', { timeout: 30000 })
  await page.locator('.p09-checks input[type="checkbox"]').first().check({ force: true })
  await waitPrimary('Armer')
  const before = await page.locator('.p09-panel').innerText()
  check(before.includes('ESP simulé'), 'le panneau ne signale pas ESP simulé')
  check(!before.includes('Mode 2560×1440 MJPG'), 'avertissement caméra physique affiché en synthétique')
  await page.locator('.p09-actions button.action-primary').click()
  await waitPrimary('Simuler une fracture')
  await waitLive('180')
  const armData = await dataset()
  check(armData.liveT01X === '-0.0060', `T01 attendu à -0.0060 m, reçu ${armData.liveT01X}`)
  await page.locator('.p09-actions button.action-primary').click()
  await waitPrimary('Valider le retour IK')
  await page.locator('.p09-actions button.action-primary').click()
  await waitPrimary('Simuler une fracture')
  await waitLive('120')
  check((await dataset()).liveT01X === '0.0100', 'T01 attendu à +0.0100 m après retour')
  const panel = await page.locator('.p09-panel').innerText()
  check(panel.includes('Retour validé'), 'le retour IK n’est pas marqué validé')
  check((await page.locator('.p09-live-section', { hasText: 'Trajet de retour' }).count()) === 1,
    'section trajet absente')
  check(!panel.includes('Scénario suivant'), 'bouton Scénario suivant interdit')
  check(!panel.includes('Démo'), 'libellé Démo dans la campagne')
  check((await page.locator('.p09-view-image').count()) === 2, 'deux vues caméra attendues')
  // Deuxième cycle sans réarmer, exigence explicite du cahier des charges.
  await page.locator('.p09-actions button.action-primary').click()
  await waitPrimary('Valider le retour IK')
  await page.locator('.p09-actions button.action-primary').click()
  await waitPrimary('Simuler une fracture')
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
