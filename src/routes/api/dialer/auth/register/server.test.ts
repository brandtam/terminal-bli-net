import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './+server';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it.each([undefined, ' ', 'fixture'])(
	'blocks registration before D1 on missing verification (%s)',
	async (secret) => {
		vi.stubEnv('DEV', false);
		const fetchMock = vi.fn(async () => new Response(null, { status: 503 }));
		vi.stubGlobal('fetch', fetchMock);
		const prepare = vi.fn();
		const request = new Request('https://terminal/api/dialer/auth/register', {
			method: 'POST',
			body: JSON.stringify({ handle: 'TEST', password: 'password', turnstileToken: 'token' })
		});
		await expect(
			POST({
				request,
				platform: { env: { DIALER_DB: { prepare }, TURNSTILE_SECRET: secret } },
				getClientAddress: () => '192.0.2.1'
			} as unknown as Parameters<typeof POST>[0])
		).rejects.toMatchObject({ status: 503 });
		expect(prepare).not.toHaveBeenCalled();
		expect(fetchMock).toHaveBeenCalledTimes(secret?.trim() ? 2 : 0);
	}
);

it('rejects non-string passwords before hashing or writing credentials', async () => {
	vi.stubEnv('DEV', true);
	const prepare = vi.fn();
	const request = new Request('https://terminal/api/dialer/auth/register', {
		method: 'POST',
		body: JSON.stringify({ handle: 'TEST', password: 12345 })
	});
	await expect(
		POST({ request, platform: { env: { DIALER_DB: { prepare } } } } as unknown as Parameters<
			typeof POST
		>[0])
	).rejects.toMatchObject({ status: 400 });
	expect(prepare).not.toHaveBeenCalled();
});
