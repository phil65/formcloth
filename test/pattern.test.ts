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
