// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * release-notes: CI's release checks.
 *
 *   node scripts/release-notes.ts verify vX.Y.Z    # before a production deploy (rejects stale tags)
 *   node scripts/release-notes.ts notes vX.Y.Z     # print the GitHub Release text
 *
 * Both require the checkout to be the tagged release commit, with notes that match the archived
 * changesets word for word. `verify` also requires an annotated tag that is still the newest
 * release on origin/main. `notes` skips that, so a release that already shipped still gets its
 * GitHub Release if a newer one merged meanwhile.
 */

import { verifyTag, verifyTagForDeploy } from './lib/release.ts'

const [action, tag = process.env.GITHUB_REF_NAME ?? ''] = process.argv.slice(2)

try {
  if (action === 'verify') {
    const release = verifyTagForDeploy(process.cwd(), tag)
    console.error(`${release.tag} is the newest release on main, at ${release.commit}.`)
  } else if (action === 'notes') {
    process.stdout.write(`${verifyTag(process.cwd(), tag).notes}\n`)
  } else {
    throw new Error('Expected `verify <tag>` or `notes <tag>`')
  }
} catch (error) {
  console.error(`release-notes: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
