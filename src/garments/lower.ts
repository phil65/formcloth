import { arc, Component, iface, Interface, line, quad, type Point } from '../pattern/index.js'
import type { Garment } from '../format/shapes.js'
import { chain, cylinder, dimensions, join, piece, ring, tau, type Body } from './common.js'

function band(body: Body, g: Garment, fitted: boolean) {
  const { b, waist, height } = dimensions(body, g)
  const h = g.bandWidth ?? 0.045
  const hem = waist + (fitted ? (Math.max(0, b.hip - b.waist) * h) / b.hipDepth : 0)
  return trapeze(g, 'band', height, h, waist, hem, 2, true)
}
export const StraightWB = (body: Body = {}, g: Garment = {}) => band(body, g, false)
export const FittedWB = (body: Body = {}, g: Garment = {}) => band(body, g, true)

function trapeze(
  g: Garment,
  name: string,
  y: number,
  h: number,
  top: number,
  bottom: number,
  n: number,
  accent = false,
) {
  const a = top / n / 2,
    b = bottom / n / 2
  return ring(
    Array.from({ length: n }, (_, i) => {
      const edges = chain([-a, 0], [a, 0], [b, -h], [-b, -h], [-a, 0])
      const p = piece(name + '-' + (i + 1), edges, g, y, cylinder(2 * a, 2 * b, h, n, i), accent)
      return { p, left: [3], right: [1], bottom: 2 }
    }),
  )
}
function circle(body: Body, g: Garment, asymmetric: boolean) {
  const { waist, start } = dimensions(body, g)
  const h = g.length ?? 0.56
  const sweep = (g.flare ?? 0.75) * 180,
    r = waist / (tau * (g.flare ?? 0.75))
  return ring(
    [0, 1].map((i) => {
      const top = arc([0, r], r, -90 - sweep / 2, sweep)
      const hem = arc([0, r], r + h, -90 + sweep / 2, -sweep)
      const dip = (i ? 1 : -1) * 0.2 * h
      const bottom = asymmetric ? quad(hem.start, [0, -2 * (h + dip) - hem.start[1]], hem.end) : hem
      const p = piece(
        'circle-' + (i + 1),
        [top, line(top.end, hem.start), bottom, line(hem.end, top.start)],
        g,
        start,
        {
          ...cylinder(waist / 2, hem.length(), h, 2, i),
          arcRadius: r,
          radii: [waist / tau, waist / tau + h * 0.46],
        },
      )
      return { p, left: [3], right: [1], bottom: 2 }
    }),
  )
}
export const SkirtCircle = (body: Body = {}, g: Garment = {}) => circle(body, g, false)
export const AsymmSkirtCircle = (body: Body = {}, g: Garment = {}) => circle(body, g, true)

