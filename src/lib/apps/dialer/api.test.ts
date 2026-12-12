import { afterEach, describe, expect, it, vi } from 'vitest';
import { REQUEST_TIMEOUT_MS, downloadFile, fetchTopics } from './api';

/** A fetch that never answers but honors its abort signal, like a hung
 * connection under a real browser fetch. */
function stallingFetch() {
	return vi.fn(
		(_url: string, init?: RequestInit) =>
			new Promise<Response>((_, reject) => {
				init?.signal?.addEventListener('abort', () =>
					reject(new DOMException('aborted', 'AbortError'))
				);
			})
	);
}

describe('the request deadline', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('a stalled line settles LOCAL instead of hanging the caller', async () => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', stallingFetch());
		const pending = fetchTopics('rusty-diskette', 'tok');
		await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
		expect(await pending).toEqual({ ok: false, error: { kind: 'local' } });
	});

	it('a normal answer passes through and clears the deadline timer', async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ topics: [] }), { status: 200 }))
		);
		expect(await fetchTopics('rusty-diskette', 'tok')).toEqual({ ok: true, value: [] });
		expect(vi.getTimerCount()).toBe(0);
	});

	it.each([
		[401, { kind: 'no-carrier' }],
		[403, { kind: 'refused', message: 'NO CREDIT' }],
		[503, { kind: 'local' }]
	] as const)('maps a %i download failure', async (status, error) => {
		vi.stubGlobal('fetch', async () => Response.json({ message: 'NO CREDIT' }, { status }));
		expect(await downloadFile('file', 'tok')).toEqual({ ok: false, error });
	});

	it('reads PNG metadata and bytes in one authenticated request', async () => {
		const file = { id: 'file', kind: 'png' };
		const fetch = vi.fn(
			async () =>
				new Response('png', {
					headers: { 'Content-Type': 'image/png', 'X-Dialer-File': JSON.stringify(file) }
				})
		);
		vi.stubGlobal('fetch', fetch);
		const result = await downloadFile('file', 'tok');
		expect(fetch).toHaveBeenCalledExactlyOnceWith(
			'/api/dialer/files/file',
			expect.objectContaining({
				headers: { Authorization: 'Bearer tok' }
			})
		);
		expect(result).toMatchObject({ ok: true, value: { file, body: null } });
		if (result.ok) expect(await result.value.imageBlob?.text()).toBe('png');
	});

	it('keeps the deadline active while reading a download body', async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'fetch',
			async (_url: string, init: RequestInit) =>
				new Response(
					new ReadableStream({
						start(controller) {
							init.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
						}
					})
				)
		);
		const pending = downloadFile('file', 'tok');
		await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
		expect(await pending).toEqual({ ok: false, error: { kind: 'local' } });
	});
});
