import { test, expect } from 'bun:test'
import { CodeError, runProgram } from '../src/program/index.js'
import { chance, checkPattern, toJson, triangulate } from '../src/index.js'

for (const name of ['cape', 'apron-dress', 'wrap-skirt']) {
  test('run ' + name + ' as TypeScript with injected tools', async () => {
    const source = await Bun.file('examples/programs/' + name + '.garment.ts').text()
    const a = await runProgram(source, { height: 1.75 }, { seed: 'linen' })
    const b = await runProgram(source, { height: 1.75 }, { seed: 'linen' })
    expect(toJson(a.pattern)).toEqual(toJson(b.pattern))
    expect(a.meta.name).toBeString()
    expect(a.pattern.body.height).toBe(1.75)
    expect(checkPattern(a.pattern).ok).toBeTrue()
    expect(triangulate(a.pattern).index.length).toBeGreaterThan(0)
  })
}
test('exports and settings stay separate', async () => {
  const source = await Bun.file('examples/programs/apron-dress.garment.ts').text()
  const a = await runProgram(source, {}, { set: { color: '#ffff00' } })
  expect(a.pattern.panels.bib!.color).toBe('#ffff00')
  expect(a.options.color).toBe('#694c93')
})
const wrap = (body: string) => 'export default function garment(body, dice, set) {\n' + body + '\n}'
const triangle = "panel('p', [line([0,0],[1,0]), line([1,0],[0,1]), line([0,1],[0,0])])"

test('named rolls use formcloth seeds and console lines come from one run', async () => {
  const source = `export const options = { length: 0.6 }
    console.log("draft")
    export default function skirt(body, dice, set) {
      options.length = 1
      console.log(set.extra, set.length ?? "unset")
      console.log(dice.between("hem", 0, 1), dice.chance("hem"))
      return pattern([${triangle}])
    }`
  const roll = chance('linen', 'hem')
  const result = await runProgram(source, {}, { seed: 'linen', set: { extra: 'silk' } })
  expect(result.logs).toEqual(['draft', 'silk unset', `${roll} ${roll < 0.5}`])
  expect(result.options).toEqual({ length: 0.6 })
})

test('safe regexes, string patterns and structuredClone are available', async () => {
  const source = `export default () => {
    const text = structuredClone('seam')
    console.log(/ea/.test(text), text.match('e.')[0], text.search('a.'), [...text.matchAll('e.')].length)
    return pattern([${triangle}])
  }`
  expect((await runProgram(source)).logs).toEqual(['true ea 2 1'])
})

test('malformed exported objects report their own line', async () => {
  const source = wrap(`return pattern([${triangle}])`)
  for (const name of ['meta', 'options']) {
    const error = await runProgram(`\nexport const ${name} = []\n${source}`).catch((e) => e)
    expect(error).toMatchObject({ line: 2, kind: 'run', message: 'Line 2: Export meta and options as objects' })
  }
})

test('programs bound panel placement, wrap dimensions and seam allowances', async () => {
  const source = wrap("return pattern([panel('p',[line([0,0],[1,0]),line([1,0],[0,1]),line([0,1],[0,0])],set)])")
  const run = (set: Record<string, unknown>) => runProgram(source, {}, { set })
  await expect(run({ translation: [1e39, 1, 0] })).rejects.toThrow('translation')
  await expect(run({ pivot: [0, -101] })).rejects.toThrow('pivot')
  await expect(run({ seamAllowance: 1e10 })).rejects.toThrow('seamAllowance')
  const base = { widths: [1, 1], radii: [1, 1], length: 1, span: 1, angle: 0 }
  for (const fields of [
    { widths: [1, 101] },
    { radii: [-101, 1] },
    { length: 101 },
    { arcRadius: 101 },
    { leg: -101 },
    { rise: 101 },
    { rise: -0.1 },
    { shoulder: 101 },
    { shoulder: -0.1 },
    { aspect: 1e39 },
    { aspect: 1e-39 },
  ])
    await expect(run({ wrap: { ...base, ...fields } })).rejects.toThrow('wrap')
  const clamped = await runProgram(
    wrap(
      "return pattern([panel('p',[line([0,1],[1,1]),line([1,1],[0,2]),line([0,2],[0,1])],{wrap:{widths:[1,1],radii:[1,1],length:1,span:1,angle:0,shoulder:1e-50,leg:1,rise:1e-50}})])",
    ),
  )
  expect(triangulate(clamped.pattern).positions.every(Number.isFinite)).toBeTrue()
  const result = await run({ translation: [-100, 1, 100], pivot: [100, 0], seamAllowance: 1 })
  expect(result.pattern.panels.p!.seamAllowance).toBe(1)
})

