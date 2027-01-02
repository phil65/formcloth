import { version } from '../package.json'
import { parse } from 'yaml'
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  type Mesh,
  type MeshStandardMaterial,
  type BufferGeometry,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { AcpChat } from 'acp-web/ui'
import {
  buildGarment,
  standardBody,
  checkGarment,
  checkPattern,
  drape,
  toSvg,
  toDxf,
  toJson,
  mannequin,
  measures,
  garmentGuide,
  type BodyMeasures,
  type Pattern,
} from '../src/index.js'
import { runProgram } from '../src/program/index.js'
import { garmentObject, mannequinObject } from '../src/three/index.js'
import { presets, programPresets } from './presets.js'
import { openChat, type Desk, type StudioMode } from './chat.js'

document.querySelector('#version')!.textContent = `v${version}`

const el = (id: string) => document.getElementById(id)!
const workspace = el('workspace')
const select = el('preset') as HTMLSelectElement
const source = el('source') as HTMLTextAreaElement
const sourceLabel = el('sourceLabel')
const tabYaml = el('tabYaml')
const tabProgram = el('tabProgram')
const stage = el('stage')
const chatEl = el('chat')
const agentToggle = el('agentToggle')

const scene = new Scene()
const camera = new PerspectiveCamera(35, 1, 0.01, 30)
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
stage.append(renderer.domElement)
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
const controls = new OrbitControls(camera, renderer.domElement)
const render = () => renderer.render(scene, camera)
controls.addEventListener('change', render)

const body: BodyMeasures = { ...standardBody }
const views = ['front', 'three-quarter', 'side', 'back', 'pattern'] as const

function setView(view: string) {
  const d = body.height * 1.82
  const y = body.height * 0.55
  if (view === 'back') camera.position.set(0, y, -d)
  else if (view === 'side') camera.position.set(d, y, 0)
  else if (view === 'three-quarter') camera.position.set(d * 0.55, y + 0.08, d * 0.84)
  else camera.position.set(0, y, d)
  controls.target.set(0, body.height * 0.5, 0)
  controls.update()
  render()
}

el('front').onclick = () => setView('front')
el('view34').onclick = () => setView('three-quarter')
el('viewSide').onclick = () => setView('side')
el('viewBack').onclick = () => setView('back')

new ResizeObserver(() => {
  if (!stage.clientWidth || !stage.clientHeight) return
  camera.aspect = stage.clientWidth / stage.clientHeight
  camera.updateProjectionMatrix()
  renderer.setSize(stage.clientWidth, stage.clientHeight)
  render()
}).observe(stage)

const lamp = new DirectionalLight(0xfff6ea, 2.1)
lamp.position.set(3, 4, 4)
scene.add(new HemisphereLight(0xffffff, 0x948474, 1.9), lamp)
const meshes: Mesh<BufferGeometry, MeshStandardMaterial>[] = []

let zoom = 1
function magnify(factor: number) {
  const paper = el('paper')
  const old = zoom
  zoom = factor === 0 ? 1 : Math.max(1, Math.min(8, zoom * factor))
  paper.style.setProperty('--zoom', zoom * 100 + '%')
  paper.scrollLeft = ((paper.scrollLeft + paper.clientWidth / 2) * zoom) / old - paper.clientWidth / 2
  paper.scrollTop = ((paper.scrollTop + paper.clientHeight / 2) * zoom) / old - paper.clientHeight / 2
}
el('zoomIn').onclick = () => magnify(2)
el('zoomOut').onclick = () => magnify(0.5)
el('fit').onclick = () => magnify(0)

let mode: StudioMode = 'yaml'
let svgUrl = ''
let dxfUrl = ''
let jsonUrl = ''
let currentSvg = ''
let lastSummary = ''
let runId = 0

function setDownloads(pattern: Pattern, svg: string) {
  URL.revokeObjectURL(svgUrl)
  URL.revokeObjectURL(dxfUrl)
  URL.revokeObjectURL(jsonUrl)
  svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  dxfUrl = URL.createObjectURL(new Blob([toDxf(pattern)], { type: 'application/dxf' }))
  jsonUrl = URL.createObjectURL(
    new Blob([JSON.stringify(JSON.parse(toJson(pattern)), null, 2)], { type: 'application/json' }),
  )
  ;(el('download') as HTMLAnchorElement).href = svgUrl
  ;(el('downloadDxf') as HTMLAnchorElement).href = dxfUrl
  ;(el('downloadJson') as HTMLAnchorElement).href = jsonUrl
}

function showPattern(pattern: Pattern, warnings: string[]): string {
  const svg = toSvg(pattern)
  currentSvg = svg
  el('paper').innerHTML = svg
  const panelCount = Object.keys(pattern.panels).length
  const stitchCount = pattern.stitches.length
  el('count').textContent = `${panelCount} panels`
  setDownloads(pattern, svg)
  const skin = mannequin(body)
  const cloth = drape(pattern, skin)
  for (const m of meshes) {
    scene.remove(m)
    m.geometry.dispose()
    m.material.dispose()
  }
  meshes.length = 0
  meshes.push(mannequinObject(skin), garmentObject(cloth))
  scene.add(...meshes)
  render()
  const stats = cloth.stats
  const metric = `${stats.triangles} triangles · ${(stats.meanStitchGap * 1000).toFixed(3)} mm mean gap · ${Math.round(stats.ms)} ms`
  el('metrics').textContent = metric
  el('notice').textContent = warnings.join(' ')
  stage.dataset.ready = select.value
  const summary = `${panelCount} panels, ${stitchCount} stitches, ${metric}${warnings.length ? `\nWarnings: ${warnings.join(' ')}` : ''}`
  lastSummary = summary
  return summary
}

