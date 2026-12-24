import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { defaults, type Preferences, type Sample } from '../plugins/host-monitor/src/protocol.ts'

test('packaged monitor in narrow and wide Chrome frames', async (t) => {
  const executablePath = process.env.ORCA_TEST_BROWSER
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    headless: true
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 350, height: 680 } })
  page.setDefaultTimeout(4000)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  let prefs = defaults()
  const sample: Sample = {
    cpu: 28,
    ram: { used: 23e9, total: 32e9 },
    disks: [{ name: '/', used: 925e9, total: 1e12 }],
    processes: [
      { pid: 328, cpu: 15, rss: 1e8, name: 'node' },
      { pid: 576, cpu: 7, rss: 2e8, name: 'Orca' }
    ],
    at: 0
  }
  const hosts = [
    { id: 'local', name: 'This Mac' },
    { id: 'r', name: 'Development Server' },
    { id: 's', name: 'Test server' }
  ]
  let step = 0
  const start = Date.now() - 295000
  await page.exposeFunction('request', (name: string, input: Preferences & { id: string }) => {
    if (name === 'monitor.list') return { prefs, hosts, active: 'r' }
    if (name === 'monitor.save') {
      prefs = input
      return true
    }
    if (name === 'monitor.read')
      return input.id === 's'
        ? null
        : {
            ...sample,
            at: start + step * 5000,
            cpu: Math.round(28 + 9 * Math.sin(step * 0.5) + 8 * Math.sin(step * 1.7)),
            ram: { used: 23e9 + 1e9 * Math.sin(step * 0.2), total: 32e9 },
            ...(input.id === 'r'
              ? {
                  cpu: Math.round(85 + 9 * Math.sin(step * 0.4) - 6 * Math.sin(step * 1.2)),
                  disks: [
                    { name: '/', used: 0.21e12, total: 1e12 },
                    { name: '/data', used: 160e9, total: 1e12 }
                  ]
                }
              : {})
          }
    throw Error(name)
  })
  await page.addInitScript('window.orca={plugin:{request:(...args)=>window.request(...args)}}')
  await page.goto(new URL('../dist/host-monitor/src/panel.html', import.meta.url).href)
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await page.getByText(/Offline/).waitFor()
  assert.equal(await page.locator('.meter').count(), 7)
  assert.equal(await page.locator('.meter.critical').count(), 1)
  assert.equal(await page.locator('.meter.warning').count(), 1)
  assert.equal(
    await page.locator('article.active .clip').first().textContent(),
    'Development Server'
  )
  await page.locator('.tasks-toggle').first().click()
  assert.match(await page.locator('.task').first().innerText(), /node/)
  await page.locator('.tabs').getByText('RAM').click()
  assert.match(await page.locator('.task').first().innerText(), /Orca/)
  for (let i = 1; i <= (process.env.MONITOR_PREVIEW ? 59 : 2); i++) {
    step = i
    await page.locator('#refresh').evaluate((b) => (b as HTMLButtonElement).click())
    await page.locator('#refresh:enabled').waitFor()
  }
  assert.equal(await page.locator('.graph path[d*="L"]').count(), 7)
  if (process.env.MONITOR_PREVIEW)
    await page.screenshot({ path: process.env.MONITOR_PREVIEW + '/wide.png' })
  await page.setViewportSize({ width: 220, height: 740 })
  await page.addStyleTag({
    content:
      'html.dark {--orca-background:#17181b;--orca-foreground:#ececee;--orca-card:#202126;--orca-muted:#313239;--orca-border:#35363a;--orca-muted-foreground:#afb2bd}'
  })
  await page.locator('html').evaluate((e) => e.classList.add('dark'))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 220)
  if (process.env.MONITOR_PREVIEW)
    await page.screenshot({ path: process.env.MONITOR_PREVIEW + '/narrow.png', fullPage: true })
  await page.getByText('This Mac').click()
  await page.locator('.summary').waitFor()
  await page.getByLabel('Settings').click()
  await page.getByLabel('CPU warning').fill('98')
  await page.getByText('Save').click()
  await page.getByRole('alert').waitFor()
  await page.getByLabel('CPU warning').fill('65')
  await page.getByLabel('Test server', { exact: true }).uncheck()
  await page.getByLabel('Move Development Server up').click()
  await page.getByText('Save').click()
  await page.locator('form').waitFor({ state: 'hidden' })
  assert.deepEqual(prefs.hidden, ['s'])
  assert.deepEqual(prefs.order, ['r', 'local', 's'])
  assert.deepEqual(prefs.collapsed, ['local'])
  assert.equal(await page.locator('article').count(), 2)
  assert.equal(await page.locator('article .clip').first().innerText(), 'Development Server')
  assert.deepEqual(errors, [])
})
