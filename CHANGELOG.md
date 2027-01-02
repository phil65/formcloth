# Changelog

## [Unreleased]

## [0.1.3] - 2027-01-02

- Large cloth no longer tears under its own weight: `drape` gives it two or more shorter time steps per frame, depending on its area and the height of the body, and 84 frames instead of 42 to come to rest. A 0.9 m cape, a cape on a small body and wide long gowns hang properly now. They take about four times as long. Smaller garments come out as before, and an explicit `iterations` keeps one step and 42 frames.

## [0.1.2] - 2027-01-02

- Fixed default-mannequin automatic pinning so separated top seam partners release and close cleanly, reset seam multipliers in post-relaxation, validated XPBD compliance/Float32 outputs, and guarded empty stitch interfaces in `triangulate`.
- Sped up interior scanline point insertion and edge flipping in `triangulate` (removing per-test tuple allocations and pruning inactive triangles).
- Clamped wrap `shoulder`/`rise` blend factors to `[0, 1]`, rejected negative `shoulder`/`rise` in JSON and Float32-overflowing placement in `checkPattern`, cloned `fromJson` object inputs, and fixed `Component.mirror` translation immutability, grainline reflection and optional `wrap.leg`.
- Fixed browser studio JSON downloads (removing double-stringification), added `thigh`, `upperArm` and `neck` to the AI `set_body` tool, validated body patches before mutating state, and ignored stale async `.garment.ts` errors.
- Automatic supports stay only where the sewn cloth can reach them together: one per group of stitched vertices, and none beside a seam that has to close across a gap. Front and back of the README's draft now hang from their middles, without edges stretched to ten times their length. Pieces that meet at one corner close too.
- `checkPattern` refuses the same wraps as `fromJson` (negative `shoulder`, `rise`, widths, length or aspect).
- `fromJson` copies nested `meta`. Wraps that taper to almost nothing, bodies very far from the origin and huge cloth no longer give NaN or hang.
- `triangulate` gives the same vertices on every machine where a point lies exactly at the clearance limit.
- The cape example lies over the shoulders and arms. It started inside the shoulders on a ring 1.6 times as long as its neckline, which tore it into a vest with edges stretched up to 4.6 times.
- A refused body edit in the studio no longer replaces the summary of the garment on show.

## [0.1.1] - 2027-01-02

- The README says how to install the package.

## [0.1.0] - 2027-01-02

The first version on npm.

- Added parametric curves, darts, panels, interfaces, component assembly and measurement-based garment drafts.
- Added a shared garment schema, diagnostics, seven YAML presets and three sandboxed TypeScript examples.
- Added full-scale SVG pattern sheets, R12 DXF and JSON interchange.
- Added a procedural mannequin, matched seam triangulation, XPBD draping and optional Three.js adapters.
- Added the browser pattern studio, headless previews and Bun tests.
- Added GitHub Pages studio build (`bun run site`), `.garment.ts` browser tab, DXF/JSON downloads, multi-angle camera buttons, CI/Pages workflows, and an `acp-web` AI Garment Assistant drawer with 3D/2D vision tools, `/` prompts and `@` resources.
- Bounded program placement and seam allowances, rejected invalid JSON allowances and drape pins, and added
  diagnostics for oversized edges and mesh positions that overflow Float32.
- Fixed open-path crossing detection and preserved defaults for explicitly undefined options and measurements.
- Included cut miters in SVG and DXF sheet bounds and centered fallback labels on their panels.
- Removed stray TypeScript compiler settings from the package manifest.
- Switched garment programs to madmanscript while keeping formcloth's seeded rolls. Default functions can
  have any name, and safe regular expressions and more built-ins are available. Errors without a source location now report line 1.
- Panel and coordinate limits run before curve integration, which now uses relative tolerance.
- Validated JSON edge controls, wraps, stitch data and transforms. Normalized rotations and guarded invalid
  arcs, degenerate cuts, path queries, interface placement and zero-length stitch diagnostics.
- Set a 0.04 m minimum for positive sleeve lengths, scaled bodices and mannequin sections, kept short tops
  below the armhole and rejected trouser starts below the floor.
- Limited tiered skirt fullness and narrowed triangle searches during mesh generation. Corrected open-face
  contacts, shoulder pinning on small and external bodies and the mesh colour fallback.
- Removed overlapping cut loops around darts, omitted duplicate cuts at zero allowance and rounded SVG notch centres.
