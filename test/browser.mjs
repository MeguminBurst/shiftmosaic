import { launch } from '../scripts/chrome.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
mkdirSync('artifacts', { recursive: true })
mkdirSync('docs', { recursive: true })
const browser = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1030 }, offline: true })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(new URL('../dist/ShiftMosaic.html', import.meta.url).href)
  const text = (id) => page.innerText('#' + id)
  const demo = (value) => page.selectOption('#example', value)
  async function download(id) {
    const wait = page.waitForEvent('download')
    await page.click('#' + id)
    return readFileSync(await (await wait).path(), 'utf8')
  }
  await page.waitForSelector('.track')
  await page.screenshot({ path: 'artifacts/desktop.png' })
  if (process.env.UPDATE_PREVIEW)
    await page.screenshot({ path: 'docs/preview.jpg', type: 'jpeg', quality: 90 })
  assert.equal(await text('instant'), '12:00 – 13:00')
  assert.equal(await page.locator('.track i').count(), 384)
  await page.click('#next')
  assert.match(await text('instant'), /12:15/)
  await page.press('#scrub', 'ArrowLeft')
  assert.match(await text('instant'), /12:00/)
  await page.locator('#choices button').nth(2).click()
  assert.match(await text('instant'), /12:30/)
  await page
    .locator('.track')
    .first()
    .click({ position: { x: 2, y: 5 } })
  assert.match(await text('instant'), /^00:00/)
  assert.equal(await page.isDisabled('#prev'), true)
  await demo('spring')
  assert.match(await text('dst'), /跳过 60/)
  await demo('fall')
  assert.match(await text('dst'), /回拨 60/)
  assert.match(await page.locator('.local').first().innerText(), /01:30 → 01:30/)
  const ics = await download('ics')
  assert.match(ics, /DTSTART:20271107T053000Z\r\nDTEND:20271107T063000Z/)
  const json = await download('save')
  assert.equal(JSON.parse(json).people.length, 3)
  await demo('balance')
  assert.match(await text('instant'), /^12:30/)
  await page.selectOption('#mode', 'overlap')
  assert.match(await text('instant'), /^15:45/)
  await page.selectOption('#duration', '90')
  await page.selectOption('#step', '60')
  assert.equal(await page.locator('.track i').count(), 72)
  await page.click('#team')
  await page.click('#add')
  await page.fill('#name3', '<b>Test</b>')
  await page.fill('#zone3', 'Wrong/Zone')
  await page.click('#apply')
  assert.match(await text('error'), /时区/)
  await page.fill('#zone3', 'Asia/Kathmandu')
  await page.fill('#from3', '22:00')
  await page.fill('#to3', '06:00')
  await page.click('label:has(>#day3-5)')
  await page.click('#apply')
  assert.equal(await page.locator('.track').count(), 4)
  assert.equal(JSON.parse(await download('save')).people[3].days.length, 6)
  assert.match(await page.locator('.person').last().innerText(), /<b>Test<\/b>/)
  await page.locator('.person').last().click()
  await page.locator('.remove').last().click()
  await page.click('#apply')
  assert.equal(await page.locator('.track').count(), 3)
  const upload = (str) =>
    page.setInputFiles('#file', {
      name: 'plan.json',
      mimeType: 'application/json',
      buffer: Buffer.from(str),
    })
  await upload('{}')
  await page.waitForSelector('#notice')
  await upload(json)
  await page.waitForSelector('#notice', { state: 'hidden' })
  assert.match(await text('instant'), /^05:30/)
  await demo('team')
  for (const width of [960, 740, 390, 320]) {
    await page.setViewportSize({ width, height: 840 })
    if (width === 390) await page.screenshot({ path: 'artifacts/mobile.png', fullPage: true })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      'width ' + width,
    )
    await page.click('#team')
    assert.equal(
      await page.locator('#editor').evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
      'editor ' + width,
    )
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline Chrome passed · four examples, edit, JSON round trip, ICS, five viewports, no HTTP requests',
  )
} finally {
  await browser.close()
}
