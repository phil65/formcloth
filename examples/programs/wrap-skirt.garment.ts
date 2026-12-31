export const meta = { name: 'Wrap skirt' }
export default function garment(body: TailorBody, dice: Rolls, set: { length?: number }) {
  const w = body.waist * 0.63,
    d = body.hip * 0.75,
    h = set.length ?? dice.between('hem', 0.5, 0.7)
  const skirt = panel(
    'wrap',
    [line([-w, 0], [w, 0]), line([w, 0], [d, -h]), quad([d, -h], [0, -h - 0.06], [-d, -h]), line([-d, -h], [-w, 0])],
    {
      translation: [0, body.waistHeight, 0],
      wrap: { angle: Math.PI, span: 7.3, widths: [2 * w, 2 * d], radii: [w / 3.65, d / 3.65], length: h },
    },
  )
  return pattern([skirt])
}
