import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

for (const dir of readdirSync('skills', { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const root = join('skills', dir.name)
  const skill = readFileSync(join(root, 'SKILL.md'), 'utf8')
  const header = /^---\r?\n([\s\S]+?)\r?\n---\r?\n/.exec(skill)
  assert.ok(
    header && skill.slice(header[0].length).trim(),
    root + ' requires frontmatter and instructions'
  )
  const { name, description } = parse(header[1])
  assert.equal(name, dir.name)
  assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/)
  assert.ok(
    name.length <= 64 &&
      typeof description === 'string' &&
      description.trim() &&
      description.length <= 1024,
    root
  )
  const ui = join(root, 'agents/openai.yaml')
  if (existsSync(ui)) {
    const prompt = parse(readFileSync(ui, 'utf8')).interface?.default_prompt
    if (prompt) assert.ok(prompt.includes('$' + name), ui)
  }
  console.log('OK', root)
}
