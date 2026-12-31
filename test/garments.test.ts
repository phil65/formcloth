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
