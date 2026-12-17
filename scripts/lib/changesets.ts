// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * Changesets: one small markdown note per PR, used up into CHANGELOG.md at release time.
 *
 * Repo-local, with no @changesets/cli. The notes are written as patch notes:
 * one line per change, each starting with Added, Fixed, Improved, Changed or Removed, grouped under
 * the part of the product it touches, with the changes that matter most lifted into "Headline Changes".
 * Every line is copied word for word into CHANGELOG.md and the GitHub Release.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import config from '../../release.config.ts'
import type { ReleaseConfig } from './config.ts'

export const CHANGESET_DIR = '.changeset'
export const RELEASED_DIR = '.changeset/released'
export const CHANGELOG = 'CHANGELOG.md'
export const CHANGELOG_HEAD = `# Changelog\n\nWhat changed in each release of ${config.product}. Generated from \`.changeset/\` by \`npm run release\`.\n`

const versionFiles: readonly string[] = (config as ReleaseConfig).versionFiles ?? []

export const CHANGESET_TYPES = ['major', 'minor', 'patch'] as const

/** The areas notes are grouped by, in print order, with their headings. Set in release.config.ts. */
export const AREAS = config.areas
export type Area = keyof typeof AREAS
export const AREA_NAMES = Object.keys(AREAS) as Area[]
export const HEADLINE_HEADING = 'Headline Changes'

/** Every line of a note starts with one of these. */
export const LINE_VERBS = ['Added', 'Fixed', 'Improved', 'Changed', 'Removed'] as const
export const LINE_MAX = 200

/** A SemVer bump level, as written in a changeset's `type:` field. */
export type ChangesetType = (typeof CHANGESET_TYPES)[number]

/** One line of the notes, and any sub-points listed under it. */
export interface NoteLine {
  text: string
  details: string[]
}

/** A changeset as read from disk, before validation: `type` and `area` are whatever the file says. */
export interface ParsedChangeset {
  filename: string
  type: string | undefined
  area: string
  headline: boolean
  lines: NoteLine[]
  /** Text that is neither a line nor a sub-point under one. It is reported, never printed. */
  stray: string[]
}

/** A changeset that passed validation. */
export interface Changeset extends ParsedChangeset {
  type: ChangesetType
  area: Area
}

export interface ParseResult {
  changeset: ParsedChangeset | null
  errors: string[]
}

/** What createChangesetFile writes. `type` and `area` come from user input, so they're checked. */
export interface ChangesetInput {
  filename: string
  type: string
  area: string
  headline?: boolean
  /** One per line. A line may carry sub-points. */
  lines: (string | NoteLine)[]
}

export interface RootOptions {
  root?: string
}

export interface ReadOptions extends RootOptions {
  branchOnly?: boolean
  since?: string
}

export interface ValidateOptions extends ReadOptions {
  requirePending?: boolean
}

export interface PreviewOptions extends ReadOptions {
  date?: string
}

const isChangesetType = (value: string | undefined): value is ChangesetType =>
  CHANGESET_TYPES.some((type) => type === value)
const isArea = (value: string): value is Area => Object.prototype.hasOwnProperty.call(AREAS, value)
const isValidChangeset = (changeset: ParsedChangeset | null): changeset is Changeset =>
  changeset !== null && isChangesetType(changeset.type) && isArea(changeset.area)

const CHANGESET_FILE_PATTERN = /^[a-z0-9][a-z0-9-]*\.md$/
const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const changesetPath = (root: string, ...parts: string[]) => join(root, CHANGESET_DIR, ...parts)
const releasedPath = (root: string, ...parts: string[]) => join(root, RELEASED_DIR, ...parts)

function parseFrontmatter(frontmatter: string): Partial<Record<string, string>> {
  const fields: Partial<Record<string, string>> = {}
  for (const line of frontmatter.split('\n')) {
    // A trailing `# comment` is allowed, as in the README's example.
    const trimmed = line.replace(/\s+#.*$/, '').trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const separator = trimmed.indexOf(':')
    if (separator === -1) continue
    const key = trimmed.slice(0, separator).trim().toLowerCase()
    fields[key] = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '')
  }
  return fields
}

