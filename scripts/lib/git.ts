// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

import { execFileSync, spawnSync } from 'node:child_process'

/** Runs a command and returns its trimmed output. Throws on a non-zero exit. */
export const capture = (cmd: string, args: string[], cwd = process.cwd()) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** Runs a command with its output shown. Throws on a non-zero exit. */
export const run = (cmd: string, args: string[], cwd = process.cwd()) =>
  execFileSync(cmd, args, { cwd, stdio: 'inherit' })

export const git = (args: string[], cwd = process.cwd()) => capture('git', args, cwd)

/** True when the git command exits 0. */
export const gitSucceeds = (args: string[], cwd = process.cwd()) =>
  spawnSync('git', args, { cwd, stdio: 'ignore' }).status === 0

/**
 * Releases run only from a clean `main` that matches origin, so they ship exactly what is merged.
 * Returns an error message, or null when the checkout is fine.
 */
export function mainProblem(cwd = process.cwd()): string | null {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd)
  if (branch !== 'main')
    return `run this from 'main', not '${branch}'. Releases ship what is already merged.`
  if (git(['status', '--porcelain'], cwd)) return 'the working tree is not clean. Commit first.'
  const [behind, ahead] = git(['rev-list', '--left-right', '--count', 'origin/main...HEAD'], cwd).split(
    /\s+/,
  )
  if (behind !== '0') {
    return `local main is ${behind} commit(s) behind origin/main. Run 'git pull --ff-only' first.`
  }
  if (ahead !== '0')
    return `local main has ${ahead} commit(s) not on origin/main. Push them through a PR first.`
  return null
}

export const STRICT_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
