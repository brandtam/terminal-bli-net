// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * Changeset tools. See docs/changesets.md.
 *
 *   npm run changeset:add          # asks for each field and writes .changeset/<slug>.md
 *   npm run changeset:status       # previews the next version and changelog
 *   npm run changeset:check        # checks every pending changeset's format
 *   npm run changeset:check-pr     # checks this branch's changeset, and that there is one (CI runs this)
 *   npm run changeset:version -- --yes   # uses up the changesets (run by `npm run release`)
 */

import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { spawnSync } from 'node:child_process'
import {
  AREA_NAMES,
  CHANGESET_TYPES,
  LINE_VERBS,
  consumeChangesetsAndBumpVersion,
  createChangesetFile,
  previewVersionBump,
  slugify,
  validatePendingChangesets,
  type NoteLine,
} from './lib/changesets.ts'

const args = process.argv.slice(2)
const command = args[0] ?? 'help'

function printHelp() {
  process.stdout.write(`Changeset tools

Usage:
  npm run changeset -- add
  npm run changeset -- status [--branch-only] [--since <ref>]
  npm run changeset -- validate [--branch-only] [--require-pending] [--since <ref>]
  npm run changeset -- version --dry-run
  npm run changeset -- version --yes

Feature PRs add one .changeset/*.md file. A release uses up the pending changesets into
CHANGELOG.md and moves them to .changeset/released/<version>/.
`)
}

const hasFlag = (flag: string) => args.includes(flag)

function getOption(name: string, fallback: string): string {
  const index = args.indexOf(name)
  return index === -1 ? fallback : (args[index + 1] ?? fallback)
}

function ensureCleanWorkingTree() {
  const result = spawnSync('git', ['status', '--porcelain'], { stdio: 'pipe', encoding: 'utf-8' })
  if (result.error || result.status !== 0) throw new Error('Could not inspect the git working tree')
  if (result.stdout.trim()) throw new Error('The working tree must be clean before using up changesets')
}

async function addChangeset() {
  const rl = createInterface({ input, output })
  try {
    const type = (await rl.question(`Type (${CHANGESET_TYPES.join('/')}): `)).trim().toLowerCase()
    const area = (await rl.question(`Area (${AREA_NAMES.join(', ')}): `)).trim().toLowerCase()
    const headline = /^y/i.test((await rl.question('Headline change? (y/N): ')).trim())
    const lines: NoteLine[] = []
    output.write(
      `Lines, one per change, each starting with ${LINE_VERBS.join(', ')}.\n` +
        'Start a line with two spaces to make it a sub-point of the line above. Submit an empty line when done.\n',
    )
    while (true) {
      const line = await rl.question('- ')
      if (!line.trim()) break
      if (/^\s{2,}/.test(line) && lines.length) lines[lines.length - 1].details.push(line.trim())
      else lines.push({ text: line.trim(), details: [] })
    }
    const defaultFilename = `${slugify(lines[0]?.text ?? 'change')}.md`
    const filename = (await rl.question(`Filename (${defaultFilename}): `)).trim() || defaultFilename

    const path = createChangesetFile({ filename, type, area, headline, lines })
    console.log(`Created ${path}`)
  } finally {
    rl.close()
  }
}

function validate() {
  const errors = validatePendingChangesets({
    branchOnly: hasFlag('--branch-only'),
    requirePending: hasFlag('--require-pending'),
    since: getOption('--since', 'origin/main'),
  })
  if (errors.length > 0) {
    console.error('Invalid changesets:')
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  console.log('Changesets are valid.')
}

function status() {
  const preview = previewVersionBump({
    branchOnly: hasFlag('--branch-only'),
    since: getOption('--since', 'origin/main'),
  })
  if (preview.changesets.length === 0) {
    console.log('No pending changesets.')
    return
  }
  console.log(`Pending changesets: ${preview.changesets.length}`)
  for (const c of preview.changesets) {
    console.log(`- [${c.type}/${c.area}${c.headline ? '/headline' : ''}] ${c.filename}`)
  }
  console.log(
    `\nVersion bump: ${preview.currentVersion} -> ${preview.newVersion} (${preview.bumpType})\n`,
  )
  if (preview.changelogEntry === null) throw new Error('Pending changesets produced no changelog entry')
  console.log(preview.changelogEntry.trimEnd())
}

function version() {
  if (!hasFlag('--dry-run') && !hasFlag('--yes')) {
    console.error('Refusing to change files without --yes. Use --dry-run to preview.')
    process.exit(1)
  }
  if (hasFlag('--dry-run')) return status()
  if (!hasFlag('--no-clean-check')) ensureCleanWorkingTree()

  const result = consumeChangesetsAndBumpVersion()
  if (!result) {
    console.log('No pending changesets.')
    return
  }
  console.log(`Version bumped: ${result.currentVersion} -> ${result.newVersion}`)
  console.log(
    `Moved ${result.archived.length} changeset(s) to .changeset/released/${result.newVersion}/.`,
  )
}

try {
  if (!existsSync('package.json')) {
    console.error('Run this command from the repository root.')
    process.exit(1)
  }
  if (command === 'help' || command === '--help' || command === '-h') printHelp()
  else if (command === 'add') await addChangeset()
  else if (command === 'validate') validate()
  else if (command === 'status') status()
  else if (command === 'version') version()
  else {
    console.error(`Unknown command: ${command}`)
    printHelp()
    process.exit(1)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
