import { chromium } from 'playwright-core'
import { parse } from 'yaml'
import page from '../demo/index.html'
import { presets } from '../demo/presets.js'
import { buildGarment, checkPattern, drape, toSvg, type DrapeStats } from '../src/index.js'

const out =
  process.argv[2] ??
  '/home/phil65/.gemini/antigravity/brain/600878df-d7de-4ccf-bd63-50a16caf7dc3/scratch/formcloth-shots'
const stats: Record<string, DrapeStats> = {}
for (const [name, yaml] of Object.entries(presets)) {
  const pattern = buildGarment(parse(yaml))
  const check = checkPattern(pattern)
  if (!check.ok) throw Error(check.errors.join('\n'))
  const mesh = drape(pattern)
  stats[name] = mesh.stats
  await Bun.write(`${out}/${name}.svg`, toSvg(pattern))
  await Bun.write(`${out}/${name}.json`, JSON.stringify({ stats: mesh.stats, check }, null, 2))
}
console.table(stats)
await Bun.write(out + '/stats.json', JSON.stringify(stats, null, 2))
const browser = await chromium.launch({
  headless: true,
  executablePath: Bun.which('google-chrome') ?? undefined,
  args: ['--enable-unsafe-swiftshader'],
})
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, routes: { '/': page }, development: false })
try {
  const tab = await browser.newPage({ viewport: { width: 1540, height: 940 } })
  tab.on('pageerror', console.error)
  await tab.goto(server.url.href)
  await tab.waitForSelector('#stage[data-ready]')
  for (const name of Object.keys(presets)) {
    await tab.selectOption('select', name)
    await tab.waitForSelector(`#stage[data-ready="${name}"]`)
    await tab.locator('#stage').screenshot({ path: out + '/' + name + '.png' })
    if (name === 'godet-dress') await tab.screenshot({ path: out + '/studio.png' })
  }
  await tab.fill('#source', 'top: Impossible')
  await tab.waitForFunction(() => document.querySelector('#notice')!.textContent!.includes('Invalid top'))
  await tab.fill('#source', 'top: Tee')
  await tab.waitForFunction(() => document.querySelector('#count')!.textContent === '4 panels')
  const download = await tab.locator('#download').getAttribute('href')
  await tab.locator('input').first().press('ArrowRight')
  await tab.waitForFunction((href) => document.querySelector('#download')!.getAttribute('href') !== href, download)
  await tab.click('#zoomIn')
  await tab.waitForFunction(
    () => document.querySelector('#paper')!.scrollWidth > document.querySelector('#paper')!.clientWidth,
  )
  await tab.click('#fit')
  await tab.click('#reset')
  console.log(out)
} finally {
  server.stop(true)
  await browser.close()
}
