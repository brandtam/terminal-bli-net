import { execFileSync } from 'node:child_process';
import { env, argv, platform } from 'node:process';

export function deployProduction(run, environment, flags) {
	const { WORKERS_CI, WORKERS_CI_BRANCH, GITHUB_ACTIONS, GITHUB_REF, GITHUB_EVENT_NAME } =
		environment;
	if (
		((WORKERS_CI || WORKERS_CI_BRANCH) && WORKERS_CI_BRANCH !== 'main') ||
		(GITHUB_ACTIONS && (GITHUB_REF !== 'refs/heads/main' || GITHUB_EVENT_NAME !== 'push'))
	) {
		throw new Error('Production migrations and deployment require main in CI.');
	}
	if (flags.length) {
		throw new Error(
			'Production deployment takes no flags. Use pnpm deploy-cloudflare:dry for a dry run.'
		);
	}
	// Declining Wrangler's interactive prompt can exit successfully. Explicitly
	// apply pending migrations and let a failure stop the deployment.
	run('d1', 'migrations', 'apply', 'dialer-db', '--remote', '--force');
	run('deploy');
}

if (import.meta.main) {
	// pnpm puts the project-local Wrangler on PATH. Arguments are fixed above.
	deployProduction(
		(...args) => execFileSync('wrangler', args, { stdio: 'inherit', shell: platform === 'win32' }),
		env,
		argv.slice(2)
	);
}
