import type { Point } from './edge.js'

export function bounds(...paths: Point[][]) {
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  for (const path of paths)
    for (const [x, y] of path) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
    }
  return { left, right, top, bottom, width: right - left, height: top - bottom }
}
