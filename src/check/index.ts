import { ArcEdge, type Pattern } from '../pattern/index.js'
import type { Check } from '../format/shapes.js'
import { validWrap, WRAP_RULE } from '../format/wrap.js'

export function checkPattern({ panels, stitches }: Pattern): Check {
  const errors: string[] = [],
    warnings: string[] = []
  if (!Object.keys(panels).length) errors.push('No panels. Add a closed Panel to the component')
  for (const [name, p] of Object.entries(panels)) {
    if (p.rotation.length === 4 && (!p.rotation.every(Number.isFinite) || !p.rotation.some(Boolean))) {
      errors.push(`${name} has invalid rotation. Use a finite nonzero quaternion`)
      continue
    }
    if (!p.isClosed())
      errors.push(`${name} is open. Join each edge end to the next start, including the last to the first`)
    let valid = true
    for (const [i, e] of p.edges.entries()) {
      if (e instanceof ArcEdge && !(e.radius > 0 && Number.isFinite(e.radius))) {
        errors.push(`${name} edge ${i} needs a positive finite arc radius`)
        valid = false
        continue
      }
      const l = e.length()
      if (!Number.isFinite(l) || l < 1e-6 || !e.start.every(Number.isFinite)) {
        valid = false
        errors.push(`${name} edge ${i} is degenerate. Remove it or give it distinct finite endpoints`)
      } else if (l >= 100) {
        valid = false
        errors.push(`${name} edge ${i} is too long. Use metres and keep each edge shorter than 100 m`)
      }
    }
    if (!valid || !p.edges.length) continue
    if (p.isSelfIntersecting()) errors.push(`${name} crosses itself. Reorder the edges into one simple loop`)
    if (p.area() < 1e-8) errors.push(`${name} has no area. Draw a wider loop`)
    if (!(p.seamAllowance >= 0 && Number.isFinite(p.seamAllowance)))
      errors.push(`${name} has invalid allowance. Set seamAllowance to 0.01`)
    if (p.wrap && !validWrap(p.wrap)) {
      errors.push(`${name} has an invalid wrap. ${WRAP_RULE}`)
      continue
    }
    let low = Infinity
    for (const pt of p.outline.linearize(0.01)) {
      const world = p.position(pt)
      if (!world.every((v) => Number.isFinite(Math.fround(v)))) {
        errors.push(
          `${name} has invalid 3D placement. Use finite Float32 translation and rotation and valid wrap dimensions`,
        )
        break
      }
      low = Math.min(low, world[1])
    }
    if (low < -0.001)
      warnings.push(
        `${name} reaches ${(-low).toFixed(3)} m below the floor. Shorten it or raise translation[1] by that much`,
      )
  }
  const used = new Set<string>()
  for (const [i, { a, b, ratio = 1 }] of stitches.entries()) {
    const name = 'Stitch ' + (i + 1)
    let valid = true
    for (const face of [a, b]) {
      if (!face?.edges.length || !(face.ruffle > 0 && Number.isFinite(face.ruffle))) {
        errors.push(name + ' needs nonempty interfaces with positive gather. Use iface(panel, 0)')
        valid = false
        continue
      }
      for (const ref of face.edges) {
        const k = ref.panel + '[' + ref.edge + ']'
        if (!Object.hasOwn(panels, ref.panel) || !Number.isInteger(ref.edge) || !panels[ref.panel]!.edges[ref.edge]) {
          errors.push(`${name} refers to missing ${k}. Use a panel name and a zero-based edge index`)
          valid = false
        } else if (used.has(k)) errors.push(`${name} reuses ${k}. Split the edge or remove the extra stitch`)
        used.add(k)
      }
    }
    if (!(ratio > 0 && Number.isFinite(ratio)))
      errors.push(name + ' has an invalid ratio. Set ratio to 1 for equal lengths')
    else if (valid) {
      const left = a.length(panels),
        right = b.length(panels)
      if (!(left > 0 && right > 0)) continue
      const actual = left / right
      if (!Number.isFinite(actual)) continue
      if (Math.abs(Math.log(actual / ratio)) > Math.log(1.08))
        warnings.push(
          `${name} length ratio is ${actual.toFixed(3)}. Resize the edges or set ratio to ${actual.toFixed(3)} for gathering`,
        )
    }
  }
  return { ok: !errors.length, errors, warnings }
}
