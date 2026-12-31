import { Host, Runtime } from 'psychoscript'
import { chance, measures, type BodyMeasures } from '../format/shapes.js'
import { fromJson } from '../export/json.js'
import { checkPattern } from '../check/index.js'
import type { Pattern } from '../pattern/index.js'

export class CodeError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly kind: 'read' | 'run' | 'endless' = 'run',
  ) {
    super(`Line ${line}: ${message}`)
    this.name = 'CodeError'
  }
}
export interface ProgramOptions {
  seed?: number | string
  set?: Record<string, unknown>
  timeout?: number
  maxBytes?: number
}
export interface ProgramResult {
  pattern: Pattern
  meta: Record<string, unknown>
  options: Record<string, unknown>
  logs: string[]
}
export interface Dice {
  chance(name: string, share?: number): boolean
  between(name: string, from: number, to: number): number
  whole(name: string, from: number, to: number): number
  pick<T>(name: string, list: T[]): T
}
const prelude = `
 Math['random']=()=>{throw new Error('Use dice.between(name, 0, 1)')};
 const __dice={
 chance:(name,share=.5)=>__roll(name)<share,
 between:(name,a,b)=>a+(b-a)*__roll(name),
 whole:(name,a,b)=>a+Math.floor((b-a+1)*__roll(name)),
 pick:(name,items)=>items[Math.floor(__roll(name)*items.length)]
 };
 const line=(a,b)=>({kind:'line',a,b});
 const quad=(a,c,b)=>({kind:'quad',a,c,b});
 const cubic=(a,c,d,b)=>({kind:'cubic',a,c,d,b});
 const arc=(center,radius,angle,sweep)=>({kind:'arc',center,radius,angle,sweep});
 const panel=(name,edges,settings={})=>({...settings,name,outline:{edges}});
 const iface=(p,indices,flip=false,ruffle=1)=>({edges:[].concat(indices).map(edge=>({panel:typeof p==='string'?p:p.name,edge})),flip,ruffle});
 const stitch=(a,b,ratio=1)=>({a,b,ratio});
 const pattern=(panels,stitches=[])=>({panels,stitches});
`.replace(/\n\s*/g, ' ')

