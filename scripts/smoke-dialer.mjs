// Run against a disposable local Wrangler Worker after applying D1 migrations.
// node scripts/smoke-dialer.mjs [port]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';

// The browser API hides the handshake status. Inspect it for negative cases
// so a broken Worker or full board cannot masquerade as replay protection.
async function expectUnauthorized(url) {
	const status = await new Promise((resolve, reject) => {
		get(
			url,
			{
				signal: AbortSignal.timeout(5000),
				headers: {
					Connection: 'Upgrade',
					Upgrade: 'websocket',
					'Sec-WebSocket-Version': '13',
					'Sec-WebSocket-Key': randomBytes(16).toString('base64')
				}
			},
			(response) => {
				response.resume();
				resolve(response.statusCode);
			}
		)
			.on('upgrade', (response, socket) => {
				socket.destroy();
				resolve(response.statusCode);
			})
			.on('error', reject);
	});
	assert.equal(status, 401);
}

const base = 'http://127.0.0.1:' + Number(process.argv[2] ?? 8787) + '/api/dialer';
const caller = { handle: 'DEV-' + randomUUID().slice(0, 8).toUpperCase(), password: randomUUID() };
for (const action of ['register', 'login']) {
	const response = await fetch(base + '/auth/' + action, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(caller)
	});
	assert.equal(response.status, 200, action);
	const { token, handle } = await response.json();
	assert.equal(handle, caller.handle);
	const url = base + '/boards/foundry/socket';
	const issued = await fetch(url, {
		method: 'POST',
		headers: { Authorization: 'Bearer ' + token }
	});
	assert.equal(issued.status, 200);
	const { ticket } = await issued.json();
	assert.ok(ticket && ticket !== token);
	const ticketUrl = url + '?ticket=' + encodeURIComponent(ticket);
	await expectUnauthorized(ticketUrl.replace('/foundry/', '/night-circuit/'));
	const ws = new WebSocket(ticketUrl.replace('http:', 'ws:'));
	const signal = AbortSignal.timeout(5000);
	try {
		const [event] = await once(ws, 'message', { signal });
		assert.ok(JSON.parse(event.data).online.includes(handle));
		const echo = new Promise((resolve, reject) => {
			signal.addEventListener('abort', () => reject(signal.reason), { once: true });
			ws.addEventListener('message', (event) => {
				const message = JSON.parse(event.data);
				if (message.type === 'chat') resolve(message);
			});
		});
		ws.send(JSON.stringify({ type: 'chat', text: 'hello' }));
		assert.deepEqual(await echo, { type: 'chat', handle, text: 'hello' });
		await expectUnauthorized(ticketUrl);
	} finally {
		const closed = once(ws, 'close', { signal });
		ws.close();
		await closed;
	}
	console.log(action + ' joined live presence and replay was refused');
}
