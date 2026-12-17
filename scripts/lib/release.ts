// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/**
 * Release checks shared by `npm run release:tag` and the CI workflow.
 *
 * A release commit is the first-parent commit on main that changed CHANGELOG.md: the merge of a
 * `release/vX.Y.Z` PR. The tag goes on that commit, so a feature merged afterwards neither blocks
 * the tag nor ships before its own release. Production deploys a tag only while it still points at
 * the newest release commit on main.
 */

import { posix } from 'node:path'
import { STRICT_TAG, git, gitSucceeds } from './git.ts'
import {
  CHANGELOG,
  CHANGESET_DIR,
  RELEASED_DIR,
  extractChangelogSection,
  latestChangelogVersion,
  parseChangeset,
} from './changesets.ts'

export interface ReleaseCommit {
  commit: string
  version: string
  tag: string
  /** The version's CHANGELOG.md section, heading included, exactly as committed. */
  notes: string
}

const show = (root: string, commit: string, path: string): string | null => {
  if (!gitSucceeds(['cat-file', '-e', `${commit}:${path}`], root)) return null
  return git(['show', `${commit}:${path}`], root)
}

const listFiles = (root: string, commit: string, dir: string): string[] =>
  git(['ls-tree', '--name-only', `${commit}:${dir}`], root)
    .split('\n')
    .filter(Boolean)

/** Pending changesets in a commit's tree: `.changeset/*.md`, README excepted. */
export function pendingChangesetsAt(root: string, commit: string): string[] {
  if (!gitSucceeds(['cat-file', '-e', `${commit}:${CHANGESET_DIR}`], root)) return []
  return listFiles(root, commit, CHANGESET_DIR).filter(
    (file) => file.endsWith('.md') && file !== 'README.md',
  )
}

const versionAt = (root: string, commit: string): string | null => {
  const pkg = show(root, commit, 'package.json')
  return pkg ? ((JSON.parse(pkg) as { version?: string }).version ?? null) : null
}

const hasParent = (root: string, commit: string) =>
  gitSucceeds(['rev-parse', '--verify', '--quiet', `${commit}^1`], root)

/** True when `commit` changes package.json's version compared with its first parent. */
const bumpsVersion = (root: string, commit: string) =>
  hasParent(root, commit) && versionAt(root, commit) !== versionAt(root, `${commit}^1`)

/**
 * The newest first-parent commit on `ref` that bumped the version and changed CHANGELOG.md, or
 * null. A later edit to the changelog's wording, or a dependency bump, isn't a release.
 */
export function latestReleaseCommit(root: string, ref = 'origin/main'): string | null {
  const candidates = git(['log', '--first-parent', '--format=%H', ref, '--', CHANGELOG], root)
    .split('\n')
    .filter(Boolean)
  return candidates.find((commit) => bumpsVersion(root, commit)) ?? null
}

/**
 * Checks that `commit` is a release commit and returns its version and notes. Throws with a
 * plain reason otherwise.
 */
export function readReleaseCommit(root: string, commit: string): ReleaseCommit {
  const pkg = show(root, commit, 'package.json')
  if (!pkg) throw new Error(`${short(root, commit)} has no package.json`)
  const version = (JSON.parse(pkg) as { version?: string }).version ?? ''
  const tag = `v${version}`
  if (!STRICT_TAG.test(tag)) throw new Error(`package.json version ${version} is not X.Y.Z`)

  if (!bumpsVersion(root, commit)) {
    throw new Error(`${short(root, commit)} does not bump the version, so it is not a release commit`)
  }
  // The release uses up every note it was cut with. For a merge, the release branch's head must
  // have none left. Notes merged into main while the release PR was open stay pending at the
  // release commit (and at its first parent) and wait for the next release.
  const merged = gitSucceeds(['rev-parse', '--verify', '--quiet', `${commit}^2`], root)
  const waiting = new Set(merged ? [] : pendingChangesetsAt(root, `${commit}^1`))
  const leftOver = pendingChangesetsAt(root, merged ? `${commit}^2` : commit).filter(
    (file) => !waiting.has(file),
  )
  if (leftOver.length) {
    throw new Error(
      `${short(root, commit)} leaves changesets pending (${leftOver.join(', ')}), so the release did not use them up. Run \`npm run release\` again.`,
    )
  }

  const changelog = show(root, commit, CHANGELOG)
  if (!changelog || latestChangelogVersion(changelog) !== version) {
    throw new Error(`the newest CHANGELOG.md section at ${short(root, commit)} is not ${version}`)
  }
  const changed = git(['diff', '--name-only', `${commit}^1`, commit], root).split('\n')
  if (!changed.includes(CHANGELOG)) {
    throw new Error(`${short(root, commit)} is not the commit that released ${version}`)
  }

  const notes = extractChangelogSection(changelog, version)
  if (!notes || !/^- /m.test(notes))
    throw new Error(`the CHANGELOG.md section for ${version} has no notes`)
  assertNotesMatchChangesets(root, commit, version, notes)
  return { commit, version, tag, notes }
}

