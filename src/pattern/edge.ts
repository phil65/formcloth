export type Point = [number, number]
export const rad = Math.PI / 180
export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const mul = (a: Point, s: number): Point => [a[0] * s, a[1] * s]
export const distance = (a: Point, b: Point) => Math.hypot(...sub(a, b))
const unit = (p: Point) => mul(p, 1 / (Math.hypot(...p) || 1))
const mix = (a: Point, b: Point, t: number) => add(a, mul(sub(b, a), t))
export const normal = ([x, y]: Point): Point => [-y, x]
export const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]
const polar = (angle: number): Point => [Math.cos(rad * angle), Math.sin(rad * angle)]
type Transform = (p: Point) => Point
abstract class Shape {
  abstract map(f: Transform): Edge | EdgeSequence
  translate(d: Point) {
    return this.map((p) => add(p, d))
  }
  rotate(degrees: number, center: Point = [0, 0]) {
    const [c, s] = polar(degrees)
    return this.map((p) => {
      const [x, y] = sub(p, center)
      return add(center, [c * x - s * y, s * x + c * y])
    })
  }
  mirror(axis: 'x' | 'y' = 'y') {
    return this.map(([x, y]) => (axis === 'y' ? [-x, y] : [x, -y]))
  }
  scale(factor: number, center: Point = [0, 0]) {
    return this.map((p) => mix(center, p, factor))
  }
}
export abstract class Edge extends Shape {
  abstract kind: 'line' | 'quad' | 'cubic' | 'arc'
  abstract pointAt(t: number): Point
  abstract derivative(t: number): Point
  abstract map(f: Transform): Edge
  abstract split(t: number): [Edge, Edge]
  abstract reverse(): Edge
  override translate(d: Point) {
    return super.translate(d) as Edge
  }
  override rotate(d: number, c?: Point) {
    return super.rotate(d, c) as Edge
  }
  override mirror(a?: 'x' | 'y') {
    return super.mirror(a) as Edge
  }
  override scale(s: number, c?: Point) {
    return super.scale(s, c) as Edge
  }
  get start() {
    return this.pointAt(0)
  }
  get end() {
    return this.pointAt(1)
  }
  tangentAt(t: number) {
    return unit(this.derivative(t))
  }
  // Adaptive Simpson integration of speed, including curves with stationary points.
  length(to = 1): number {
    const speed = (t: number) => Math.hypot(...this.derivative(t))
    function integrate(a: number, b: number, l: number, m: number, r: number, depth: number): number {
      const c = (a + b) / 2,
        u = speed((a + c) / 2),
        v = speed((b + c) / 2)
      const fine = ((l + 4 * u + 2 * m + 4 * v + r) * (b - a)) / 12
      const error = fine - ((l + 4 * m + r) * (b - a)) / 6
      return depth === 0 || Math.abs(error) < 1e-10
        ? fine + error / 15
        : integrate(a, c, l, u, m, depth - 1) + integrate(c, b, m, v, r, depth - 1)
    }
    return integrate(0, to, speed(0), speed(to / 2), speed(to), 14)
  }
  parameter(fraction: number) {
    if (this.kind === 'line' || this.kind === 'arc' || fraction <= 0 || fraction >= 1) return fraction
    const target = this.length() * fraction
    let lo = 0,
      hi = 1,
      t = fraction
    for (let i = 0; i < 24; i++) {
      const error = this.length(t) - target
      if (Math.abs(error) < 1e-9) break
      if (error > 0) hi = t
      else lo = t
      const next = t - error / Math.hypot(...this.derivative(t))
      t = next > lo && next < hi ? next : (lo + hi) / 2
    }
    return t
  }
  linearize(step = 0.005): Point[] {
    const n = segments(this.length(), step)
    return Array.from({ length: n + 1 }, (_, i) => this.pointAt(i / n))
  }
  offset(amount: number, step = 0.005): Edge | EdgeSequence {
    return polyOffset(this.linearize(step), amount, false)
  }
}
function segments(length: number, step: number) {
  if (!(step > 0) || !Number.isFinite(length) || length / step > 1000000)
    throw new RangeError('Use finite edges and a positive sampling step')
  return Math.max(1, Math.ceil(length / step))
}
export class LineEdge extends Edge {
  kind = 'line' as const
  constructor(
    public a: Point,
    public b: Point,
  ) {
    super()
  }
  pointAt(t: number) {
    return mix(this.a, this.b, t)
  }
  derivative() {
    return sub(this.b, this.a)
  }
  length(to = 1) {
    return distance(this.a, this.b) * to
  }
  split(t: number): [LineEdge, LineEdge] {
    const m = this.pointAt(t)
    return [line(this.a, m), line(m, this.b)]
  }
  map(f: Transform) {
    return line(f(this.a), f(this.b))
  }
  reverse() {
    return line(this.b, this.a)
  }
  offset(amount: number) {
    return this.translate(mul(normal(this.tangentAt(0)), amount))
  }
}
export class QuadBezierEdge extends Edge {
  kind = 'quad' as const
  constructor(
    public a: Point,
    public c: Point,
    public b: Point,
  ) {
    super()
  }
  pointAt(t: number) {
    return mix(mix(this.a, this.c, t), mix(this.c, this.b, t), t)
  }
  derivative(t: number) {
    return mul(mix(sub(this.c, this.a), sub(this.b, this.c), t), 2)
  }
  split(t: number): [QuadBezierEdge, QuadBezierEdge] {
    const m = this.pointAt(t)
    return [quad(this.a, mix(this.a, this.c, t), m), quad(m, mix(this.c, this.b, t), this.b)]
  }
  map(f: Transform) {
    return quad(f(this.a), f(this.c), f(this.b))
  }
  reverse() {
    return quad(this.b, this.c, this.a)
  }
}
export class CubicBezierEdge extends Edge {
  kind = 'cubic' as const
  constructor(
    public a: Point,
    public c: Point,
    public d: Point,
    public b: Point,
  ) {
    super()
  }
  pointAt(t: number) {
    return mix(quad(this.a, this.c, this.d).pointAt(t), quad(this.c, this.d, this.b).pointAt(t), t)
  }
  derivative(t: number) {
    return mul(quad(sub(this.c, this.a), sub(this.d, this.c), sub(this.b, this.d)).pointAt(t), 3)
  }
  split(t: number): [CubicBezierEdge, CubicBezierEdge] {
    const m = this.pointAt(t),
      l = mix(this.a, this.c, t),
      r = mix(this.d, this.b, t),
      k = mix(this.c, this.d, t)
    return [cubic(this.a, l, mix(l, k, t), m), cubic(m, mix(k, r, t), r, this.b)]
  }
  map(f: Transform) {
    return cubic(f(this.a), f(this.c), f(this.d), f(this.b))
  }
  reverse() {
    return cubic(this.b, this.d, this.c, this.a)
  }
}
export class ArcEdge extends Edge {
  kind = 'arc' as const
  constructor(
    public center: Point,
    public radius: number,
    public angle: number,
    public sweep: number,
  ) {
    super()
  }
  pointAt(t: number) {
    return add(this.center, mul(polar(this.angle + t * this.sweep), this.radius))
  }
  derivative(t: number) {
    return mul(normal(sub(this.pointAt(t), this.center)), this.sweep * rad)
  }
  length(to = 1) {
    return Math.abs(this.sweep * rad * this.radius) * to
  }
  split(t: number): [ArcEdge, ArcEdge] {
    return [
      arc(this.center, this.radius, this.angle, this.sweep * t),
      arc(this.center, this.radius, this.angle + this.sweep * t, this.sweep * (1 - t)),
    ]
  }
  map(f: Transform): ArcEdge {
    const c = f(this.center),
      u = sub(f(this.start), c),
      v = sub(f(add(this.center, normal(sub(this.start, this.center)))), c)
    return arc(c, Math.hypot(...u), Math.atan2(u[1], u[0]) / rad, this.sweep * Math.sign(cross(u, v)))
  }
  reverse() {
    return arc(this.center, this.radius, this.angle + this.sweep, -this.sweep)
  }
  offset(amount: number) {
    return arc(this.center, this.radius - Math.sign(this.sweep) * amount, this.angle, this.sweep)
  }
}
export const line = (a: Point, b: Point) => new LineEdge(a, b)
export const quad = (a: Point, c: Point, b: Point) => new QuadBezierEdge(a, c, b)
export const cubic = (a: Point, c: Point, d: Point, b: Point) => new CubicBezierEdge(a, c, d, b)
export const arc = (center: Point, radius: number, angle: number, sweep: number) =>
  new ArcEdge(center, radius, angle, sweep)