/**
 * The body is a list. Each line at the left margin (`- ` optional) is one change. An indented
 * `- ` line under it is a sub-point, for a line that lists ("Fixed multiple issues with exports,
 * including:"). Blank lines are ignored.
 */
function parseLines(body: string): Pick<ParsedChangeset, 'lines' | 'stray'> {
  const lines: NoteLine[] = []
  const stray: string[] = []
  for (const raw of body.split('\n')) {
    if (!raw.trim()) continue
    const indented = /^\s+/.test(raw)
    const text = raw
      .trim()
      .replace(/^[-*]\s+/, '')
      .trim()
    if (indented && /^\s+[-*]\s/.test(raw)) {
      if (lines.length) lines[lines.length - 1].details.push(text)
      else stray.push(text)
    } else if (indented) {
      stray.push(text)
    } else {
      lines.push({ text, details: [] })
    }
  }
  return { lines, stray }
}

export function parseChangeset(filename: string, content: string): ParseResult {
  const match = content.replace(/\r\n/g, '\n').match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/)
  if (!match) return { changeset: null, errors: [`${filename}: missing frontmatter block`] }

  const fields = parseFrontmatter(match[1])
  const changeset: ParsedChangeset = {
    filename,
    type: fields.type?.toLowerCase(),
    area: (fields.area || '').toLowerCase(),
    headline: (fields.headline || '').toLowerCase() === 'true',
    ...parseLines(match[2]),
  }
  return { changeset, errors: validateChangeset(changeset) }
}

export function validateChangeset(changeset: ParsedChangeset): string[] {
  const errors: string[] = []
  const name = changeset.filename
  if (!CHANGESET_FILE_PATTERN.test(name)) errors.push(`${name}: filename must be kebab-case markdown`)
  if (!isChangesetType(changeset.type)) errors.push(`${name}: type must be major, minor, or patch`)
  if (!isArea(changeset.area)) errors.push(`${name}: area must be one of ${AREA_NAMES.join(', ')}`)
  if (changeset.lines.length === 0) {
    errors.push(`${name}: needs at least one line, such as "- Fixed an issue that resulted in …"`)
  }
  for (const { text, details } of changeset.lines) {
    const short = text.length > 50 ? `${text.slice(0, 50)}…` : text
    if (!LINE_VERBS.some((verb) => text.startsWith(`${verb} `))) {
      errors.push(`${name}: "${short}" must start with ${LINE_VERBS.join(', ')}`)
    }
    if (/[.!]$/.test(text)) errors.push(`${name}: "${short}" must not end with a full stop`)
    if (text.length > LINE_MAX) {
      errors.push(
        `${name}: "${short}" is over ${LINE_MAX} characters; split it, or list the specifics as sub-points`,
      )
    }
    for (const detail of details) {
      const shortDetail = detail.length > 50 ? `${detail.slice(0, 50)}…` : detail
      if (/[.!]$/.test(detail)) errors.push(`${name}: "${shortDetail}" must not end with a full stop`)
      if (detail.length > LINE_MAX)
        errors.push(`${name}: "${shortDetail}" is over ${LINE_MAX} characters`)
    }
  }
  for (const text of changeset.stray) {
    errors.push(`${name}: "${text}" is neither a line nor a "  - " sub-point under one`)
  }
  return errors
}

export function readPendingChangesets({
  root = process.cwd(),
  branchOnly = false,
  since = 'origin/main',
}: ReadOptions = {}): ParseResult[] {
  const dir = changesetPath(root)
  if (!existsSync(dir)) return []

  const branchFiles = branchOnly ? getBranchOnlyChangesetFiles({ root, since }) : null
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .filter((file) => !branchFiles || branchFiles.has(file))
    .sort((a, b) => a.localeCompare(b))
    .map((filename) => parseChangeset(filename, readFileSync(changesetPath(root, filename), 'utf-8')))
}