const allowed = new Set(
  'Math Number String Boolean Array Object JSON Set Map Error TypeError RangeError Infinity NaN undefined parseFloat parseInt isFinite isNaN console line quad cubic arc panel iface stitch pattern'.split(
    ' ',
  ),
)
function inspect(ast: unknown) {
  const stack = [ast]
  while (stack.length) {
    const value = stack.pop()
    if (!value || typeof value !== 'object') continue
    const n = value as { type?: string; regex?: unknown; loc?: { start: { line: number } } }
    if (n.type?.startsWith('Import') || n.regex)
      throw new CodeError(
        'Omit imports and regular expressions. Use local functions and string operations',
        n.loc?.start.line ?? 1,
        'read',
      )
    for (const field of Object.values(n)) if (typeof field === 'object') stack.push(field)
  }
}
function read(source: string, timeout: number) {
  const deadline = performance.now() + timeout
  const runtime = Runtime.make({ typescript: true })
  const exported = new Set<string>()
  let main = 0
  // Only erase tokens identified as exports by the parser, keeping source locations.
  for (;;) {
    const program = runtime.compile(source)
    if (program.ok) {
      inspect(program.value.ast)
      for (const name of program.value.globals)
        if (!allowed.has(name)) {
          const line = source.slice(0, source.indexOf(name)).split('\n').length
          throw new CodeError(
            `${name} is unavailable. Use the supplied body, dice, set and pattern helpers`,
            line,
            'read',
          )
        }
      if (!main) throw new CodeError('Write export default function garment(body, dice, set)', 1, 'read')
      return { source, main, fields: [...exported].join(',') }
    }
    const { message, location } = program.error
    const { line, column } = location ?? { line: 1, column: 1 }
    const offset =
      source
        .split('\n')
        .slice(0, line - 1)
        .reduce((n, s) => n + s.length + 1, 0) +
      column -
      1
    const token = /^export(\s+default(?=\s+function\s+garment\b)|(?=\s+const\s+(meta|options)\b))/.exec(
      source.slice(offset),
    )
    if (!token) throw new CodeError(message, line, 'read')
    if (performance.now() > deadline)
      throw new CodeError('Reading took too long. Simplify the program', line, 'endless')
    if (token[2]) {
      if (exported.has(token[2])) throw new CodeError('Export each constant only once', line, 'read')
      exported.add(token[2])
    } else {
      if (main) throw new CodeError('Export only one garment function', line, 'read')
      main = line
    }
    source = source.slice(0, offset) + token[0].replace(/\S/g, ' ') + source.slice(offset + token[0].length)
  }
}
const bytes = (s: string) => new TextEncoder().encode(s).length
export async function runProgram(
  source: string,
  body: Partial<BodyMeasures> = {},
  settings: ProgramOptions = {},
): Promise<ProgramResult> {
  const { seed = 0, timeout = 500, maxBytes = 256000, set = {} } = settings
  if (!Number.isFinite(timeout) || timeout <= 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new CodeError('Use positive timeout and maxBytes', 1, 'read')
  if (bytes(source) > Math.min(maxBytes, 150000))
    throw new CodeError('Program exceeds the source byte limit. Shorten it', 1, 'read')
  const input = measures(body)
  let line = 1
  try {
    const program = read(source, timeout)
    line = program.main
    const runtime = Runtime.make({
      typescript: true,
      limits: { timeoutMs: Math.ceil(timeout), maxOutputBytes: maxBytes },
      globals: () => ({
        __body: input,
        __set: set,
        __roll: Host.fn(([name]) => {
          if (typeof name !== 'string') throw Host.fail('Name', 'Pass a string name to dice')
          return chance(seed, name)
        }),
      }),
    })
    const result = await runtime.execute(
      prelude + program.source + '\n;return {draft:garment(__body,__dice,__set),' + program.fields + '}',
    )
    if (!result.ok) {
      const { location, kind, message } = result.error
      const own = [...message.matchAll(/<program>:(\d+):(\d+)/g)].find(
        ([, l, c]) => Number(l) > 1 || Number(c) > prelude.length,
      )
      const at = own ? Number(own[1]) : location?.line
      throw new CodeError(
        message,
        at && at <= source.split('\n').length ? at : line,
        kind === 'TimeoutExceeded' ? 'endless' : 'run',
      )
    }
    if (result.truncated || bytes(JSON.stringify(result.value) ?? '') > maxBytes)
      throw new CodeError('Output exceeds the byte limit. Return fewer pieces or logs', line)
    const {
      draft,
      meta = {},
      options = {},
    } = result.value as {
      draft: { panels: { name: string }[]; stitches: unknown[] }
      meta: Record<string, unknown>
      options: Record<string, unknown>
    }
    if (!Array.isArray(draft?.panels) || !draft.panels.length || !Array.isArray(draft.stitches))
      throw new CodeError('Return pattern([panel(...)], [stitch(...)])', line)
    for (const value of [meta, options])
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new CodeError('Export meta and options as objects', line)
    const panels = Object.fromEntries(draft.panels.map((p) => [p.name, p]))
    if (Object.keys(panels).length !== draft.panels.length) throw new CodeError('Give every panel a unique name', line)
    const pattern = fromJson({ panels, stitches: draft.stitches, meta, body: input })
    let perimeter = 0
    for (const p of Object.values(pattern.panels)) {
      perimeter += p.outline.length()
      if (!(perimeter <= 100 && p.outline.length() <= 20))
        throw new CodeError('Keep panel perimeters below 20 m each and 100 m in total', line)
      if (!p.name || !p.edges.length || p.edges.length > 512 || !p.edges.every((e) => e.length() < 12))
        throw new CodeError('Use named pieces with up to 512 edges below 12 m each', line)
    }
    const check = checkPattern(pattern)
    if (!check.ok) throw new CodeError(check.errors.join('\n'), line)
    return { pattern, meta, options, logs: [...(result.logs ?? [])] }
  } catch (e) {
    if (e instanceof CodeError) throw e
    throw new CodeError(String(e), line)
  }
}
