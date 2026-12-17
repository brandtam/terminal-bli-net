// release-kit v2.1 — canonical source: brandtam/skills (skills/setup-release-kit)
// Copied verbatim by /setup-release-kit. Repo settings live in release.config.ts, not here.

/** One deploy target: a Worker and the custom domains it serves. */
export interface DeployTarget {
  worker: string
  domains: readonly string[]
  /** The static folder to publish for this target. Defaults to `deploy.assets`. */
  assets?: string
  /** Keep the `<worker>.<account>.workers.dev` address. Defaults to true. */
  workersDev?: boolean
}

/** The shape of release.config.ts. */
export interface ReleaseConfig {
  /** The product name used in the changelog's opening line. */
  product: string
  /** Areas notes are grouped by, in print order: `{ token: 'Heading' }`. */
  areas: Readonly<Record<string, string>>
  /**
   * Other files whose version follows package.json, such as an app manifest people see: a JSON
   * file's `version`, a TOML manifest's own version (Cargo.toml, pyproject.toml), or Cargo.lock's
   * rows for the repo's own crates. package-lock.json is handled already.
   */
  versionFiles?: readonly string[]
  /**
   * Set to true when the repo's own workflow deploys production from the tag (no `deploy` section,
   * such as Wrangler or Worker code). It only changes what release:tag tells you.
   */
  tagDeploys?: boolean
  /** Optional: static-site deploys with the `cf` CLI. Leave out when the repo deploys another way. */
  deploy?: {
    /** The Cloudflare account's workers.dev subdomain. Uploads refuse any other account. */
    accountSubdomain: string
    /** The static folder `cf deploy` publishes, such as `dist`. */
    assets: string
    targets: Readonly<Record<string, DeployTarget>>
  }
}
