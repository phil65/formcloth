import type { Panel } from './panel.js'

export interface EdgeRef {
  panel: string
  edge: number
  reverse?: boolean
}
export class Interface {
  constructor(
    public edges: EdgeRef[],
    public ruffle = 1,
    public flip = false,
  ) {}
  refs() {
    return this.flip ? this.edges.map((e) => ({ ...e, reverse: !e.reverse })).reverse() : this.edges
  }
  length(panels: Record<string, Panel>) {
    return this.edges.reduce((n, r) => n + panels[r.panel]!.edges[r.edge]!.length(), 0) / this.ruffle
  }
  reversed() {
    return new Interface(this.edges, this.ruffle, !this.flip)
  }
  static join(...pieces: Interface[]) {
    const ratio = pieces[0]?.ruffle ?? 1
    if (pieces.some((p) => p.ruffle !== ratio))
      throw new Error('Sew interfaces with different gather ratios separately')
    return new Interface(
      pieces.flatMap((p) => p.refs()),
      ratio,
    )
  }
}
export const iface = (p: string | Panel, edges: number[] | number, flip = false, ruffle = 1) =>
  new Interface(
    (Array.isArray(edges) ? edges : [edges]).map((edge) => ({ panel: typeof p === 'string' ? p : p.name, edge })),
    ruffle,
    flip,
  )
export interface Stitch {
  a: Interface
  b: Interface
  ratio?: number
}
export const stitch = (a: Interface, b: Interface, ratio?: number): Stitch => ({
  a,
  b,
  ...(ratio !== undefined && { ratio }),
})
