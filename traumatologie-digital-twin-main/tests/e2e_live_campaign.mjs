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
page.setDefaultTimeout(90000)
const consoleErrors = []
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text() + ' ' + message.location().url.split('?')[0]) })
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
  await page.addInitScript(() => performance.setResourceTimingBufferSize(5000))
  await page.goto(`${appUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('.live-sync-badge[data-online="true"]') !== null,
    null, { timeout: 120000 })
  await page.waitForFunction(() => document.querySelector('.viewport-message') === null,
    null, { timeout: 120000 })
  const source = await page.locator('.live-sync-badge').getAttribute('data-source')
  console.log('liaison télémétrie :', source)
  await page.route('**/api/action/*', async route => {
    if (new URL(route.request().url()).origin !== new URL(apiUrl).origin) return route.abort()
    await route.continue()
  })
  const click = async (selector, text) => page.locator(selector, { hasText: text }).first().click({ force: true })
  const api = async () => (await fetch(apiUrl + '/api/status')).json()
  const canvas = await page.locator('.viewport-host canvas').elementHandle()
  const modelCount = () => page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.endsWith('.glb')).length)
  const loads = await modelCount()
  const ids = new Set()
  for (let i = 0; i < 5 && ids.size < 3; i++) {
    await click('.bench-quick button', 'Démarrer la session')
    await page.waitForSelector('.p09-checks input')
    await page.locator('.p09-checks input').check({ force: true })
    check((await page.locator('.p09-view-image').count()) === 2, 'deux vues attendues')
    if (!i) {
      await waitPrimary('Armer')
      check((await page.locator('.p09-panel').innerText()).includes('ESP simulé'), 'mode incorrect')
      await clickPrimary()
      check(await page.locator('.bench-stop').isEnabled(), 'STOP indisponible')
      await waitLive('180')
      await click('.mode-switch button', 'Démo')
      await page.waitForSelector('.mode-switch button.is-active:has-text("Démo")')
      if (process.env.ORTHO_TEST_CALLBACKS) {
        await page.waitForSelector('.workflow-footer-item:has-text("INITIALIZED")')
        await page.waitForSelector('.workflow-footer-item:has-text("STARTED")')
      }
    }
    await waitPrimary('Simuler une fracture')
    await clickPrimary()
    await waitPrimary('Valider')
    const preset = page.locator('[data-preset-id]')
    ids.add(await preset.getAttribute('data-preset-id'))
    check((await preset.innerText()).includes('Déplacement calculé'), 'déplacement absent')
    if (!i) {
      const before = await api()
      if (process.env.ORTHO_E2E_DEMO) {
        await page.locator('.drawer-close').click({ force: true })
        await page.screenshot({ path: process.env.ORTHO_E2E_DEMO, timeout: 60000 })
        await click('.bench-quick button', 'Commandes du banc')
        await page.locator('.p09-checks input').check({ force: true })
      }
      await click('.p09-actions button', 'Rejeter')
      await page.waitForFunction(async ({ url, id }) => {
        const state = await (await fetch(url + '/api/status')).json()
        return state.phase === 'OUT' && state.workflows.plan.plan_id !== id
      }, { url: apiUrl, id: before.workflows.plan.plan_id }, { timeout: 60000 })
      await page.waitForFunction(id => document.querySelector('[data-plan-id]')?.dataset.planId === id,
        (await api()).workflows.plan.plan_id)
      check(JSON.stringify((await api()).q) === JSON.stringify(before.q), 'mouvement lors du rejet')
      await click('.mode-switch button', 'Simulation')
      check(await canvas.evaluate(el => el.isConnected), 'la scène a été démontée')
      check(loads === 2 && (await modelCount()) === loads, 'rechargement GLB')
    }
    await waitPrimary('Valider')
    await clickPrimary()
    await waitPrimary('Démarrer la session')
    await waitLive('120')
    check((await dataset()).liveT01X === '0.0100', 'T01 après retour')
    check(await page.locator('section[aria-label="Résidus de retour"]').isVisible(), 'bilan absent')
    if (process.env.ORTHO_TEST_CALLBACKS) {
      await page.waitForSelector('.workflow-footer-item:has-text("COMPLETED")')
      await page.waitForSelector('.workflow-footer-validation:has-text("OK")')
    }
  }
  check(['1','2','3'].every(id => ids.has(id)), 'trois fractures distinctes attendues')
  await click('.bench-quick button', 'Démarrer la session')
  await page.locator('.p09-checks input').check({ force: true })
  await waitPrimary('Simuler une fracture')
  await clickPrimary()
  await waitPrimary('Valider')
  await click('.p09-actions button', 'Annuler')
  await page.waitForSelector('.p09-phase:has-text("STOP")')
  check(!(await api()).workflows.active, 'session encore active')
  console.log('F1, F2, F3 terminées · source', source, '· console', consoleErrors.length, 'erreurs')
  if (consoleErrors.length) console.log([...new Set(consoleErrors)].slice(0, 5))
  check(!consoleErrors.some(line => line.startsWith('pageerror:')), 'erreur JavaScript')
  if (process.env.ORTHO_E2E_SCREENSHOT) await page.screenshot({ path: process.env.ORTHO_E2E_SCREENSHOT || '/tmp/ortho-e2e-synthetic.png', timeout: 30000 })
  console.log('E2E SYNTHÉTIQUE OK')
} finally {
  await fetch(`${apiUrl}/api/action/stop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  }).catch(() => {})
  await browser.close()
}
