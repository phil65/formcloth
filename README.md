# formcloth

Parametric sewing patterns and lightweight 3D cloth draping in TypeScript. MIT.

A sibling of formfolk, formhouse, formcad and formmotion. The component and interface model takes inspiration from
ETH Zurich's [GarmentCode](https://github.com/maria-korosteleva/GarmentCode) (MIT). The drafts, procedural mannequin,
meshing and solver are implemented here. No body assets or sibling packages are required.

## Install

```bash
bun add formcloth        # or: npm install formcloth
bun add three            # only for formcloth/three
```

## Try it

Live browser studio: https://phil65.github.io/formcloth/ (YAML & `.garment.ts` editor, body measurement sliders, full-scale SVG/DXF/JSON pattern export, interactive 3D XPBD drape, and an **AI Garment Assistant powered by [`acp-web`](https://www.npmjs.com/package/acp-web)** with 3D/2D vision capture, `/` prompts and `@` resources).

Or run it locally: `bun install`, then `bun run dev` and open the printed local URL. `bun run site` builds the static site in `site/`.

```ts
import { buildGarment, checkPattern, drape, mannequin, toSvg, toDxf, toJson, fromJson } from 'formcloth'

const body = { height: 1.72, chest: 0.94, waist: 0.76, hip: 0.99 }
const dress = buildGarment({
  top: 'FittedShirt',
  neckline: 'v',
  bottom: 'GodetSkirt',
  panels: 6,
  length: 0.76,
  color: '#256662',
  accent: '#e5a450',
}, body)

const report = checkPattern(dress)
if (!report.ok) throw Error(report.errors.join('\n'))
const svg = toSvg(dress)
const dxf = toDxf(dress)
const copy = fromJson(toJson(dress))
const skin = mannequin(body)
const cloth = drape(copy, skin)
console.log(cloth.stats)
```

The host supplies parsed objects, reads source text and saves outputs. The library has no file access. Only
`formcloth/program` loads madmanscript. Only `formcloth/three` needs the optional Three.js peer.

## Garment text

Pass the result of a YAML or JSON parser to `checkGarment(value)`. Both checkers return
`{ ok, errors: string[], warnings: string[] }`. Correct errors before building. Warnings describe choices such as a
sleeve on a strapless bodice. `GARMENT_SCHEMA`, the `Garment` type and `garmentGuide()` use the same field table.

Choose at least one of the first three rows. Components meet in order at the waist. A top with a skirt makes
a dress, and a top with Pants makes a jumpsuit.

| Field | Choices or meaning |
| --- | --- |
| top | Shirt, FittedShirt, Tee, strapless |
| waistband | StraightWB, FittedWB |
| bottom | SkirtCircle, AsymmSkirtCircle, Skirt2, SkirtManyPanels, PencilSkirt, GodetSkirt, SkirtLevels, Pants |
| neckline | circle, v, square, trapezoid, curvy, boat |
| collar | stand, turtleneck, shirt-collar |
| sleeve | 0 for sleeveless or 0.04 to 1 m. Tee defaults to 0.205 |
| topLength, length, bandWidth | Shoulder to hem, lower piece length, waistband height |
| ease, seamAllowance | Added circumference, cut margin (default 0.01) |
| flare | Fraction of a full circle for circle skirts |
| panels, levels | Number of gores or tiers |
| gather | Fullness multiplier for Skirt2 or each tier of SkirtLevels |
| color, accent | Quoted six-digit hex colours for main fabric and details |

Find seven ready-to-edit inputs in [examples](examples/). The schema and defaults are experimental.

All lengths are in metres. A formfolk `figure.measures` can go straight into `buildGarment(design, figure.measures)`.
`measures(partial)` fills in height, chest, underbust, waist, hip, neck, shoulders, arm, inseam, thigh and upperArm
from `standardBody` and derives waistHeight, shoulderHeight, armscyeDepth, hipDepth and rise unless supplied.
For a different stature, supply the matching girths and limb lengths too.

