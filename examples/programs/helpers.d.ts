import type * as cloth from 'formcloth'
import type {Dice} from 'formcloth/program'
declare global {
 type TailorBody=Required<cloth.BodyMeasures>
 type Rolls=Dice
 const panel:typeof cloth.panel
 const line:typeof cloth.line
 const quad:typeof cloth.quad
 const cubic:typeof cloth.cubic
 const arc:typeof cloth.arc
 const stitch:typeof cloth.stitch
 const iface:typeof cloth.iface
 const pattern:(panels:cloth.Panel[],stitches?:cloth.Stitch[])=>unknown
}