export function Skirt2(body: Body = {}, g: Garment = {}) {
  const { b, start, waist } = dimensions(body, g)
  return trapeze(g, 'skirt', start, g.length ?? 0.56, waist * (g.gather ?? 1.25), b.hip * 1.52, 2)
}
export function SkirtManyPanels(body: Body = {}, g: Garment = {}) {
  const { b, start, waist } = dimensions(body, g)
  return trapeze(g, 'gore', start, g.length ?? 0.62, waist, b.hip * 1.8, g.panels ?? 8)
}
export function PencilSkirt(body: Body = {}, g: Garment = {}) {
  const { b, start, waist } = dimensions(body, g)
  const a = waist / 4,
    d = (b.hip + (g.ease ?? 0.04)) / 4,
    h = g.length ?? 0.56,
    k = Math.min(b.hipDepth, h * 0.7)
  return ring(
    [0, 1].map((i) => {
      const edges = [
        line([-a, 0], [a, 0]),
        quad([a, 0], [d, -k * 0.5], [d, -k]),
        ...chain([d, -k], [0.9 * d, -h], [-0.9 * d, -h], [-d, -k]),
        quad([-d, -k], [-d, -k * 0.5], [-a, 0]),
      ]
      const p = piece('pencil-' + (i + 1), edges, g, start, cylinder(2 * a, 1.8 * d, h, 2, i))
      return { p, left: [4, 5], right: [1, 2], bottom: 3 }
    }),
  )
}
export function GodetSkirt(body: Body = {}, g: Garment = {}) {
  const { b, start, waist } = dimensions(body, g)
  const n = g.panels ?? 6,
    h = g.length ?? 0.62,
    k = h * 0.45
  const a = waist / n / 2,
    d = (b.hip + 0.08) / n / 2
  const c = new Component()
  const gores = Array.from({ length: n }, (_, i) =>
    piece(
      'gore-' + (i + 1),
      chain([-a, 0], [a, 0], [d, -k], [d, -h], [-d, -h], [-d, -k], [-a, 0]),
      g,
      start,
      cylinder(2 * a, 2 * d, h, n, i),
    ),
  )
  c.subs.push(...gores)
  const hem: Interface[] = []
  for (const [i, p] of gores.entries()) {
    const next = gores[(i + 1) % n]!
    const size = h - k,
      w = size * 0.32,
      l = Math.sqrt(size * size - w * w)
    const insert = piece(
      'godet-' + (i + 1),
      chain([0, 0], [w, -l], [-w, -l], [0, 0]),
      g,
      start - k,
      {
        ...cylinder(0.00001, 2 * w, l, n, i + 0.5),
        span: (tau / n) * 0.5,
        radii: [(d * n) / Math.PI, ((d + w) * n) / Math.PI],
      },
      true,
    )
    c.subs.push(insert)
    c.sew(iface(p, 1), iface(next, 5, true))
      .sew(iface(p, 2), iface(insert, 2, true))
      .sew(iface(insert, 0), iface(next, 4, true))
    hem.push(iface(p, 3, true), iface(insert, 1, true))
  }
  c.interfaces = { top: Interface.join(...gores.map((p) => iface(p, 0))), bottom: Interface.join(...hem) }
  return c
}
export function SkirtLevels(body: Body = {}, g: Garment = {}) {
  const { waist, start } = dimensions(body, g)
  const n = g.levels ?? 3,
    h = (g.length ?? 0.7) / n
  const c = new Component()
  // Spread the fullness budget across tiers so the last seams still gather.
  const growth = Math.min((g.gather ?? 1.22) * 1.08, Math.min(8, 8 / waist) ** (1 / n))
  let previous: Component | undefined,
    width = waist
  for (let i = 0; i < n; i++) {
    const top = width * Math.max(1, growth / 1.08)
    width *= growth
    const tier = trapeze(g, 'tier-' + (i + 1), start - h * i, h, top, width, 2, i % 2 === 1)
    c.subs.push(tier)
    if (previous) join(c, previous, tier)
    else c.interfaces.top = tier.interfaces.top!
    previous = tier
    c.interfaces.bottom = tier.interfaces.bottom!
  }
  return c
}

export function Pants(body: Body = {}, g: Garment = {}) {
  const { b, start, waist } = dimensions(body, g)
  if (start <= 0) throw new Error('Pants must start above the floor. Reduce topLength or bandWidth')
  const h = g.length ?? start - Math.min(0.108, start * 0.14),
    rise = Math.min(h * 0.78, b.rise + 0.025)
  const a = waist / 8,
    d = (b.thigh + (g.ease ?? 0.07)) / 4,
    w = d * 0.72
  const c = new Component()
  const parts = [0, 1, 2, 3].map((i) => {
    const side = i === 0 || i === 3 ? -1 : 1,
      outer = i % 2 === 0 ? -1 : 1
    const top: Point = [-a, 0],
      crotch: Point = [-d, -rise]
    const edges = [
      ...chain(top, [a, 0], [d, -rise], [w, -h], [-w, -h], crotch),
      quad(crotch, [-a * 0.88, -rise * 0.9], top),
    ]
    const p = piece('trouser-' + (i + 1), edges, g, start, {
      ...cylinder(2 * a, 2 * w, h, 2, i < 2 ? 0 : 1),
      leg: side * b.hip * 0.1,
      rise,
    })
    if (outer < 0) p.outline = p.outline.mirror().reverse()
    c.subs.push(p)
    return { p, ref: (edge: number, reverse = false) => iface(p, outer < 0 ? 5 - edge : edge, reverse) }
  })
  // Travel from outer to inner on the first half, then inner to outer on the second.
  const [lf, rf, rb, lb] = parts as [
    (typeof parts)[number],
    (typeof parts)[number],
    (typeof parts)[number],
    (typeof parts)[number],
  ]
  for (const [front, back] of [
    [lf, lb],
    [rf, rb],
  ] as const) {
    for (const i of [1, 2, 4]) c.sew(front.ref(i), back.ref(i, true))
  }
  for (const [left, right] of [
    [lf, rf],
    [rb, lb],
  ] as const)
    c.sew(left.ref(5), right.ref(5, true))
  c.interfaces = {
    top: Interface.join(...parts.map((p) => p.ref(0))),
    bottom: Interface.join(...parts.map((p) => p.ref(3, true))),
  }
  return c
}
