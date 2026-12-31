import { measures, type BodyMeasures } from '../format/shapes.js'
import type { BodyMesh } from './triangulate.js'

type Ring = [y: number, rx: number, rz: number, x?: number, z?: number]
/** Loft closed elliptical sections. The local x axis of each arm follows its shoulder slope. */
export function mannequin(body: Partial<BodyMeasures> = {}): BodyMesh {
  const b = measures(body),
    h = b.height,
    s = b.shoulderHeight,
    w = b.waistHeight,
    hip = w - Math.min(b.hipDepth, (w - b.inseam) * 0.9),
    chest = s - b.armscyeDepth,
    depth = b.armscyeDepth,
    leg = b.inseam
  if (leg >= w) throw new Error('Lower inseam below waistHeight to leave room for the hips')
  const positions: number[] = [],
    index: number[] = []
  function loft(rings: Ring[], n = 24, tilt = 0) {
    const base = positions.length / 3
    for (const [j, [y, rx, rz, x = 0, z = 0]] of rings.entries()) {
      for (let i = 0; i < n; i++) {
        const angle = (i * 2 * Math.PI) / n,
          u = rx * Math.sin(angle)
        positions.push(x + Math.cos(tilt) * u, y + Math.sin(tilt) * u, z + rz * Math.cos(angle))
        const a = base + j * n + i,
          d = base + j * n + ((i + 1) % n)
        if (j) index.push(a - n, d - n, a, a, d - n, d)
        if (i > 0 && i < n - 1) {
          if (!j) index.push(base, d, a)
          if (j === rings.length - 1) index.push(base + j * n, a, d)
        }
      }
    }
  }
  function trunk(y: number, girth: number, z = 0): Ring {
    return [y, girth * 0.18, girth * 0.134, 0, z]
  }
  const neck = b.neck / (2 * Math.PI)
  loft(
    [
      [b.inseam, 0.067, 0.067],
      trunk(hip, b.hip, -0.012),
      trunk(w - (w - hip) * 0.305, b.waist * 0.65 + b.hip * 0.35),
      trunk(w, b.waist),
      trunk(chest - (chest - w) * 0.36, b.underbust),
      trunk(chest, b.chest, 0.009),
      trunk(s - depth * 0.405, b.chest * 0.95),
      [s - depth * 0.19, b.shoulders * 0.51, 0.09],
      [s - depth / 15, b.shoulders * 0.43, 0.077],
      [s, neck * 1.14, neck],
      [s + h * 0.0535, neck * 0.92, neck],
    ],
    32,
  )
  loft([
    [h * 0.872, h * 0.025, h * 0.037, 0, 0.033],
    [h * 0.901, h * 0.042, h * 0.059, 0, 0.01],
    [h * 0.939, h * 0.049, h * 0.062],
    [h * 0.97, h * 0.043, h * 0.054],
    [h * 0.992, h * 0.026, h * 0.031],
    [h, 0.005, 0.006],
  ])
  for (const side of [-1, 1]) {
    const x = side * b.hip * 0.101,
      r = b.thigh / (2 * Math.PI)
    loft(
      [
        [0, 0.046, 0.11, x, 0.056],
        [leg * 0.056, 0.047, 0.118, x, 0.058],
        [leg * 0.104, 0.04, 0.067, x, 0.014],
        [leg * 0.152, 0.036, 0.041, x],
        [b.inseam * 0.37, 0.058, 0.065, x, -0.016],
        [b.inseam * 0.53, 0.054, 0.06, x, 0.004],
        [b.inseam * 0.72, r * 0.78, r * 0.8, x],
        [b.inseam, r, r * 1.04, x],
        [hip + h * 0.0145, r * 0.75, r * 0.8, x, -0.008],
      ],
      20,
    )
    const tilt = (side * 32 * Math.PI) / 180
    const arm = (t: number, f: number): Ring => {
      const a = t * b.arm,
        rad = (f * b.upperArm) / (2 * Math.PI)
      return [
        s - depth * 0.28 - a * Math.cos(tilt),
        rad,
        rad * 1.06,
        side * b.shoulders * 0.445 + a * Math.sin(tilt),
        0,
      ]
    }
    loft(
      [
        arm(1.26, 0.24),
        arm(1.18, 0.74),
        arm(1.09, 0.79),
        arm(1, 0.52),
        arm(0.68, 0.81),
        arm(0.54, 0.72),
        arm(0.24, 1),
        arm(0.06, 1.08),
        arm(-0.028, 0.77),
        arm(-0.055, 0.25),
      ],
      16,
      tilt,
    )
  }
  return { positions: new Float32Array(positions), index: new Uint32Array(index) }
}
