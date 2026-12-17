---
name: write-changeset
description: Write or update the one changeset a Terminal PR carries, describing what players and app authors will see, and validate it. Use when the user asks to write, add, update or check the changeset (change set) for a PR or branch, or before opening a PR that changes what people see.
---

# Write Changeset

Every PR that changes what people see or do in Terminal, or what app authors and self-hosters rely
on, carries **one** `.changeset/<slug>.md`. It becomes the `CHANGELOG.md` entry and the GitHub
Release text **word for word**, so write it as published copy. Format and rules:
`.changeset/README.md` and `docs/changesets.md`.

## Steps

1. Read the branch's change: `git diff origin/main...HEAD` (and the PR description, if there is one).
2. Decide whether it needs one. Tests only, refactors with no visible change, internal docs, CI and
   tooling don't. Then say so and suggest the `skip-changeset` label (`gh pr edit --add-label
skip-changeset`) instead of writing a note. Changes to storage, app-author APIs, deploys or the
   public guides do need one.
3. Look for this branch's own changeset: `pnpm changeset:status --branch-only`. Update it if there
   is one. Otherwise create `.changeset/<kebab-case-result>.md`, one per area if the PR visibly
   changes two:

   ```markdown
   ---
   type: patch # major | minor | patch
   area: dialer # desktop | shows | dialer | store | apps | developers | general
   ---

   - Fixed an issue that resulted in the Autodialer skipping the last number in a block
   ```

   - **type:** `major` removes or breaks something people or app authors rely on, or needs a
     storage step from them, `minor` adds an app, workflow or API, `patch` fixes something (copy,
     visual and documentation fixes too). Pick the smallest that's true.
   - **area:** the part of Terminal people see it in (table in `docs/changesets.md`). `developers`
     is for app authors, self-hosters and the guides. `general` is only for what fits nowhere
     else. If the change belongs to a part of Terminal the list lacks, ask the user before adding
     an area to `release.config.ts`.
   - **lines:** patch notes, one per visible change, each starting with Added, Fixed, Improved,
     Changed or Removed: "Fixed an issue that resulted in …", "Fixed multiple issues with …,
     including:" with `  - ` sub-points, "Added …". One sentence, no full stop, 200 characters at
     most, in Terminal's own words (Terminal HD, Finder, Computer Store, My Shelf, TV Guide, the
     Dialer), about what people see: "Improved how quickly Terminal HD opens", not "Memoize the
     disk manifest". Say so when an operator must act, such as applying a D1 migration.
   - **headline:** add `headline: true` only when the user says it's a headline change, or it's
     clearly the release's main news. Ask if unsure.

4. `pnpm changeset:check-pr` must pass. It's the PR's `changeset present` check.
5. Commit the changeset with the change it describes.

## Boundaries

- Never edit `CHANGELOG.md`, bump a version, or touch `.changeset/released/`. Releases do that
  (the `prepare-release` skill).
- One changeset per PR, with a line per visible change. A PR that visibly changes two areas gets
  one changeset per area instead, since each file has one `area`.
