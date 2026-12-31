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
import { buildGarment, standardBody, checkGarment, checkPattern, drape, toSvg, mannequin } from '../src/index.js'
import { garmentObject, mannequinObject } from '../src/three/index.js'
import { presets } from './presets.js'

const el = (id: string) => document.getElementById(id)!
const select = el('preset') as HTMLSelectElement,
  source = el('source') as HTMLTextAreaElement
const stage = el('stage'),
  scene = new Scene(),
  camera = new PerspectiveCamera(35, 1, 0.01, 30)
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
stage.append(renderer.domElement)
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
const controls = new OrbitControls(camera, renderer.domElement)
const render = () => renderer.render(scene, camera)
controls.addEventListener('change', render)
const body = { ...standardBody }
function front() {
  const d = body.height * 1.82
  camera.position.set(0, body.height * 0.55, d)
  controls.target.set(0, body.height * 0.5, 0)
  controls.update()
  render()
}
el('front').onclick = front
new ResizeObserver(() => {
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
  zoom = Math.max(1, Math.min(8, zoom * factor))
  paper.style.setProperty('--zoom', zoom * 100 + '%')
  paper.scrollLeft = ((paper.scrollLeft + paper.clientWidth / 2) * zoom) / old - paper.clientWidth / 2
  paper.scrollTop = ((paper.scrollTop + paper.clientHeight / 2) * zoom) / old - paper.clientHeight / 2
}
el('zoomIn').onclick = () => magnify(2)
el('zoomOut').onclick = () => magnify(0.5)
el('fit').onclick = () => magnify(0)
let url = ''
function update() {
  try {
    const g = parse(source.value)
    const report = checkGarment(g)
    if (!report.ok) throw Error(report.errors.join(' '))
    const pattern = buildGarment(g, body),
      check = checkPattern(pattern)
    if (!check.ok) throw Error(check.errors.join(' '))
    const svg = toSvg(pattern)
    el('paper').innerHTML = svg
    el('count').textContent = Object.keys(pattern.panels).length + ' panels'
    URL.revokeObjectURL(url)
    url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    ;(el('download') as HTMLAnchorElement).href = url
    const skin = mannequin(body),
      cloth = drape(pattern, skin)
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
    el('metrics').textContent =
      `${stats.triangles} triangles · ${(stats.meanStitchGap * 1000).toFixed(3)} mm mean gap · ${Math.round(stats.ms)} ms`
    el('notice').textContent = [...report.warnings, ...check.warnings].join(' ')
    stage.dataset.ready = select.value
  } catch (e) {
    el('notice').textContent = String(e)
  }
}
let timer: ReturnType<typeof setTimeout>
function delayed() {
  clearTimeout(timer)
  timer = setTimeout(update, 180)
}
function sliders() {
  el('controls').replaceChildren()
  for (const key of ['height', 'chest', 'waist', 'hip', 'shoulders', 'arm'] as const) {
    const label = document.createElement('label'),
      input = document.createElement('input'),
      output = document.createElement('output')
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
        front()
      }
      delayed()
    }
    label.append(key, input, output)
    el('controls').append(label)
  }
}
for (const name of Object.keys(presets)) select.add(new Option(name.replaceAll('-', ' '), name))
function choose() {
  magnify(0)
  source.value = presets[select.value]!
  update()
}
select.onchange = choose
source.oninput = delayed
el('reset').onclick = () => {
  Object.assign(body, standardBody)
  sliders()
  front()
  update()
}
sliders()
front()
choose()
