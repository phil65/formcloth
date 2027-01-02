import { cross, distance, sub, type Pattern } from '../pattern/index.js'
import { mannequin } from './mannequin.js'
import { triangulate, type BodyMesh, type ClothMesh } from './triangulate.js'
import { collider } from './collision.js'

export interface DrapeOptions {
  step?: number
  frames?: number
  /** Solver passes per frame. Without it, large cloth gets shorter time steps. */
  iterations?: number
  dt?: number
  gravity?: number
  stretch?: number
  bending?: number
  clearance?: number
  /** Vertex indices to fix in space. Pass [] for free fall. */
  pins?: number[]
}
export interface DrapeStats {
  vertices: number
  triangles: number
  ms: number
  maxStitchGap: number
  meanStitchGap: number
  collisions: number
}
export interface DrapedMesh extends ClothMesh {
  name: string
  material: { kind: 'cloth'; roughness: number; doubleSided: boolean }
  normals: Float32Array
  joints: Uint8Array
  weights: Uint8Array
  moving: number
  shapes: { shape: number; vertices: Uint16Array; deltas: Float32Array }[]
  stats: DrapeStats
}

function normals(p: Float32Array, index: Uint32Array) {
  const result = new Float64Array(p.length)
  for (let k = 0; k < index.length; k += 3) {
    const a = index[k]! * 3,
      b = index[k + 1]! * 3,
      c = index[k + 2]! * 3
    for (let j = 0; j < 3; j++) {
      const u = (j + 1) % 3,
        v = (j + 2) % 3
      const n = (p[b + u]! - p[a + u]!) * (p[c + v]! - p[a + v]!) - (p[c + u]! - p[a + u]!) * (p[b + v]! - p[a + v]!)
      for (const i of [a, b, c]) result[i + j] = result[i + j]! + n
    }
  }
  for (let i = 0; i < p.length; i += 3) {
    const l = Math.hypot(result[i]!, result[i + 1]!, result[i + 2]!) || 1
    for (let j = 0; j < 3; j++) result[i + j] = result[i + j]! / l
  }
  return Float32Array.from(result)
}
interface Constraint {
  a: number
  b: number
  rest: number
  alpha: number
  lambda: number
}
function constraints({ index, flat }: ClothMesh, stretch: number, bend: number) {
  const seen = new Map<number, number>()
  const links: Constraint[] = []
  function link(i: number, j: number, alpha: number) {
    links.push({ a: 3 * i, b: 3 * j, rest: distance(flat[i]!, flat[j]!), alpha, lambda: 0 })
  }
  for (let k = 0; k < index.length; k += 3)
    for (let j = 0; j < 3; j++) {
      const a = index[k + j]!,
        b = index[k + ((j + 1) % 3)]!,
        c = index[k + ((j + 2) % 3)]!
      const key = Math.min(a, b) * flat.length + Math.max(a, b)
      const other = seen.get(key)
      if (other === undefined) {
        seen.set(key, c)
        link(a, b, stretch)
      } else link(c, other, bend)
    }
  return links
}

/** Keep only automatic supports that the sewn cloth can reach together. */
function releaseTornPins({ flat, stitches, ranges }: ClothMesh, p: Float64Array, inverse: Float64Array) {
  const gap = (i: number, j: number) =>
    Math.hypot(p[3 * i]! - p[3 * j]!, p[3 * i + 1]! - p[3 * j + 1]!, p[3 * i + 2]! - p[3 * j + 2]!)
  const groups = new Map<number, number[]>()
  for (const pair of stitches) {
    const [a, b] = pair.map((i) => groups.get(i) ?? [i]) as [number[], number[]]
    if (a === b) continue
    const all = a.concat(b)
    for (const i of all) groups.set(i, all)
  }
  const pinned = (i: number) => !inverse[3 * i]
  const torn: number[][] = []
  // All vertices of a seam end up at one point, so one support is enough.
  for (const group of new Set(groups.values())) {
    const anchor = Math.min(...group.filter(pinned))
    const away = group.filter((i) => pinned(i) && gap(i, anchor) > 1e-6)
    for (const i of away) inverse[3 * i] = 1
    if (away.length) torn.push(group)
  }
  // Once such a seam closes, pins on its two sides can be much further apart than the cloth between them.
  // The one nearer to the seam goes, so that a front and a back each stay up at their middle.
  const pins = ranges.map(({ start, end }) => {
    const list: number[] = []
    for (let i = start; i < end; i++) if (pinned(i)) list.push(i)
    return list
  })
  const reach = (from: number) =>
    pins[ranges.findIndex(({ end }) => from < end)]!
      // Placement alone may stretch a panel. Only what the seam adds counts.
      .map((i) => ({ i, length: Math.max(distance(flat[i]!, flat[from]!), gap(i, from)) }))
      .sort((a, b) => a.length - b.length)
  for (const group of torn) {
    const sides = group.map(reach)
    for (const [k, side] of sides.entries()) {
      const others = sides.slice(k + 1).flat()
      for (const a of side)
        for (const b of others)
          // A pin only goes while the other one holds, so something always stays up.
          if (pinned(a.i) && pinned(b.i) && gap(a.i, b.i) > 1.25 * (a.length + b.length))
            inverse[3 * (a.length < b.length ? a.i : b.i)] = 1
    }
  }
}

