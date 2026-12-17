// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * deploy: build the Worker package for a target, check it, and upload it.
 *
 *   node scripts/deploy.ts check               # dry-run and check every target, no credentials
 *   node scripts/deploy.ts staging             # dry-run and check one target
 *   node scripts/deploy.ts production --yes    # …then upload (needs the two variables below)
 *
 * Uploading needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. CI deploys on its own: a merge
 * to main deploys staging and a vX.Y.Z tag deploys production. Run --yes by hand only as the
 * manual fallback in docs/changesets.md. Build the site first.
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { TARGETS, deployTarget, isTarget, verifyAccount, verifyBuildOutput } from './lib/deploy.ts'
import { run } from './lib/git.ts'

const [action = 'check', ...rest] = process.argv.slice(2)
const APPLY = rest.includes('--yes')
const cf = fileURLToPath(new URL('../node_modules/.bin/cf', import.meta.url))

function fail(message: string): never {
  console.error(`deploy: ${message}`)
  process.exit(1)
}

function prepare(target: string) {
  const { worker, domains, assets } = deployTarget(target)
  if (!existsSync(assets)) fail(`${assets}/ is missing. Build the site first.`)
  console.log(`\n→ ${target}: building the Worker package from ${assets}/`)
  run(cf, ['deploy', assets, '--mode', target, '--no-provision', '--dry-run'])
  const errors = verifyBuildOutput(target)
  if (errors.length) fail(errors.join('\n'))
  console.log(`✓ ${target}: ${worker} → ${domains.join(', ')}, static files only, _headers intact`)
}

try {
  if (!TARGETS.length) fail('release.config.ts has no `deploy` targets')
  if (action === 'check') {
    for (const target of TARGETS) prepare(target)
  } else if (isTarget(action)) {
    prepare(action)
    if (!APPLY) {
      console.log(`\nDry run. Add --yes to upload ${action}.`)
    } else {
      const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
      if (!account || !token) fail('set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to upload')
      await verifyAccount(account, token)
      console.log('✓ Cloudflare account matches release.config.ts')
      run(cf, ['deploy', '--prebuilt', '--no-provision'])
    }
  } else {
    fail(`expected check, ${TARGETS.join(' or ')}`)
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error))
}
