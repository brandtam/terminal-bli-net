// Exercise the actual Wrangler bundle, D1 migrations, R2 and DO class.
// No network calls leave the simulator. Only Turnstile is simulated.
import { Miniflare, Response } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const mf = new Miniflare({
	modules: [{ type: 'ESModule', path: resolve(process.argv[2] ?? 'build/worker/index.js') }],
	modulesRoot: '/',
	compatibilityDate: '2026-05-24',
	compatibilityFlags: ['nodejs_compat'],
	bindings: { TURNSTILE_SECRET: 'local-test', DIALER_MODERATION: 'hold' },
	d1Databases: ['DIALER_DB'],
	r2Buckets: ['DIALER_FILES'],
	kvNamespaces: ['KV'],
	durableObjects: { DIALER_BOARD_NODE: { className: 'DialerBoardNode', useSQLite: true } },
	outboundService: async (request) => {
		assert.equal(request.url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
		const form = await request.formData();
		return Response.json({ success: form.get('response') === 'local-proof' });
	}
});
try {
	const db = await mf.getD1Database('DIALER_DB');
	for (const file of readdirSync('migrations/dialer')
		.filter((f) => f.endsWith('.sql'))
		.sort()) {
		const statements = unstable_splitSqlQuery(readFileSync('migrations/dialer/' + file, 'utf8'));
		await db.batch(statements.map((sql) => db.prepare(sql)));
	}
	const { smoke } = await import('./smoke-dialer.mjs');
	await smoke((await mf.ready).origin);
	await db.prepare('UPDATE callers SET uploads_today = 3').run();
	const worker = await mf.getWorker();
	await worker.scheduled({ cron: '0 5 * * *' });
	const result = await db.prepare('SELECT MAX(uploads_today) AS uploads FROM callers').first();
	assert.equal(result.uploads, 0);
	console.log('Nightly cron reset the upload budget');
} finally {
	await mf.dispose();
}
