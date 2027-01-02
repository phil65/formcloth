import type { Wrap } from '../pattern/index.js'

export const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
export const vector = (v: unknown, n: number) =>
  Array.isArray(v) && v.length === n && Array.from(v).every(Number.isFinite)
export const positive = (v: number) => Number.isFinite(v) && v > 0
const nonnegative = (v: number) => Number.isFinite(v) && v >= 0

export const WRAP_RULE =
  'Use finite wrap widths and radii pairs, span, angle and offsets with positive widths, length and aspect and nonnegative shoulder and rise'
/** One rule for the JSON reader and checkPattern, so a checked pattern can be read back. */
export const validWrap = (wrap: Wrap) =>
  record(wrap) &&
  vector(wrap.widths, 2) &&
  wrap.widths.every(positive) &&
  vector(wrap.radii, 2) &&
  positive(wrap.length) &&
  Number.isFinite(wrap.angle) &&
  Number.isFinite(wrap.span) &&
  (wrap.aspect === undefined || positive(wrap.aspect)) &&
  [wrap.shoulder, wrap.rise].every((v) => v === undefined || nonnegative(v)) &&
  [wrap.arcRadius, wrap.leg].every((v) => v === undefined || Number.isFinite(v))
