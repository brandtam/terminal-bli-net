import init, { Validator, encode } from '../../../generated/backup';

const { memory } = await init();
// Encode whole triples so padding occurs only at the end of the body.
const RAW = 96 * 1024;
const TEXT = (RAW / 3) * 4;

export function encodeBody(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	const result: string[] = [];
	for (let i = 0; i < bytes.length; i += RAW) result.push(encode(bytes.subarray(i, i + RAW)));
	return result.join('');
}

const encoder = new TextEncoder();
export function decodedLength(text: string): number | undefined {
	const capacity = Math.min(TEXT, text.length);
	const validator = new Validator(capacity);
	try {
		const input = new Uint8Array(memory.buffer, validator.ptr(), capacity);
		for (let i = 0; i < text.length; i += TEXT) {
			const chunk = text.slice(i, i + TEXT);
			const { written, read } = encoder.encodeInto(chunk, input);
			if (read !== chunk.length || written !== read || !validator.validate(written))
				return undefined;
		}
		return validator.finish();
	} finally {
		validator.free();
	}
}
