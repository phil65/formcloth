import { cross, distance, EdgeSequence, sub, type Edge, type Point, rad } from './edge.js'

export type Vec3 = [number, number, number]
export type Quaternion = [number, number, number, number]
export type Rotation = Vec3 | Quaternion
export function product([a, b, c, d]: Quaternion, [x, y, z, w]: Quaternion): Quaternion {
  return [
    d * x + a * w + b * z - c * y,
    d * y + b * w + c * x - a * z,
    d * z + c * w + a * y - b * x,
    d * w - a * x - b * y - c * z,
  ]
}
export function quaternion(r: Rotation): Quaternion {
  if (r.length === 4) return r
  const [x, y, z] = r.map((v) => (v * rad) / 2) as Vec3
  return product(product([Math.sin(x), 0, 0, Math.cos(x)], [0, Math.sin(y), 0, Math.cos(y)]), [
    0,
    0,
    Math.sin(z),
    Math.cos(z),
  ])
}
export function rotate3(v: Vec3, q: Quaternion): Vec3 {
  const [x, y, z] = product(product(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]])
  return [x, y, z]
}
export const plus = ([x, y, z]: Vec3, [a, b, c]: Vec3): Vec3 => [x + a, y + b, z + c]
/** Optional cylindrical rest placement. Widths and radii run from the top to the hem. */
export interface Wrap {
  widths: [number, number]
  radii: [number, number]
  length: number
  span: number
  angle: number
  arcRadius?: number
  aspect?: number
  shoulder?: number
  leg?: number
  rise?: number
}
export interface PanelOptions {
  pivot?: Point
  translation?: Vec3
  rotation?: Rotation
  label?: string
  seamAllowance?: number
  grainline?: number
  color?: string
  wrap?: Wrap
}
export function signedArea(p: Point[]) {
  return p.reduce((n, a, i) => n + cross(a, p[(i + 1) % p.length]!), 0) / 2
}
function intersects(a: Point, b: Point, c: Point, d: Point) {
  const dir = (p: Point, q: Point, r: Point) => Math.sign(cross(sub(q, p), sub(r, p)))
  const on = (p: Point, q: Point, r: Point) =>
    dir(p, q, r) === 0 && (p[0] - r[0]) * (q[0] - r[0]) <= 0 && (p[1] - r[1]) * (q[1] - r[1]) <= 0
  return (
    on(a, b, c) ||
    on(a, b, d) ||
    on(c, d, a) ||
    on(c, d, b) ||
    (dir(a, b, c) * dir(a, b, d) < 0 && dir(c, d, a) * dir(c, d, b) < 0)
  )
}
export class Panel {
  pivot: Point = [0, 0]
  translation: Vec3 = [0, 0, 0]
  rotation: Rotation = [0, 0, 0]
  label = 'body'
  seamAllowance = 0.01
  grainline = 90
  color = '#247e86'
  wrap?: Wrap
  outline: EdgeSequence
  constructor(
    public name: string,
    edges: Edge[] | EdgeSequence,
    options: PanelOptions = {},
  ) {
    this.outline = edges instanceof EdgeSequence ? edges : new EdgeSequence(edges)
    Object.assign(this, options)
  }
  get edges() {
    return this.outline.edges
  }
  bbox() {
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity
    for (const [x, y] of this.outline.linearize(0.002)) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
    }
    return { left, right, top, bottom, width: right - left, height: top - bottom }
  }
  area() {
    return Math.abs(signedArea(this.outline.linearize(0.001)))
  }
  isClosed() {
    return this.edges.length > 0 && this.edges.every((e, i) => distance(e.start, this.edges.at(i - 1)!.end) < 1e-7)
  }
  isSelfIntersecting() {
    const points = this.edges.flatMap((e) => (e.kind === 'line' ? [e.start] : e.linearize(0.004).slice(0, -1)))
    const n = points.length
    const segments = points
      .map((a, i) => {
        const b = points[(i + 1) % n]!
        return { i, a, b, min: Math.min(a[0], b[0]), max: Math.max(a[0], b[0]) }
      })
      .sort((a, b) => a.min - b.min)
    for (const [k, s] of segments.entries()) {
      for (let j = k + 1; j < n; j++) {
        const t = segments[j]!
        if (t.min > s.max) break
        const between = Math.abs(s.i - t.i)
        if (between === 1 || between === n - 1) continue
        if (intersects(s.a, s.b, t.a, t.b)) return true
      }
    }
    return false
  }
  position(point: Point): Vec3 {
    let [x, y] = sub(point, this.pivot),
      z = 0
    const w = this.wrap
    if (w) {
      const h = w.arcRadius === undefined ? -y : Math.hypot(x, y - w.arcRadius) - w.arcRadius
      const t = Math.max(0, Math.min(1, h / w.length))
      const lerp = ([a, b]: Point) => a + (b - a) * t
      const fraction =
        w.arcRadius === undefined ? x / lerp(w.widths) : (Math.atan2(x, w.arcRadius - y) * w.arcRadius) / w.widths[0]
      const angle = w.angle + fraction * w.span
      const radius = lerp(w.radii)
      x = Math.sin(angle) * radius * (w.aspect ?? 1)
      z = (Math.cos(angle) * radius) / (w.aspect ?? 1)
      y = -h
      if (w.shoulder) {
        const lift = Math.max(0, 1 - h / w.shoulder)
        const front = Math.cos(w.angle)
        x = x * (1 - lift) + front * point[0] * lift
        z =
          front * Math.max(Math.abs(z) * Math.min(1, h * 20), Math.min(1, Math.max(0, (h - 0.025) * 30)) * 0.104 * lift)
        y += 0.029 * lift
      }
      if (w.leg && w.rise) {
        const f = Math.max(0, 1 - h / w.rise)
        const side = Math.sign(w.leg),
          front = Math.cos(w.angle)
        const thigh = x + w.leg
        const phi = (side * Math.PI) / 4 + ((fraction * Math.PI) / 2) * front
        const pelvis = w.radii[0] * 2 * (1 + 0.3 * (1 - f))
        x = thigh * (1 - f) + Math.sin(phi) * pelvis * 1.12 * f
        z = z * (1 - f) + front * Math.cos(phi) * pelvis * 0.94 * f
      }
    }
    return plus(rotate3([x, y, z], quaternion(this.rotation)), this.translation)
  }
}
export const panel = (name: string, edges: Edge[], options?: PanelOptions) => new Panel(name, edges, options)
