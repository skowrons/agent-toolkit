import { build } from 'esbuild'
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const src = process.cwd()
const manifest = JSON.parse(await readFile(join(src, 'orca-plugin.json'), 'utf8'))
const id = manifest.id
if (
  !/^[a-z0-9][a-z0-9-]+$/.test(id) ||
  src !== join(root, 'plugins', id) ||
  manifest.main !== 'build/worker.mjs'
) {
  throw new Error('Expected plugins/<id> and a build/worker.mjs entry')
}
const out = join(root, 'dist', id)
await build({
  entryPoints: [join(src, 'src/worker.ts')],
  outfile: join(src, manifest.main),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['orca', 'orca/*']
})
await rm(out, { recursive: true, force: true })
const panel = manifest.contributes.panels[0]
const files = [panel.entry]
if (panel.ui === 'html') {
  await build({
    entryPoints: [join(src, 'src/panel.ts')],
    outfile: join(src, 'build/panel.js'),
    bundle: true,
    platform: 'browser',
    target: 'es2022'
  })
  files.push('build/panel.js', 'src/panel.css')
} else {
  files.push('src/protocol.ts')
}
for (const file of ['orca-plugin.json', 'README.md', manifest.main, ...files]) {
  await mkdir(join(out, file, '..'), { recursive: true })
  await copyFile(join(src, file), join(out, file))
}
console.log(out)
