/**
 * Release settings for this repo: the only release-kit file that differs from repo to repo.
 * See docs/changesets.md. Starter from brandtam/skills (skills/setup-release-kit).
 *
 * There is no `deploy` block: Terminal runs Worker code and deploys with Wrangler through
 * scripts/deploy-ci.js and .github/workflows/deploy.yml, not the kit's static-site `cf` deploys.
 */

import type { ReleaseConfig } from './scripts/lib/config.ts';

export default {
	/** The product name used in the changelog's opening line. */
	product: 'Terminal',

	/**
	 * The parts of Terminal a release's notes are grouped by, in the order they print, each with its
	 * heading. A new part gets a line here and a row in docs/changesets.md. Keep `general` last.
	 */
	areas: {
		desktop: 'Desktop',
		shows: 'Shows and Chat',
		dialer: 'Dialer',
		store: 'Computer Store',
		apps: 'Apps',
		developers: 'Developers',
		general: 'General'
	},

	/** JSON files whose `version` follows package.json. package-lock.json is handled already. */
	versionFiles: [],

	/** .github/workflows/deploy.yml deploys production from the tag with Wrangler. */
	tagDeploys: true
} as const satisfies ReleaseConfig;