export function edgeOf(e: LineEdge | QuadBezierEdge | CubicBezierEdge | ArcEdge): Edge {
  switch (e.kind) {
    case 'line':
      return line(e.a, e.b)
    case 'quad':
      return quad(e.a, e.c, e.b)
    case 'cubic':
      return cubic(e.a, e.c, e.d, e.b)
    case 'arc':
      return arc(e.center, e.radius, e.angle, e.sweep)
    default:
      throw new Error('Use line, quad, cubic or arc')
  }
}
export class EdgeSequence extends Shape {
  constructor(public edges: Edge[]) {
    super()
  }
  get start() {
    return this.edges[0]!.start
  }
  get end() {
    return this.edges.at(-1)!.end
  }
  length() {
    return this.edges.reduce((n, e) => n + e.length(), 0)
  }
  locate(t: number) {
    let remaining = t * this.length()
    for (const [i, e] of this.edges.entries()) {
      const l = e.length()
      if (l >= remaining || i === this.edges.length - 1) return { i, e, u: e.parameter(Math.min(1, remaining / l)) }
      remaining -= l
    }
    throw new Error('Add edges to the sequence')
  }
  pointAt(t: number) {
    const { e, u } = this.locate(t)
    return e.pointAt(u)
  }
  tangentAt(t: number) {
    const { e, u } = this.locate(t)
    return e.tangentAt(u)
  }
  split(t: number): [EdgeSequence, EdgeSequence] {
    const { i, e, u } = this.locate(t),
      [a, b] = e.split(u)
    return [
      new EdgeSequence([...this.edges.slice(0, i), ...(u > 1e-10 ? [a] : [])]),
      new EdgeSequence([...(u < 1 - 1e-10 ? [b] : []), ...this.edges.slice(i + 1)]),
    ]
  }
  linearize(step = 0.005) {
    return this.edges.flatMap((e, i) => e.linearize(step).slice(i ? 1 : 0))
  }
  reverse() {
    return new EdgeSequence(this.edges.map((e) => e.reverse()).reverse())
  }
  map(f: Transform) {
    return new EdgeSequence(this.edges.map((e) => e.map(f)))
  }
  override translate(d: Point) {
    return super.translate(d) as EdgeSequence
  }
  override rotate(d: number, c?: Point) {
    return super.rotate(d, c) as EdgeSequence
  }
  override mirror(a?: 'x' | 'y') {
    return super.mirror(a) as EdgeSequence
  }
  override scale(s: number, c?: Point) {
    return super.scale(s, c) as EdgeSequence
  }
  offset(amount: number, step = 0.005) {
    const points = [
      this.start,
      ...this.edges.flatMap((e) => (e.kind === 'line' ? [e.end] : e.linearize(step).slice(1))),
    ]
    return polyOffset(points, amount, distance(this.start, this.end) < 1e-7)
  }
  edgeAt(index: number) {
    const edge = this.edges[index]
    if (!edge) throw new Error('Use an existing zero-based edge index')
    return edge
  }
  cutIntoEdge(index: number, from: number, to: number, cut: EdgeSequence) {
    const replacement = cutIntoEdge(this.edgeAt(index), from, to, cut)
    return new EdgeSequence(this.edges.toSpliced(index, 1, ...replacement.edges))
  }
  insertDart(index: number, at: number, width: number, depth: number) {
    const replacement = insertDart(this.edgeAt(index), at, width, depth)
    return new EdgeSequence(this.edges.toSpliced(index, 1, ...replacement.edges))
  }
}
function polyOffset(points: Point[], amount: number, closed: boolean) {
  if (closed) points.pop()
  const dirs = points.map((p, i) => normal(unit(sub(points[(i + 1) % points.length]!, p))))
  const shifted = points.map((p, i) => {
    const a = dirs.at(i - 1)!,
      b = dirs[i]!
    if (!closed && (i === 0 || i === points.length - 1)) return add(p, mul(i ? a : b, amount))
    return add(p, mul(add(a, b), amount / Math.max(0.125, 1 + a[0] * b[0] + a[1] * b[1])))
  })
  if (closed) shifted.push(shifted[0]!)
  return new EdgeSequence(shifted.slice(1).map((p, i) => line(shifted[i]!, p)))
}
/** Replace the interval [from,to] in arc-length fractions with a path fitted to its chord. */
export function cutIntoEdge(edge: Edge, from: number, to: number, cut: EdgeSequence) {
  if (!(from >= 0 && to <= 1 && from < to)) throw new Error('Use 0 <= from < to <= 1')
  const a = edge.split(edge.parameter(from))[0],
    b = edge.split(edge.parameter(to))[1]
  const vector = sub(b.start, a.end),
    base = sub(cut.end, cut.start)
  if (!Math.hypot(...base)) throw new Error('Use an open cut')
  const fitted = cut
    .translate(mul(cut.start, -1))
    .scale(Math.hypot(...vector) / Math.hypot(...base))
    .rotate((Math.atan2(vector[1], vector[0]) - Math.atan2(base[1], base[0])) / rad)
    .translate(a.end)
  return new EdgeSequence([...(from ? [a] : []), ...fitted.edges, ...(to < 1 ? [b] : [])])
}
export function insertDart(edge: Edge, at: number, width: number, depth: number) {
  const half = width / (2 * edge.length())
  return cutIntoEdge(
    edge,
    at - half,
    at + half,
    new EdgeSequence([line([0, 0], [width / 2, depth]), line([width / 2, depth], [width, 0])]),
  )
}
