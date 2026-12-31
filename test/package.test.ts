import { expect, test } from 'bun:test'

test('TypeScript settings stay out of the published package manifest', async () => {
  const manifest = await Bun.file(new URL('../package.json', import.meta.url)).json()
  expect(manifest).not.toHaveProperty('compilerOptions')
})
