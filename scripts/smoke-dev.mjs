// Exercise the actual Vite adapter, not Vitest's cloudflare:workers shim.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
try {
	await server.listen();
	const origin = server.resolvedUrls.local[0];
	const { handle } = await server.ssrLoadModule('/src/hooks.server.ts');
	const {
		platform: { env }
	} = await handle({ event: { url: new URL('/api/chat', origin) }, resolve: (event) => event });
	assert.ok(env.KV, 'chat requires KV');
	await env.KV.get('local-smoke-test');
	assert.equal(await env.DIALER_DB.prepare('SELECT 1 AS ok').first('ok'), 1);
	assert.ok(env.DIALER_FILES);
	const login = await fetch(new URL('/api/dialer/auth/login', origin), {
		method: 'POST',
		headers: { origin: new URL(origin).origin, 'content-type': 'application/json' },
		body: '{'
	});
	assert.equal(login.status, 400, 'login should reach request validation with D1 bound');
} finally {
	await server.close();
}
