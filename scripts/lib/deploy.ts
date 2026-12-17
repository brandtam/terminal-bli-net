// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * Checks on the Worker that `cf` built, before anything uploads.
 *
 * `cf deploy <assets> --mode <target> --dry-run` writes the Build Output to `.cloudflare/output`.
 * `cf deploy --prebuilt` uploads exactly that output. In between, this confirms the output is the
 * intended Worker and domains, publishes static files only, and keeps the repo's `_headers`.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import config from '../../release.config.ts'
import type { DeployTarget, ReleaseConfig } from './config.ts'

const deploy = (config as ReleaseConfig).deploy

export const TARGETS: string[] = deploy ? Object.keys(deploy.targets) : []
export const isTarget = (value: string) => TARGETS.includes(value)

/** Whether pushing a release tag deploys production, through the kit's deploys or the repo's own. */
export const TAG_DEPLOYS = TARGETS.length > 0 || (config as ReleaseConfig).tagDeploys === true

export const OUTPUT_DIR = '.cloudflare/output/v1/workers/default'

/** File types that never belong in a public static package. */
const FORBIDDEN = /\.(map|zip|blend|py|psd|tif|tiff|env)$/i

function requireDeploy() {
  if (!deploy) throw new Error('release.config.ts has no `deploy` section')
  return deploy
}

export function deployTarget(target: string): DeployTarget & { assets: string } {
  const settings = requireDeploy()
  const found = settings.targets[target]
  if (!found) throw new Error(`release.config.ts has no deploy target "${target}"`)
  return { ...found, assets: found.assets ?? settings.assets }
}

export function expectedWorkerConfig(target: string) {
  const { worker, domains, workersDev = true } = deployTarget(target)
  return { name: worker, domains: [...domains], workersDev, previewUrls: false }
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}

/** Problems with the built output for `target`. An empty list means it may upload. */
export function verifyBuildOutput(target: string, root = process.cwd()): string[] {
  const out = join(root, OUTPUT_DIR)
  const configPath = join(out, 'worker.config.json')
  if (!existsSync(configPath))
    return [`${OUTPUT_DIR}/worker.config.json is missing. Run the dry run first.`]

  const errors: string[] = []
  const built = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
  for (const [key, value] of Object.entries(expectedWorkerConfig(target))) {
    if (JSON.stringify(built[key]) !== JSON.stringify(value)) {
      errors.push(
        `${target}: ${key} is ${JSON.stringify(built[key])}, expected ${JSON.stringify(value)}`,
      )
    }
  }

  // A static site's Build Output holds only its assets and settings. Anything else is Worker code.
  const entries = readdirSync(out).filter((name) => name !== 'assets' && name !== 'worker.config.json')
  if (entries.length)
    errors.push(`${target}: Worker code is not allowed in a static package: ${entries.join(', ')}`)

  const assets = join(out, 'assets')
  if (!existsSync(join(assets, 'index.html'))) errors.push(`${target}: assets/index.html is missing`)
  const headers = join(root, deployTarget(target).assets, '_headers')
  if (existsSync(headers)) {
    const shipped = join(assets, '_headers')
    if (!existsSync(shipped) || readFileSync(shipped, 'utf8') !== readFileSync(headers, 'utf8')) {
      errors.push(`${target}: the caching rules in _headers did not make it into the package`)
    }
  }
  if (existsSync(assets)) {
    for (const file of walk(assets).filter((path) => FORBIDDEN.test(path))) {
      errors.push(`${target}: ${relative(assets, file)} must not be published`)
    }
  }
  return errors
}

/** The account's workers.dev subdomain names the account, so a wrong account ID fails here. */
export async function verifyAccount(accountId: string, token: string, fetcher: typeof fetch = fetch) {
  const { accountSubdomain } = requireDeploy()
  const response = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/subdomain`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!response.ok)
    throw new Error(`Could not read the account's workers.dev subdomain (HTTP ${response.status})`)
  const subdomain = ((await response.json()) as { result?: { subdomain?: string } }).result?.subdomain
  if (subdomain !== accountSubdomain) {
    throw new Error(`The token's account is ${subdomain ?? 'unknown'}, not ${accountSubdomain}`)
  }
}
