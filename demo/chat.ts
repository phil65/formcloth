import type { AcpChat } from 'acp-web/ui'
import type { BodyMeasures } from '../src/index.js'

export type StudioMode = 'yaml' | 'program'

/** What the studio lets an agent inspect and edit. */
export interface Desk {
  mode(): StudioMode
  text(): string
  body(): BodyMeasures
  summary(): string
  writeYaml(text: string): Promise<string>
  writeProgram(text: string): Promise<string>
  setBody(patch: Partial<BodyMeasures>): Promise<string>
  picture(view: string): Promise<string>
  guide: string
  views: readonly string[]
}

const PROGRAM_HELP = `Custom .garment.ts programs run in madmanscript. Keep everything in one file.
- Export a default function with any name, e.g. \`export default function garment(body, dice, set) { return pattern(panels, stitches) }\`.
- Optional plain objects include \`export const meta = { name: '...' }\` and \`export const options = { length: 0.6 }\`.
  The studio passes an empty set. Choose defaults yourself, e.g. \`set.length ?? options.length\`.
- External imports, files, network, clocks and Math.random are unavailable. Slow regular expressions are rejected.
- These helpers make plain data. Use \`line(a, b)\`, \`quad(a, c, b)\`, \`cubic(a, c, d, b)\`, \`arc(center, r, startDeg, sweepDeg)\`,
  \`panel(name, edges, { translation, rotation, wrap, color, seamAllowance, label })\`,
  \`iface(panel, edgeIndices, flip?, ruffle?)\`, \`stitch(a, b, ratio?)\`, \`pattern(panels, stitches?)\`.
- Lengths are in metres, y up, soles at 0, facing +z. Give each decision a stable name in \`dice.pick(name, list)\`,
  \`dice.between(name, a, b)\`, \`dice.whole(name, a, b)\` or \`dice.chance(name, share)\`.`

const PROMPT = (desk: Desk) => `You design parametric 2D sewing patterns and draped 3D garments in formcloth.
Work like this: inspect the current state (get_garment), edit either the YAML design (set_garment) or write a custom
.garment.ts program (set_program), optionally adjust body measures in metres (set_body), and inspect the result with
pictures (look — 3D views front, three-quarter, side, back, or the 2D flat pattern) before finishing.

Prefer declarative YAML (set_garment) for standard tops, skirts, dresses, trousers and jumpsuits. Use set_program
when the user asks for something outside the built-in schema (capes, wrap skirts, aprons, custom panels).

## Garment YAML fields
${desk.guide}

## Custom programs
${PROGRAM_HELP}`

function tools(desk: Desk) {
  const image = async (view: string) => {
    const url = await desk.picture(view)
    return { type: 'image' as const, data: url.slice(url.indexOf(',') + 1), mimeType: 'image/png' }
  }
  return [
    {
      name: 'get_garment',
      description: 'Current mode (yaml or program), source text, body measurements in metres, and pattern/drape stats.',
      annotations: { readOnlyHint: true },
      handler: () =>
        JSON.stringify(
          {
            mode: desk.mode(),
            source: desk.text(),
            body: desk.body(),
            summary: desk.summary(),
          },
          null,
          2,
        ),
    },
    {
      name: 'set_garment',
      description:
        'Replaces the Garment YAML design, validates it, rebuilds the 2D pattern and drapes it in 3D. Returns errors/warnings or pattern and drape metrics.',
      inputSchema: { type: 'object', properties: { yaml: { type: 'string' } }, required: ['yaml'] },
      handler: ({ yaml }: Record<string, unknown>) => desk.writeYaml(String(yaml ?? '')),
    },
    {
      name: 'set_program',
      description:
        'Runs a custom .garment.ts program in madmanscript, builds its 2D pattern and drapes it in 3D. Returns line-numbered errors or pattern and drape metrics.',
      inputSchema: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
      handler: ({ code }: Record<string, unknown>) => desk.writeProgram(String(code ?? '')),
    },
    {
      name: 'set_body',
      description:
        'Updates mannequin body measurements in metres (height, chest, underbust, waist, hip, shoulders, arm, inseam, thigh, upperArm, neck) and re-drapes.',
      inputSchema: {
        type: 'object',
        properties: {
          height: { type: 'number' },
          chest: { type: 'number' },
          underbust: { type: 'number' },
          waist: { type: 'number' },
          hip: { type: 'number' },
          shoulders: { type: 'number' },
          arm: { type: 'number' },
          inseam: { type: 'number' },
        },
      },
      handler: (args: Record<string, unknown>) => {
        const patch: Partial<BodyMeasures> = {}
        for (const k of ['height', 'chest', 'underbust', 'waist', 'hip', 'shoulders', 'arm', 'inseam'] as const) {
          if (typeof args[k] === 'number' && Number.isFinite(args[k])) patch[k] = args[k]
        }
        return desk.setBody(patch)
      },
    },
    {
      name: 'look',
      description: `Captures a PNG image of the garment. Views: ${desk.views.join(', ')}.`,
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: { view: { type: 'string', enum: [...desk.views] } },
      },
      handler: async ({ view }: Record<string, unknown>) => {
        const name = desk.views.includes(String(view)) ? String(view) : desk.views[0]!
        return [await image(name), { type: 'text' as const, text: `The ${name} view.` }]
      },
    },
  ]
}