A specified `topLength` is extended if necessary to leave 0.02 m below the armhole. The waistband and lower
pieces follow the adjusted hem. Pants must start above the floor, so reduce `topLength` or `bandWidth` if needed.
SkirtLevels distributes excess fullness across the tiers to limit the hem to eight times the eased waist or 8 m,
whichever is smaller.

## Drafting and assembly

```ts
import { Component, Panel, iface, line, quad } from 'formcloth'

const front = new Panel('front', [
  line([0, 0], [0.4, 0]),
  line([0.4, 0], [0.4, -0.5]),
  quad([0.4, -0.5], [0.2, -0.55], [0, -0.5]),
  line([0, -0.5], [0, 0]),
], { translation: [-0.2, 1.1, 0.18] })
const back = new Panel('back', front.outline, { translation: [0.2, 1.1, -0.18], rotation: [0, 180, 0] })
const pair = new Component([front, back])
pair.sew(iface(front, 1), iface(back, 3, true))
pair.sew(iface(front, 3), iface(back, 1, true))
const pattern = pair.assembly()
```

- A panel has one closed, simple loop in local x/y. Use `line(a,b)`, `quad(a,c,b)`, `cubic(a,c,d,b)` or
  `arc(center,radius,startDegrees,sweepDegrees)`. Positive offsets go left along the path.
- Edges use their native parameter from 0 to 1. `EdgeSequence` walks and splits by length fraction.
  Transforms return new paths. `insertDart(edge, fraction, width, depth)` cuts towards the left for positive depth.
  `cutIntoEdge` fits an open sequence between two length fractions.
- `iface(panel, indices, flip, ruffle)` selects zero-based edges. Flip reverses order and direction. A ruffle of 2
  halves the effective length. `sew(a,b,ratio)` declares the expected effective length of A divided by B.
  The mesher matches actual material by normalized distance, including each corner on either side.
- Build a component directly with e.g. `FittedShirt(body, design)`, or compose one with `MetaGarment(design, body)`.
  Component transforms change their panels in place. `placeByInterface(own, target, gap, targetComponent)`
  aligns the length-weighted centres. `assembly(body, meta)` collects the tree into named panels and stitches.
- Initial placement uses a pivot, a translation and XYZ Euler degrees or an [x,y,z,w] quaternion. Optional
  `wrap` placement maps a flat piece onto a tapered cylinder, with angle and span in radians.

`checkPattern` looks for open or crossing outlines, collapsed edges, invalid or reused seam references,
length ratios differing by over 8%, and pieces below the floor in their starting placement.
SVG sheets use millimetre dimensions at full scale, solid seams, dashed cut lines, grain arrows and matching
stitch numbers. Check the 10 cm bar after printing at 100%. DXF is ASCII R12 with coordinates in millimetres
and CUT, SEAM, GRAIN, NOTCH and TEXT layers. Zero seam allowance omits the separate cut line in both formats.
JSON preserves the analytic edges and placement.

## Drape and render

```ts
import { garmentObject, mannequinObject } from 'formcloth/three'

scene.add(mannequinObject(skin), garmentObject(cloth))
```

`drape(pattern, bodyMesh?, options?)` defaults to the built-in mannequin. Supply any indexed body with
`positions: Float32Array` and `index: Uint32Array` in the same frame. Use outward-facing triangles, y up,
soles at zero, facing +z in an A-pose. Start panels near the body surface.
`triangulate(pattern, step)` samples the seams, clips ears, inserts interior points and flips edges.
The default spacing is 0.035 m. Finer meshes take longer.

