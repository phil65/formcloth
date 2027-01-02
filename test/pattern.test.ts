import { test, expect } from 'bun:test'
import {
  Component,
  EdgeSequence,
  Panel,
  arc,
  cubic,
  quad,
  insertDart,
  cutIntoEdge,
  line,
  distance,
  iface,
  Interface,
  checkPattern,
  type Point,
} from '../src/index.js'

const square = () =>
  new EdgeSequence([line([0, 0], [1, 0]), line([1, 0], [1, 1]), line([1, 1], [0, 1]), line([0, 1], [0, 0])])
for (const e of [
  line([0, 0], [3, 4]),
  quad([0, 0], [0.5, 1], [2, 1]),
  cubic([0, 0], [0, 0.8], [0.8, 0.8], [1, 0]),
  arc([1, 0], 0.2, 45, -260),
]) {
  test(e.kind + ' split and transforms preserve geometry', () => {
    const t = e.parameter(0.3)
    const [a, b] = e.split(t)
    expect(a.length()).toBeCloseTo(e.length() * 0.3, 7)
    expect(a.length() + b.length()).toBeCloseTo(e.length(), 7)
    expect(distance(a.end, b.start)).toBeLessThan(1e-8)
    expect(distance(e.reverse().pointAt(0.7), e.pointAt(0.3))).toBeLessThan(1e-8)
    expect(e.mirror().rotate(71).translate([1, 2]).scale(2).length()).toBeCloseTo(e.length() * 2, 7)
    expect(Math.hypot(...e.tangentAt(0.4))).toBeCloseTo(1)
    expect(e.linearize(0.05).length).toBeGreaterThan(2)
  })
}
test('walk a path by arclength and offset to the left', () => {
  const path = square()
  expect(path.pointAt(0.375)).toEqual([1, 0.5])
  expect(path.tangentAt(0.375)).toEqual([0, 1])
  expect(path.split(0.5).map((p) => p.edges.length)).toEqual([2, 2])
  expect(path.reverse().rotate(90).mirror().scale(2).translate([1, 2]).length()).toBe(8)
  expect(path.offset(0.1).length()).toBeCloseTo(3.2)
  expect(arc([0, 0], 2, 0, 180).offset(0.5).length()).toBeCloseTo(Math.PI * 1.5)
})
test('open paths include the final segment when checking crossings', () => {
  const path = new EdgeSequence([line([0, 0], [2, 0]), line([2, 0], [2, 2]), line([2, 2], [1, -1])])
  expect(path.isSelfIntersecting()).toBeTrue()
})

test('open spirals have no implicit closing segment', () => {
  const path = new EdgeSequence([
    line([0, 0], [3, 0]),
    line([3, 0], [3, 3]),
    line([3, 3], [1, 3]),
    line([1, 3], [1, 1]),
    line([1, 1], [2, 1]),
    line([2, 1], [2, 2]),
    line([2, 2], [1.5, 2]),
  ])
  expect(path.isSelfIntersecting()).toBeFalse()
  expect(new EdgeSequence([]).isSelfIntersecting()).toBeFalse()
})

test('panels retain defaults when optional settings are explicitly undefined', () => {
  const p = new Panel('p', square(), {
    rotation: undefined,
    pivot: undefined,
    translation: undefined,
    seamAllowance: 0,
  })
  expect(checkPattern(new Component([p]).assembly()).ok).toBeTrue()
  expect(p.position([1, 1])).toEqual([1, 1, 0])
  expect(p.seamAllowance).toBe(0)
})

test('oversized edges produce a diagnostic before outline sampling', () => {
  const p = new Panel('huge', square().scale(1e7))
  const result = checkPattern(new Component([p]).assembly())
  expect(result.ok).toBeFalse()
  expect(result.errors.join()).toContain('huge edge 0')
})

