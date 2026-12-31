import tee from '../examples/t-shirt.yaml' with { type: 'text' }
import dress from '../examples/fitted-dress.yaml' with { type: 'text' }
import circle from '../examples/circle-skirt.yaml' with { type: 'text' }
import pants from '../examples/pants.yaml' with { type: 'text' }
import godet from '../examples/godet-dress.yaml' with { type: 'text' }
import jumpsuit from '../examples/jumpsuit.yaml' with { type: 'text' }
import tiered from '../examples/tiered-skirt.yaml' with { type: 'text' }
import cape from '../examples/programs/cape.garment.ts' with { type: 'text' }
import wrapSkirt from '../examples/programs/wrap-skirt.garment.ts' with { type: 'text' }
import apronDress from '../examples/programs/apron-dress.garment.ts' with { type: 'text' }

export const presets: Record<string, string> = {
  't-shirt': tee,
  'fitted-dress': dress,
  'circle-skirt': circle,
  pants,
  'godet-dress': godet,
  jumpsuit,
  'tiered-skirt': tiered,
}

export const programPresets: Record<string, string> = {
  cape,
  'wrap-skirt': wrapSkirt,
  'apron-dress': apronDress,
}