for (const [kind, body] of Object.entries({
  clock: 'return Date.now()',
  network: 'return fetch("url")',
  process: 'return process.env',
  load: 'return import("node:fs")',
  importedClock: 'return import("Date").then(d => d.default())',
  ambient: 'return globalThis',
  slowRegex: 'return /(a+)+$/',
  random: 'return Math["random"]()',
  syntax: 'const = 2',
  runtime: 'throw new Error("oops")',
})) {
  test('reports source line for ' + kind, async () => {
    const e = await runProgram(wrap(body)).catch((e) => e)
    expect(e).toBeInstanceOf(CodeError)
    expect(e.line).toBe(2)
    expect(e.message).toStartWith('Line 2: ')
    expect(e.kind).toBe(kind === 'syntax' || kind === 'slowRegex' ? 'read' : 'run')
  })
}
test('timeout, byte caps and malformed program results', async () => {
  const timeout = await runProgram(wrap('while(true) {}'), {}, { timeout: 30 }).catch((e) => e)
  expect(timeout).toBeInstanceOf(CodeError)
  expect(timeout).toMatchObject({ kind: 'endless', line: 1 })
  await expect(runProgram(wrap('return "x".repeat(9000)'), {}, { maxBytes: 2000 })).rejects.toThrow(/Line 1: .*2 kB/)
  const combined = `export const meta = { name: "x".repeat(900) }\n${wrap(`return pattern([${triangle}])`)}`
  await expect(runProgram(combined, {}, { maxBytes: 1000 })).rejects.toThrow('Line 1: Output exceeds')
  await expect(runProgram(wrap(''), {}, { maxBytes: 20 })).rejects.toThrow(/Line 1: .*source byte/)
  await expect(runProgram('const x = 1')).rejects.toThrow('export default')
  await expect(runProgram(wrap('return pattern([])'))).rejects.toThrow('Return pattern')
})

for (const method of ['match', 'search', 'matchAll'])
  test('blocks slow string patterns via ' + method, async () => {
    const source = wrap(`return 'aaaa!'['${method}']('(a+)+$')`)
    const error = await runProgram(source).catch((e) => e)
    expect(error).toBeInstanceOf(CodeError)
    expect(error.line).toBe(2)
    expect(error.message).toContain('could take too long')
  })

test('split and replacement methods treat strings literally', async () => {
  const source = wrap(`
    const text = 'a.b.c'
    throw new Error([text.split('.').join('+'), text.replace('.', '+'), text.replaceAll('.', '+')].join(' '))
  `)
  await expect(runProgram(source)).rejects.toThrow('a+b+c a+b.c a+b+c')
})

test('nested helpers can return and top-level results still go through pattern checks', async () => {
  const source = wrap('const a = function(){return 1}; const b = ()=>{return a()}; throw new Error("ran "+b())')
  await expect(runProgram(source)).rejects.toThrow('ran 1')
  const e = await runProgram(source + '\nif (true) {return {draft: {}, meta: {}, options: {}}}').catch((e) => e)
  expect(e).toMatchObject({ kind: 'run', line: 1 })
  expect(e.message).toContain('Return pattern')
})

test('global diagnostics skip comments, string literals and property names', async () => {
  const source = wrap('// Date\nconst options = {Date: "Date"}\nconst value = options.Date\nreturn Date.now()')
  expect(await runProgram(source).catch((e) => e)).toMatchObject({ kind: 'run', line: 5 })
})

test('checks panel, edge and coordinate limits before computing lengths', async () => {
  const many = wrap("return pattern(Array.from({length:129}, (_,i)=>panel('p'+i,[])))")
  await expect(runProgram(many)).rejects.toThrow('128 panels')
  const edges = wrap("return pattern([panel('p',Array(513).fill(line([0,0],[20,0])))])")
  await expect(runProgram(edges)).rejects.toThrow('512 edges')
  for (const edge of ['quad([0,0],[1e150,1],[0,1])', 'cubic([0,0],[1,1],[1e150,1],[0,1])', 'arc([0,0],1e150,0,1)']) {
    await expect(
      runProgram(wrap(`return pattern([panel('p',[line([0,0],[20,0])]),panel('q',[${edge}])])`)),
    ).rejects.toThrow('100 m')
  }
  await expect(runProgram(wrap("return pattern([panel('p',[quad([0,0],[40,0],[1,1])])])"))).rejects.toThrow(
    'control polygon',
  )
})