export function getValidPendingChangesets(options: ReadOptions = {}): Changeset[] {
  const parsed = readPendingChangesets(options)
  const errors = parsed.flatMap((result) => result.errors)
  if (errors.length > 0) {
    throw Object.assign(new Error(`Invalid changesets:\n${errors.join('\n')}`), { errors })
  }
  // With no errors every changeset is valid, so this only narrows the type.
  return parsed.map((result) => result.changeset).filter(isValidChangeset)
}

/** Changeset files this branch touched: committed since `since`, unstaged, staged or untracked. */
export function getBranchOnlyChangesetFiles({
  root = process.cwd(),
  since = 'origin/main',
}: { root?: string; since?: string } = {}): Set<string> {
  const files = [
    ...gitLines(root, ['diff', `${since}...HEAD`, '--name-only', '--', CHANGESET_DIR]),
    ...gitLines(root, ['diff', '--name-only', '--', CHANGESET_DIR]),
    ...gitLines(root, ['diff', '--cached', '--name-only', '--', CHANGESET_DIR]),
    ...gitLines(root, ['ls-files', '--others', '--exclude-standard', '--', CHANGESET_DIR]),
  ]
  return new Set(files.filter(isPendingChangesetPath).map((file) => basename(file)))
}

export function getHighestBumpType(
  changesets: readonly Pick<ParsedChangeset, 'type'>[],
): ChangesetType | null {
  if (changesets.length === 0) return null
  if (changesets.some((c) => c.type === 'major')) return 'major'
  if (changesets.some((c) => c.type === 'minor')) return 'minor'
  return 'patch'
}

export function bumpVersion(version: string, type: ChangesetType): string {
  const match = version.match(SEMVER_PATTERN)
  if (!match) throw new Error(`Cannot bump non-SemVer version: ${version}`)
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  if (type === 'major') return `${major + 1}.0.0`
  if (type === 'minor') return `${major}.${minor + 1}.0`
  if (type === 'patch') return `${major}.${minor}.${patch + 1}`
  throw new Error(`Unknown bump type: ${type}`)
}

// Each line is copied word for word: what the author writes is exactly what ships to
// CHANGELOG.md and the GitHub Release.
function renderLines(changesets: readonly Changeset[]): string {
  return changesets
    .flatMap((c) => c.lines)
    .map(({ text, details }) => [`- ${text}`, ...details.map((d) => `  - ${d}`)].join('\n'))
    .join('\n')
}

/**
 * `## 0.2.0 - 2026-12-16`, then "Headline Changes", then one section per area in AREAS order.
 * Within a section, notes keep their filename order. A headline note prints only under
 * "Headline Changes", never twice.
 */
export function generateChangelogEntry(
  version: string,
  changesets: readonly Changeset[],
  { date = currentDate() }: { date?: string } = {},
): string {
  const sections: string[] = []
  const headline = changesets.filter((c) => c.headline)
  if (headline.length) sections.push(`### ${HEADLINE_HEADING}\n\n${renderLines(headline)}`)
  for (const area of AREA_NAMES) {
    const inArea = changesets.filter((c) => !c.headline && c.area === area)
    if (inArea.length) sections.push(`### ${AREAS[area]}\n\n${renderLines(inArea)}`)
  }
  return `## ${version} - ${date}\n\n${sections.join('\n\n')}\n`
}

/**
 * The `## <version> - <date>` section of a changelog, heading included, up to the next `## `.
 * Returns null when the version has no section.
 */
export function extractChangelogSection(changelog: string, version: string): string | null {
  const lines = changelog.replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => line.startsWith(`## ${version} `))
  if (start === -1) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith('## '))
  const section = [lines[start], ...(end === -1 ? rest : rest.slice(0, end))].join('\n').trim()
  return section
}

