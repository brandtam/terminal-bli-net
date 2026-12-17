// release-kit v2 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * release:tag: tag the merged release, which ships it.
 *
 *   npm run release:tag              # dry run: show the tag and the commit it would go on
 *   npm run release:tag -- --yes     # create and push the annotated tag vX.Y.Z
 *
 * Run it from an up-to-date `main` once the release PR has merged. The tag goes on the release
 * commit (the newest merge on main that bumped the version and changed CHANGELOG.md), so a PR
 * merged since then neither blocks the tag nor ships early. Pushing the tag is the release: CI
 * deploys production first when release.config.ts has deploys, then publishes the GitHub Release
 * from the CHANGELOG.md section. Tags never move. If vX.Y.Z already exists, ship a patch instead.
 */

import { git, mainProblem, run } from './lib/git.ts'
import { planReleaseTag } from './lib/release.ts'
import { TARGETS } from './lib/deploy.ts'

const APPLY = process.argv.slice(2).includes('--yes')

function fail(message: string): never {
  console.error(`release:tag: ${message}`)
  process.exit(1)
}

try {
  run('git', ['fetch', '--quiet', 'origin', 'main', '--tags'])
  const problem = mainProblem()
  if (problem) fail(problem)

  const plan = planReleaseTag(process.cwd())
  const subject = git(['log', '-1', '--format=%s', plan.commit])
  console.log(`\n${plan.tag} → ${plan.commit.slice(0, 7)} ${subject}`)
  if (plan.laterCommits) {
    console.log(
      `(${plan.laterCommits} later merge(s) on main are not part of ${plan.tag} and ship in the next release.)`,
    )
  }
  const ships = TARGETS.length
    ? 'deploys production straight away, then publishes the GitHub Release'
    : 'publishes the GitHub Release'
  console.log(`\nPushing ${plan.tag} ${ships}, with these notes:\n`)
  console.log(plan.notes)
  console.log('')

  if (!APPLY) {
    console.log(`Dry run. Run \`npm run release:tag -- --yes\` to create and push ${plan.tag}.`)
    process.exit(0)
  }

  run('git', ['tag', '-a', plan.tag, '-m', plan.tag, plan.commit])
  try {
    run('git', ['push', 'origin', `refs/tags/${plan.tag}`])
  } catch (error) {
    // Drop the local tag, so a retry isn't refused as "already exists".
    run('git', ['tag', '-d', plan.tag])
    throw error
  }
  console.log(`\nPushed ${plan.tag}. Follow the run in GitHub → Actions.`)
  if (TARGETS.length) console.log('When production deploys, the workflow publishes the GitHub Release.')
} catch (error) {
  fail(error instanceof Error ? error.message : String(error))
}
