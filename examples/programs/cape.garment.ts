export const meta = { name: 'Rain cape' }
export const options = { length: 0.6 }
export default function garment(body: TailorBody, dice: Rolls, set: { length?: number }) {
  // Three quarters of a ring. The neckline has some ease, and the first 12 cm of the front are closed.
  const r = (body.neck * 1.2) / (1.5 * Math.PI),
    hem = r + (set.length ?? options.length),
    clasp = r + 0.12
  const right = (d: number): [number, number] => [d * Math.SQRT1_2, -d * Math.SQRT1_2]
  const left = (d: number): [number, number] => [-d * Math.SQRT1_2, -d * Math.SQRT1_2]
  const cape = panel(
    'cape',
    [
      arc([0, 0], hem, -45, 270),
      line(left(hem), left(clasp)),
      line(left(clasp), left(r)),
      arc([0, 0], r, 225, -270),
      line(right(r), right(clasp)),
      line(right(clasp), right(hem)),
    ],
    {
      // Spread flat above the shoulders, so it falls over them and the arms. Below 3.5 cm drape would pin the sheet.
      // 2 cm forward, the front edges close before the neck and not through it.
      translation: [0, body.shoulderHeight + 0.04, 0.02],
      rotation: [-90, 0, 0],
      color: dice.pick('lining', ['#234875', '#aa4850']),
    },
  )
  return pattern([cape], [stitch(iface(cape, 2), iface(cape, 4, true))])
}