/** The version of the newest `## <version> - <date>` section, or null if there is none. */
export function latestChangelogVersion(changelog: string): string | null {
  return changelog.match(/^## (\S+) - /m)?.[1] ?? null
}

export function readPackageVersion({ root = process.cwd() }: RootOptions = {}): string {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { version: string }
  return pkg.version
}

/** Where a string value sits in JSON text, by key path, so an edit can leave every other byte alone. */
function jsonStringAt(
  text: string,
  path: readonly string[],
): { start: number; end: number; value: string } | null {
  const parents: (string | null)[] = []
  let key: string | null = null
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '{' || char === '[') {
      parents.push(key)
      key = null
    } else if (char === '}' || char === ']') {
      parents.pop()
      key = null
    } else if (char === ',') {
      key = null
    } else if (char === '"') {
      let end = i + 1
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1
      const raw = text.slice(i, end + 1)
      let next = end + 1
      while (next < text.length && /\s/.test(text[next] ?? '')) next++
      if (text[next] === ':') {
        key = JSON.parse(raw) as string
        i = next
        continue
      }
      const at = parents.slice(1)
      if (
        key === path[path.length - 1] &&
        at.length === path.length - 1 &&
        at.every((part, n) => part === path[n])
      ) {
        return { start: i, end: end + 1, value: JSON.parse(raw) as string }
      }
      i = end
    }
  }
  return null
}

/** Replaces one JSON string value in place, keeping the file's own indentation and layout. */
function replaceJsonString(
  text: string,
  path: readonly string[],
  value: string,
  expected?: string,
): string | null {
  const found = jsonStringAt(text, path)
  if (!found) return null
  if (expected !== undefined && found.value !== expected) {
    throw new Error(`${path.join('.')} is ${found.value}, expected ${expected}`)
  }
  return `${text.slice(0, found.start)}${JSON.stringify(value)}${text.slice(found.end)}`
}

/** A TOML manifest's own version: `[package]` (Cargo), `[workspace.package]` (Cargo) or `[project]` (Python). */
function replaceTomlVersion(text: string, from: string, to: string): string {
  const tables = /^\[(package|workspace\.package|project)\][ \t]*$/gm
  let result: string | null = null
  for (const table of text.matchAll(tables)) {
    const start = (table.index ?? 0) + table[0].length
    const rest = text.slice(start)
    const next = rest.search(/^\[/m)
    const body = next === -1 ? rest : rest.slice(0, next)
    const line = body.match(/^version[ \t]*=[ \t]*"([^"]*)"/m)
    if (!line) continue
    if (result !== null) throw new Error('more than one table sets a version')
    if (line[1] !== from) throw new Error(`version is ${line[1]}, expected ${from}`)
    const at = start + (line.index ?? 0)
    result = `${text.slice(0, at)}${line[0].replace(`"${from}"`, `"${to}"`)}${text.slice(at + line[0].length)}`
  }
  if (result === null)
    throw new Error('no [package], [workspace.package] or [project] table sets a version')
  return result
}

/** Cargo.lock: the rows for this repo's own crates (no `source`, so not from a registry or git) at the old version. */
function replaceCargoLockVersions(text: string, from: string, to: string): string {
  let changed = 0
  const updated = text
    .split(/(?=^\[\[package\]\]$)/m)
    .map((row) => {
      if (!row.startsWith('[[package]]') || /^source = /m.test(row)) return row
      return row.replace(new RegExp(`^version = "${from.replace(/\./g, '\\.')}"$`, 'm'), () => {
        changed++
        return `version = "${to}"`
      })
    })
    .join('')
  if (!changed) throw new Error(`no workspace crate is at ${from}`)
  return updated
}

/**
 * The new contents of every file that carries the version, worked out before anything is written.
 *
 * The version lives in package.json, package-lock.json's two copies of it, and any file listed in
 * release.config.ts `versionFiles`: a JSON file's `version`, a TOML manifest's own version
 * (Cargo.toml, pyproject.toml), or Cargo.lock's rows for the repo's own crates. Each file keeps its
 * own formatting: only the version changes. A version file that exists must be at the current
 * version, so a release never leaves one behind.
 */
