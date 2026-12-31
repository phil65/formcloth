import { measures, type BodyMeasures, type Garment } from '../format/shapes.js'
import { Component, Interface, Panel, iface, line, type Point, type Wrap, type Edge } from '../pattern/index.js'

export const tau = 2 * Math.PI
export type Body = Partial<BodyMeasures>
export function dimensions(input: Body, g: Garment) {
  const b = measures(input)
  const waist = b.waist + (g.ease ?? 0.04)
  const band = g.waistband ? (g.bandWidth ?? 0.045) : 0
  const height =
    g.topLength !== undefined && g.top ? b.shoulderHeight - Math.max(g.topLength, b.armscyeDepth + 0.02) : b.waistHeight
  return { b, waist, band, height, start: height - band }
}
export function chain(...points: Point[]) {
  return points.slice(1).map((p, i) => line(points[i]!, p))
}
export function piece(name: string, edges: Edge[], g: Garment, y: number, wrap: Wrap, accent = false) {
  return new Panel(name, edges, {
    translation: [0, y, 0],
    label: name,
    seamAllowance: g.seamAllowance ?? 0.01,
    color: (accent && g.accent) || g.color || '#247e86',
    wrap,
  })
}
export function cylinder(width: number, hem: number, length: number, n: number, i: number): Wrap {
  const span = tau / n
  return {
    widths: [width, hem],
    radii: [width / span, hem / span],
    length,
    angle: span * (i + 0.5) - Math.PI / 2,
    span,
    aspect: 1.1,
  }
}
export function ring(parts: { p: Panel; right: number[]; left: number[]; bottom: number }[]) {
  const c = new Component(parts.map((s) => s.p))
  const join = (faces: Interface[]) => Interface.join(...faces)
  c.interfaces.top = join(parts.map(({ p }) => iface(p, 0)))
  c.interfaces.bottom = join(parts.map(({ p, bottom }) => iface(p, bottom, true)))
  for (const [i, s] of parts.entries()) {
    const next = parts[(i + 1) % parts.length]!
    c.sew(iface(s.p, s.right), iface(next.p, next.left, true))
  }
  return c
}
export function join(c: Component, upper: Component, lower: Component) {
  const a = upper.interfaces.bottom!,
    b = lower.interfaces.top!
  const panels = c.assembly().panels
  c.sew(a, b, a.length(panels) / b.length(panels))
}
