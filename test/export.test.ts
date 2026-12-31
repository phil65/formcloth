import { test, expect } from 'bun:test'
import { buildGarment, Component, Panel, line, signedArea, toSvg, toDxf, type Point } from '../src/index.js'

test('wide godet cut tips stay inside the SVG and corresponding DXF sheet', () => {
  const p = buildGarment({ bottom: 'GodetSkirt', seamAllowance: 0.08 })
  const svg = toSvg(p)
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!
  const polygons = [...svg.matchAll(/<polygon points="([^"]+)"/g)]
  expect(polygons).toHaveLength(2 * Object.keys(p.panels).length)
  const svgPoints = polygons.flatMap((m) => m[1]!.split(' ').map((pair) => pair.split(',').map(Number) as Point))
  const dxfPoints = [...toDxf(p).matchAll(/VERTEX\r\n8\r\n(?:CUT|SEAM)\r\n10\r\n([^\r]+)\r\n20\r\n([^\r]+)/g)].map(
    (m) => [Number(m[1]), Number(m[2])] as Point,
  )
  expect(dxfPoints).toHaveLength(svgPoints.length - Object.keys(p.panels).length)
  for (const points of [svgPoints, dxfPoints])
    expect(points.every(([x, y]) => x >= 30 && x <= Number(w) - 30 && y >= 30 && y <= Number(h) - 30)).toBeTrue()
})

test('label fallback stays at the panel midpoint when no horizontal chord is available', () => {
  const p = new Panel('flat', [line([2, 3], [2.2, 3]), line([2.2, 3], [2, 3])], { seamAllowance: 0 })
  const dxf = toDxf(new Component([p]).assembly())
  const [, x, y] = /TEXT\r\n8\r\nTEXT\r\n10\r\n([^\r]+)\r\n20\r\n([^\r]+)/.exec(dxf)!
  const [, left, bottom] = /VERTEX\r\n8\r\nSEAM\r\n10\r\n([^\r]+)\r\n20\r\n([^\r]+)/.exec(dxf)!
  expect(Number(x) - Number(left)).toBeCloseTo(100)
  expect(Number(y)).toBe(Number(bottom))
})

test('no separate cut polygon or CUT polyline at zero allowance', () => {
  const p = buildGarment({ top: 'FittedShirt', seamAllowance: 0 })
  const svg = toSvg(p)
  expect(svg.match(/<polygon /g)).toHaveLength(2)
  expect(svg).not.toContain('stroke-dasharray')
  const dxf = toDxf(p)
  expect(dxf).not.toContain('POLYLINE\r\n8\r\nCUT')
  expect(dxf.match(/POLYLINE\r\n8\r\nSEAM/g)).toHaveLength(2)
})

test('wide allowances close over darts without crossing the cut line in either format', () => {
  for (const seamAllowance of [0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08]) {
    const p = buildGarment({ top: 'FittedShirt', seamAllowance })
    const svg = [...toSvg(p).matchAll(/<polygon points="([^"]+)" stroke="#535d69"/g)].map((m) =>
      m[1]!.split(' ').map((pair) => pair.split(',').map(Number) as Point),
    )
    const dxf = toDxf(p)
      .split('POLYLINE\r\n8\r\nCUT')
      .slice(1)
      .map((block) =>
        [...block.split('SEQEND')[0]!.matchAll(/VERTEX\r\n8\r\nCUT\r\n10\r\n([^\r]+)\r\n20\r\n([^\r]+)/g)].map(
          (m) => [Number(m[1]), Number(m[2])] as Point,
        ),
      )
    for (const cuts of [svg, dxf]) {
      expect(cuts).toHaveLength(2)
      for (const [i, pts] of cuts.entries()) {
        const panel = new Panel(
          'cut',
          pts.map((point, j) => line(point, pts[(j + 1) % pts.length]!)),
        )
        expect(panel.isSelfIntersecting()).toBeFalse()
        expect(panel.edges.every((e) => e.length() > 0)).toBeTrue()
        expect(Math.abs(signedArea(pts)) / 1e6).toBeGreaterThan(Object.values(p.panels)[i]!.area())
      }
    }
  }
})

test('SVG notch centres use the same three-decimal precision as the paths', () => {
  const svg = toSvg(buildGarment({ top: 'Tee' }))
  const marks = [...svg.matchAll(/ cy="([^"]+)"/g)]
  expect(marks.length).toBeGreaterThan(0)
  for (const mark of marks) expect(mark[1]).toMatch(/^\d+(?:\.\d{1,3})?$/)
})
