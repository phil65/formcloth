export const meta = { name: 'Market apron' }
export const options = { color: '#694c93' }
export default function garment(body: TailorBody, dice: Rolls, set: { color?: string }) {
  const a = body.chest * 0.135,
    w = body.waist * 0.27,
    h = body.shoulderHeight - body.waistHeight - 0.09
  const color = set.color ?? options.color
  const bib = panel(
    'bib',
    [
      line([-a, 0], [a, 0]),
      quad([a, 0], [a, -h * 0.7], [w, -h]),
      line([w, -h], [-w, -h]),
      quad([-w, -h], [-a, -h * 0.7], [-a, 0]),
    ],
    { translation: [0, body.waistHeight + h, 0.16], color },
  )
  const k = dice.between('hem', 0.5, 0.62)
  const skirt = panel(
    'apron',
    [line([-w, 0], [w, 0]), line([w, 0], [0.34, -k]), line([0.34, -k], [-0.34, -k]), line([-0.34, -k], [-w, 0])],
    { translation: [0, body.waistHeight, 0.16], color },
  )
  return pattern([bib, skirt], [stitch(iface(bib, 2, true), iface(skirt, 0))])
}
