import { Panel, plus, product, quaternion, rotate3, type Vec3, type Rotation } from './panel.js'
import { type Interface, stitch, type Stitch } from './interface.js'
import { measures, type BodyMeasures } from '../format/shapes.js'

export interface Pattern {
  panels: Record<string, Panel>
  stitches: Stitch[]
  meta: Record<string, unknown>
  body: Required<BodyMeasures>
}
export class Component {
  constructor(
    public subs: (Panel | Component)[] = [],
    public interfaces: Record<string, Interface> = {},
    public stitchingRules: Stitch[] = [],
  ) {}
  get panels(): Panel[] {
    return this.subs.flatMap((s) => (s instanceof Panel ? [s] : s.panels))
  }
  sew(a: Interface, b: Interface, ratio?: number) {
    this.stitchingRules.push(stitch(a, b, ratio))
    return this
  }
  translateBy(delta: Vec3) {
    for (const p of this.panels) p.translation = plus(p.translation, delta)
    return this
  }
  rotateBy(rotation: Rotation, origin: Vec3 = [0, 0, 0]) {
    const q = quaternion(rotation)
    for (const p of this.panels) {
      p.translation = plus(origin, rotate3(plus(p.translation, [-origin[0], -origin[1], -origin[2]]), q))
      p.rotation = product(q, quaternion(p.rotation))
    }
    return this
  }
  mirror() {
    for (const p of this.panels) {
      p.translation = [-p.translation[0], p.translation[1], p.translation[2]]
      p.outline = p.outline.mirror()
      p.pivot = [-p.pivot[0], p.pivot[1]]
      p.grainline = 180 - p.grainline
      const [x, y, z, w] = quaternion(p.rotation)
      p.rotation = [x, -y, -z, w]
      if (p.wrap) p.wrap = { ...p.wrap, angle: -p.wrap.angle, ...(p.wrap.leg !== undefined && { leg: -p.wrap.leg }) }
    }
    return this
  }
  placeByInterface(selfIf: Interface, targetIf: Interface, gap = 0, target: Component = this) {
    function center(c: Component, face: Interface) {
      const panels = c.assembly().panels
      let sum: Vec3 = [0, 0, 0],
        total = 0
      for (const r of face.edges) {
        const p = panels[r.panel]
        if (!Object.hasOwn(panels, r.panel) || !p)
          throw new Error('Pass the component containing the target as the fourth argument')
        const e = p.outline.edgeAt(r.edge),
          length = e.length()
        for (let i = 0; i < 16; i++) {
          const point = p.position(e.pointAt(e.parameter((i + 0.5) / 16)))
          sum = plus(sum, point.map((n) => (n * length) / 16) as Vec3)
        }
        total += length
      }
      if (!(total > 0 && Number.isFinite(total))) throw new Error('Use an interface with positive finite length')
      return sum.map((n) => n / total) as Vec3
    }
    const a = center(this, selfIf),
      b = center(target, targetIf)
    return this.translateBy([b[0] - a[0], b[1] - a[1] - gap, b[2] - a[2]])
  }
  assembly(body: Partial<BodyMeasures> = {}, meta: Record<string, unknown> = {}): Pattern {
    const panels = Object.fromEntries(this.panels.map((p) => [p.name, p]))
    if (Object.keys(panels).length !== this.panels.length)
      throw new Error('Duplicate panel name. Give each panel a unique name')
    const collect = (c: Component): Stitch[] => [
      ...c.stitchingRules,
      ...c.subs.flatMap((s) => (s instanceof Panel ? [] : collect(s))),
    ]
    return { panels, stitches: collect(this), meta, body: measures(body) }
  }
}
export const component = (...args: ConstructorParameters<typeof Component>) => new Component(...args)
