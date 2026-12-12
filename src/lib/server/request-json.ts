// Allow 20 × 2,000 escaped chat characters plus metadata, or a base64 Dialer upload.
// Count stream bytes because chunked requests can omit Content-Length.
export async function readRequestJson(request: Request, limit = 256 * 1024): Promise<unknown> {
	const reader = request.body?.getReader();
	if (!reader) throw new Error('Invalid JSON body');
	const decoder = new TextDecoder();
	let text = '';
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			limit -= value.byteLength;
			if (limit < 0) {
				void reader.cancel().catch(() => {});
				throw new Error('Request body too large');
			}
			text += decoder.decode(value, { stream: true });
		}
		return JSON.parse(text + decoder.decode());
	} finally {
		reader.releaseLock();
	}
}
