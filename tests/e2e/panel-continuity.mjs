// E2E (playwright-core + system Chrome): switching away from the gomoku
// left-sidebar panel must not interrupt the game. Boots an AI-vs-AI game,
// switches to another panel, waits, switches back, and asserts more stones
// were played while the page was unmounted. Requires a running `dsh web`
// instance (edit BASE). Usage: node tests/e2e/panel-continuity.mjs
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
// Resolve playwright-core from the harness monorepo's pnpm store.
const { chromium } = require('/Users/yejiming/.dsh/source/current/node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core')

const BASE = process.env.GOMOKU_E2E_BASE ?? 'http://127.0.0.1:3088'
const OTHER_PANEL = process.env.GOMOKU_E2E_OTHER_PANEL ?? '插件'
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--no-sandbox'],
})
const page = await browser.newPage()
const consoleErrors = []
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
page.on('pageerror', (err) => consoleErrors.push(String(err)))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const step = (label) => console.log(`\n== ${label}`)
const stoneCount = () => page.evaluate(() =>
  document.querySelectorAll('[role="grid"] button span[class*="stone"]').length)

step('load page')
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(4000)

step('open the gomoku panel from the left sidebar and start AI vs AI')
const started = await page.evaluate(() => {
  const panel = document.querySelector('button[aria-label="五子棋"]')
  if (!panel) return false
  panel.click()
  return true
})
if (!started) throw new Error('gomoku sidebar panel not found')
await page.waitForTimeout(1500)
const modeClicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('双 AI 对弈'))
  btn?.click()
  return btn !== undefined
})
if (!modeClicked) throw new Error('mode button not found')
await page.waitForTimeout(8000)
const before = await stoneCount()
console.log('stones before leaving:', before)

step('switch to another left-sidebar panel and wait 10s (game continues in background)')
const switched = await page.evaluate((label) => {
  const panel = document.querySelector(`button[aria-label="${label}"]`)
  if (!panel) return false
  panel.click()
  return true
}, OTHER_PANEL)
if (!switched) throw new Error(`other sidebar panel "${OTHER_PANEL}" not found`)
await sleep(10_000)

step('switch back to the gomoku panel')
await page.evaluate(() => {
  document.querySelector('button[aria-label="五子棋"]')?.click()
})
await page.waitForTimeout(1500)
const after = await stoneCount()
console.log('stones after returning:', after)

const progressed = after > before
console.log(progressed ? 'PASS  game continued while the panel was away' : 'FAIL  game did not progress while away')
console.log('console errors:', consoleErrors.slice(0, 5))
await browser.close()
process.exit(progressed ? 0 : 1)
