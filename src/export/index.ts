import { add, sub, mul, rad, signedArea, type Pattern, type Point, type Panel } from '../pattern/index.js'
import { bounds } from '../pattern/bounds.js'
export * from './json.js'

const palette = ['#b63242', '#245ab0', '#167249', '#c65d18', '#8049ac', '#1a879a']
const round = (x: number) => Math.round(x * 1000) / 1000
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function paths(p: Panel) {
  const seam = p.outline.linearize(0.004)
  const cut =
    p.seamAllowance === 0
      ? []
      : p.outline.offset(-Math.sign(signedArea(seam)) * p.seamAllowance, 0.004).edges.map((e) => e.start)
  const { width, height, left, right, bottom, top } = bounds(seam)
  // Locate a long chord inside the piece, including on annular sectors.
  let center: Point = [(left + right) / 2, (bottom + top) / 2],
    best = 0
  for (let j = 1; j <= 16; j++) {
    const y = bottom + (height * j) / 17
    const xs: number[] = []
    for (let i = 1; i < seam.length; i++) {
      const [a, b] = seam[i - 1]!,
        [c, d] = seam[i]!
      if (b > y !== d > y) xs.push(a + ((c - a) * (y - b)) / (d - b))
    }
    xs.sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i += 2) {
      const score = (xs[i]! - xs[i - 1]!) * (1 - 0.75 * Math.abs(j / 17 - 0.5))
      if (score > best) {
        best = score
        center = [(xs[i]! + xs[i - 1]!) / 2, y]
      }
    }
  }
  const theta = p.grainline * rad
  const v = mul([Math.cos(theta), Math.sin(theta)], Math.min(0.06, height * 0.16, width * 0.16))
  return { seam, cut, center, grain: [sub(center, v), add(center, v)] }
}
function layout(pattern: Pattern) {
  const margin = 0.03
  let x = margin,
    y = margin,
    row = 0,
    width = 0.2
  const pieces = Object.values(pattern.panels).map((p) => {
    const { seam, cut, center, grain } = paths(p)
    const { left, bottom, width: w, height: h } = bounds(seam, cut)
    if (x + w + 2 * margin > 1.55 && row) {
      y += row
      x = margin
      row = 0
    }
    const shift: Point = [x + margin - left, y + margin - bottom]
    const place = (pt: Point) => mul(add(pt, shift), 1000).map(round) as Point
    x += w + 2 * margin
    width = Math.max(width, x)
    row = Math.max(row, h + 2 * margin)
    const marks = pattern.stitches.flatMap(({ a, b }, i) =>
      [a, b].flatMap((face) =>
        face.refs().flatMap((r) => {
          if (r.panel !== p.name) return []
          const edge = p.edges[r.edge]!,
            t = edge.parameter(0.5),
            pt = edge.pointAt(t)
          return [
            {
              id: 'S' + (i + 1),
              color: palette[i % palette.length]!,
              at: place(pt),
              tip: place(add(pt, mul(edge.tangentAt(t), r.reverse ? -0.009 : 0.009))),
            },
          ]
        }),
      ),
    )
    return { p, seam: seam.map(place), cut: cut.map(place), grain: grain.map(place), center: place(center), marks }
  })
  return { pieces, width: round(width * 1000), height: round((y + row + 0.04) * 1000) }
}

export function toSvg(pattern: Pattern) {
  const { pieces, width, height } = layout(pattern)
  const at = ([x, y]: Point) => `${x},${round(height - y)}`
  const points = (pts: Point[]) => pts.map(at).join(' ')
  const label = ([x, y]: Point, s: string, size: number, color = '#233747') =>
    `<text x="${x}" y="${round(height - y)}" font-size="${size}" fill="${color}" stroke="white" paint-order="stroke" stroke-width="2">${escape(s)}</text>`
  const result = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="sans-serif" text-anchor="middle">
 <defs><marker id="arrow" orient="auto-start-reverse" markerWidth="7" markerHeight="7" refX="6" refY="3"><path d="M0 0L6 3L0 6" fill="none" stroke="#384c59"/></marker></defs>
 <rect width="100%" height="100%" fill="white"/><path d="M30 14v10m0 -5h100m0 -5v10" stroke="#233747" stroke-width="1.5"/>${label([80, height - 13], '10 cm', 10)}`,
  ]
  for (const { p, seam, cut, grain, center, marks } of pieces) {
    const color = p.displayColor
    result.push(`<g><polygon points="${points(seam)}" stroke="${color}" stroke-width="1.3" fill="${color}" fill-opacity=".08"/>
 ${cut.length ? `<polygon points="${points(cut)}" stroke="#535d69" fill="none" stroke-dasharray="6 4"/>` : ''}
 <polyline points="${points(grain)}" marker-start="url(#arrow)" marker-end="url(#arrow)" stroke="#384c59"/>
 ${label(add(center, [0, -4]), p.label === 'body' ? p.name : p.label, 13)}`)
    for (const { at: pt, tip, id, color } of marks)
      result.push(
        `<polyline points="${points([pt, tip])}" stroke="${color}" stroke-width="3"/><circle cx="${pt[0]}" cy="${round(height - pt[1])}" r="3" fill="${color}"/>${label(add(pt, [0, 6]), id, 9, color)}`,
      )
    result.push('</g>')
  }
  return result.join('\n') + '</svg>'
}

export function toDxf(pattern: Pattern) {
  const codes: (string | number)[] = [
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$ACADVER',
    1,
    'AC1009',
    0,
    'ENDSEC',
    0,
    'SECTION',
    2,
    'TABLES',
    0,
    'TABLE',
    2,
    'LAYER',
    70,
    5,
  ]
  for (const [i, k] of ['CUT', 'SEAM', 'GRAIN', 'NOTCH', 'TEXT'].entries())
    codes.push(0, 'LAYER', 2, k, 70, 0, 62, i + 1, 6, 'CONTINUOUS')
  codes.push(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES')
  function path(layer: string, pts: Point[], closed = true) {
    codes.push(0, 'POLYLINE', 8, layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, Number(closed))
    for (const [x, y] of pts) codes.push(0, 'VERTEX', 8, layer, 10, x, 20, y, 30, 0)
    codes.push(0, 'SEQEND', 8, layer)
  }
  function label([x, y]: Point, s: string, size: number) {
    codes.push(0, 'TEXT', 8, 'TEXT', 10, x, 20, y, 30, 0, 40, size, 1, s.replace(/[^ -~]/g, '?'))
  }
  for (const { p, cut, seam, grain, marks, center } of layout(pattern).pieces) {
    if (cut.length) path('CUT', cut)
    path('SEAM', seam.slice(0, -1))
    path('GRAIN', grain, false)
    label(center, p.label === 'body' ? p.name : p.label, 10)
    for (const m of marks) {
      path('NOTCH', [m.at, m.tip], false)
      label(m.at, m.id, 6)
    }
  }
  return [...codes, 0, 'ENDSEC', 0, 'EOF', ''].join('\r\n')
}
