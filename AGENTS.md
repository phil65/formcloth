# Working on formcloth

Formcloth turns measurements and a garment description into a pattern, then a static cloth mesh.

- Use Bun for installation, scripts, tests and builds. Run `bun run fmt` after edits. Keep single quotes,
  no semicolons and a 120-column print width.
- Before committing run `bun test && bun run typecheck && bun run lint && bun run fmt:check && bun run build`.
  Run `bun run demo` and `bun scripts/shot.ts` for preview changes. Inspect the resulting sheets and PNGs.
  Browser work stays headless. Keep generated images, dist and dependencies out of commits.
- Keep relative imports in src ending in .js. The library does no file I/O. Only src/three imports the optional
  three peer. Madmanscript is the sole direct runtime dependency. Only madmanscript imports psychoscript.
  Parse YAML in the host.
- Keep compatibility with formfolk through data shapes. No sibling runtime dependencies, SMPL or body asset downloads.
  Use metres, y up, +z forward, soles at zero. Euler rotations use degrees and wrap spans use radians.
- Keep geometry deterministic. Use chance(seed, name) for choices. Ignore elapsed milliseconds in comparisons.
- Change fields in src/format/shapes.ts. Only expose implemented fields. Errors and warnings should explain how
  to fix the input. Add a regression test and update the change log.
- src/pattern owns curves, panels, interfaces and assembly. src/garments composes them. src/check and src/export
  operate on assembled patterns. src/program uses madmanscript's generatorOf with typed host functions and
  formcloth's chance for rolls. Pass the resulting data through the JSON reader. Never evaluate user programs
  with a host loader. src/drape owns mannequin generation, meshing, contacts and XPBD.
- Test geometry with simple numeric cases and check all presets in examples. For draping verify finite positions,
  triangle coverage, matching seams and visual fit. Small stitch gaps alone cannot establish fit.

## Releases

The version is in `package.json`. A pushed tag `vX.Y.Z` publishes to npm through Trusted Publishing (the `release` job in
`ci.yml`) and makes a GitHub release. `[Unreleased]` in `CHANGELOG.md` gets the version and the date in the commit that bumps it.
