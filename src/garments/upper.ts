import { Component, Interface, iface, line, quad, cubic, insertDart, type Point, type Edge } from '../pattern/index.js'
import { measures, type Garment } from '../format/shapes.js'
import { chain, cylinder, dimensions, piece, type Body } from './common.js'

export function neckline(style: Garment['neckline'], w: number, d: number): Edge[] {
  const a: Point = [-w, 0],
    b: Point = [w, 0]
  switch (style) {
    case 'v':
      return chain(a, [0, -d], b)
    case 'square':
      return chain(a, [-w, -d], [w, -d], b)
    case 'trapezoid':
      return chain(a, [-w * 0.68, -d], [w * 0.68, -d], b)
    case 'boat':
      return [quad(a, [0, -d * 0.72], b)]
    case 'curvy':
      return [
        cubic(a, [-w, -d], [-w * 0.4, -d * 1.35], [0, -d * 0.68]),
        cubic([0, -d * 0.68], [w * 0.4, -d * 1.35], [w, -d], b),
      ]
    default:
      return [cubic(a, [-w, (-d * 4) / 3], [w, (-d * 4) / 3], b)]
  }
}
export function Collar(body: Body = {}, g: Garment = {}, width = measures(body).neck + 0.07) {
  const b = measures(body),
    lapel = g.collar === 'shirt-collar'
  const h = g.collar === 'turtleneck' ? 0.14 : lapel ? 0.078 : 0.045
  const w = width / 2,
    t = lapel ? w + 0.055 : w
  const edges = chain([-t, 0], [t, 0], [w, -h], [-w, -h], [-t, 0])
  const p = piece(
    'collar',
    edges,
    g,
    b.shoulderHeight + h - 0.004,
    { ...cylinder(t * 2, width, h, 1, 0), angle: lapel ? Math.PI : Math.PI / 2, aspect: 1 },
    true,
  )
  const c = new Component([p], { bottom: iface(p, 2, true), top: iface(p, 0) })
  if (!lapel) c.sew(iface(p, 1), iface(p, 3, true))
  return c
}

export function Sleeve(body: Body = {}, g: Garment = {}, side: 1 | -1 = 1, armhole?: number) {
  const b = measures(body),
    w = (b.upperArm + (g.ease ?? 0.085)) / 2
  const h = g.sleeve || b.arm * 0.42
  const cap = Math.min(h * 0.72, Math.sqrt(Math.max(0, (armhole ?? b.armscyeDepth) ** 2 - w * w)) * 0.88)
  const cuff = w * (h > 0.32 ? 0.76 : 0.96)
  const left: Point = [-w, -cap],
    right: Point = [w, -cap]
  const p = piece(
    side > 0 ? 'left-sleeve' : 'right-sleeve',
    [
      quad(left, [-w * 0.5, 0], [0, 0]),
      quad([0, 0], [w * 0.5, 0], right),
      ...chain(right, [cuff, -h], [-cuff, -h], left),
    ],
    g,
    b.shoulderHeight - 0.04,
    {
      ...cylinder(2 * w, 2 * cuff, h, 1, 0),
      angle: (side * Math.PI) / 2,
      aspect: 1,
    },
  )
  p.translation[0] = side * b.shoulders * 0.47
  p.rotation = [0, 0, side * 32]
  return new Component([p], { top: iface(p, [0, 1]), bottom: iface(p, 3, true) }).sew(iface(p, 2), iface(p, 4, true))
}

