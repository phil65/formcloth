import { test, expect } from 'bun:test'
import { parse } from 'yaml'
import {
  buildGarment,
  mannequin,
  triangulate,
  drape,
  Component,
  line,
  Panel,
  iface,
  Interface,
  standardBody,
  sub,
  cross,
  type BodyMesh,
} from '../src/index.js'
import { garmentObject, mannequinObject } from '../src/three/index.js'
import { presets } from '../demo/presets.js'

const empty: BodyMesh = { positions: new Float32Array(), index: new Uint32Array() }
test('mannequin spans the requested height and faces positive z', () => {
  const skin = mannequin({ height: 1.8 })
  const ys = skin.positions.filter((_, i) => i % 3 === 1)
  expect(Math.min(...ys)).toBe(0)
  expect(Math.max(...ys)).toBeCloseTo(1.8)
  expect(skin.index.every((i) => i < ys.length)).toBeTrue()
  expect(Math.max(...skin.positions.filter((_, i) => i % 3 === 2 && skin.positions[i - 1]! < 0.05))).toBeGreaterThan(
    0.15,
  )
  expect(mannequinObject(skin).geometry.index!.count).toBe(skin.index.length)
})
test('matched samples across unequal seams include intermediate corners', () => {
  const a = new Panel('a', [
    line([0, 0], [0.4, 0]),
    line([0.4, 0], [0.4, 0.2]),
    line([0.4, 0.2], [0, 0.2]),
    line([0, 0.2], [0, 0]),
  ])
  const b = new Panel('b', [
    line([0, 0], [0.13, 0]),
    line([0.13, 0], [0.6, 0]),
    line([0.6, 0], [0.6, 0.2]),
    line([0.6, 0.2], [0, 0.2]),
    line([0, 0.2], [0, 0]),
  ])
  const pattern = new Component([a, b]).sew(iface(a, 0), Interface.join(iface(b, 0), iface(b, 1)), 2 / 3).assembly()
  const m = triangulate(pattern, 0.06)
  for (const [i, j] of m.stitches) expect(m.flat[i]![0] * 1.5).toBeCloseTo(m.flat[j]![0], 7)
  expect(m.stitches.some(([, j]) => m.flat[j]![0] === 0.13)).toBeTrue()
})
test('triangulation covers a concave pattern without crossing the neckline or darts', () => {
  const p = buildGarment({ top: 'FittedShirt', neckline: 'square' })
  const { index, flat } = triangulate(p)
  let area = 0
  for (let i = 0; i < index.length; i += 3) {
    const a = flat[index[i]!]!,
      b = flat[index[i + 1]!]!,
      c = flat[index[i + 2]!]!
    const twice = cross(sub(b, a), sub(c, a))
    expect(twice).toBeGreaterThan(0)
    area += twice / 2
  }
  expect(area).toBeCloseTo(
    Object.values(p.panels).reduce((s, p) => s + p.area(), 0),
    2,
  )
})
test('gravity, explicit pinning and deterministic integration on a supplied mesh', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  const opts = { frames: 6, pins: [] }
  const m = drape(p, empty, opts)
  const n = drape(p, empty, opts)
  expect(m.positions).toEqual(n.positions)
  expect(m.positions[1]!).toBeLessThan(p.body.waistHeight)
  expect(m.stats.collisions).toBe(0)
  expect(drape(p, empty, { ...opts, pins: [0] }).positions[1]!).toBeCloseTo(p.body.waistHeight)
  expect(() => drape(p, { ...empty, index: new Uint32Array([0, 1, 2]) })).toThrow('indices')
  expect(() => triangulate(p, 0)).toThrow('step')
})
test('contacts on an arbitrary upward-facing triangle push cloth out', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  const y = p.body.waistHeight
  const plane = { positions: new Float32Array([-1, y, -1, 0, y, 1, 1, y, -1]), index: new Uint32Array([0, 1, 2]) }
  const m = drape(p, plane, { pins: [], frames: 2 })
  expect(m.stats.collisions).toBeGreaterThan(0)
  expect(m.positions[1]!).toBeGreaterThan(y)
})
for (const [name, yaml] of Object.entries(presets))
  test('drape and draw ' + name, () => {
    const mesh = drape(buildGarment(parse(yaml), standardBody))
    const { stats } = mesh
    expect(mesh.positions.every(Number.isFinite)).toBeTrue()
    expect(mesh.index.every((i) => i < stats.vertices)).toBeTrue()
    expect(mesh.index.length).toBe(stats.triangles * 3)
    expect(mesh.weights.length).toBe(stats.vertices * 4)
    expect(mesh.weights.every((n, i) => n === (i % 4 ? 0 : 255))).toBeTrue()
    expect(mesh.normals.length).toBe(mesh.positions.length)
    expect(mesh.colors.length).toBe(mesh.positions.length)
    expect(stats.meanStitchGap).toBeLessThan(0.001)
    expect(stats.maxStitchGap).toBeLessThan(0.015)
    expect(stats.collisions).toBeGreaterThan(0)
    const obj = garmentObject(mesh)
    expect(obj.geometry.getAttribute('position').count).toBe(stats.vertices)
    expect(obj.material.vertexColors).toBeTrue()
  })
