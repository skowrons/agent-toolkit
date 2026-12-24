import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, root), 'utf8')

test('both indexes link to a guide, configuration and technical documentation for each plugin', () => {
  const overview = read('README.md')
  const index = read('docs/README.md')
  for (const manifest of globSync('plugins/*/orca-plugin.json', { cwd: root })) {
    const { id } = JSON.parse(read(manifest))
    for (const page of ['user-guide', 'konfiguration', 'technik']) {
      const file = `${id}/${page}.md`
      assert.ok(read('docs/' + file).trim(), `Empty documentation: docs/${file}`)
      assert.ok(index.includes(`](${file})`), `Missing link in docs/README.md: ${file}`)
      assert.ok(overview.includes(`](docs/${file})`), `Missing link in README.md: docs/${file}`)
    }
  }
})

test('documentation links into this repository point to existing files or directories', () => {
  // Packaged READMEs link to GitHub because dist does not include docs/.
  const published = 'https://github.com/skowrons/orca-plugins/blob/master/'
  const files = globSync(['README.md', 'AGENTS.md', 'docs/**/*.md', 'plugins/*/README.md'], {
    cwd: root
  })
  for (const file of files) {
    for (const [, href] of read(file).matchAll(/\]\(([^\s)]+)\)/g)) {
      const target = href.startsWith(published)
        ? new URL(href.slice(published.length), root)
        : new URL(href, new URL(file, root))
      if (target.protocol === 'file:') assert.ok(existsSync(target), `${file} → ${href}`)
    }
  }
})