export function planVersionFiles(
  version: string,
  { root = process.cwd() }: RootOptions = {},
): Map<string, string> {
  const current = readPackageVersion({ root })
  const writes = new Map<string, string>()
  const read = (file: string) => readFileSync(join(root, file), 'utf-8')

  const pkg = replaceJsonString(read('package.json'), ['version'], version)
  if (pkg === null) throw new Error('package.json has no version')
  writes.set('package.json', pkg)

  if (existsSync(join(root, 'package-lock.json'))) {
    let lock = read('package-lock.json')
    lock = replaceJsonString(lock, ['version'], version) ?? lock
    lock = replaceJsonString(lock, ['packages', '', 'version'], version) ?? lock
    writes.set('package-lock.json', lock)
  }

  for (const file of versionFiles) {
    if (!existsSync(join(root, file))) continue
    try {
      const text = read(file)
      if (basename(file) === 'Cargo.lock')
        writes.set(file, replaceCargoLockVersions(text, current, version))
      else if (file.endsWith('.toml')) writes.set(file, replaceTomlVersion(text, current, version))
      else if (file.endsWith('.json')) {
        const updated = replaceJsonString(text, ['version'], version, current)
        if (updated === null) throw new Error('has no version')
        writes.set(file, updated)
      } else throw new Error('is not a JSON file, a TOML manifest or Cargo.lock')
    } catch (error) {
      throw new Error(`versionFiles: ${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return writes
}

export function writePackageVersion(version: string, { root = process.cwd() }: RootOptions = {}): void {
  for (const [file, text] of planVersionFiles(version, { root }))
    writeFileSync(join(root, file), text, 'utf-8')
}

/** Every file a release changes, for `git add`. */
export const RELEASE_FILES = [
  'package.json',
  'package-lock.json',
  CHANGELOG,
  CHANGESET_DIR,
  ...versionFiles,
]

export function prependToChangelog(entry: string, { root = process.cwd() }: RootOptions = {}): void {
  const path = join(root, CHANGELOG)
  const normalized = entry.trimEnd()
  if (!existsSync(path)) {
    writeFileSync(path, `${CHANGELOG_HEAD}\n${normalized}\n`, 'utf-8')
    return
  }

  const existing = readFileSync(path, 'utf-8').trimEnd()
  const firstVersion = existing.search(/^## /m)
  if (firstVersion === -1) {
    writeFileSync(path, `${existing}\n\n${normalized}\n`, 'utf-8')
    return
  }
  const before = existing.slice(0, firstVersion).trimEnd()
  const after = existing.slice(firstVersion).trimStart()
  writeFileSync(path, `${before}\n\n${normalized}\n\n${after}\n`, 'utf-8')
}

export function assertCanArchiveChangesets(
  version: string,
  changesets: readonly Pick<ParsedChangeset, 'filename'>[],
  { root = process.cwd() }: RootOptions = {},
): void {
  const errors: string[] = []
  for (const changeset of changesets) {
    const source = changesetPath(root, changeset.filename)
    const destination = releasedPath(root, version, changeset.filename)
    if (!existsSync(source)) errors.push(`Pending changeset is missing: ${source}`)
    if (existsSync(destination)) errors.push(`Archived changeset already exists: ${destination}`)
  }
  if (errors.length > 0) throw new Error(`Cannot archive changesets:\n${errors.join('\n')}`)
}

export function archiveChangesets(
  version: string,
  changesets: readonly Pick<ParsedChangeset, 'filename'>[],
  { root = process.cwd() }: RootOptions = {},
): string[] {
  if (changesets.length === 0) return []
  const dir = releasedPath(root, version)
  mkdirSync(dir, { recursive: true })
  return changesets.map((changeset) => {
    const destination = join(dir, changeset.filename)
    if (existsSync(destination)) throw new Error(`Archived changeset already exists: ${destination}`)
    renameSync(changesetPath(root, changeset.filename), destination)
    return destination
  })
}

export function previewVersionBump({
  root = process.cwd(),
  branchOnly = false,
  since,
  date,
}: PreviewOptions = {}) {
  const changesets = getValidPendingChangesets({ root, branchOnly, since })
  const currentVersion = readPackageVersion({ root })
  const bumpType = getHighestBumpType(changesets)
  const newVersion = bumpType ? bumpVersion(currentVersion, bumpType) : null
  const changelogEntry = newVersion ? generateChangelogEntry(newVersion, changesets, { date }) : null
  return { currentVersion, newVersion, bumpType, changesets, changelogEntry }
}

export function consumeChangesetsAndBumpVersion({
  root = process.cwd(),
  date,
}: { root?: string; date?: string } = {}) {
  const preview = previewVersionBump({ root, date })
  if (preview.changesets.length === 0 || !preview.newVersion || !preview.changelogEntry) return null

  // Check every move and version file first, so a problem leaves the versions and the changelog untouched.
  assertCanArchiveChangesets(preview.newVersion, preview.changesets, { root })
  const versionWrites = planVersionFiles(preview.newVersion, { root })
  prependToChangelog(preview.changelogEntry, { root })
  for (const [file, text] of versionWrites) writeFileSync(join(root, file), text, 'utf-8')
  const archived = archiveChangesets(preview.newVersion, preview.changesets, { root })
  return { ...preview, archived }
}

export function validatePendingChangesets(options: ValidateOptions = {}): string[] {
  const pending = readPendingChangesets(options)
  const errors = pending.flatMap((result) => result.errors)
  if (options.requirePending && pending.length === 0) {
    errors.push(
      'No pending changesets found. Add one with `npm run changeset:add`, or label the PR skip-changeset.',
    )
  }
  return errors
}

export function createChangesetFile(
  { filename, type, area, headline = false, lines }: ChangesetInput,
  { root = process.cwd() }: RootOptions = {},
): string {
  const noteLines = lines.map((line) =>
    typeof line === 'string' ? { text: line.trim(), details: [] } : line,
  )
  const errors = validateChangeset({ filename, type, area, headline, lines: noteLines, stray: [] })
  if (errors.length > 0) {
    throw Object.assign(new Error(`Invalid changeset:\n${errors.join('\n')}`), { errors })
  }

  mkdirSync(changesetPath(root), { recursive: true })
  const path = changesetPath(root, filename)
  if (existsSync(path)) throw new Error(`Changeset already exists: ${filename}`)

  const fields = [`type: ${type}`, `area: ${area}`, headline && 'headline: true'].filter(Boolean)
  const body = noteLines
    .map(({ text, details }) => [`- ${text}`, ...details.map((d) => `  - ${d}`)].join('\n'))
    .join('\n')
  writeFileSync(path, `---\n${fields.join('\n')}\n---\n\n${body}\n`, 'utf-8')
  return path
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70)
    .replace(/-$/, '')
}

// The release date is the day on the releaser's own calendar. toISOString() would give the UTC
// day, which runs a day ahead on an evening release west of Greenwich.
export function currentDate(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function gitLines(root: string, args: string[]): string[] {
  const result = spawnSync('git', args, { cwd: root, stdio: 'pipe', encoding: 'utf-8' })
  if (result.error || result.status !== 0) {
    const stderr = result.stderr?.trim()
    throw new Error(
      `Could not determine branch changesets: git ${args.join(' ')} failed${stderr ? `: ${stderr}` : ''}`,
    )
  }
  return result.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function isPendingChangesetPath(file: string): boolean {
  const parts = file.split('/')
  return (
    parts.length === 2 &&
    parts[0] === CHANGESET_DIR &&
    parts[1].endsWith('.md') &&
    parts[1] !== 'README.md'
  )
}