XPBD uses damped gravity, distance constraints for stretch, opposite-vertex distances for bending, progressive seam
closure and spatially hashed triangle contacts. Defaults are 42 frames, 6 iterations, dt 1/75 s, gravity 9.81,
stretch compliance 0.000002, bending compliance 0.002 and clearance 0.012 m. `pins` replaces automatic shoulder
or upper-edge support with vertex indices. Use an empty list for free fall. The solver runs synchronously.
Cloth with more area than about half the square of the body height, such as a long cape or a wide gown, gets two or more
shorter time steps per frame, so its weight does not tear it, and 84 frames, as it falls further before it hangs still.
That takes longer. An explicit `iterations` keeps one step and 42 frames.

The result includes flat points, panel vertex ranges, paired seam indices, and formfolk-compatible Part fields.
Weights initially bind everything to joint zero. A host must fit skinning for animation. Stats report vertices,
triangles, elapsed milliseconds, maximum and mean final seam gap in metres, and cumulative contact corrections.
Timing varies by machine. Geometric results repeat for the same inputs and runtime.

## Custom programs

```ts
import { runProgram } from 'formcloth/program'

const result = await runProgram(source, body, {
  seed: 'linen',
  set: { length: 0.58 },
  timeout: 500,
  maxBytes: 256000,
})
console.log(result.meta, result.options, result.pattern, result.logs)
```

See [cape](examples/programs/cape.garment.ts), [wrap skirt](examples/programs/wrap-skirt.garment.ts) and
[apron dress](examples/programs/apron-dress.garment.ts). Export a default function such as
`export default function garment(body, dice, set)`. The name is up to you. Return `pattern(panels, stitches)`.
The [helpers](examples/programs/helpers.d.ts) `line`, `quad`, `cubic`, `arc`, `panel`, `iface`, `stitch` and
`pattern` construct plain data. Formcloth restores classes and checks the pattern.

You can also export plain objects `meta` and `options`. Formcloth passes `set` through unchanged, without checking
it against `options` or filling in defaults. Choose defaults in the function, for example `set.length ?? options.length`.
Madmanscript runs top-level code once to read the exports and again to make the pattern. Changes inside the
function leave the returned `meta` and `options` unchanged. Only the second run's console lines appear in
`result.logs`. Madmanscript truncates oversized logs.

Programs have no external modules, files, network, clock or `Math.random`. Madmanscript checks regular expression
literals and string patterns in `match`, `matchAll` and `search` and rejects expressions that could take too long.
For random choices, use `dice.pick(name, items)`, `dice.between(name, low, high)`, `dice.whole(name, low, high)` or
`dice.chance(name, share)`, where the share is 0.5 if you leave it out. Each name has a stable draw
from formcloth's `chance(seed, name)`. For consistency across engines, madmanscript rounds the results of
some math functions, including `Math.sin` and `Math.cos`.

The defaults above limit each run in milliseconds and serialized output and logs in bytes. Source is limited
to the smaller of maxBytes and 150,000 bytes. Return up to 128 panels with at most 512 edges and 20 m perimeter
each. Keep edges under 12 m and total perimeter within 100 m. Coordinates, control points and radii must be
within 100 m of zero, with each control polygon at most 60 m long.
`CodeError` gives a one-based line and kind (read, run or endless).
Errors without a source location fall back to line 1. VM timeouts do not bound host geometry work
or provide a process memory limit.

## Limits and checks

This is a drafting and visual fit prototype. Check measurements, allowances at darts and sharp corners, seam ease
and closure access on a toile before cutting fabric. Offsets and curve checks use sampled paths. There is no
grading, fabric calibration, self-collision, continuous collision detection or guarantee against clipping.
The mannequin is a set of overlapping lofts. Detailed anatomy and garment fasteners are outside this version.

```sh
bun test
bun run typecheck
bun run lint
bun run fmt:check
bun run build
bun scripts/shot.ts /tmp/formcloth-shots
```

The last command needs headless Chrome or a Playwright Chromium installation. It writes one SVG, PNG and JSON
report per preset, `studio.png` and `stats.json` (defaults to `out/shots` when no path is passed).
