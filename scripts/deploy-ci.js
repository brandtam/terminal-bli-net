// GitHub Actions only. No default target and no fallback to production resources.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { argv, env, platform } from 'node:process';
import { parse } from 'jsonc-parser';
import { readPackageVersion, readPendingChangesets } from './lib/changesets.mjs';

const appPath = 'wrangler.jsonc';
const agentPath = 'workers/reminder-agent/wrangler.jsonc';
const config = (path) => parse(readFileSync(path, 'utf8'));

export function targetFor(environment, flags, version = readPackageVersion()) {
	const { WORKERS_CI, GITHUB_ACTIONS, GITHUB_EVENT_NAME, GITHUB_REF } = environment;
	if (flags.length || WORKERS_CI || GITHUB_ACTIONS !== 'true' || GITHUB_EVENT_NAME !== 'push')
		throw new Error('Deploy only from a GitHub push without extra flags');
	if (GITHUB_REF === 'refs/heads/main') return 'staging';
	if (/^\d+\.\d+\.\d+$/.test(version) && GITHUB_REF === 'refs/tags/v' + version)
		return 'production';
	throw new Error('Expected main or a tag matching the package version');
}

function required(settings, name) {
	const value = settings[name]?.trim();
	if (!value) throw new Error('Missing ' + name);
	return value;
}

// Generate sibling configs so relative entry points, assets and SQL paths stay valid.
export function stagingConfigs(settings) {
	const app = config(appPath);
	const agent = config(agentPath);
	const origin = new URL(required(settings, 'STAGING_ORIGIN'));
	if (
		origin.protocol !== 'https:' ||
		origin.origin !== settings.STAGING_ORIGIN ||
		origin.origin === new URL(agent.vars.REMINDER_CONTENT_URL).origin
	)
		throw new Error('Invalid staging origin');
	const database = app.d1_databases[0];
	const kv = app.kv_namespaces[0];
	const d1Id = required(settings, 'STAGING_D1_ID');
	const kvId = required(settings, 'STAGING_KV_ID');
	if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(d1Id) || !/^[a-f0-9]{32}$/i.test(kvId))
		throw new Error('Invalid staging D1 or KV identifier');
	if (d1Id.toLowerCase() === database.database_id || kvId.toLowerCase() === kv.id)
		throw new Error('Staging must use separate storage');
	app.name += '-staging';
	agent.name += '-staging';
	app.workers_dev = true;
	database.database_name += '-staging';
	database.database_id = d1Id;
	kv.id = kvId;
	app.r2_buckets[0].bucket_name += '-staging';
	for (const service of app.services) service.service = agent.name;
	app.vars.PUBLIC_TURNSTILE_SITE_KEY = required(settings, 'STAGING_TURNSTILE_SITE_KEY');
	agent.vars.REMINDER_CONTENT_URL = origin.origin + '/api/data';
	agent.vars.REMINDER_CONFIRM_URL = origin.origin + '/api/subscribe/confirm';
	agent.send_email[0].allowed_destination_addresses = [
		required(settings, 'STAGING_EMAIL_RECIPIENT')
	];
	return { app, agent };
}

export function deploy(run, target, settings) {
	if (!['staging', 'production'].includes(target)) throw new Error('Unknown deploy target');
	const staging = target === 'staging';
	const app = staging ? 'wrangler.staging.generated.json' : appPath;
	const agent = staging ? 'workers/reminder-agent/wrangler.staging.generated.json' : agentPath;
	const configs = staging ? stagingConfigs(settings) : null;
	try {
		if (configs) {
			writeFileSync(app, JSON.stringify(configs.app));
			writeFileSync(agent, JSON.stringify(configs.agent));
		}
		run('deploy', '--config', agent);
		run(
			'd1',
			'migrations',
			'apply',
			staging ? 'dialer-db-staging' : 'dialer-db',
			'--remote',
			'--force',
			'--config',
			app
		);
		run('deploy', '--config', app);
	} finally {
		if (staging) {
			rmSync(app, { force: true });
			rmSync(agent, { force: true });
		}
	}
}

if (import.meta.main) {
	const target = targetFor(env, argv.slice(2));
	if (target !== env.DEPLOY_TARGET) throw new Error('GitHub environment mismatch');
	required(env, 'CLOUDFLARE_API_TOKEN');
	required(env, 'CLOUDFLARE_ACCOUNT_ID');
	if (target === 'production' && readPendingChangesets().length)
		throw new Error('Pending changesets remain');
	deploy(
		(...args) => execFileSync('wrangler', args, { stdio: 'inherit', shell: platform === 'win32' }),
		target,
		env
	);
}
