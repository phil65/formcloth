import { test, expect } from 'bun:test'
import { collider } from '../src/drape/collision.js'
import { parse } from 'yaml'
import {
  buildGarment,
  mannequin,
  triangulate,
  drape,
  Component,
  line,
  quad,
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
test('triangulation rejects finite coordinates that overflow Float32 positions', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  p.panels['band-1']!.translation = [1e39, 1, 0]
  expect(() => triangulate(p)).toThrow('Float32')
})

test('pins must be integer vertex indices, including the first and last vertices', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  const count = triangulate(p).flat.length
  for (const i of [-1, count, 99999, 0.5, NaN])
    expect(() => drape(p, empty, { pins: [0, i], frames: 1 })).toThrow(/pin/i)
  expect(() => drape(p, empty, { pins: [0, count - 1], frames: 1 })).not.toThrow()
})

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

test('open triangle contact stops at its boundary outside the clearance margin', () => {
  const contact = collider(
    { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), index: new Uint32Array([0, 1, 2]) },
    0.01,
  )
  const outside = new Float64Array([-0.02, 0.5, -0.01])
  expect(contact(outside, 0)).toBeFalse()
  expect(outside[2]).toBe(-0.01)
  expect(contact(new Float64Array([-0.002, 0.5, -0.003]), 0)).toBeTrue()
  expect(contact(new Float64Array([0.02, 0.5, -0.02]), 0)).toBeTrue()
})

test('automatic shoulder support follows shoulder width and preserves depth on external bodies', () => {
  const panel = new Panel('small', [
    line([0.05, 0.014], [0.12, 0.014]),
    line([0.12, 0.014], [0.05, 0.08]),
    line([0.05, 0.08], [0.05, 0.014]),
  ])
  const pattern = new Component([panel]).assembly({ shoulders: 0.2 })
  panel.translation = [0, pattern.body.shoulderHeight, 0.025]
  const before = triangulate(pattern, 0.1)
  const after = drape(pattern, empty, { frames: 4, step: 0.1 })
  expect(after.positions.slice(0, 6)).toEqual(before.positions.slice(0, 6))
  expect(after.positions[7]!).toBeLessThan(before.positions[7]!)
})

test('mesh colors fall back to the same teal as SVG for malformed hex', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  p.panels['band-1']!.color = '#ff0000bad'
  expect([...triangulate(p).colors.slice(0, 3)]).toEqual([0x24, 0x7e, 0x86])
})

test('small mannequin sections rise in order through hips, chest, shoulders and ankles', () => {
  for (const height of [0.25, 0.6]) {
    const body = Object.fromEntries(
      Object.entries(standardBody).map(([k, v]) => [k, (v * height) / standardBody.height]),
    )
    const { positions } = mannequin(body)
    expect(positions.every(Number.isFinite)).toBeTrue()
    let start = 0
    for (const [count, n] of [
      [11, 32],
      [6, 24],
      [9, 20],
      [10, 16],
      [9, 20],
      [10, 16],
    ] as const) {
      for (let j = 1; j < count; j++) {
        const i = 3 * (start + j * n) + 1
        expect(positions[i]!).toBeGreaterThan(positions[i - n * 3]!)
      }
      start += count * n
    }
    expect(3 * start).toBe(positions.length)
  }
})

test('automatic supports let separated shoulder seams close on a supplied mesh', () => {
  const pattern = buildGarment({ top: 'Tee' })
  const result = drape(pattern, mannequin(pattern.body))
  expect(result.stats.maxStitchGap).toBeLessThan(0.001)
})

test('default mannequin releases separated pinned top seams so flat panels close', () => {
  const front = new Panel(
    'front',
    [
      line([0, 0], [0.4, 0]),
      line([0.4, 0], [0.4, -0.5]),
      quad([0.4, -0.5], [0.2, -0.55], [0, -0.5]),
      line([0, -0.5], [0, 0]),
    ],
    { translation: [-0.2, 1.1, 0.18] },
  )
  const back = new Panel('back', front.outline, { translation: [0.2, 1.1, -0.18], rotation: [0, 180, 0] })
  const pattern = new Component([front, back])
    .sew(iface(front, 1), iface(back, 3, true))
    .sew(iface(front, 3), iface(back, 1, true))
    .assembly()
  const result = drape(pattern)
  expect(result.stats.maxStitchGap).toBeLessThan(0.001)
  expect(result.stats.meanStitchGap).toBeLessThan(0.001)
})

test('drape rejects overflowing XPBD compliance and Float32 gravity overflow', () => {
  const p = buildGarment({ waistband: 'StraightWB' })
  expect(() => drape(p, empty, { frames: 2, dt: 1e-200, stretch: 1 })).toThrow('physical')
  expect(() => drape(p, empty, { frames: 2, stretch: 1e306 })).toThrow('physical')
  expect(() => drape(p, empty, { frames: 2, bending: 1e306 })).toThrow('physical')
  expect(() => drape(p, empty, { frames: 2, pins: [], gravity: 1e300 })).toThrow('Float32')
})

test('triangulate rejects empty stitch interfaces with a clear error', () => {
  const p = new Panel('a', [line([0, 0], [1, 0]), line([1, 0], [1, 1]), line([1, 1], [0, 1]), line([0, 1], [0, 0])])
  const pattern = new Component([p]).sew(iface(p, []), iface(p, 0)).assembly()
  expect(() => triangulate(pattern)).toThrow('nonempty stitch')
})
