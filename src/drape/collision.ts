import type { BodyMesh } from './triangulate.js'

/** Index expanded face bounds once. A contact query only visits the point's cell. */
export function collider({ positions: p, index }: BodyMesh, margin: number) {
  if (p.length % 3 || index.length % 3 || !p.every(Number.isFinite) || index.some((i) => i >= p.length / 3))
    throw new Error('Use finite xyz triples and triangle indices inside the body mesh')
  // Overlapping closed volumes (a thigh and pelvis, for example) each need a contact.
  const parents = Uint32Array.from({ length: p.length / 3 }, (_, i) => i)
  function root(i: number): number {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]!]!
      i = parents[i]!
    }
    return i
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]!)
    parents[root(index[i + 1]!)] = a
    parents[root(index[i + 2]!)] = a
  }
  const groups = new Map<number, number[]>()
  for (let i = 0; i < index.length; i += 3) {
    const key = root(index[i]!)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(i)
  }
  // Triangle soups may have no shared indices. Treat those as a single skin.
  const surfaces = groups.size > 32 ? [Array.from(groups.values()).flat()] : groups.values()
  const normals = new Float64Array(index.length)
  const parts = Array.from(surfaces, (faces) => surface(p, index, faces, margin, normals))
  return (positions: Float64Array, k: number) => {
    let hit = false
    for (const part of parts) if (part(positions, k)) hit = true
    return hit
  }
}
function surface(p: Float32Array, index: Uint32Array, group: number[], margin: number, normals: Float64Array) {
  const cells = new Map<string, number[]>(),
    reach = Math.max(0.048, margin * 2)
  const cell = (x: number) => Math.floor(x / 0.055)
  const faces: number[] = []
  for (const i of group) {
    const a = index[i]! * 3,
      b = index[i + 1]! * 3,
      c = index[i + 2]! * 3
    const x = p[a]!,
      y = p[a + 1]!,
      z = p[a + 2]!
    const u = p[b]! - x,
      v = p[b + 1]! - y,
      w = p[b + 2]! - z
    const l = p[c]! - x,
      m = p[c + 1]! - y,
      n = p[c + 2]! - z
    const nx = v * n - w * m,
      ny = w * l - u * n,
      nz = u * m - v * l
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-12) continue
    normals.set([nx / length, ny / length, nz / length], i)
    const low = (k: number) => cell(Math.min(p[a + k]!, p[b + k]!, p[c + k]!) - reach)
    const high = (k: number) => cell(Math.max(p[a + k]!, p[b + k]!, p[c + k]!) + reach)
    const hi = high(0),
      hj = high(1),
      hk = high(2)
    // Far from the origin a cell index has no next integer to step to.
    const countable = [low(0), low(1), low(2), hi, hj, hk].every(Number.isSafeInteger)
    if (!countable || (hi - low(0) + 1) * (hj - low(1) + 1) * (hk - low(2) + 1) > 25000) {
      faces.push(i)
      continue
    }
    for (let r = low(0); r <= hi; r++)
      for (let s = low(1); s <= hj; s++)
        for (let t = low(2); t <= hk; t++) {
          const key = r + ',' + s + ',' + t
          const list = cells.get(key)
          if (list) list.push(i)
          else cells.set(key, [i])
        }
  }
  return (pts: Float64Array, k: number) => {
    const x = pts[k]!,
      y = pts[k + 1]!,
      z = pts[k + 2]!
    const local = cells.get(cell(x) + ',' + cell(y) + ',' + cell(z))
    if (!local && !faces.length) return false
    let best = reach * reach,
      hit = -1,
      hitInside = false,
      side = 0
    for (const i of faces.length ? faces.concat(local ?? []) : local!) {
      const a = index[i]! * 3,
        b = index[i + 1]! * 3,
        c = index[i + 2]! * 3
      const dx = x - p[a]!,
        dy = y - p[a + 1]!,
        dz = z - p[a + 2]!
      const nx = normals[i]!,
        ny = normals[i + 1]!,
        nz = normals[i + 2]!
      const gap = nx * dx + ny * dy + nz * dz
      if (gap * gap >= best) continue
      // The projected point is inside if it lies to the left of all three sides.
      let squared = Infinity,
        inside = true
      for (let j = 0; j < 3; j++) {
        const u = j === 0 ? a : j === 1 ? b : c,
          v = j === 0 ? b : j === 1 ? c : a
        const rx = x - p[u]!,
          ry = y - p[u + 1]!,
          rz = z - p[u + 2]!
        const ex = p[v]! - p[u]!,
          ey = p[v + 1]! - p[u + 1]!,
          ez = p[v + 2]! - p[u + 2]!
        if (nx * (ey * rz - ez * ry) + ny * (ez * rx - ex * rz) + nz * (ex * ry - ey * rx) < 0) inside = false
        const t = Math.max(0, Math.min(1, (rx * ex + ry * ey + rz * ez) / (ex * ex + ey * ey + ez * ez)))
        squared = Math.min(squared, (rx - t * ex) ** 2 + (ry - t * ey) ** 2 + (rz - t * ez) ** 2)
      }
      if (inside) squared = gap * gap
      if (squared < best) {
        best = squared
        hitInside = inside
        hit = i
        side = gap
      }
    }
    if (hit < 0 || side >= margin || (!hitInside && best > margin * margin)) return false
    const push = Math.min(0.026, margin - side)
    for (let j = 0; j < 3; j++) pts[k + j] = pts[k + j]! + push * normals[hit + j]!
    return true
  }
}