export async function openChat(host: HTMLElement, desk: Desk, onClose?: () => void): Promise<AcpChat> {
  const { mountAcpChat } = await import('acp-web/ui')
  const chat = mountAcpChat(host, {
    title: 'Garment agent',
    appName: 'formcloth Pattern studio',
    clientInfo: { name: 'formcloth-studio', title: 'formcloth Pattern studio', version: '0.1.1' },
    storageKey: 'formcloth:acp-web:v1',
    theme: 'light',
    closable: true,
    systemPrompt: () => PROMPT(desk),
    tools: tools(desk),
    prompts: [
      {
        name: 'dress',
        title: 'Design a dress',
        description: 'Draft a dress from a short style brief and check the 3D drape',
        arguments: [{ name: 'style', description: 'e.g. emerald evening gown, summer tiered dress', required: true }],
        template:
          'Design a dress in Garment YAML matching this style: {style}. Apply it with set_garment, then check front and three-quarter views with look and refine if needed.',
      },
      {
        name: 'program',
        title: 'Custom .garment.ts',
        description: 'Write a custom .garment.ts sewing pattern program',
        arguments: [{ name: 'idea', description: 'e.g. hooded cloak, asymmetric poncho, wrap skirt', required: true }],
        template:
          'Write a custom .garment.ts program for: {idea}. Run it with set_program, fix any errors, and inspect both pattern and front views with look.',
      },
      {
        name: 'fit',
        title: 'Check & adjust fit',
        description: 'Inspect front, side and back views and suggest or apply improvements',
        template:
          'Inspect the current garment with get_garment and look at front, side, back and pattern views. Summarize the panel structure, stitch balance and fit, and suggest concrete tweaks.',
      },
      {
        name: 'explain',
        title: 'Explain pattern',
        description: 'Explain the panels, seams and construction of the active pattern',
        template:
          'Read the active garment with get_garment and look at the pattern view. Explain the pattern pieces, dart/seam construction and assembly order.',
      },
    ],
    resources: [
      {
        uri: 'formcloth://active/garment',
        name: 'Current garment',
        description: 'Active YAML or .garment.ts source, body measurements and draping summary',
        mimeType: 'application/json',
        read: () =>
          JSON.stringify(
            {
              mode: desk.mode(),
              source: desk.text(),
              body: desk.body(),
              summary: desk.summary(),
            },
            null,
            2,
          ),
      },
    ],
    attachments: [
      { label: 'Send 3D view', title: 'Attach current 3D drape canvas', capture: () => desk.picture('front') },
      { label: 'Send 2D pattern', title: 'Attach 2D flat pattern sheet', capture: () => desk.picture('pattern') },
    ],
    starterPrompts: [
      {
        label: 'Emerald godet gown',
        prompt: 'Design an emerald-green fitted dress with a v-neck, 6 godets and gold accent panels. Check it in 3D.',
      },
      {
        label: 'Tailored jumpsuit',
        prompt:
          'Make a tailored navy jumpsuit with a shirt collar, fitted waistband and medium sleeves. Inspect the drape.',
      },
      {
        label: 'Custom rain cape',
        prompt:
          'Write a custom .garment.ts program for a knee-length circular rain cape and verify both pattern and drape.',
      },
      {
        label: 'Resize to petite',
        prompt: 'Adjust body measures to a petite 1.56 m frame and re-balance the current garment proportions.',
      },
    ],
    bridgeCommand: (origin: string) =>
      `npx acp-web bridge --agent claude-agent-acp --unset-env ANTHROPIC_API_KEY --allow-origin ${origin}`,
    placeholder: 'Describe a garment or pattern tweak…',
  })
  if (onClose) chat.element.addEventListener('acp-close', onClose)
  return chat
}
