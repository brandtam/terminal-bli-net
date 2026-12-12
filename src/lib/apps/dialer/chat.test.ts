import { afterEach, expect, it, vi } from 'vitest';
import { authenticateCall, connectNode } from './chat';

const session = { handle: 'TEST', token: 'private-session', expiresAt: 1900000000 };
afterEach(() => vi.unstubAllGlobals());

it.each(['login', 'register'] as const)(
	'joins immediately after %s and ignores a late answer',
	async (kind) => {
		const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(session));
		vi.stubGlobal('fetch', fetch);
		const remember = vi.fn();
		const join = vi.fn();
		let current = true;
		const credentials = { kind, handle: 'TEST', password: 'secret', questionnaire: {} };
		const run = () => authenticateCall(credentials, undefined, () => current, remember, join);
		await run();
		expect(fetch.mock.calls[0]?.[0]).toBe('/api/dialer/auth/' + kind);
		expect(remember).toHaveBeenCalledWith(session);
		expect(join).toHaveBeenCalledWith(session);
		const pending = run();
		current = false;
		await pending;
		expect(remember).toHaveBeenCalledTimes(1);
		expect(join).toHaveBeenCalledTimes(1);
	}
);

it('trades a bearer for a socket ticket and cancels pending joins on hangup', async () => {
	const fetch = vi.fn(async () => Response.json({ ticket: 'single-use' }));
	vi.stubGlobal('fetch', fetch);
	vi.stubGlobal('window', { location: { protocol: 'https:', host: 'localhost' } });
	const urls: string[] = [];
	vi.stubGlobal(
		'WebSocket',
		class extends globalThis.EventTarget {
			constructor(url: string) {
				super();
				urls.push(url);
			}
		}
	);
	const open = () => connectNode('foundry', session.token, vi.fn(), vi.fn());
	open().close();
	open();
	await vi.waitFor(() =>
		expect(urls).toEqual(['wss://localhost/api/dialer/boards/foundry/socket?ticket=single-use'])
	);
	expect(fetch).toHaveBeenCalledWith(
		'/api/dialer/boards/foundry/socket',
		expect.objectContaining({
			method: 'POST',
			headers: { Authorization: 'Bearer ' + session.token }
		})
	);
});
