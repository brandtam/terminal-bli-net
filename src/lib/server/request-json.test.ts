import { expect, it, vi } from 'vitest';
import { readRequestJson } from './request-json';

function request(chunks: Uint8Array[], cancel?: () => void) {
	const body = new ReadableStream({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk);
			controller.close();
		},
		cancel
	});
	return new Request('https://terminal.test', {
		method: 'POST',
		body,
		duplex: 'half'
	} as RequestInit);
}

it('decodes a split UTF-8 character at the byte limit', async () => {
	const bytes = new TextEncoder().encode('"é"');
	expect(await readRequestJson(request([bytes.slice(0, 2), bytes.slice(2)]), 4)).toBe('é');
});

it('stops reading as soon as streamed bytes exceed the limit without Content-Length', async () => {
	const cancel = vi.fn();
	const chunk = new Uint8Array(5);
	await expect(readRequestJson(request([chunk, chunk, chunk], cancel), 9)).rejects.toThrow(
		'too large'
	);
	expect(cancel).toHaveBeenCalledOnce();
});
