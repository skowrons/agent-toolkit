import { posix } from 'node:path'
import { arg, Stage, maxBytes } from './channel.ts'

export type Member = { name: string; path: string }
export type Change = {
  head: string
  staged: number
  unstaged: number
  untracked: number
  indexHash: string
  workHash: string
}
type Transport = { size: number; hash: string }
export function normalizeMembers(paths: string[]): Member[] {
  if (paths.length < 1 || paths.length > 32)
    throw new Error('The workspace must contain 1 to 32 Git repositories.')
  const names = new Set<string>()
  return paths
    .map((path) => {
      if (
        !path ||
        posix.isAbsolute(path) ||
        posix.normalize(path) !== path ||
        path.split('/').some((s) => s === '..' || s.toLowerCase() === '.git' || !s) ||
        names.has(path)
      )
        throw new Error('Invalid or duplicate repository path.')
      arg(path)
      names.add(path)
      return { path, name: path }
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
export function sameLayout(a: Member[], b: Member[]) {
  if (a.length !== b.length || a.some((m, i) => m.path !== b[i].path))
    throw new Error('Repository paths differ between workspaces.')
}
const commitId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const sha256 = /^[a-f0-9]{64}$/
function repo(member: Member, i: number) {
  return `
error='Repository ${i + 1} is not a separate Git working tree'
cd "$base"/${arg(member.path)}
test "$(git rev-parse --is-inside-work-tree)" = true
test -z "$(git rev-parse --show-prefix)"
test "$(pwd -P)" = "$physical"${member.path === '.' ? '' : '/' + arg(member.path)}
prefix="$stage/r${i}"
`
}
const start = 'base=$PWD; physical=$(pwd -P)\n'
const exportDiff =
  'git diff --no-color --no-ext-diff --no-textconv --binary --full-index --no-renames --src-prefix=a/ --dst-prefix=b/'

// A disposable index lets git diff include new files without mutating the developer's index.
// The two patches preserve the boundary between staged and unstaged edits.
export function snapshotScript(members: Member[], includeNew: boolean) {
  return (
    start +
    members
      .map(
        (m, i) =>
          repo(m, i) +
          `
error='Repository ${i + 1} has conflicts, submodules or no commits'
head=$(git rev-parse --verify HEAD)
git ls-files -u > "$prefix-conflicts"
test ! -s "$prefix-conflicts"
git ls-files --stage > "$prefix-index"
if grep -q '^160000 ' "$prefix-index"; then exit 1; fi
error='Could not read changes in repository ${i + 1}'
git ls-files --others --exclude-standard -z -- . ':(exclude,top).orca-handoff-*' > "$prefix-new"
new=$(tr -cd '\\000' < "$prefix-new" | wc -c | tr -d ' ')
${exportDiff} --cached "$head" -- > "$prefix-staged"
cached=$(git diff --cached --name-only -z "$head" -- | tr -cd '\\000' | wc -c | tr -d ' ')
dirty=$(git diff --name-only -z -- | tr -cd '\\000' | wc -c | tr -d ' ')
${
  includeNew
    ? `if test -s "$prefix-new"; then
  cp "$(git rev-parse --git-path index)" "$prefix-temp"
  export GIT_INDEX_FILE="$prefix-temp"
  git --literal-pathspecs add -N --pathspec-from-file="$prefix-new" --pathspec-file-nul
fi`
    : ''
}
${exportDiff} -- > "$prefix-work"
unset GIT_INDEX_FILE
printf '%s %s %s %s %s %s\\n' "$head" "$cached" "$dirty" "$new" "$(digest "$prefix-staged")" "$(digest "$prefix-work")"
`
      )
      .join('')
  )
}
export async function changedNames(stage: Stage, changes: Change[]) {
  const sample: string[][] = []
  for (const [index, c] of changes.entries()) {
    const names: string[] = []
    if (c.untracked) {
      for await (const data of stage.chunks(`r${index}-new`)) {
        for (const name of data.toString('utf8').split('\0').slice(0, 6)) {
          if (name) names.push(name.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 140))
        }
        break
      }
    }
    sample.push(names)
  }
  return sample
}
export async function snapshot(
  stage: Stage,
  members: Member[],
  includeNew: boolean
): Promise<Change[]> {
  const result = await stage.run(snapshotScript(members, includeNew))
  const rows = result.split('\n')
  if (rows.length !== members.length) throw new Error('The Git preview is incomplete.')
  return rows.map((line) => {
    const [head, a, b, c, indexHash, workHash] = line.split(' ')
    const counts = [a, b, c].map(Number)
    if (
      !commitId.test(head) ||
      !sha256.test(indexHash) ||
      !sha256.test(workHash) ||
      !counts.every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      throw new Error('Invalid Git preview.')
    return {
      head,
      staged: counts[0],
      unstaged: counts[1],
      untracked: counts[2],
      indexHash,
      workHash
    }
  })
}
export function assertUnchanged(before: Change[], after: Change[]) {
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error('Files or commits have changed. Refresh the preview.')
}

function targetScript(members: Member[], name: string) {
  return (
    start +
    members
      .map(
        (m, i) =>
          repo(m, i) +
          `
error='Destination ${i + 1} must be a clean new branch'
branch=$(git branch --show-current)
case "$branch" in ${arg(name)}|*/${arg(name)}) ;; *) exit 1 ;; esac
git status --porcelain --untracked-files=all -- . ':(top,exclude).orca-handoff-*' > "$prefix-check"
test ! -s "$prefix-check"
git rev-parse HEAD > "$prefix-initial"
git rev-list --first-parent --max-count=512 HEAD > "$prefix-bases"
`
      )
      .join('')
  )
}

// Only transmit commits the new checkout needs. A shared commit is mandatory even
// when both hosts happen to have identical display names or repository layouts.
function packScript(members: Member[], changes: Change[]) {
  return (
    start +
    members
      .map(
        (m, i) =>
          repo(m, i) +
          `
head=${changes[i].head}
error='No common base for repository ${i + 1}. Update the destination clone or check the project.'
test "$(git rev-parse HEAD)" = "$head"
common=''
while IFS= read -r candidate; do
  if git cat-file -e "$candidate^{commit}" 2>/dev/null && git merge-base --is-ancestor "$candidate" "$head"; then
    common=$candidate
    break
  fi
done < "$prefix-bases"
test -n "$common"
error='Could not create a Git bundle for repository ${i + 1}'
if test "$head" = "$common"; then
  : > "$prefix-bundle"
else
  git bundle create "$prefix-bundle" HEAD "^$common"
fi
for part in bundle staged work; do
  file="$prefix-$part"
  printf '%s %s\\n' "$(wc -c < "$file" | tr -d ' ')" "$(digest "$file")"
done
`
      )
      .join('')
  )
}
const parts = ['bundle', 'staged', 'work']

function applyScript(members: Member[], name: string, changes: Change[], data: Transport[][]) {
  return (
    start +
    members
      .map(
        (m, i) =>
          repo(m, i) +
          `
error='Checksum mismatch for repository ${i + 1}'
${parts.map((part, k) => (data[i][k].size ? `test "$(digest "$prefix-${part}")" = ${data[i][k].hash}` : '')).join('\n')}
error='Destination ${i + 1} changed during the transfer'
test "$(git rev-parse HEAD)" = "$(cat "$prefix-initial")"
branch=$(git branch --show-current)
case "$branch" in ${arg(name)}|*/${arg(name)}) ;; *) exit 1 ;; esac
git status --porcelain --untracked-files=all -- . ':(top,exclude).orca-handoff-*' > "$prefix-check"
test ! -s "$prefix-check"
error='Could not apply the bundle or changes in repository ${i + 1}'
if test -s "$prefix-bundle"; then
  git bundle verify "$prefix-bundle" >/dev/null
  git bundle unbundle "$prefix-bundle" >/dev/null
fi
git reset --keep ${changes[i].head} >/dev/null
if test -s "$prefix-staged"; then git apply --whitespace=nowarn --index "$prefix-staged"; fi
if test -s "$prefix-work"; then git apply --whitespace=nowarn "$prefix-work"; fi
test "$(git rev-parse HEAD)" = ${changes[i].head}
`
      )
      .join('')
  )
}

export async function syncGit(
  source: Stage,
  target: Stage,
  members: Member[],
  name: string,
  changes: Change[],
  progress: (index: number) => void
) {
  await target.run(targetScript(members, name))
  for (let i = 0; i < members.length; i++) {
    const file = `r${i}-bases`
    const bases = await target.read(file, 40_000)
    if (
      !bases
        .toString()
        .trim()
        .split('\n')
        .every((s) => commitId.test(s))
    )
      throw new Error('Invalid destination history.')
    await source.put(file, bases)
  }
  const lines = (await source.run(packScript(members, changes))).split('\n')
  if (lines.length !== members.length * parts.length)
    throw new Error('The Git package is incomplete.')
  let total = 0
  const files = members.map((_, i) =>
    parts.map((part, k) => {
      const [count, hash] = lines[i * parts.length + k].split(' ')
      const size = Number(count)
      if (!Number.isSafeInteger(size) || size < 0 || !sha256.test(hash))
        throw new Error('Invalid Git package.')
      if (k > 0 && hash !== (part === 'staged' ? changes[i].indexHash : changes[i].workHash))
        throw new Error('The changes no longer match the preview.')
      total += size
      return { size, hash }
    })
  )
  if (total > maxBytes)
    throw new Error('The Git package exceeds 256 MiB. Update the destination clone.')
  for (let i = 0; i < members.length; i++) {
    progress(i)
    for (const [k, part] of parts.entries()) {
      const { size } = files[i][k]
      if (size && (await source.relay(`r${i}-${part}`, target, size)) !== size)
        throw new Error('Incomplete transfer.')
    }
  }
  await target.run(applyScript(members, name, changes, files))
  return total
}