/**
 * Large cloth weighs more than a few passes can hold: its edges stretch until they slip past a shoulder or an arm.
 * Shorter time steps cure that much better than more passes. Sizes count against the body, and a jumpsuit needs one.
 */
function stepsPerFrame({ index, flat }: ClothMesh, height: number) {
  let area = 0
  for (let k = 0; k < index.length; k += 3) {
    const a = flat[index[k]!]!
    area += Math.abs(cross(sub(flat[index[k + 1]!]!, a), sub(flat[index[k + 2]!]!, a))) / 2
  }
  return Math.max(1, Math.ceil(Math.sqrt(area) / (0.73 * height)))
}

export function drape(pattern: Pattern, body?: BodyMesh, options: DrapeOptions = {}): DrapedMesh {
  const start = performance.now()
  const {
    iterations = 6,
    dt = 1 / 75,
    gravity = 9.81,
    stretch = 0.000002,
    bending = 0.002,
    clearance = 0.012,
  } = options
  const stretchAlpha = stretch / dt ** 2,
    bendAlpha = bending / dt ** 2
  if (
    ![options.frames ?? 1, iterations].every((n) => Number.isInteger(n) && n > 0) ||
    !(dt > 0 && dt <= 0.1) ||
    ![gravity, stretch, bending, clearance, stretchAlpha, bendAlpha].every((n) => Number.isFinite(n) && n >= 0) ||
    clearance > 0.1
  )
    throw new Error(
      'Use positive frame and iteration counts, dt <= 0.1 and nonnegative physical parameters with clearance <= 0.1',
    )
  const mesh = triangulate(pattern, options.step)
  const { positions, index, flat } = mesh
  const contact = collider(body ?? mannequin(pattern.body), clearance)
  const p = Float64Array.from(positions),
    prev = p.slice()
  const inverse = new Float64Array(p.length).fill(1)
  const gap = (a: number, b: number) => Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!)
  const perFrame = options.iterations === undefined ? stepsPerFrame(mesh, pattern.body.height) : 1
  // Large cloth falls further before it hangs still
  const frames = options.frames ?? (perFrame > 1 ? 84 : 42)
  const links = constraints(mesh, stretchAlpha * perFrame ** 2, bendAlpha * perFrame ** 2)
  const seams = mesh.stitches.map(([i, j]) => ({
    a: 3 * i,
    b: 3 * j,
    rest: gap(3 * i, 3 * j),
    alpha: 0.0001,
    lambda: 0,
  }))
  if (options.pins) {
    for (const i of options.pins) {
      if (!Number.isInteger(i) || i < 0 || i >= flat.length)
        throw new Error(`Invalid pin ${i}. Use an integer vertex index from 0 to ${flat.length - 1}`)
      inverse[3 * i] = 0
    }
  } else {
    let top = -Infinity
    for (let k = 1; k < p.length; k += 3) top = Math.max(top, p[k]!)
    // Hold waist-only garments on a belt and suspend tops near the shoulder line.
    for (let k = 0; k < p.length; k += 3) {
      if (
        (top < pattern.body.shoulderHeight + 0.035 && p[k + 1]! >= top - 0.003) ||
        (Math.abs(p[k + 1]! - pattern.body.shoulderHeight - 0.014) < 0.015 &&
          Math.abs(p[k]!) > pattern.body.shoulders * 0.18 &&
          Math.abs(p[k + 2]!) < 0.04)
      ) {
        inverse[k] = 0
        if (!body && p[k + 1]! > pattern.body.shoulderHeight - 0.01 && Math.abs(p[k + 2]!) < 0.04) p[k + 2] = 0
      }
    }
    releaseTornPins(mesh, p, inverse)
  }
  function solve(c: Constraint, factor = 1) {
    const { a, b, alpha } = c,
      ma = inverse[a]!,
      mb = inverse[b]!
    const x = p[a]! - p[b]!,
      y = p[a + 1]! - p[b + 1]!,
      z = p[a + 2]! - p[b + 2]!
    const length = Math.sqrt(x * x + y * y + z * z)
    if (length < 1e-10 || ma + mb === 0) return
    const delta = (c.rest * factor - length - alpha * c.lambda) / (ma + mb + alpha)
    c.lambda += delta
    const u = (ma * delta) / length,
      v = (mb * delta) / length
    p[a] = p[a]! + x * u
    p[a + 1] = p[a + 1]! + y * u
    p[a + 2] = p[a + 2]! + z * u
    p[b] = p[b]! - x * v
    p[b + 1] = p[b + 1]! - y * v
    p[b + 2] = p[b + 2]! - z * v
  }
  let collisions = 0
  const steps = frames * perFrame,
    fall = (gravity * dt * dt) / perFrame ** 2,
    keep = 0.89 ** (1 / perFrame)
  for (let step = 1; step <= steps; step++) {
    const pull = Math.max(0, 1 - step / (steps * 0.58))
    for (let i = 0; i < p.length; i += 3) {
      if (!inverse[i]) continue
      for (let j = i; j < i + 3; j++) {
        const x = p[j]!
        p[j] = x + (x - prev[j]!) * keep - (j === i + 1 ? fall : 0)
        prev[j] = x
      }
    }
    for (const c of links) c.lambda = 0
    for (const c of seams) c.lambda = 0
    for (let it = 0; it < iterations; it++) {
      for (const c of links) solve(c)
      if (it === iterations - 1 || it === Math.floor(iterations / 2)) {
        for (let i = 0; i < p.length; i += 3)
          if (inverse[i] && contact(p, i)) {
            collisions++
            for (let j = i; j < i + 3; j++) prev[j] = 0.5 * (prev[j]! + p[j]!)
          }
      }
      for (const c of seams) solve(c, pull)
    }
  }
  // Probe face centres too. A triangle can cut across a shoulder between three valid vertices.
  const center = new Float64Array(3)
  function resolveFaces() {
    for (let i = 0; i < index.length; i += 3) {
      const a = 3 * index[i]!,
        b = 3 * index[i + 1]!,
        c = 3 * index[i + 2]!
      const mean = (k: number) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3
      for (let j = 0; j < 3; j++) center[j] = mean(j)
      if (!contact(center, 0)) continue
      collisions++
      for (let j = 0; j < 3; j++) {
        const d = (center[j]! - mean(j)) * 0.6
        for (const v of [a, b, c]) if (inverse[v]) p[v + j] = p[v + j]! + d
      }
    }
  }
  // Relax competing contacts where several seams meet a joint.
  for (let pass = 0; pass < 5; pass++) {
    if (pass < 3) resolveFaces()
    for (let i = 0; i < p.length; i += 3) if (inverse[i] && contact(p, i)) collisions++
    for (const c of seams) c.lambda = 0
    for (const c of seams) solve(c, 0)
  }
  positions.set(p)
  if (!positions.every(Number.isFinite))
    throw new Error('Drape positions overflowed Float32. Reduce gravity, dt or panel offsets')
  const weights = new Uint8Array(flat.length * 4)
  for (let i = 0; i < weights.length; i += 4) weights[i] = 255
  const gaps = seams.map(({ a, b }) => gap(a, b))
  const stats = {
    vertices: flat.length,
    triangles: index.length / 3,
    ms: performance.now() - start,
    maxStitchGap: gaps.reduce((a, b) => Math.max(a, b), 0),
    meanStitchGap: gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1),
    collisions,
  }
  return {
    ...mesh,
    name: 'garment',
    material: { kind: 'cloth', roughness: 0.85, doubleSided: true },
    normals: normals(positions, index),
    weights,
    joints: new Uint8Array(weights.length),
    moving: 0,
    shapes: [],
    stats,
  }
}
