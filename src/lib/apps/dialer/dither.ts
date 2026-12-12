// Loaded only after the user selects an upload. Canvas and bitmap lifetime
// stay in the browser. All quantization and PNG bytes come from the Rust core.
import init, { palette, nearest, dither, encode } from '$lib/generated/cga';

await init();

const colors = palette();
export const CGA_RGB: [number, number, number][] = Array.from({ length: 16 }, (_, i) => [
	colors[3 * i],
	colors[3 * i + 1],
	colors[3 * i + 2]
]);
export const MAX_WIDTH = 640;
export const MAX_HEIGHT = 400;
export const nearestCga = nearest;

function validateLength(length: number, width: number, height: number) {
	if (
		!Number.isSafeInteger(width) ||
		!Number.isSafeInteger(height) ||
		width < 1 ||
		height < 1 ||
		length !== width * height
	)
		throw new RangeError('Invalid pixel dimensions');
}

export function ditherToIndices(
	rgba: Uint8ClampedArray,
	width: number,
	height: number
): Uint8Array {
	validateLength(rgba.length / 4, width, height);
	return dither(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength), width);
}

export function encodeIndexedPng(indices: Uint8Array, width: number, height: number): Uint8Array {
	validateLength(indices.length, width, height);
	return encode(indices, width);
}

/** Fit dimensions inside the CGA bounds, preserving aspect. */
export function fitDimensions(width: number, height: number): { width: number; height: number } {
	const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
	return {
		width: Math.max(1, Math.floor(width * scale)),
		height: Math.max(1, Math.floor(height * scale))
	};
}

/**
 * Decode an image file, dither it to CGA, and return an indexed PNG as base64
 * — ready for the upload route, which verifies rather than re-dithers. Runs in
 * the browser (needs createImageBitmap + a canvas); rejects if the result
 * can't be brought under 64 KB even after a downscale retry.
 */
export async function ditherImageToPng(file: Blob): Promise<string> {
	const bitmap = await createImageBitmap(file);
	try {
		let { width, height } = fitDimensions(bitmap.width, bitmap.height);

		// Two attempts: full fit, then half-size if the first is over budget.
		for (let attempt = 0; attempt < 2; attempt++) {
			const rgba = drawToRgba(bitmap, width, height);
			const indices = ditherToIndices(rgba, width, height);
			const png = encodeIndexedPng(indices, width, height);
			if (png.length <= 65_536) {
				return bytesToBase64(png);
			}
			width = Math.max(1, Math.floor(width / 2));
			height = Math.max(1, Math.floor(height / 2));
		}

		throw new Error('image too complex to fit in 64 KB even downscaled');
	} finally {
		bitmap.close();
	}
}

function drawToRgba(bitmap: ImageBitmap, width: number, height: number): Uint8ClampedArray {
	const canvas =
		typeof OffscreenCanvas !== 'undefined'
			? new OffscreenCanvas(width, height)
			: Object.assign(document.createElement('canvas'), { width, height });
	const ctx = canvas.getContext('2d') as
		| OffscreenCanvasRenderingContext2D
		| CanvasRenderingContext2D
		| null;
	if (!ctx) throw new Error('no 2d canvas context');
	ctx.drawImage(bitmap, 0, 0, width, height);
	return ctx.getImageData(0, 0, width, height).data;
}

export function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}
