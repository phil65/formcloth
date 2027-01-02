import { type Pattern, type Interface, type Point, type Edge, signedArea } from '../pattern/index.js'

export interface BodyMesh {
  positions: Float32Array
  index: Uint32Array
}
export interface ClothMesh extends BodyMesh {
  flat: Point[]
  stitches: [number, number][]
  colors: Uint8Array
  ranges: { panel: string; start: number; end: number }[]
}
interface Sample {
  at: number
  vertex: number
}
interface Boundary {
  edge: Edge
  samples: Sample[]
}
function route(face: Interface, all: Map<string, Boundary[]>) {
  let total = 0
  const pieces = face.refs().map((r) => {
    const part = all.get(r.panel)?.[r.edge]
    if (!part) throw new Error('Missing stitch edge. Check panel names and edge indices')
    const start = total
    total += part.edge.length()
    return { part, start, end: total, reverse: r.reverse }
  })
  if (!pieces.length) throw new Error('Use nonempty stitch interfaces before draping')
  return {
    breaks: pieces.map((p) => p.start / total),
    total,
    sample: (u: number, mid: number) => {
      const d = u * total
      const p = pieces.find((p) => p.end >= mid * total)!
      const t = Math.max(0, Math.min(1, (d - p.start) / (p.end - p.start)))
      return sample(p.part, p.reverse ? 1 - t : t)
    },
  }
}
function sample(part: Boundary, at: number) {
  const existing = part.samples.find((v) => Math.abs(v.at - at) < 1e-8)
  if (existing) return existing
  const v = { at, vertex: -1 }
  part.samples.push(v)
  return v
}
export function triangulate(pattern: Pattern, step = 0.035): ClothMesh {
  if (!(step >= 0.005 && Number.isFinite(step))) throw new Error('Use a mesh step of at least 0.005 m')
  const all = new Map<string, Boundary[]>()
  for (const p of Object.values(pattern.panels)) {
    if (!p.isClosed() || !p.edges.length) throw new Error(`Close panel ${p.name} before draping`)
    const corners = p.edges.map(() => ({ at: 0, vertex: -1 }))
    all.set(
      p.name,
      p.edges.map((edge, i) => {
        if (!(edge.length() > 1e-7 && edge.length() < 100))
          throw new Error('Use finite, nondegenerate edges shorter than 100 m')
        return { edge, samples: [corners[i]!, { at: 1, vertex: -1 }] }
      }),
    )
  }
  const pairs: [Sample, Sample][] = []
  // Split at every corner on either side before distributing common samples.
  for (const s of pattern.stitches) {
    const a = route(s.a, all),
      b = route(s.b, all)
    const breaks = [...a.breaks, ...b.breaks, 1].sort((a, b) => a - b)
    const longest = Math.max(a.total, b.total)
    for (let i = 1; i < breaks.length; i++) {
      const u = breaks[i - 1]!,
        span = breaks[i]! - u
      if (span < 1e-9) continue
      const n = Math.ceil((span * longest) / step)
      for (let j = 0; j <= n; j++) {
        const t = u + (span * j) / n
        pairs.push([a.sample(t, u + span / 2), b.sample(t, u + span / 2)])
      }
    }
  }
  const flat: Point[] = [],
    positions: number[] = [],
    colors: number[] = [],
    index: number[] = [],
    ranges: ClothMesh['ranges'] = []
  for (const p of Object.values(pattern.panels)) {
    const start = flat.length
    const edges = all.get(p.name)!
    const pts: Point[] = []
    for (const part of edges) {
      const { samples, edge } = part
      if (samples.length === 2) {
        const n = Math.ceil(edge.length() / step)
        for (let j = 1; j < n; j++) sample(part, j / n)
      }
      samples.sort((a, b) => a.at - b.at)
      for (const s of samples.slice(0, -1)) {
        s.vertex = start + pts.length
        pts.push(edge.pointAt(edge.parameter(s.at)))
      }
    }
    for (const [i, e] of edges.entries()) e.samples.at(-1)!.vertex = edges[(i + 1) % edges.length]!.samples[0]!.vertex
    if (pts.length < 3 || pts.length > 4096)
      throw new Error('Use a step giving between 3 and 4096 boundary vertices per piece')
    for (const i of fill(pts, step)) index.push(start + i)
    const rgb = parseInt(p.displayColor.slice(1), 16)
    for (const pt of pts) {
      positions.push(...p.position(pt))
      flat.push(pt)
      colors.push(rgb >> 16, (rgb >> 8) & 255, rgb & 255)
    }
    ranges.push({ panel: p.name, start, end: flat.length })
  }
  const stitches: [number, number][] = []
  const seen = new Set<string>()
  for (const [a, b] of pairs) {
    const key = [Math.min(a.vertex, b.vertex), Math.max(a.vertex, b.vertex)].join('/')
    if (a.vertex !== b.vertex && !seen.has(key)) {
      seen.add(key)
      stitches.push([a.vertex, b.vertex])
    }
  }
  const vertices = new Float32Array(positions)
  if (!vertices.every(Number.isFinite))
    throw new Error('Mesh positions must fit in finite Float32 values. Check panel placement and wrap dimensions')
  return {
    positions: vertices,
    index: new Uint32Array(index),
    flat,
    colors: new Uint8Array(colors),
    stitches,
    ranges,
  }
}

