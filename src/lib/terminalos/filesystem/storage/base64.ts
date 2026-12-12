// Keep the synchronous API for callers that don't load the optional wasm codec.
export function arrayBufferToBase64(buf: ArrayBuffer): string {
	const bytes = new Uint8Array(buf);
	if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000)
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
	if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64).buffer;
	const binary = atob(b64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes.buffer;
}

// If SIMD, dynamic import or wasm is unavailable, retain the original browser codec.
function loadCodec() {
	return import('./backup-wasm').catch(() => undefined);
}

export async function backupEncoder() {
	if (typeof Uint8Array.prototype.toBase64 === 'function') return arrayBufferToBase64;
	return (await loadCodec())?.encodeBody ?? arrayBufferToBase64;
}

// Check one body at a time before any durable writes. setFromBase64 stops at
// a complete quantum when its destination fills. Passing the entire remaining
// suffix lets the browser reject padding followed by more data.
export async function invalidBodyId(
	bodies: Record<string, string>,
	sizes = new Map<string, number>()
): Promise<string | undefined> {
	const ids = Object.keys(bodies);
	if (!ids.length) return;
	const native = typeof Uint8Array.prototype.setFromBase64 === 'function';
	const codec = native ? undefined : await loadCodec();
	const scratch = native ? new Uint8Array(96 * 1024) : undefined;
	for (const id of ids) {
		if (!id) return id;
		const text = bodies[id];
		if (codec) {
			const size = codec.decodedLength(text);
			if (size === undefined) return id;
			sizes.set(id, size);
			continue;
		}
		try {
			if (!scratch) {
				sizes.set(id, atob(text).length);
				continue;
			}
			let offset = 0,
				size = 0;
			while (offset < text.length) {
				const { read, written } = scratch.setFromBase64(text.slice(offset));
				if (!read) return id;
				offset += read;
				size += written;
			}
			sizes.set(id, size);
		} catch {
			return id;
		}
	}
}
