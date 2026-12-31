import { BufferGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial, SRGBColorSpace, Color } from 'three'
import type { BodyMesh } from '../drape/triangulate.js'
import type { DrapedMesh } from '../drape/xpbd.js'

function geometry(mesh: BodyMesh) {
  const g = new BufferGeometry()
  g.setIndex(new BufferAttribute(mesh.index, 1))
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  return g
}
export function garmentObject(mesh: DrapedMesh) {
  const g = geometry(mesh)
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  const linear = new Float32Array(mesh.colors.length)
  const c = new Color()
  for (let i = 0; i < linear.length; i += 3)
    c.setRGB(mesh.colors[i]! / 255, mesh.colors[i + 1]! / 255, mesh.colors[i + 2]! / 255, SRGBColorSpace).toArray(
      linear,
      i,
    )
  g.setAttribute('color', new BufferAttribute(linear, 3))
  const result = new Mesh(
    g,
    new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: mesh.material.roughness }),
  )
  result.name = mesh.name
  return result
}
export function mannequinObject(body: BodyMesh, color = '#c5ad96') {
  const g = geometry(body)
  g.computeVertexNormals()
  const result = new Mesh(g, new MeshStandardMaterial({ color, roughness: 0.8 }))
  result.name = 'mannequin'
  return result
}
