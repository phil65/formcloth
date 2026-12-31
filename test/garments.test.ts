import { test, expect } from 'bun:test'
import { parse } from 'yaml'
import {
  shapes,
  buildGarment,
  checkGarment,
  checkPattern,
  GARMENT_SCHEMA,
  garmentGuide,
  standardBody,
  measures,
  fromJson,
  toJson,
  toDxf,
  toSvg,
  triangulate,
  chance,
  Panel,
  Tee,
} from '../src/index.js'
import { presets } from '../demo/presets.js'

test('one table drives validation, guide and schema', () => {
  expect(GARMENT_SCHEMA.properties).toBe(shapes)
  for (const field in shapes) expect(garmentGuide()).toContain(field)
  for (const value of [
    null,
    [],
    {},
    42,
    { top: 'Hoodie' },
    { top: 'Tee', sleeve: NaN },
    { bottom: 'Pants', panels: 3.1 },
    { top: 'Tee', constructor: 'bad' },
    { top: 'Tee', color: 'red' },
  ])
    expect(checkGarment(value).ok).toBeFalse()
  expect(checkGarment({ top: 'strapless', sleeve: 0.2 }).warnings[0]).toContain('Omit')
  expect(() => buildGarment({ length: 1 })).toThrow('Add top')
})
test('undefined measurements and garment options behave like omitted fields', () => {
  expect(measures({ height: undefined, waistHeight: undefined })).toEqual(measures())
  expect(checkGarment({ top: 'Tee', sleeve: undefined })).toEqual(checkGarment({ top: 'Tee' }))
  expect(Tee({}, { sleeve: undefined }).assembly().panels['left-sleeve']!.wrap!.length).toBe(0.205)
  expect(buildGarment({ top: 'Tee', sleeve: 0 }).panels['left-sleeve']).toBeUndefined()
})

test('derived lengths accept structural figure measures and named choices repeat independently', () => {
  const figure = { ...standardBody, eyeHeight: 1.55, soleHeight: 0, waist: 0.9, height: 1.85 }
  expect(measures(figure).waistHeight).toBeCloseTo(1.85 * 0.608)
  expect(buildGarment({ bottom: 'SkirtCircle' }, figure).body.waist).toBe(0.9)
  expect(() => measures({ hip: 0 })).toThrow('hip')
  const first = chance(7, 'width')
  expect(chance(7, 'height')).not.toBe(first)
  expect(chance(7, 'width')).toBe(first)
})
for (const field of ['top', 'bottom', 'waistband', 'neckline', 'collar'] as const) {
  for (const style of shapes[field].enum)
    test('draft ' + style, () => {
      const p = buildGarment({ top: 'Shirt', [field]: style })
      expect(checkPattern(p)).toEqual({ ok: true, warnings: [], errors: [] })
      expect(triangulate(p, 0.065).stitches.length).toBeGreaterThan(0)
    })
}
for (const [name, yaml] of Object.entries(presets)) {
  test('export and restore ' + name, () => {
    const g = parse(yaml)
    expect(checkGarment(g)).toEqual({ ok: true, warnings: [], errors: [] })
    const p = buildGarment(g)
    expect(checkPattern(p)).toEqual({ ok: true, warnings: [], errors: [] })
    const copy = fromJson(toJson(p))
    expect(Object.values(copy.panels)[0]).toBeInstanceOf(Panel)
    expect(toJson(copy)).toBe(toJson(p))
    const svg = toSvg(copy),
      dxf = toDxf(copy)
    for (const s of ['10 cm', 'stroke-dasharray', 'marker-end', 'S1', 'mm"']) expect(svg).toContain(s)
    for (const s of ['AC1009', 'CUT', 'SEAM', 'NOTCH', 'GRAIN', 'TEXT', 'EOF']) expect(dxf).toContain(s)
    expect(svg).toBe(toSvg(p))
  })
}
test('piece labels are escaped in both interchange formats', () => {
  const p = buildGarment({ top: 'Tee' })
  p.panels.front!.label = '<image>\nHACK'
  expect(toSvg(p)).toContain('&lt;image&gt;')
  expect(toDxf(p)).not.toContain('\nHACK')
})

test('sleeves are absent or at least four centimetres long in the schema and draft', () => {
  expect(GARMENT_SCHEMA.properties.sleeve.anyOf).toEqual([{ const: 0 }, { minimum: 0.04 }])
  for (const sleeve of [1e-10, 0.039]) expect(checkGarment({ top: 'Tee', sleeve }).errors.join()).toContain('0.04')
  for (const sleeve of [0, 0.04]) expect(checkPattern(buildGarment({ top: 'Tee', sleeve })).ok).toBeTrue()
})

test('short tops clear the armhole and meet the waistband on tall bodies', () => {
  for (const top of ['Shirt', 'strapless', 'FittedShirt'] as const) {
    const p = buildGarment({ top, topLength: 0.25, waistband: 'StraightWB' }, { height: 2.1, inseam: 0.98 })
    expect(checkPattern(p).ok).toBeTrue()
    const front = p.panels.front!
    const hem = front.translation[1] + front.bbox().bottom
    expect(hem).toBeCloseTo(p.body.shoulderHeight - p.body.armscyeDepth - 0.02)
    expect(p.panels['band-1']!.translation[1]).toBeCloseTo(hem)
    expect(triangulate(p).positions.every(Number.isFinite)).toBeTrue()
  }
})

test('trousers reject a below-floor waistband and retain positive length near the floor', () => {
  const spec = { top: 'Shirt', bottom: 'Pants', topLength: 1, waistband: 'StraightWB', bandWidth: 0.15 } as const
  const body = { height: 1.35, inseam: 0.62 }
  expect(() => buildGarment(spec, body)).toThrow('Reduce topLength or bandWidth')
  const p = buildGarment({ ...spec, topLength: 0.9 }, body)
  expect(p.panels['trouser-1']!.wrap!.length).toBeGreaterThan(0)
  expect(checkPattern(p).ok).toBeTrue()
})

test('small bodices keep necklines and shoulder drops clear of armholes and darts', () => {
  for (const height of [0.25, 0.6])
    for (const top of ['Shirt', 'FittedShirt'] as const) {
      const body = Object.fromEntries(
        Object.entries(standardBody).map(([k, v]) => [k, (v * height) / standardBody.height]),
      )
      for (const neckline of shapes.neckline.enum) {
        const p = buildGarment({ top, neckline }, body)
        expect(checkPattern(p).errors).toEqual([])
        expect(triangulate(p).positions.every(Number.isFinite)).toBeTrue()
      }
    }
})

test('maximum tier count, gather and length keep a bounded hem and mesh', () => {
  const p = buildGarment({ bottom: 'SkirtLevels', levels: 6, gather: 2, length: 2 })
  expect(checkPattern(p).ok).toBeTrue()
  expect(p.panels['tier-6-1']!.edges[2]!.length() * 2).toBeCloseTo(6.4)
  const mesh = triangulate(p)
  expect(mesh.flat.length).toBeLessThan(10000)
  expect(mesh.ranges).toHaveLength(12)
  expect(mesh.positions.every(Number.isFinite)).toBeTrue()
  expect(new Set(mesh.index).size).toBe(mesh.flat.length)
  expect(mesh.stitches.every(([a, b]) => a >= 0 && b >= 0 && a < mesh.flat.length && b < mesh.flat.length)).toBeTrue()
})
