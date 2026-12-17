## PR and commit rules

- Never add "Generated with Claude Code" or any AI attribution lines to PR descriptions or commit messages.
- Never add Co-Authored-By trailer lines to commits.

## Project docs

- Start architecture work with `docs/terminalos-architecture.md`.
- Check `docs/adr/` before changing filesystem persistence, document routing, or app/add-on registration.
- Terminal HD stores its manifest/preferences in localStorage and blob file bodies in IndexedDB; update both docs and in-app copy if that storage model changes.
- Use `docs/start-here.md` or `pnpm start-here` when the user asks how to get oriented, resume work, create a PR, write a change set, or prepare a release.

## Changesets and releases

Every PR that changes what players or app authors see carries one `.changeset/*.md` note: user-facing, app-author-facing, storage, deploy or public documentation changes. Each line is a patch note starting with Added, Fixed, Improved, Changed or Removed, about the result and never the implementation, under one `area` from `release.config.ts`. Use the `write-changeset` skill and check it with `pnpm changeset:check-pr`. Tests, tooling and internal docs take the `skip-changeset` label instead. Never edit `CHANGELOG.md`, `.changeset/released/` or the version by hand. `pnpm release` and `pnpm release:tag` do that, through the `prepare-release` skill. Merges to `main` deploy staging. Only a `vX.Y.Z` tag deploys production. See `docs/changesets.md`. The release scripts are release-kit v2, copied verbatim from brandtam/skills: don't edit `scripts/*.ts`, `scripts/lib/*.ts`, `.changeset/README.md` or `.github/workflows/changeset.yml` here.

## Svelte MCP

You are able to use the Svelte MCP server, where you have access to comprehensive Svelte 5 and SvelteKit documentation. Here's how to use the available tools effectively:

## Available Svelte MCP Tools:

### 1. list-sections

Use this FIRST to discover all available documentation sections. Returns a structured list with titles, use_cases, and paths.
When asked about Svelte or SvelteKit topics, ALWAYS use this tool at the start of the chat to find relevant sections.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
After calling the list-sections tool, you MUST analyze the returned documentation sections (especially the use_cases field) and then use the get-documentation tool to fetch ALL documentation sections that are relevant for the user's task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
You MUST use this tool whenever writing Svelte code before sending it to the user. Keep calling it until no issues or suggestions are returned.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
After completing the code, ask the user if they want a playground link. Only call this tool after user confirmation and NEVER if code was written to files in their project.
