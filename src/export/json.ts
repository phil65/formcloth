import { Component, Panel, Interface, edgeOf, type Pattern, type PanelOptions, type EdgeRef } from '../pattern/index.js'

export function toJson(pattern: Pattern) {
  return JSON.stringify(pattern)
}

type DataPanel = PanelOptions & { name: string; outline: { edges: Parameters<typeof edgeOf>[0][] } }
type Face = { edges: EdgeRef[]; ruffle: number; flip: boolean }
export function fromJson(input: unknown): Pattern {
  const value = typeof input === 'string' ? JSON.parse(input) : input
  const { panels, stitches, body, meta } = value as {
    panels: Record<string, DataPanel>
    stitches: { a: Face; b: Face; ratio?: number }[]
    body: Pattern['body']
    meta: Pattern['meta']
  }
  const c = new Component()
  for (const [key, p] of Object.entries(panels)) {
    if (p.name !== key) throw new Error('Use the panel name as its key')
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
    const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(Number.isFinite)
    if (
      !vector(pivot, 2) ||
      !vector(translation, 3) ||
      !(vector(rotation, 3) || vector(rotation, 4)) ||
      !Number.isFinite(grainline) ||
      !Number.isFinite(seamAllowance) ||
      typeof label !== 'string' ||
      typeof color !== 'string'
    )
      throw new Error('Use finite panel transforms, string labels and colours')
    for (const e of p.outline.edges) {
      const valid =
        e.kind === 'arc'
          ? vector(e.center, 2) && [e.radius, e.angle, e.sweep].every(Number.isFinite)
          : vector(e.a, 2) && vector(e.b, 2) && (!('c' in e) || vector(e.c, 2)) && (!('d' in e) || vector(e.d, 2))
      if (!valid) throw new Error('Use finite numeric coordinates in line, quad, cubic and arc')
    }
    c.subs.push(
      new Panel(key, p.outline.edges.map(edgeOf), {
        pivot,
        translation,
        rotation,
        label,
        seamAllowance,
        grainline,
        color,
        wrap,
      }),
    )
  }
  const face = (f: Face) => new Interface(f.edges, f.ruffle, f.flip)
  for (const s of stitches) c.sew(face(s.a), face(s.b), s.ratio)
  return c.assembly(body, meta)
}
