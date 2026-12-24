import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, root), 'utf8')

test('both indexes link to guides, configuration and technical docs for plugins, servers and skills', () => {
  const overview = read('README.md')
  const index = read('docs/README.md')
  const components = [
    ...globSync('plugins/*/orca-plugin.json', { cwd: root }).map(
      (manifest) => JSON.parse(read(manifest)).id as string
    ),
    ...globSync(['mcp-servers/*/package.json', 'skills/*/SKILL.md'], { cwd: root }).map((entry) =>
      basename(dirname(entry))
    )
  ]
  for (const id of components) {
    for (const page of ['user-guide', 'configuration', 'architecture']) {
      const file = `${id}/${page}.md`
      assert.ok(read('docs/' + file).trim(), `Empty documentation: docs/${file}`)
      assert.ok(index.includes(`](${file})`), `Missing link in docs/README.md: ${file}`)
      assert.ok(overview.includes(`](docs/${file})`), `Missing link in README.md: docs/${file}`)
    }
  }
})

test('documentation links into this repository point to existing files or directories', () => {
  // Packaged READMEs link to GitHub because dist does not include docs/.
  const published = 'https://github.com/skowrons/agent-toolkit/blob/master/'
  const files = globSync(
    [
      'README.md',
      'AGENTS.md',
      'docs/**/*.md',
      'plugins/*/README.md',
      'mcp-servers/*/README.md',
      'skills/*/SKILL.md'
    ],
    {
      cwd: root
    }
  )
  for (const file of files) {
    for (const [, href] of read(file).matchAll(/\]\(([^\s)]+)\)/g)) {
      const target = href.startsWith(published)
        ? new URL(href.slice(published.length), root)
        : new URL(href, new URL(file, root))
      if (target.protocol === 'file:') assert.ok(existsSync(target), `${file} → ${href}`)
    }
  }
})
