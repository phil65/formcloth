import {
  cross,
  sub,
  distance,
  type Pattern,
  type Interface,
  type Point,
  type Edge,
  signedArea,
} from '../pattern/index.js'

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
  const orient = (i: number, j: number, p: Point) => cross(sub(pts[j]!, pts[i]!), sub(p, pts[i]!))
  const inside = ([a, b, c]: Tri, p: Point, tol: number) =>
    orient(a, b, p) >= tol && orient(b, c, p) >= tol && orient(c, a, p) >= tol
  while (ring.length > 2) {
    const k = ring.findIndex((b, i) => {
      const a = ring.at(i - 1)!,
        c = ring[(i + 1) % ring.length]!
      const tri: Tri = [a, b, c]
      if (orient(a, b, pts[c]!) < 1e-12 || ring.some((j) => !tri.includes(j) && inside(tri, pts[j]!, -1e-12)))
        return false
      tris.push(tri)
      return true
    })
    if (k < 0) throw new Error('Cannot triangulate outline. Remove crossings, repeated points or zero-area edges')
    ring.splice(k, 1)
  }
  let row = 0
  for (let y = bottom + step * 0.8; y < top; y += step * 0.866) {
    // Only triangles crossing this scanline can contain its samples.
    const active: number[] = []
    for (const [k, [a, b, c]] of tris.entries()) {
      const ya = pts[a]![1],
        yb = pts[b]![1],
        yc = pts[c]![1]
      if (Math.min(ya, yb, yc) < y && Math.max(ya, yb, yc) > y) active.push(k)
    }
    const nearby = boundary.filter((v) => Math.abs(v[1] - y) < step * 0.68)
    for (let x = left + step * (0.75 + 0.5 * (row % 2)); x < right; x += step) {
      const p: Point = [x, y]
      if (nearby.some((v) => distance(v, p) < step * 0.68)) continue
      const k = active.find((k) => inside(tris[k]!, p, 1e-12))
      if (k === undefined) continue
      const [a, b, c] = tris[k]!,
        i = pts.push(p) - 1
      tris[k] = [a, b, i]
      active.push(tris.length, tris.length + 1)
      tris.push([b, c, i], [c, a, i])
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
    const cot = (v: number) => {
      const u = sub(pts[a]!, pts[v]!),
        w = sub(pts[b]!, pts[v]!)
      return (u[0] * w[0] + u[1] * w[1]) / Math.abs(cross(u, w))
    }
    if (cot(c) + cot(d) >= -1e-9 || orient(c, d, pts[b]!) <= 1e-12 || orient(d, c, pts[a]!) <= 1e-12) continue
    owner.delete(key)
    owner.delete(b * n + a)
    update([c, d, b], l)
    update([d, c, a], r)
  }
  return tris.flat()
}
