import { expect, it, vi } from 'vitest';
import { deploy, stagingConfigs, targetFor } from './deploy-ci.js';
import { readFileSync } from 'node:fs';
import { parse } from 'jsonc-parser';

const push = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push' };
const settings = {
	STAGING_ORIGIN: 'https://staging.example.org',
	STAGING_D1_ID: '11111111-1111-1111-1111-111111111111',
	STAGING_KV_ID: '11111111111111111111111111111111',
	STAGING_TURNSTILE_SITE_KEY: 'staging-key',
	STAGING_EMAIL_RECIPIENT: 'tester@example.org'
};

it('reserves production for the exact release tag, and main for staging', () => {
	expect(targetFor({ ...push, GITHUB_REF: 'refs/heads/main' }, [])).toBe('staging');
	expect(targetFor({ ...push, GITHUB_REF: 'refs/tags/v1.2.3' }, [], '1.2.3')).toBe('production');
});

it('applies pending D1 migrations after the companion and before the main Worker', () => {
	const run = vi.fn();
	deploy(run, 'production', {});
	expect(run.mock.calls).toEqual([
		['deploy', '--config', 'workers/reminder-agent/wrangler.jsonc'],
		['d1', 'migrations', 'apply', 'dialer-db', '--remote', '--force', '--config', 'wrangler.jsonc'],
		['deploy', '--config', 'wrangler.jsonc']
	]);
});

it.each([1, 2])('stops on error at deployment step %i', (step) => {
	const run = vi.fn(() => {
		if (run.mock.calls.length === step) throw new Error('failed');
	});
	expect(() => deploy(run, 'production', {})).toThrow('failed');
	expect(run).toHaveBeenCalledTimes(step);
});

it.each([
	{ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'rust-port' },
	{ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' },
	{ WORKERS_CI: '1' },
	{ ...push, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'pull_request_target' },
	{ ...push, GITHUB_REF: 'refs/pull/78/merge', GITHUB_EVENT_NAME: 'pull_request' },
	{ ...push, GITHUB_REF: 'refs/tags/v1.2.3-rc' },
	{ ...push, GITHUB_REF: 'refs/tags/v1.2.4' },
	{ ...push, GITHUB_REF: 'refs/heads/rust-port' }
])('refuses to migrate from an untrusted or mismatched ref %o', (environment) => {
	expect(() => targetFor(environment, [], '1.2.3')).toThrow();
});

it('rejects flags before touching D1', () => {
	expect(() =>
		targetFor({ ...push, GITHUB_REF: 'refs/tags/v1.2.3' }, ['--dry-run'], '1.2.3')
	).toThrow('without extra flags');
});

it('isolates staging storage, mail, service bindings and callback URLs', () => {
	const { app, agent } = stagingConfigs(settings);
	expect(app.name).toBe('terminal-bli-net-staging');
	expect(app.d1_databases[0]).toMatchObject({
		database_name: 'dialer-db-staging',
		database_id: settings.STAGING_D1_ID
	});
	expect(app.kv_namespaces[0].id).toBe(settings.STAGING_KV_ID);
	expect(app.r2_buckets[0].bucket_name).toBe('dialer-files-staging');
	expect(agent.name).toBe('terminal-reminder-agent-staging');
	expect(app.services.map((s: { service: string }) => s.service)).toEqual([agent.name, agent.name]);
	expect(agent.vars.REMINDER_CONTENT_URL).toBe(settings.STAGING_ORIGIN + '/api/data');
	expect(agent.vars.REMINDER_CONFIRM_URL).toBe(settings.STAGING_ORIGIN + '/api/subscribe/confirm');
	expect(agent.send_email[0].allowed_destination_addresses).toEqual([
		settings.STAGING_EMAIL_RECIPIENT
	]);
	expect(app.vars.PUBLIC_TURNSTILE_SITE_KEY).toBe(settings.STAGING_TURNSTILE_SITE_KEY);
});

it('fails closed for missing or shared staging resources', () => {
	expect(() => stagingConfigs({ ...settings, STAGING_D1_ID: 'invalid' })).toThrow();
	const prod = parse(readFileSync('wrangler.jsonc', 'utf8'));
	for (const key of Object.keys(settings))
		expect(() => stagingConfigs({ ...settings, [key]: '' })).toThrow();
	expect(() =>
		stagingConfigs({ ...settings, STAGING_D1_ID: prod.d1_databases[0].database_id })
	).toThrow();
	expect(() => stagingConfigs({ ...settings, STAGING_KV_ID: prod.kv_namespaces[0].id })).toThrow();
	expect(() =>
		stagingConfigs({ ...settings, STAGING_ORIGIN: 'https://terminal.bli.net' })
	).toThrow();
});