function bodice(body: Body, g: Garment, fitted: boolean, bare = false) {
  const { b, waist, height } = dimensions(body, g)
  const chest = b.chest + (g.ease ?? (fitted ? 0.055 : 0.115))
  const a = chest / 4,
    s = Math.min(b.shoulders / 2, a * 0.95),
    w = Math.min(s * 0.77, b.neck * (g.neckline === 'boat' ? 0.36 : 0.234))
  const depth = b.armscyeDepth
  const y = b.shoulderHeight - (bare ? depth : 0)
  const h = y - height + (g.topLength === undefined && !g.bottom && !g.waistband && !fitted ? 0.145 : 0)
  const drop = Math.min(0.028, depth * 0.14)
  const neckDepth = Math.min(0.09, depth * 0.43, h * 0.35)
  const d = (fitted || g.bottom || g.waistband ? waist : chest) / 4
  const dart = fitted ? Math.min(0.032, d * 0.2) : 0
  const edge = d + dart / 2
  const halves = [0, 1].map((i) => {
    const opening = bare
      ? [line([-a, 0], [a, 0])]
      : neckline(i ? 'circle' : g.neckline, w, i ? neckDepth * (0.032 / 0.09) : neckDepth)
    if (!bare && !i && g.collar === 'shirt-collar' && opening.length % 2) {
      const middle = Math.floor(opening.length / 2)
      opening.splice(middle, 1, ...opening[middle]!.split(0.5))
    }
    const cap = opening.length
    const right: Point = [a, bare ? 0 : -depth],
      left: Point = [-a, right[1]]
    const hem = line([edge, -h], [-edge, -h])
    const edges: Edge[] = [...opening]
    if (!bare) edges.push(line([w, 0], [s, -drop]), quad([s, -drop], [s * 0.88, -depth * 0.85], right))
    const side = edges.length
    edges.push(line(right, hem.start))
    const k = edges.length
    if (dart) edges.push(...insertDart(hem, 0.5, dart, -Math.min(0.14, h * 0.62)).edges)
    else edges.push(hem)
    const other = edges.length
    edges.push(line(hem.end, left))
    if (!bare) edges.push(quad(left, [-s * 0.88, -depth * 0.85], [-s, -drop]), line([-s, -drop], [-w, 0]))
    const p = piece(i ? 'back' : 'front', edges, g, y, {
      ...cylinder(2 * a, 2 * edge, h, 2, i),
      shoulder: bare ? 0 : depth,
    })
    return {
      p,
      neck: iface(
        p,
        opening.map((_, j) => j),
      ),
      cap,
      side,
      k,
      other,
      hem: iface(p, dart ? [k, k + 3] : k, true),
    }
  })
  const c = new Component(
    halves.map((v) => v.p),
    { bottom: Interface.join(...halves.map((v) => v.hem)), top: Interface.join(...halves.map((v) => v.neck)) },
  )
  for (const [i, t] of halves.entries()) {
    const u = halves[1 - i]!
    c.sew(iface(t.p, t.side), iface(u.p, u.other, true))
    if (dart) c.sew(iface(t.p, t.k + 1), iface(t.p, t.k + 2, true))
    if (bare) continue
    c.sew(iface(t.p, t.cap), iface(u.p, u.other + 2, true))
    const arm = Interface.join(iface(t.p, t.cap + 1, true), iface(u.p, u.other + 1, true))
    c.interfaces[i ? 'right' : 'left'] = arm
    if (g.sleeve) {
      const len = arm.length(c.assembly().panels)
      const sleeve = Sleeve(b, g, i ? -1 : 1, len / 2)
      c.subs.push(sleeve)
      const seam = sleeve.interfaces.top!
      c.sew(arm, seam, len / seam.length(c.assembly().panels))
    }
  }
  if (!bare && g.collar) {
    let neck = c.interfaces.top!
    if (g.collar === 'shirt-collar') {
      const f = halves[0]!,
        mid = f.cap / 2
      neck = Interface.join(
        new Interface(f.neck.edges.slice(mid)),
        halves[1]!.neck,
        new Interface(f.neck.edges.slice(0, mid)),
      )
      c.interfaces.top = neck
    }
    const collar = Collar(b, g, neck.length(c.assembly().panels))
    c.subs.push(collar)
    c.sew(neck, collar.interfaces.bottom!)
  }
  return c
}
export const Shirt = (body: Body = {}, g: Garment = {}) => bodice(body, g, false)
export const FittedShirt = (body: Body = {}, g: Garment = {}) => bodice(body, g, true)
export const Tee = (body: Body = {}, g: Garment = {}) => Shirt(body, { ...g, sleeve: g.sleeve ?? 0.205 })
export const strapless = (body: Body = {}, g: Garment = {}) => bodice(body, g, true, true)
