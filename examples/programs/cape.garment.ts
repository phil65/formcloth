export const meta = { name: 'Rain cape' }
export const options = { length: 0.6 }
export default function garment(body: TailorBody, dice: Rolls, set: { length?: number }) {
  const r = body.neck / Math.PI,
    h = set.length ?? options.length
  const cape = panel(
    'cape',
    [arc([0, r], r, -180, 180), line([r, r], [r + h, r]), arc([0, r], r + h, 0, -180), line([-r - h, r], [-r, r])],
    {
      translation: [0, body.shoulderHeight, 0],
      color: dice.pick('lining', ['#234875', '#aa4850']),
      wrap: {
        angle: Math.PI,
        span: 5,
        widths: [r * Math.PI, (r + h) * Math.PI],
        radii: [r, 0.51],
        length: h,
        arcRadius: r,
      },
    },
  )
  return pattern([cape])
}
