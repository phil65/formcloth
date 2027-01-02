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
  distance,
  type BodyMesh,
  type ClothMesh,
  type Wrap,
} from '../src/index.js'
import { runProgram } from '../src/program/index.js'
import { garmentObject, mannequinObject } from '../src/three/index.js'
import { presets } from '../demo/presets.js'

/** The most any mesh edge is stretched, relative to its length in the flat pattern. */
function stretch({ index, positions: p, flat }: ClothMesh) {
  let most = 0
  for (let k = 0; k < index.length; k += 3)
    for (let j = 0; j < 3; j++) {
      const a = index[k + j]!,
        b = index[k + ((j + 1) % 3)]!
      const length = Math.hypot(...[0, 1, 2].map((n) => p[3 * a + n]! - p[3 * b + n]!))
      most = Math.max(most, length / distance(flat[a]!, flat[b]!))
    }
  return most
}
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
  for (const skin of [undefined, mannequin(pattern.body)]) {
    const result = drape(pattern, skin)
    expect(result.stats.maxStitchGap).toBeLessThan(0.001)
    // Closing by tearing the edges beside the seam is no fit.
    expect(stretch(result)).toBeLessThan(2.2)
    // Both pieces stay up at their middle.
    for (const { start } of result.ranges) {
      const middle = start + result.flat.slice(start).findIndex(([x, y]) => Math.abs(x - 0.2) < 1e-6 && y === 0)
      expect(result.positions[3 * middle + 1]!).toBeCloseTo(1.1)
    }
  }
})

test('pieces that meet at one corner keep supports the cloth can reach together', () => {
  const square = (name: string, z: number) =>
    new Panel(
      name,
      [line([0, 0], [0.1, 0]), line([0.1, 0], [0.1, -0.1]), line([0.1, -0.1], [0, -0.1]), line([0, -0.1], [0, 0])],
      { translation: [0.3, 1, z] },
    )
  const [a, b, c] = [square('a', 0), square('b', 0.1), square('c', 0.2)]
  const pattern = new Component([a, b, c]).sew(iface(a, 3), iface(b, 3)).sew(iface(b, 0), iface(c, 0)).assembly()
  const result = drape(pattern, empty)
  expect(result.stats.maxStitchGap).toBeLessThan(0.001)
  expect(stretch(result)).toBeLessThan(2.5)
  expect(Math.max(...result.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(1)
})

test('pieces too far apart to share supports still hang from one of them', () => {
  const edges = [
    line([0, 0], [0.4, 0]),
    line([0.4, 0], [0.4, -0.3]),
    line([0.4, -0.3], [0, -0.3]),
    line([0, -0.3], [0, 0]),
  ]
  const front = new Panel('front', edges, { translation: [-0.2, 1.1, 0.5] })
  const back = new Panel('back', edges, { translation: [0.2, 1.1, -0.5], rotation: [0, 180, 0] })
  const pattern = new Component([front, back])
    .sew(iface(front, 1), iface(back, 3, true))
    .sew(iface(front, 3), iface(back, 1, true))
    .assembly()
  const { stats, positions } = drape(pattern, empty)
  expect(stats.maxStitchGap).toBeLessThan(0.001)
  expect(Math.max(...positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(1.1)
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

test('an interior point exactly at the clearance limit is kept on every machine', () => {
  const edges = [
    line([0, 0], [0.185, 0]),
    line([0.185, 0], [0.185, 1.0923]),
    line([0.185, 1.0923], [0, 1.0923]),
    line([0, 1.0923], [0, 0]),
  ]
  expect(triangulate(new Component([new Panel('a', edges)]).assembly(), 0.1).flat.length).toBe(35)
})

test('a body far outside the countable grid still makes contact instead of hanging', () => {
  const contact = collider(
    { positions: new Float32Array([1e15, 0, 0, 1e15, 1, 0, 1e15, 0, 1]), index: new Uint32Array([0, 1, 2]) },
    0.01,
  )
  const point = new Float64Array([Math.fround(1e15), 0.2, 0.2])
  expect(contact(point, 0)).toBeTrue()
  expect(contact(new Float64Array([0, 0.2, 0.2]), 0)).toBeFalse()
})

test('normals stay unit length when face products overflow Float32', () => {
  const edges = [line([0, 0], [1, 0]), line([1, 0], [1, 1]), line([1, 1], [0, 1]), line([0, 1], [0, 0])]
  const pattern = new Component([new Panel('a', edges)]).assembly()
  const pins = [...triangulate(pattern, 2).flat.entries()].filter(([, [, y]]) => y === 1).map(([i]) => i)
  const options = { step: 2, frames: 1, iterations: 1, dt: 0.1, gravity: 2e40, stretch: 1, bending: 1, pins }
  const { normals } = drape(pattern, empty, options)
  for (let i = 0; i < normals.length; i += 3)
    expect(Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!)).toBeCloseTo(1)
})

test('a wrap that tapers to almost nothing keeps its centre line finite at the hem', () => {
  const wrap = { widths: [0.15, 1e-20], radii: [0.1, 0.1], length: 0.1, span: 1, angle: 0 } as Wrap
  const p = new Panel('a', [line([0, 0], [0.15, 0]), quad([0.15, 0], [0.075, -0.2], [0, 0])], { wrap })
  expect(p.position([0.075, -0.1]).every(Number.isFinite)).toBeTrue()
  expect(() => triangulate(new Component([p]).assembly())).not.toThrow()
})

test('the cape program lies over the shoulders without torn edges, long or on a small body', async () => {
  const source = await Bun.file('examples/programs/cape.garment.ts').text()
  const small = Object.fromEntries(Object.entries(standardBody).map(([k, v]) => [k, v * 0.8]))
  for (const [body, length, most] of [
    [standardBody, 0.6, 3],
    [standardBody, 0.9, 2.2],
    [small, 0.6, 2.2],
  ] as const) {
    const { pattern } = await runProgram(source, body, { set: { length } })
    const { shoulderHeight, shoulders } = pattern.body
    const cape = drape(pattern)
    expect(stretch(cape)).toBeLessThan(most)
    expect(cape.stats.maxStitchGap).toBeLessThan(0.001)
    const points = cape.flat.map((_, i) => cape.positions.subarray(3 * i, 3 * i + 3))
    expect(Math.max(...points.map(([, y]) => y!))).toBeGreaterThan(shoulderHeight)
    // The long one hangs down and no longer flies out at the hem.
    if (length > 0.8) expect(Math.max(...points.map(([x, , z]) => Math.hypot(x!, z!)))).toBeLessThan(0.75)
    // It covers both upper arms, which reach out further than the shoulders.
    for (const side of [-1, 1])
      expect(points.some(([x, y]) => side * x! > shoulders * 0.6 && y! > shoulderHeight - 0.15)).toBeTrue()
  }
})

test('only large cloth gets shorter time steps, and explicit iterations switch them off', () => {
  const differs = (garment: Parameters<typeof buildGarment>[0]) => {
    const pattern = buildGarment(garment)
    const free = { frames: 3, pins: [] }
    return !Bun.deepEquals(
      drape(pattern, empty, free).positions,
      drape(pattern, empty, { ...free, iterations: 6 }).positions,
    )
  }
  for (const yaml of Object.values(presets)) expect(differs(parse(yaml))).toBeFalse()
  expect(differs({ bottom: 'SkirtCircle', length: 1 })).toBeTrue()
})
