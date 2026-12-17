// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * release: open the release PR from the pending changesets.
 *
 *   npm run release              # dry run: preview the next version and changelog, change nothing
 *   npm run release -- --yes     # make release/vX.Y.Z, use up the changesets, push, open the PR
 *
 * Run it from an up-to-date `main` after the feature PRs have merged and staging looks right. It
 * uses up every pending changeset into one version bump and one CHANGELOG.md entry, on a
 * `release/vX.Y.Z` PR labelled `skip-changeset` (a release PR uses notes up rather than adding
 * one). Once it merges, `npm run release:tag` tags the release, which ships it.
 */

import { existsSync } from 'node:fs'
import {
  RELEASE_FILES,
  consumeChangesetsAndBumpVersion,
  planVersionFiles,
  previewVersionBump,
} from './lib/changesets.ts'
import { TAG_DEPLOYS } from './lib/deploy.ts'
import { git, mainProblem, run } from './lib/git.ts'

const APPLY = process.argv.slice(2).includes('--yes')
const SKIP_LABEL = 'skip-changeset'

function fail(message: string): never {
  console.error(`release: ${message}`)
  process.exit(1)
}

try {
  run('git', ['fetch', '--quiet', 'origin', 'main'])
  const problem = mainProblem()
  if (problem) fail(problem)

  const preview = previewVersionBump()
  if (!preview.newVersion || !preview.changelogEntry) {
    console.log('No pending changesets, so there is nothing to release.')
    process.exit(0)
  }

  const tag = `v${preview.newVersion}`
  const branch = `release/${tag}`

  console.log(`\nPending changesets (${preview.changesets.length}):`)
  for (const c of preview.changesets) {
    console.log(`  - [${c.type}/${c.area}${c.headline ? '/headline' : ''}] ${c.filename}`)
  }
  // Checks every version file now, so a problem stops the release before a branch exists.
  const versionFiles = [...planVersionFiles(preview.newVersion).keys()]
  console.log(`\nVersion: ${preview.currentVersion} → ${preview.newVersion} (${preview.bumpType})`)
  console.log(`Version files: ${versionFiles.join(', ')}\n`)
  console.log('Changelog preview:\n')
  console.log(preview.changelogEntry.trimEnd())
  console.log('')

  if (!APPLY) {
    console.log(`Dry run. Run \`npm run release -- --yes\` to open the ${branch} PR.`)
    process.exit(0)
  }

  if (git(['branch', '--list', branch]))
    fail(`branch '${branch}' already exists locally. Delete it or finish that release.`)
  if (git(['ls-remote', '--heads', 'origin', branch]))
    fail(`'origin/${branch}' already exists. That release is already open.`)

  console.log(`Creating ${branch}…`)
  run('git', ['switch', '-c', branch])
  const result = consumeChangesetsAndBumpVersion()
  if (!result) fail('the changesets disappeared while releasing.')
  run('git', ['add', '--all', '--', ...RELEASE_FILES.filter((file) => existsSync(file))])
  run('git', ['commit', '--quiet', '-m', `chore(release): ${tag}`])

  console.log(`Pushing ${branch}…`)
  run('git', ['push', '--quiet', '-u', 'origin', branch])

  const body =
    `Release **${tag}**. Uses up the pending changesets into \`CHANGELOG.md\`, bumps the version and moves the notes to \`.changeset/released/${preview.newVersion}/\`. ` +
    `Labelled \`${SKIP_LABEL}\` because a release PR uses changesets up rather than adding one.\n\n` +
    `Merging this changes nothing in production. After it merges, run \`npm run release:tag\` from an updated \`main\` to push ${tag}, which ${TAG_DEPLOYS ? 'deploys production and then publishes' : 'publishes'} the GitHub Release.\n\n---\n\n` +
    (result.changelogEntry ?? preview.changelogEntry).trimEnd()

  console.log('Opening the release PR…')
  run('gh', [
    'pr',
    'create',
    '--base',
    'main',
    '--head',
    branch,
    '--title',
    `chore(release): ${tag}`,
    '--label',
    SKIP_LABEL,
    '--body',
    body,
  ])
  console.log(
    `\nOpened the ${tag} release PR. Next: merge it, then \`git switch main && git pull --ff-only && npm run release:tag\`.`,
  )
} catch (error) {
  fail(error instanceof Error ? error.message : String(error))
}