test('darts and custom cuts fit the requested interval', () => {
  const edge = line([0, 0], [1, 0])
  const dart = insertDart(edge, 0.5, 0.2, 0.3)
  expect(dart.edges.length).toBe(4)
  expect(dart.edges[1]!.end[1]).toBeCloseTo(0.3)
  expect(cutIntoEdge(edge, 0.3, 0.7, new EdgeSequence([quad([0, 0], [1, 1], [2, 0])])).edges[1]!.end[0]).toBeCloseTo(
    0.7,
  )
  expect(square().insertDart(0, 0.5, 0.1, 0.15).edges).toHaveLength(7)
  expect(() => insertDart(edge, 0, 0.2, 0.3)).toThrow('from')
})
test('panel placement, mirror, nested assembly and interface direction', () => {
  const a = new Panel('a', square()),
    b = new Panel('b', square())
  expect(a.bbox()).toMatchObject({ width: 1, height: 1 })
  expect(a.area()).toBeCloseTo(1)
  const l = new Component([a]),
    r = new Component([b]).translateBy([1, 1, 1])
  l.placeByInterface(iface(a, 0), iface(b, 0), 0.1, r)
  expect(a.translation[1]).toBeCloseTo(0.9)
  l.rotateBy([0, 90, 0]).mirror()
  expect(a.translation[0]).toBeCloseTo(-1)
  const both = Interface.join(iface(a, 0), iface(b, 1)).reversed()
  expect(both.refs()[0]).toEqual({ panel: 'b', edge: 1, reverse: true })
  expect(iface(a, [0, 1], false, 2).length({ a })).toBe(1)
  expect(new Component([l.sew(iface(a, 0), iface(b, 0)), r]).assembly().stitches).toHaveLength(1)
  expect(() => new Component([l, l]).assembly()).toThrow('unique')
})
test('diagnoses open, crossed, degenerate, missing and reused edges with repair advice', () => {
  const pts: Point[] = [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
  ]
  const crossed = new Panel(
    'cross',
    pts.map((p, i) => line(p, pts[(i + 1) % 4]!)),
  )
  const bad = new Panel('open', [line([0, 0], [0, 0]), line([0, 0], [1, 1])])
  const c = new Component([crossed, bad]).sew(iface('other', 9), iface(bad, 0)).sew(iface(bad, 0), iface(crossed, 1), 0)
  const issues = checkPattern(c.assembly())
  expect(issues.ok).toBeFalse()
  for (const s of ['crosses', 'open', 'degenerate', 'missing', 'reuses', 'ratio'])
    expect(issues.errors.join(' ')).toContain(s)
})
test('ratio and floor diagnostics', () => {
  const p = new Panel('a', square(), { translation: [0, -0.05, 0] })
  const c = new Component([p]).sew(iface(p, 0), iface(p, [1, 2]))
  expect(checkPattern(c.assembly()).warnings).toHaveLength(2)
  c.stitchingRules[0]!.ratio = 0.5
  expect(checkPattern(c.assembly()).warnings[0]).toContain('Shorten')
  expect(checkPattern(c.assembly()).warnings).toHaveLength(1)
})

test('Bezier length scales accurately without exhausting the integration depth', () => {
  const curve = cubic([0, 0], [1, 2], [3, 1], [4, 0])
  const huge = curve.scale(1e150)
  let calls = 0
  const derivative = huge.derivative.bind(huge)
  huge.derivative = (t) => {
    calls++
    return derivative(t)
  }
  expect(huge.length() / 1e150).toBeCloseTo(curve.length(), 8)
  expect(calls).toBeLessThan(2000)
})

test('placement normalizes scaled quaternions and reports invalid rotations and radii', () => {
  const p = new Panel('p', square(), { rotation: [0, 0, 2, 2] })
  expect(p.position([1, 0])[1]).toBeCloseTo(1)
  p.rotation = [0, 0, 0, 0]
  expect(checkPattern(new Component([p]).assembly()).errors.join()).toContain('quaternion')
  for (const radius of [-1, 0]) {
    const bad = new Panel('arc', [arc([0, 0], radius, 0, 360)])
    expect(checkPattern(new Component([bad]).assembly()).errors.join()).toContain('radius')
  }
  expect(() => arc([0, 0], 1, 0, 90).offset(1)).toThrow('radius')
  expect(() => arc([0, 0], 1, 0, -90).offset(-2)).toThrow('radius')
})

test('path queries clamp at endpoints and degenerate cuts and interfaces cannot corrupt placement', () => {
  const zero = line([0, 0], [0, 0])
  const seq = new EdgeSequence([zero, line([0, 0], [1, 0])])
  expect(seq.pointAt(-0.2)).toEqual([0, 0])
  expect(seq.pointAt(1.2)).toEqual([1, 0])
  expect(seq.tangentAt(0)).toEqual([1, 0])
  expect(new EdgeSequence([zero]).pointAt(0.5)).toEqual([0, 0])
  expect(() => cutIntoEdge(zero, 0, 1, seq)).toThrow('distinct')
  const c = new Component([new Panel('p', seq)])
  for (const face of [iface('p', 0), iface('p', [])])
    expect(() => c.placeByInterface(face, iface('p', 1))).toThrow('positive')
  expect(() => c.placeByInterface(iface('constructor', 0), iface('p', 1))).toThrow('component')
  expect(c.panels[0]!.translation).toEqual([0, 0, 0])
})

test('a zero-length stitch side produces a degenerate edge error without a ratio warning', () => {
  const p = new Panel('p', square())
  p.edges.push(line([0, 0], [0, 0]))
  for (const [a, b] of [
    [0, 4],
    [4, 0],
  ] as const) {
    const check = checkPattern(new Component([p]).sew(iface(p, a), iface(p, b)).assembly())
    expect(check.errors.join()).toContain('degenerate')
    expect(check.warnings).toEqual([])
  }
})

test('checkPattern rejects Float32-overflowing placement and mirror preserves immutability, grainline and wrap.leg', () => {
  const overflow = new Panel('far', square(), { translation: [1e39, 1, 0] })
  expect(checkPattern(new Component([overflow]).assembly()).errors.join()).toContain('3D placement')

  const shared: [number, number, number] = [0.2, 1, 0]
  const p = new Panel('bias', square(), {
    translation: shared,
    grainline: 45,
    wrap: { widths: [1, 1], radii: [1, 1], length: 1, span: 1, angle: 0.5 },
  })
  const c = new Component([p]).mirror()
  expect(shared[0]).toBe(0.2)
  expect(p.translation[0]).toBe(-0.2)
  expect(p.grainline).toBe(135)
  expect(p.wrap!.leg).toBeUndefined()
  c.mirror()
  expect(p.grainline).toBe(45)
})
