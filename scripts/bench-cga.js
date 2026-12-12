// Run after pnpm build. Use the immutable pre-port source as an oracle so
// we never ship or maintain a second implementation.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const baseline = execFileSync(
	'git',
	['show', '5b4f58536ff1f11740fb7a7e30dec83afa519537:src/lib/apps/dialer/dither.ts'],
	{ encoding: 'utf8' }
);
const oracle = ts.transpile(baseline, {
	module: ts.ModuleKind.ESNext,
	target: ts.ScriptTarget.ES2022
});
const root = '.svelte-kit/output/client/';
const manifest = JSON.parse(readFileSync(root + '.vite/manifest.json', 'utf8'));
const entry = manifest['src/lib/apps/dialer/dither.ts'];
const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.route('https://bench.test/**', (route) => {
		const path = new URL(route.request().url()).pathname.slice(1);
		if (!path) return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
		if (path === 'before.js')
			return route.fulfill({ contentType: 'text/javascript', body: oracle });
		if (path === 'core.js' || path === 'cga_bg.wasm')
			return route.fulfill({ path: 'src/lib/generated/' + (path === 'core.js' ? 'cga.js' : path) });
		if (path.startsWith('_app/immutable/')) return route.fulfill({ path: root + path });
		return route.abort();
	});
	await page.goto('https://bench.test/');
	console.log(
		browser.version(),
		await page.evaluate(async (file) => {
			const before = await import('/before.js');
			const core = await import('/core.js');
			await core.default();
			let seed = 42;
			const pixels = (w, h) =>
				Uint8ClampedArray.from(
					{ length: w * h * 4 },
					() => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 24
				);
			const old = (rgba, w, h) => before.encodeIndexedPng(before.ditherToIndices(rgba, w, h), w, h);
			const rust = (rgba, w) => core.encode(core.dither(new Uint8Array(rgba.buffer), w), w);
			const cases = [
				[1, 1],
				[17, 19],
				[320, 200],
				[640, 400],
				[508, 257],
				...Array.from({ length: 60 }, (_, i) => [1 + i * 5, 1 + i])
			];
			for (const [w, h] of cases) {
				const rgba = pixels(w, h);
				const a = old(rgba, w, h),
					b = rust(rgba, w, h);
				if (a.length !== b.length || a.some((byte, i) => byte !== b[i]))
					throw Error('PNG mismatch ' + w + 'x' + h);
			}
			const shipped = await import('/' + file);
			for (const [w, h] of [
				[17, 19],
				[640, 400],
				[1000, 500]
			]) {
				const canvas = new OffscreenCanvas(w, h);
				canvas.getContext('2d').putImageData(new ImageData(pixels(w, h), w, h), 0, 0);
				const blob = await canvas.convertToBlob();
				if ((await shipped.ditherImageToPng(blob)) !== (await before.ditherImageToPng(blob)))
					throw Error('Browser upload mismatch');
			}
			const timings = [];
			for (const [w, h] of [
				[320, 200],
				[640, 400]
			]) {
				const rgba = pixels(w, h);
				const sample = (fn) => {
					const start = performance.now();
					for (let i = 0; i < 5; i++) fn(rgba, w, h);
					return (performance.now() - start) / 5;
				};
				const runs = [[], []];
				for (let i = 0; i < 18; i++)
					for (const j of [i % 2, 1 - (i % 2)]) {
						const ms = sample([old, rust][j]);
						if (i >= 3) runs[j].push(ms);
					}
				const [ts, wasm] = runs.map((a) => a.sort((a, b) => a - b)[7]);
				timings.push({ w, h, ts, wasm, speedup: ts / wasm });
			}
			return { pixelCases: cases.length, uploads: 3, medianMs: timings };
		}, entry.file)
	);
} finally {
	await browser.close();
}