async function update(): Promise<string> {
  const id = ++runId
  try {
    if (mode === 'yaml') {
      const g = parse(source.value)
      const report = checkGarment(g)
      if (!report.ok) throw Error(report.errors.join(' '))
      const pattern = buildGarment(g, body)
      const check = checkPattern(pattern)
      if (!check.ok) throw Error(check.errors.join(' '))
      return showPattern(pattern, [...report.warnings, ...check.warnings])
    }
    const result = await runProgram(source.value, body, { seed: 'studio', timeout: 800 })
    if (id !== runId) return lastSummary
    const check = checkPattern(result.pattern)
    return showPattern(result.pattern, check.warnings)
  } catch (e) {
    if (id !== runId) return lastSummary
    const message = e instanceof Error ? e.message : String(e)
    el('notice').textContent = message
    lastSummary = `Error: ${message}`
    return lastSummary
  }
}

let timer: ReturnType<typeof setTimeout>
function delayed() {
  clearTimeout(timer)
  timer = setTimeout(() => void update(), 180)
}

function sliders() {
  el('controls').replaceChildren()
  for (const key of ['height', 'chest', 'waist', 'hip', 'shoulders', 'arm'] as const) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    const output = document.createElement('output')
    input.type = 'range'
    input.min = String(standardBody[key] * 0.88)
    input.max = String(standardBody[key] * 1.12)
    input.step = '0.005'
    input.value = String(body[key])
    output.value = body[key].toFixed(2)
    input.oninput = () => {
      body[key] = Number(input.value)
      output.value = body[key].toFixed(2)
      if (key === 'height') {
        body.inseam = body.height * 0.46
        setView('front')
      }
      delayed()
    }
    label.append(key, input, output)
    el('controls').append(label)
  }
}

function fillPresets() {
  select.replaceChildren()
  const list = mode === 'yaml' ? presets : programPresets
  for (const name of Object.keys(list)) select.add(new Option(name.replaceAll('-', ' '), name))
}

function choose() {
  magnify(0)
  const list = mode === 'yaml' ? presets : programPresets
  source.value = list[select.value] ?? ''
  void update()
}

function switchMode(next: StudioMode, loadPreset = true) {
  mode = next
  tabYaml.classList.toggle('active', mode === 'yaml')
  tabProgram.classList.toggle('active', mode === 'program')
  tabYaml.setAttribute('aria-selected', String(mode === 'yaml'))
  tabProgram.setAttribute('aria-selected', String(mode === 'program'))
  sourceLabel.textContent = mode === 'yaml' ? 'Garment YAML' : 'Program (.garment.ts)'
  fillPresets()
  if (loadPreset) choose()
}

tabYaml.onclick = () => switchMode('yaml')
tabProgram.onclick = () => switchMode('program')
select.onchange = choose
source.oninput = delayed
el('reset').onclick = () => {
  Object.assign(body, standardBody)
  sliders()
  setView('front')
  void update()
}

async function svgToPng(svgText: string): Promise<string> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 1024 / Math.max(img.naturalWidth || 800, img.naturalHeight || 800))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 800) * scale))
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 800) * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

const desk: Desk = {
  mode: () => mode,
  text: () => source.value,
  body: () => ({ ...body }),
  summary: () => lastSummary,
  async writeYaml(text: string) {
    if (mode !== 'yaml') switchMode('yaml', false)
    source.value = text
    return update()
  },
  async writeProgram(text: string) {
    if (mode !== 'program') switchMode('program', false)
    source.value = text
    return update()
  },
  async setBody(patch: Partial<BodyMeasures>) {
    const next: BodyMeasures = { ...body, ...patch }
    if (patch.height !== undefined && patch.inseam === undefined) next.inseam = next.height * 0.46
    try {
      measures(next)
    } catch (e) {
      // Nothing changed, so a program still running stays current and the summary keeps describing what is shown.
      const message = e instanceof Error ? e.message : String(e)
      el('notice').textContent = message
      return `Error: ${message}`
    }
    Object.assign(body, next)
    sliders()
    setView('front')
    return update()
  },
  async picture(view: string) {
    if (view === 'pattern') return svgToPng(currentSvg)
    const savedPos = camera.position.clone()
    const savedTarget = controls.target.clone()
    setView(view)
    const url = renderer.domElement.toDataURL('image/png')
    camera.position.copy(savedPos)
    controls.target.copy(savedTarget)
    controls.update()
    render()
    return url
  },
  guide: garmentGuide(),
  views,
}

let chat: AcpChat | null = null
function setChatOpen(open: boolean) {
  chatEl.hidden = !open
  workspace.classList.toggle('chat-open', open)
  agentToggle.setAttribute('aria-pressed', String(open))
}
agentToggle.onclick = async () => {
  const open = Boolean(chatEl.hidden)
  setChatOpen(open)
  if (open && !chat) {
    try {
      chat = await openChat(chatEl, desk, () => setChatOpen(false))
      chat.open()
    } catch (e) {
      el('notice').textContent = `Could not load AI Agent drawer: ${e instanceof Error ? e.message : String(e)}`
    }
  } else if (open && chat) {
    chat.open()
  }
}

;(window as unknown as { desk: Desk }).desk = desk
sliders()
setView('front')
switchMode('yaml', true)
