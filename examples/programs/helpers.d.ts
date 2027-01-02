import type { BodyMeasures } from 'formcloth'
import type { Dice, ProgramHelpers } from 'formcloth/program'

declare global {
  type TailorBody = Required<BodyMeasures>
  type Rolls = Dice
  const line: ProgramHelpers['line']
  const quad: ProgramHelpers['quad']
  const cubic: ProgramHelpers['cubic']
  const arc: ProgramHelpers['arc']
  const panel: ProgramHelpers['panel']
  const iface: ProgramHelpers['iface']
  const stitch: ProgramHelpers['stitch']
  const pattern: ProgramHelpers['pattern']
}