/**
 * The changelog is generated, never edited. Compare the section's bullets with the notes the
 * release archived, word for word, so the GitHub Release carries the authors' words. Headings and
 * their order come from release.config.ts at release time, so a later area rename doesn't matter.
 */
function assertNotesMatchChangesets(root: string, commit: string, version: string, notes: string) {
  const dir = posix.join(RELEASED_DIR, version)
  if (!gitSucceeds(['cat-file', '-e', `${commit}:${dir}`], root)) {
    throw new Error(`${dir} is missing, so the ${version} notes cannot be checked`)
  }
  const archived = listFiles(root, commit, dir)
    .filter((file) => file.endsWith('.md'))
    .flatMap((file) => {
      // Archived notes passed the check when they were released. Their area may since have been
      // renamed, so only the lines matter here.
      const { changeset } = parseChangeset(file, show(root, commit, `${dir}/${file}`) ?? '')
      if (!changeset) throw new Error(`${dir}/${file} is not a changeset`)
      return changeset.lines.map(({ text, details }) =>
        [`- ${text}`, ...details.map((d) => `  - ${d}`)].join('\n'),
      )
    })
  const published = noteBlocks(notes)
  if (
    published === null ||
    JSON.stringify([...published].sort()) !== JSON.stringify([...archived].sort())
  ) {
    throw new Error(`the CHANGELOG.md section for ${version} differs from the notes in ${dir}`)
  }
}

/** The `- ` lines of a changelog section, each with its `  - ` sub-points. Null for stray text. */
function noteBlocks(section: string): string[] | null {
  const blocks: string[] = []
  for (const line of section.split('\n')) {
    if (!line.trim() || /^#{2,3} /.test(line)) continue
    if (line.startsWith('- ')) blocks.push(line)
    else if (line.startsWith('  - ') && blocks.length) blocks[blocks.length - 1] += `\n${line}`
    else return null
  }
  return blocks
}

export interface TagPlan extends ReleaseCommit {
  /** Notes for the person tagging, such as merges that land after the release commit. */
  laterCommits: number
}

/** What `npm run release:tag` would tag. Throws if there is nothing to tag. */
export function planReleaseTag(root: string, ref = 'origin/main'): TagPlan {
  const commit = latestReleaseCommit(root, ref)
  if (!commit) throw new Error('main has no release yet. Run `npm run release` first.')
  const release = readReleaseCommit(root, commit)
  if (
    git(['tag', '--list', release.tag], root) ||
    git(['ls-remote', '--tags', 'origin', `refs/tags/${release.tag}`], root)
  ) {
    throw new Error(
      `${release.tag} already exists, and tags never move. Run \`npm run release\` for the pending changesets.`,
    )
  }
  const laterCommits = Number(git(['rev-list', '--count', '--first-parent', `${commit}..${ref}`], root))
  return { ...release, laterCommits }
}

/**
 * Before a production deploy: the pushed tag is annotated, names this checkout, is a release
 * commit, and is still the newest release on main. Returns the release.
 */
export function verifyTagForDeploy(root: string, tag: string, ref = 'origin/main'): ReleaseCommit {
  const release = verifyTag(root, tag)
  if (git(['cat-file', '-t', `refs/tags/${tag}`], root) !== 'tag') {
    throw new Error(`${tag} must be an annotated tag. Use \`npm run release:tag\`.`)
  }
  const newest = latestReleaseCommit(root, ref)
  if (newest !== release.commit) {
    throw new Error(
      `${tag} is not the newest release on main, so this deploy is stale. Nothing was deployed.`,
    )
  }
  return release
}

/** The tag names this checkout and its release commit. Used to publish the GitHub Release. */
export function verifyTag(root: string, tag: string): ReleaseCommit {
  if (!STRICT_TAG.test(tag)) throw new Error(`${tag} is not a vX.Y.Z release tag`)
  const head = git(['rev-parse', 'HEAD'], root)
  if (!gitSucceeds(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], root)) {
    throw new Error(`${tag} is not in this checkout`)
  }
  if (git(['rev-parse', `refs/tags/${tag}^{commit}`], root) !== head) {
    throw new Error(`${tag} does not point at the checked-out commit`)
  }
  const release = readReleaseCommit(root, head)
  if (release.tag !== tag) throw new Error(`${tag} does not match package.json's ${release.version}`)
  return release
}

const short = (root: string, commit: string) => git(['rev-parse', '--short', commit], root)
