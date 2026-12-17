<!-- release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit). Copied verbatim. -->

# Changesets

Every PR that changes what people see or do carries **one** changeset file in this folder. A
changeset is a small markdown note about the result of the change. At release time the notes are
copied into `CHANGELOG.md`, the version in `package.json` goes up, and the used notes move to
`released/<version>/`.

## Add one

```sh
npm run changeset:add      # asks for each field (pnpm and bun work the same)
```

Or write the file by hand, `kebab-case-name.md`:

```markdown
---
type: patch # major | minor | patch
area: settings # one of the areas in release.config.ts
headline: true # optional: lift these lines into "Headline Changes"
---

- Fixed an issue that resulted in a saved filter disappearing after a reload
- Fixed multiple issues with exports, including:
  - Dates in the wrong time zone
  - Empty rows at the end
```

The changeset **is** the changelog entry. `CHANGELOG.md` and the GitHub Release copy its lines word
for word, written as patch notes:

- **One line per change**, each starting with **Added**, **Fixed**, **Improved**, **Changed** or
  **Removed**. Fixes read "Fixed an issue that resulted in …" or "Fixed multiple issues with …".
- Say what people see, in one sentence, with no full stop, 200 characters at most. No code talk.
- Indent `  - ` sub-points under a line that lists ("…, including:").
- **area** is the heading the lines print under. A release prints "Headline Changes" first, then
  each area in the order `release.config.ts` lists them.

## Type selection

- **major**: removes or breaks something people rely on.
- **minor**: a new capability or workflow.
- **patch**: a bug fix, or a copy or visual fix.

## No changeset needed

Test-only changes, refactors with no visible change, docs, CI and tooling don't need one. Give those
PRs the `skip-changeset` label so the Changeset check passes.

## Commands

| Command                      | What it does                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run changeset:add`      | Asks for the type, area and lines, and writes a changeset.                                 |
| `npm run changeset:status`   | Previews the next version and changelog from the pending changesets.                       |
| `npm run changeset:check`    | Checks every pending changeset's format.                                                   |
| `npm run changeset:check-pr` | Checks **this branch's** changeset, and that there is one. CI runs the same check.         |
| `npm run changeset:version`  | Uses up the pending changesets: bumps the version, writes the changelog. Run by `release`. |
| `npm run release`            | Opens the release PR from all pending changesets (dry run unless `-- --yes`).              |
| `npm run release:tag`        | After the release PR merges, tags it, which ships the release (dry run unless `-- --yes`). |

See [`docs/changesets.md`](../docs/changesets.md) for the release workflow and deploys.
