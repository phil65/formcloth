import { Component } from '../pattern/index.js'
import { checkGarment, type Garment } from '../format/shapes.js'
import * as upper from './upper.js'
import * as lower from './lower.js'
import { join, type Body } from './common.js'
export * from './upper.js'
export * from './lower.js'

export function MetaGarment(g: Garment, body: Body = {}) {
  const { errors } = checkGarment(g)
  if (errors.length) throw new Error(errors.join('\n'))
  const pieces: Component[] = []
  if (g.top) pieces.push(upper[g.top](body, g))
  if (g.waistband) pieces.push(lower[g.waistband](body, g))
  if (g.bottom) pieces.push(lower[g.bottom](body, g))
  const c = new Component(pieces)
  for (let i = 1; i < pieces.length; i++) join(c, pieces[i - 1]!, pieces[i]!)
  c.interfaces = { ...pieces[0]!.interfaces }
  const bottom = pieces.at(-1)!.interfaces.bottom
  if (bottom) c.interfaces.bottom = bottom
  return c
}
export function buildGarment(g: Garment, body: Body = {}) {
  return MetaGarment(g, body).assembly(body, { garment: { ...g } })
}
