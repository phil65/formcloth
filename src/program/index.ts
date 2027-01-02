import { CodeError as ScriptError, generatorOf } from 'madmanscript'
import { chance, measures, type BodyMeasures } from '../format/shapes.js'
import { fromJson } from '../export/json.js'
import { checkPattern } from '../check/index.js'
import {
  ArcEdge,
  CubicBezierEdge,
  QuadBezierEdge,
  distance,
  type PanelOptions,
  type Pattern,
  type Point,
} from '../pattern/index.js'

export class CodeError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly kind: 'read' | 'run' | 'endless' = 'run',
  ) {
    super(`Line ${line}: ${message}`)
    this.name = 'CodeError'
  }
}
export interface ProgramOptions {
  seed?: number | string
  set?: Record<string, unknown>
  timeout?: number
  maxBytes?: number
}
export interface ProgramResult {
  pattern: Pattern
  meta: Record<string, unknown>
  options: Record<string, unknown>
  logs: string[]
}
export type { Dice } from 'madmanscript'

const curves = {
  line: (a: Point, b: Point) => ({ kind: 'line' as const, a, b }),
  quad: (a: Point, c: Point, b: Point) => ({ kind: 'quad' as const, a, c, b }),
  cubic: (a: Point, c: Point, d: Point, b: Point) => ({ kind: 'cubic' as const, a, c, d, b }),
  arc: (center: Point, radius: number, angle: number, sweep: number) => ({
    kind: 'arc' as const,
    center,
    radius,
    angle,
    sweep,
  }),
}
type DraftEdge = ReturnType<(typeof curves)[keyof typeof curves]>
const panel = (name: string, edges: DraftEdge[], settings: PanelOptions = {}) => ({
  ...settings,
  name,
  outline: { edges },
})
type DraftPanel = ReturnType<typeof panel>
const iface = (p: string | DraftPanel, indices: number | number[], flip: boolean = false, ruffle: number = 1) => {
  const name = typeof p === 'string' ? p : p.name
  const list = Array.isArray(indices) ? indices : [indices]
  return { edges: list.map((edge: number) => ({ panel: name, edge })), flip, ruffle }
}
type Face = ReturnType<typeof iface>
const stitch = (a: Face, b: Face, ratio: number = 1) => ({ a, b, ratio })
const functions = {
  ...curves,
  panel,
  iface,
  stitch,
  pattern: (panels: DraftPanel[], stitches: ReturnType<typeof stitch>[] = []) => ({ panels, stitches }),
}
export type ProgramHelpers = typeof functions

const bytes = (s: string) => new TextEncoder().encode(s).length
export async function runProgram(
  source: string,
  body: Partial<BodyMeasures> = {},
  settings: ProgramOptions = {},
): Promise<ProgramResult> {
  const { seed = 0, timeout = 500, maxBytes = 256000, set = {} } = settings
  if (!Number.isFinite(timeout) || timeout <= 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new CodeError('Use positive timeout and maxBytes', 1, 'read')
  if (bytes(source) > Math.min(maxBytes, 150000))
    throw new CodeError('Program exceeds the source byte limit. Shorten it', 1, 'read')
  const input = measures(body)
  // A finished draft has no source location.
  const line = 1
  try {
    const file = generatorOf(source, { timeout, most: maxBytes, functions })
    const constants = await file.constants(['meta', 'options'])
    let logs: string[] = []
    const draft = (await file.make(input, (name) => chance(seed, name), {
      settings: set,
      log: (lines) => {
        logs = [...lines]
      },
    })) as ReturnType<typeof functions.pattern>
    // The generator limits each call separately. Keep the combined output limit too.
    if (bytes(JSON.stringify({ ...constants, draft })) > maxBytes)
      throw new CodeError('Output exceeds the byte limit. Return fewer pieces or smaller exports', line)
    if (!Array.isArray(draft?.panels) || !draft.panels.length || !Array.isArray(draft.stitches))
      throw new CodeError('Return pattern([panel(...)], [stitch(...)])', line)
    const exported = (name: 'meta' | 'options') => {
      const value = constants[name]
      if (value === undefined) return {}
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new CodeError('Export meta and options as objects', file.lineOf(name) ?? line)
      return value as Record<string, unknown>
    }
    const meta = exported('meta')
    const options = exported('options')
    if (draft.panels.length > 128) throw new CodeError('Return at most 128 panels', line)
    for (const p of draft.panels)
      if (!p || typeof p.name !== 'string' || !p.name) throw new CodeError('Give every panel a name', line)
    const panels = Object.fromEntries(draft.panels.map((p) => [p.name, p]))
    if (Object.keys(panels).length !== draft.panels.length) throw new CodeError('Give every panel a unique name', line)
    const pattern = fromJson({ panels, stitches: draft.stitches, meta, body: input })
    // Bound the entire draft before integrating even the first Bezier.
    const pieces = Object.values(pattern.panels)
    for (const p of pieces) {
      if (!p.edges.length || p.edges.length > 512) throw new CodeError('Use 1 to 512 edges per panel', line)
      if ([...p.translation, ...p.pivot].some((v) => Math.abs(v) > 100))
        throw new CodeError('Keep translation and pivot coordinates within 100 m', line)
      if (p.seamAllowance > 1) throw new CodeError('Use a seamAllowance of at most 1 m', line)
      const w = p.wrap
      if (w) {
        const dimensions = [...w.widths, ...w.radii, w.length, w.arcRadius, w.leg, w.rise, w.shoulder]
        if (dimensions.some((v) => v !== undefined && Math.abs(v) > 100))
          throw new CodeError('Keep wrap dimensions and offsets within 100 m', line)
        // Placement scales one radius by aspect and the other by its reciprocal.
        if (w.aspect !== undefined && (w.aspect < 0.01 || w.aspect > 100))
          throw new CodeError('Use a wrap aspect between 0.01 and 100', line)
      }
      for (const e of p.edges) {
        const points =
          e instanceof ArcEdge
            ? [e.center, e.start, e.end]
            : e instanceof CubicBezierEdge
              ? [e.a, e.c, e.d, e.b]
              : e instanceof QuadBezierEdge
                ? [e.a, e.c, e.b]
                : [e.start, e.end]
        if (
          points.some(([x, y]) => !(Math.abs(x) <= 100 && Math.abs(y) <= 100)) ||
          (e instanceof ArcEdge && e.radius > 100)
        )
          throw new CodeError('Keep coordinates, control points and radii within 100 m', line)
        if (
          !(e instanceof ArcEdge) &&
          points.reduce((sum, pt, i) => (i ? sum + distance(points[i - 1]!, pt) : sum), 0) > 60
        )
          throw new CodeError('Keep each control polygon within 60 m', line)
      }
    }
    let perimeter = 0
    for (const p of pieces) {
      let length = 0
      for (const e of p.edges) {
        const l = e.length()
        if (!(l < 12)) throw new CodeError('Keep each edge below 12 m', line)
        length += l
      }
      perimeter += length
      if (perimeter > 100 || length > 20)
        throw new CodeError('Keep panel perimeters below 20 m each and 100 m in total', line)
    }
    const check = checkPattern(pattern)
    if (!check.ok) throw new CodeError(check.errors.join('\n'), line)
    return { pattern, meta, options, logs }
  } catch (e) {
    if (e instanceof CodeError) throw e
    if (e instanceof ScriptError) throw new CodeError(e.message, e.line ?? line, e.kind)
    throw new CodeError(String(e), line)
  }
}
