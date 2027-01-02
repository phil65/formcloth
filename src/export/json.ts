import {
  Component,
  Panel,
  Interface,
  edgeOf,
  type Pattern,
  type PanelOptions,
  type EdgeRef,
  type Rotation,
} from '../pattern/index.js'

export function toJson(pattern: Pattern) {
  return JSON.stringify(pattern)
}

type DataPanel = PanelOptions & { name: string; outline: { edges: Parameters<typeof edgeOf>[0][] } }
type Face = { edges: EdgeRef[]; ruffle: number; flip: boolean }
const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n && Array.from(v).every(Number.isFinite)
const positive = (v: number) => Number.isFinite(v) && v > 0
const nonnegative = (v: number) => Number.isFinite(v) && v >= 0
function validEdge(e: Parameters<typeof edgeOf>[0]) {
  if (!record(e)) return false
  switch (e.kind) {
    case 'line':
      return vector(e.a, 2) && vector(e.b, 2)
    case 'quad':
      return vector(e.a, 2) && vector(e.c, 2) && vector(e.b, 2)
    case 'cubic':
      return vector(e.a, 2) && vector(e.c, 2) && vector(e.d, 2) && vector(e.b, 2)
    case 'arc':
      return vector(e.center, 2) && positive(e.radius) && Number.isFinite(e.angle) && Number.isFinite(e.sweep)
    default:
      return false
  }
}
function face(f: Face) {
  if (
    !record(f) ||
    !Array.isArray(f.edges) ||
    !f.edges.length ||
    (f.ruffle !== undefined && !positive(f.ruffle)) ||
    (f.flip !== undefined && typeof f.flip !== 'boolean')
  )
    throw new Error('Use stitch faces with nonempty edges, positive ruffle and boolean flip')
  for (const r of f.edges)
    if (
      !record(r) ||
      typeof r.panel !== 'string' ||
      !Number.isInteger(r.edge) ||
      r.edge < 0 ||
      (r.reverse !== undefined && typeof r.reverse !== 'boolean')
    )
      throw new Error('Use a panel name, zero-based edge index and optional boolean reverse')
  return new Interface(
    f.edges.map((r) => ({ ...r })),
    f.ruffle,
    f.flip,
  )
}
export function fromJson(input: unknown): Pattern {
  const value = typeof input === 'string' ? JSON.parse(input) : input
  if (!record(value)) throw new Error('Use a pattern object with panels and stitches')
  const { panels, stitches, body, meta } = value as {
    panels: Record<string, DataPanel>
    stitches: { a: Face; b: Face; ratio?: number }[]
    body: Pattern['body']
    meta: Pattern['meta']
  }
  if (
    !record(panels) ||
    !Array.isArray(stitches) ||
    (body !== undefined && !record(body)) ||
    (meta !== undefined && !record(meta))
  )
    throw new Error('Use a panels object, stitches array and optional body and meta objects')
  const c = new Component()
  for (const [key, p] of Object.entries(panels)) {
    if (!record(p) || !key || p.name !== key) throw new Error('Use the panel name as its key')
    const {
      pivot = [0, 0],
      translation = [0, 0, 0],
      rotation = [0, 0, 0],
      label = key,
      seamAllowance = 0.01,
      grainline = 90,
      color = '#247e86',
      wrap,
    } = p
    if (!Array.isArray(p.outline?.edges) || !p.outline.edges.length)
      throw new Error('Give each panel a nonempty outline.edges array')
    if (
      wrap !== undefined &&
      (!record(wrap) ||
        !vector(wrap.widths, 2) ||
        !wrap.widths.every(positive) ||
        !vector(wrap.radii, 2) ||
        !positive(wrap.length) ||
        !Number.isFinite(wrap.angle) ||
        !Number.isFinite(wrap.span) ||
        (wrap.aspect !== undefined && !positive(wrap.aspect)) ||
        (wrap.shoulder !== undefined && !nonnegative(wrap.shoulder)) ||
        (wrap.rise !== undefined && !nonnegative(wrap.rise)) ||
        [wrap.arcRadius, wrap.leg].some((v) => v !== undefined && !Number.isFinite(v)))
    )
      throw new Error(
        'Use finite wrap widths and radii pairs, span, angle and offsets with positive widths, length and aspect and nonnegative shoulder and rise',
      )
    if (vector(rotation, 4) && !rotation.some(Boolean)) throw new Error('Use a nonzero quaternion')
    if (!Number.isFinite(seamAllowance) || seamAllowance < 0)
      throw new Error('Use a finite nonnegative seamAllowance in metres')
    if (
      !vector(pivot, 2) ||
      !vector(translation, 3) ||
      !(vector(rotation, 3) || vector(rotation, 4)) ||
      !Number.isFinite(grainline) ||
      typeof label !== 'string' ||
      typeof color !== 'string'
    )
      throw new Error('Use finite panel transforms, string labels and colours')
    for (const e of p.outline.edges)
      if (!validEdge(e))
        throw new Error(
          'Use finite coordinate pairs for line(a,b), quad(a,c,b), cubic(a,c,d,b) or arc(center, positive radius, angle, sweep)',
        )
    c.subs.push(
      new Panel(key, p.outline.edges.map(edgeOf), {
        pivot: [...pivot],
        translation: [...translation],
        rotation: [...rotation] as Rotation,
        label,
        seamAllowance,
        grainline,
        color,
        wrap: wrap ? { ...wrap, widths: [...wrap.widths], radii: [...wrap.radii] } : undefined,
      }),
    )
  }
  for (const s of stitches) {
    if (!record(s) || (s.ratio !== undefined && !positive(s.ratio)))
      throw new Error('Use a stitch with faces a and b and an optional positive ratio')
    c.sew(face(s.a), face(s.b), s.ratio)
  }
  return c.assembly(body, meta ? { ...meta } : {})
}
