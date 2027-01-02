import { test, expect } from 'bun:test'
import { checkPattern, Component, fromJson, line, Panel, toJson, type Wrap } from '../src/index.js'

const edge = line([0, 0], [1, 0])
const draft = (options: object = {}, edges: unknown = [edge]) => ({
  panels: { p: { name: 'p', outline: { edges }, ...options } },
  stitches: [],
})
test('JSON seam allowances must be finite and nonnegative', () => {
  for (const seamAllowance of [-0.01, NaN, Infinity])
    expect(() => fromJson(draft({ seamAllowance }))).toThrow('seamAllowance')
  expect(fromJson(draft({ seamAllowance: 0 })).panels.p!.seamAllowance).toBe(0)
})

test('JSON reader diagnoses malformed containers and stitch data', () => {
  for (const data of [
    null,
    {},
    [],
    { panels: [], stitches: [] },
    { ...draft(), panels: { p: null } },
    draft({}, {}),
    draft({}, []),
    { ...draft(), stitches: null },
  ])
    expect(() => fromJson(data)).toThrow(/Use|Give/)
  const a = { edges: [{ panel: 'p', edge: 0 }] }
  for (const stitch of [
    null,
    {},
    { a, b: null },
    { a, b: { edges: {} } },
    { a, b: { edges: [null] } },
    { a, b: { edges: [{ panel: 'p', edge: 0.5 }] } },
    { a, b: a, ratio: '1' },
  ])
    expect(() => fromJson({ ...draft(), stitches: [stitch] })).toThrow('Use')
})

test('JSON reader requires the coordinates specific to each edge kind', () => {
  const ends = { a: [0, 0], b: [1, 1] }
  const arc = { kind: 'arc', center: [0, 0], radius: 1, angle: 0, sweep: 90 }
  for (const e of [
    null,
    { kind: 'other', ...ends },
    { kind: 'line', a: [1, 2] },
    { kind: 'quad', ...ends },
    { kind: 'cubic', ...ends, c: [1, 2] },
    { kind: 'cubic', ...ends, d: [1, 2] },
    { ...arc, radius: 0 },
    { ...arc, radius: -1 },
    { ...arc, angle: NaN },
    { ...arc, sweep: Infinity },
  ])
    expect(() => fromJson(draft({}, [e]))).toThrow('coordinate')
})

test('JSON reader validates rotation and wrap dimensions before placement', () => {
  expect(() => fromJson(draft({ rotation: [0, 0, 0, 0] }))).toThrow('quaternion')
  const w = { widths: [1, 2], radii: [1, 2], span: 1, angle: 0, length: 1 }
  for (const wrap of [
    null,
    {},
    ...[
      { widths: [1] },
      { radii: [1, NaN] },
      { angle: '0' },
      { length: 0 },
      { aspect: -1 },
      { span: Infinity },
      { leg: '1' },
      { rise: null },
      { rise: -0.1 },
      { arcRadius: NaN },
      { shoulder: [] },
      { shoulder: -0.05 },
    ].map((o) => ({ ...w, ...o })),
  ])
    expect(() => fromJson(draft({ wrap }))).toThrow('wrap')
  expect(fromJson(draft({ wrap: { ...w, shoulder: 0, rise: 0 } })).panels.p!.wrap!.shoulder).toBe(0)
})

test('fromJson clones object inputs instead of aliasing caller data', () => {
  const raw = {
    panels: {
      p: {
        name: 'p',
        pivot: [0, 0],
        translation: [0, 1, 0],
        rotation: [0, 0, 0],
        wrap: { widths: [1, 2], radii: [1, 2], span: 1, angle: 0, length: 1 },
        outline: {
          edges: [
            { kind: 'line', a: [0, 0], b: [1, 0] },
            { kind: 'line', a: [1, 0], b: [0, 1] },
            { kind: 'line', a: [0, 1], b: [0, 0] },
          ],
        },
      },
    },
    stitches: [{ a: { edges: [{ panel: 'p', edge: 0 }] }, b: { edges: [{ panel: 'p', edge: 1 }] } }],
    meta: { tag: 'v1', garment: { top: 'Shirt' } },
  }
  const restored = fromJson(raw)
  restored.panels.p!.translation[0] = 99
  restored.panels.p!.pivot[0] = 42
  restored.panels.p!.wrap!.widths[0] = 77
  restored.stitches[0]!.a.edges[0]!.edge = 9
  restored.meta.tag = 'changed'
  ;(restored.meta.garment as { top: string }).top = 'Tee'
  expect(raw.panels.p.translation[0]).toBe(0)
  expect(raw.panels.p.pivot[0]).toBe(0)
  expect(raw.panels.p.wrap.widths[0]).toBe(1)
  expect(raw.stitches[0]!.a.edges[0]!.edge).toBe(0)
  expect(raw.meta).toEqual({ tag: 'v1', garment: { top: 'Shirt' } })
})

test('checkPattern refuses the wraps that the JSON reader refuses', () => {
  const square = [line([0, 0], [1, 0]), line([1, 0], [1, 1]), line([1, 1], [0, 1]), line([0, 1], [0, 0])]
  const w: Wrap = { widths: [1, 2], radii: [1, 2], span: 1, angle: 0, length: 1 }
  const wraps: Partial<Wrap>[] = [
    { shoulder: -0.1 },
    { rise: -0.1 },
    { widths: [1, -1] },
    { length: -1 },
    { aspect: -1 },
  ]
  for (const o of wraps) {
    const pattern = new Component([new Panel('p', square, { translation: [0, 3, 0], wrap: { ...w, ...o } })]).assembly()
    expect(checkPattern(pattern).errors.join()).toContain('p has an invalid wrap')
    expect(() => fromJson(toJson(pattern))).toThrow('wrap')
  }
  const fine = new Component([new Panel('p', square, { translation: [0, 3, 0], wrap: w })]).assembly()
  expect(checkPattern(fine).ok).toBeTrue()
})