type Tri = [number, number, number]
function fill(pts: Point[], step: number) {
  const boundary = pts.slice()
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1])
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.max(...ys),
    bottom = Math.min(...ys)
  if (((right - left) * (top - bottom)) / step ** 2 > 40000) throw new Error('Mesh is too dense. Increase step')
  const ring = pts.map((_, i) => i)
  if (signedArea(pts) < 0) ring.reverse()
  const tris: Tri[] = []
  const orient = (i: number, j: number, px: number, py: number) => {
    const a = pts[i]!,
      b = pts[j]!
    return (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])
  }
  const inside = ([a, b, c]: Tri, px: number, py: number, tol: number) =>
    orient(a, b, px, py) >= tol && orient(b, c, px, py) >= tol && orient(c, a, px, py) >= tol
  while (ring.length > 2) {
    const k = ring.findIndex((b, i) => {
      const a = ring.at(i - 1)!,
        c = ring[(i + 1) % ring.length]!
      const tri: Tri = [a, b, c]
      const pc = pts[c]!
      if (
        orient(a, b, pc[0], pc[1]) < 1e-12 ||
        ring.some((j) => {
          if (j === a || j === b || j === c) return false
          const pj = pts[j]!
          return inside(tri, pj[0], pj[1], -1e-12)
        })
      )
        return false
      tris.push(tri)
      return true
    })
    if (k < 0) throw new Error('Cannot triangulate outline. Remove crossings, repeated points or zero-area edges')
    ring.splice(k, 1)
  }
  let row = 0
  const clearance = step * 0.68
  // Math.hypot rounds differently from machine to machine. A point right at the limit is kept on all of them.
  const limit = clearance ** 2 * (1 - 1e-9)
  for (let y = bottom + step * 0.8; y < top; y += step * 0.866) {
    // Track only triangles straddling this scanline along with their x spans.
    const active: { k: number; minX: number; maxX: number }[] = []
    const pushIfActive = (k: number, minAfter: number) => {
      const [a, b, c] = tris[k]!
      const pa = pts[a]!,
        pb = pts[b]!,
        pc = pts[c]!
      const ya = pa[1],
        yb = pb[1],
        yc = pc[1]
      if (Math.min(ya, yb, yc) >= y || Math.max(ya, yb, yc) <= y) return
      const maxX = Math.max(pa[0], pb[0], pc[0])
      if (maxX <= minAfter) return
      active.push({ k, minX: Math.min(pa[0], pb[0], pc[0]), maxX })
    }
    for (let k = 0; k < tris.length; k++) pushIfActive(k, left)
    const nearby = boundary.filter((v) => Math.abs(v[1] - y) < clearance)
    for (let x = left + step * (0.75 + 0.5 * (row % 2)); x < right; x += step) {
      let close = false
      for (const v of nearby) {
        const dx = v[0] - x
        if (Math.abs(dx) < clearance && dx * dx + (v[1] - y) ** 2 < limit) {
          close = true
          break
        }
      }
      if (close) continue
      let slot = -1
      for (let m = 0; m < active.length;) {
        const entry = active[m]!
        if (x >= entry.maxX) {
          const last = active.pop()!
          if (m < active.length) active[m] = last
          continue
        }
        if (x > entry.minX && inside(tris[entry.k]!, x, y, 1e-12)) {
          slot = m
          break
        }
        m++
      }
      if (slot < 0) continue
      const k = active[slot]!.k
      const [a, b, c] = tris[k]!,
        i = pts.push([x, y]) - 1
      const t1 = tris.length,
        t2 = t1 + 1
      tris[k] = [a, b, i]
      tris.push([b, c, i], [c, a, i])
      // Remove the split triangle and re-add only children still straddling y to the right of x.
      const last = active.pop()!
      if (slot < active.length) active[slot] = last
      pushIfActive(k, x)
      pushIfActive(t1, x)
      pushIfActive(t2, x)
    }
    row++
  }
  // Lawson flips maximize the smaller angles while preserving every boundary segment.
  const n = pts.length
  const owner = new Map<number, number>()
  const queue: number[] = []
  function update(tri: Tri, k: number) {
    tris[k] = tri
    for (let i = 0; i < 3; i++) {
      const a = tri[i]!,
        b = tri[(i + 1) % 3]!,
        key = a * n + b
      owner.set(key, k)
      queue.push(key)
    }
  }
  tris.forEach(update)
  while (queue.length) {
    const key = queue.pop()!,
      a = Math.floor(key / n),
      b = key % n
    const l = owner.get(key),
      r = owner.get(b * n + a)
    if (l === undefined || r === undefined) continue
    const c = tris[l]!.find((v) => v !== a && v !== b)!,
      d = tris[r]!.find((v) => v !== a && v !== b)!
    const pa = pts[a]!,
      pb = pts[b]!
    const cot = (v: number) => {
      const pv = pts[v]!,
        ux = pa[0] - pv[0],
        uy = pa[1] - pv[1],
        wx = pb[0] - pv[0],
        wy = pb[1] - pv[1]
      return (ux * wx + uy * wy) / Math.abs(ux * wy - uy * wx)
    }
    if (
      cot(c) + cot(d) >= -1e-9 ||
      orient(c, d, pts[b]![0], pts[b]![1]) <= 1e-12 ||
      orient(d, c, pts[a]![0], pts[a]![1]) <= 1e-12
    )
      continue
    owner.delete(key)
    owner.delete(b * n + a)
    update([c, d, b], l)
    update([d, c, a], r)
  }
  return tris.flat()
}
