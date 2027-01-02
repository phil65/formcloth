# Changelog

## [Unreleased]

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
