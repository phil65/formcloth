import tee from '../examples/t-shirt.yaml' with { type: 'text' }
import dress from '../examples/fitted-dress.yaml' with { type: 'text' }
import circle from '../examples/circle-skirt.yaml' with { type: 'text' }
import pants from '../examples/pants.yaml' with { type: 'text' }
import godet from '../examples/godet-dress.yaml' with { type: 'text' }
import jumpsuit from '../examples/jumpsuit.yaml' with { type: 'text' }
import tiered from '../examples/tiered-skirt.yaml' with { type: 'text' }

export const presets: Record<string, string> = {
  't-shirt': tee,
  'fitted-dress': dress,
  'circle-skirt': circle,
  pants,
  'godet-dress': godet,
  jumpsuit,
  'tiered-skirt': tiered,
}
