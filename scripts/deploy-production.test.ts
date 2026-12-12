import { expect, it, vi } from 'vitest';
import { deployProduction } from './deploy-production.js';

const main = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' };

it('applies pending D1 migrations before deploying the main Worker', () => {
	const run = vi.fn();
	deployProduction(run, main, []);
	expect(run.mock.calls).toEqual([
		['d1', 'migrations', 'apply', 'dialer-db', '--remote', '--force'],
		['deploy']
	]);
});

it('stops before publishing when D1 fails', () => {
	const run = vi.fn(() => {
		throw new Error('migration failed');
	});
	expect(() => deployProduction(run, main, [])).toThrow('migration failed');
	expect(run).toHaveBeenCalledTimes(1);
});

it.each([
	{ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'rust-port' },
	{ WORKERS_CI: '1' },
	{
		GITHUB_ACTIONS: 'true',
		GITHUB_REF: 'refs/heads/main',
		GITHUB_EVENT_NAME: 'pull_request_target'
	},
	{ GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/pull/78/merge', GITHUB_EVENT_NAME: 'pull_request' }
])('refuses to migrate from a preview or unknown branch %o', (environment) => {
	const run = vi.fn();
	expect(() => deployProduction(run, environment, [])).toThrow('require main');
	expect(run).not.toHaveBeenCalled();
});

it('rejects dry-run flags before touching D1', () => {
	const run = vi.fn();
	expect(() => deployProduction(run, main, ['--dry-run'])).toThrow('takes no flags');
	expect(run).not.toHaveBeenCalled();
});
