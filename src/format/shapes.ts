import { defined } from '../defined.js'

export interface BodyMeasures {
  height: number
  chest: number
  underbust: number
  waist: number
  hip: number
  neck: number
  shoulders: number
  arm: number
  inseam: number
  thigh: number
  upperArm: number
  waistHeight?: number
  shoulderHeight?: number
  armscyeDepth?: number
  hipDepth?: number
  rise?: number
}

export const standardBody: BodyMeasures = {
  height: 1.72,
  chest: 0.94,
  underbust: 0.82,
  waist: 0.76,
  hip: 0.99,
  neck: 0.37,
  shoulders: 0.41,
  arm: 0.59,
  inseam: 0.79,
  thigh: 0.56,
  upperArm: 0.3,
}
export function measures(input: Partial<BodyMeasures> = {}): Required<BodyMeasures> {
  const b = { ...standardBody, ...defined(input) }
  const waistHeight = b.waistHeight ?? b.height * 0.608
  const result = {
    ...b,
    waistHeight,
    shoulderHeight: b.shoulderHeight ?? b.height * 0.827,
    armscyeDepth: b.armscyeDepth ?? b.height * 0.122,
    hipDepth: b.hipDepth ?? b.height * 0.105,
    rise: b.rise ?? waistHeight - b.inseam,
  }
  for (const k of [
    ...Object.keys(standardBody),
    'waistHeight',
    'shoulderHeight',
    'armscyeDepth',
    'hipDepth',
    'rise',
  ] as (keyof BodyMeasures)[]) {
    if (!(result[k] > 0 && result[k] < 5 && Number.isFinite(result[k])))
      throw new Error(`body.${k} needs a positive length in metres below 5`)
  }
  if (result.shoulderHeight <= waistHeight + result.armscyeDepth)
    throw new Error('Shoulders are too low. Raise shoulderHeight above waistHeight + armscyeDepth')
  return result
}

export function chance(seed: string | number, name: string) {
  let h = 2166136261
  for (const c of JSON.stringify([seed, name])) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const choice = <const T extends string[]>(...values: T) => ({ type: 'string', enum: values }) as const
const length = (minimum: number, maximum: number, description: string) =>
  ({ type: 'number', minimum, maximum, description }) as const
const count = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum }) as const
export const shapes = {
  top: choice('Shirt', 'FittedShirt', 'Tee', 'strapless'),
  bottom: choice(
    'SkirtCircle',
    'AsymmSkirtCircle',
    'Skirt2',
    'SkirtManyPanels',
    'PencilSkirt',
    'GodetSkirt',
    'SkirtLevels',
    'Pants',
  ),
  waistband: choice('StraightWB', 'FittedWB'),
  neckline: choice('circle', 'v', 'square', 'trapezoid', 'curvy', 'boat'),
  collar: choice('stand', 'turtleneck', 'shirt-collar'),
  sleeve: {
    ...length(0, 1, 'Sleeve length in metres, 0 for sleeveless or at least 0.04'),
    anyOf: [{ const: 0 }, { minimum: 0.04 }],
  },
  length: length(0.12, 2, 'Lower garment length in metres'),
  topLength: length(0.25, 1, 'Shoulder to hem in metres'),
  bandWidth: length(0.015, 0.15, 'Waistband height in metres'),
  ease: length(0, 0.35, 'Extra circumference in metres'),
  flare: length(0.15, 1, 'Share of a full circle'),
  panels: count(3, 24),
  levels: count(2, 6),
  gather: length(1, 2, 'Fullness per gathered seam'),
  seamAllowance: length(0, 0.08, 'Cut margin in metres'),
  color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
  accent: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
} as const
type Value<T> = T extends { enum: readonly (infer V)[] } ? V : T extends { type: 'string' } ? string : number
export type Garment = { [K in keyof typeof shapes]?: Value<(typeof shapes)[K]> }
export const GARMENT_SCHEMA = {
  type: 'object',
  properties: shapes,
  additionalProperties: false,
  anyOf: ['top', 'waistband', 'bottom'].map((key) => ({ required: [key] })),
}
export interface Check {
  errors: string[]
  warnings: string[]
  ok: boolean
}
function help(s: (typeof shapes)[keyof Garment]) {
  if ('anyOf' in s) return '0 for sleeveless or a length from 0.04 to 1 m'
  if ('enum' in s) return s.enum.join(' | ')
  if ('pattern' in s) return 'a hex colour like #246780'
  return `${s.type} from ${s.minimum} to ${s.maximum}${'description' in s ? ' (' + s.description + ')' : ''}`
}
export function garmentGuide() {
  return [
    'Choose at least one of top, waistband and bottom. Combine top and bottom for a dress or jumpsuit.',
    ...Object.entries(shapes).map(([k, s]) => k + ' — ' + help(s)),
  ].join('\n')
}
export function checkGarment(value: unknown): Check {
  const errors: string[] = [],
    warnings: string[] = []
  if (!value || typeof value !== 'object' || Array.isArray(value))
    errors.push('Expected an object. Write { top: "Tee" }')
  else {
    const g = value as Garment
    if (!g.top && !g.bottom && !g.waistband) errors.push('Nothing to draft. Add top: Tee or bottom: Skirt2')
    for (const [k, v] of Object.entries(g)) {
      if (v === undefined) continue
      if (!Object.hasOwn(shapes, k)) {
        errors.push(`Unknown field "${k}". Remove it or use ${Object.keys(shapes).join(', ')}`)
        continue
      }
      const s = shapes[k as keyof Garment]
      const valid =
        'enum' in s
          ? (s.enum as readonly unknown[]).includes(v)
          : 'pattern' in s
            ? typeof v === 'string' && new RegExp(s.pattern).test(v)
            : typeof v === 'number' &&
              v >= s.minimum &&
              v <= s.maximum &&
              (!('anyOf' in s) || v === s.anyOf[0].const || v >= s.anyOf[1].minimum) &&
              (s.type === 'number' || Number.isInteger(v))
      if (!valid) errors.push(`Invalid ${k}. Write ${help(s)}`)
    }
    if (!g.top || g.top === 'strapless')
      for (const k of ['neckline', 'collar', 'sleeve'] as const)
        if (g[k] !== undefined) warnings.push(`${k} needs shoulders. Omit it or use top: Shirt`)
    if (g.length !== undefined && !g.bottom) warnings.push('length needs a bottom. Use topLength for a shirt')
    if (g.topLength !== undefined && !g.top) warnings.push('topLength needs a top. Use length for a skirt')
    if (g.gather !== undefined && g.bottom !== 'Skirt2' && g.bottom !== 'SkirtLevels')
      warnings.push('gather is unused. Use bottom: SkirtLevels or omit gather')
    if (g.flare !== undefined && g.bottom !== 'SkirtCircle' && g.bottom !== 'AsymmSkirtCircle')
      warnings.push('flare is unused. Use bottom: SkirtCircle or omit flare')
    if (g.bandWidth !== undefined && !g.waistband) warnings.push('bandWidth needs a band. Add waistband: StraightWB')
    if (g.levels && g.bottom !== 'SkirtLevels')
      warnings.push('levels is unused. Write bottom: SkirtLevels or omit levels')
    if (g.panels && g.bottom !== 'SkirtManyPanels' && g.bottom !== 'GodetSkirt')
      warnings.push('panels is unused. Write bottom: SkirtManyPanels or omit panels')
  }
  return { ok: !errors.length, errors, warnings }
}
