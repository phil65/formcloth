import { test, expect } from 'bun:test'
import { CodeError, runProgram } from '../src/program/index.js'
import { checkPattern, toJson, triangulate } from '../src/index.js'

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
for (const [kind, body] of Object.entries({
  clock: 'return Date.now()',
  network: 'return fetch("url")',
  process: 'return process.env',
  load: 'return import("Date")',
  ambient: 'return globalThis',
  regex: 'return /a+/',
  random: 'return Math["random"]()',
  syntax: 'const = 2',
  runtime: 'throw new Error("oops")',
})) {
  test('reports source line for ' + kind, async () => {
    const e = await runProgram(wrap(body)).catch((e) => e)
    expect(e).toBeInstanceOf(CodeError)
    expect(e.line).toBe(2)
  })
}
test('timeout, byte caps and malformed program results', async () => {
  const timeout = await runProgram(wrap('while(true) {}'), {}, { timeout: 30 }).catch((e) => e)
  expect(timeout.kind).toBe('endless')
  await expect(runProgram(wrap('return "x".repeat(9000)'), {}, { maxBytes: 2000 })).rejects.toThrow('byte limit')
  await expect(runProgram(wrap(''), {}, { maxBytes: 20 })).rejects.toThrow('source byte')
  await expect(runProgram('const x = 1')).rejects.toThrow('export default')
  await expect(runProgram(wrap('return pattern([])'))).rejects.toThrow('Return pattern')
})
