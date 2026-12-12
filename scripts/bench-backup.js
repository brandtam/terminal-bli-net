// Run after pnpm wasm. Exercise the actual wasm-bindgen web glue in Chromium.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const storage = 'src/lib/terminalos/filesystem/storage/';
const baseline = execFileSync(
	'git',
	['show', '5b4f58536ff1f11740fb7a7e30dec83afa519537:' + storage + 'base64.ts'],
	{ encoding: 'utf8' }
);
const modules = new Map([
	['/before', baseline],
	['/current', readFileSync(storage + 'base64.ts', 'utf8')],
	['/backup-wasm', readFileSync(storage + 'backup-wasm.ts', 'utf8')]
]);
const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.route('https://bench.test/**', (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
		if (modules.has(path))
			return route.fulfill({
				contentType: 'text/javascript',
				body: ts.transpile(modules.get(path), {
					module: ts.ModuleKind.ESNext,
					target: ts.ScriptTarget.ES2022
				})
			});
		if (path === '/generated/backup' || path === '/generated/backup_bg.wasm')
			return route.fulfill({
				path:
					'src' +
					path.replace('/generated/', '/lib/generated/') +
					(path.endsWith('backup') ? '.js' : '')
			});
		return route.abort();
	});
	await page.goto('https://bench.test/');
	console.log(
		browser.version(),
		await page.evaluate(async () => {
			const current = await import('/current');
			await current.invalidBodyId({ body: 'Zg==' });
			await current.backupEncoder();
			if (performance.getEntriesByType('resource').some((entry) => entry.name.endsWith('.wasm')))
				throw Error('Unexpected wasm load on the native path');
			const old = await import('/before');
			const rust = await import('/backup-wasm');
			const { memory } = await (await import('/generated/backup')).default();
			let seed = 42;
			const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8;
			const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
			async function verify(s) {
				let expected;
				try {
					expected = new Uint8Array(old.base64ToArrayBuffer(s));
				} catch {
					/* invalid */
				}
				const n = rust.decodedLength(s);
				if (
					((await current.invalidBodyId({ body: s })) === undefined) !== !!expected ||
					n !== expected?.length ||
					(expected && !equal(expected, new Uint8Array(current.base64ToArrayBuffer(s))))
				)
					throw Error('Mismatch ' + JSON.stringify(s.slice(-50)));
			}
			for (let code = 0; code < 128; code++)
				await verify('A'.repeat(15) + String.fromCharCode(code) + 'A'.repeat(16));
			const chars = 'AZaz09+/= \t\n\r\f\v-_\u00a0\u0000\ud800';
			for (let i = 0; i < 10000; i++)
				await verify(
					Array.from({ length: random() % 20 }, () => chars[random() % chars.length]).join('')
				);
			const runs = [];
			for (const size of [98303, 98304, 98305, 512 * 1024, 4 * 1024 * 1024 + 1]) {
				const bytes = Uint8Array.from({ length: size }, random);
				const text = old.arrayBufferToBase64(bytes.buffer);
				if (
					rust.encodeBody(bytes.buffer) !== text ||
					current.arrayBufferToBase64(bytes.buffer) !== text
				)
					throw Error('Encode mismatch');
				await verify(text);
				await verify(' \t' + text.replaceAll('+', '+\n'));
				await verify(text + '=');
				await verify(text + 'AAAA');
				if (size < 500000) continue;
				const tests = {
					nativeCheck: () => current.invalidBodyId({ body: text }),
					oldEncode: () => old.arrayBufferToBase64(bytes.buffer),
					rustEncode: () => rust.encodeBody(bytes.buffer),
					nativeEncode: () => current.arrayBufferToBase64(bytes.buffer),
					oldDecode: () => old.base64ToArrayBuffer(text),
					nativeDecode: () => current.base64ToArrayBuffer(text),
					atobCheck: () => atob(text).length,
					rustCheck: () => rust.decodedLength(text)
				};
				const result = { size };
				for (const [name, fn] of Object.entries(tests)) {
					const times = [];
					for (let i = 0; i < 11; i++) {
						const t = performance.now();
						await fn();
						if (i >= 2) times.push(performance.now() - t);
					}
					result[name] = times.sort((a, b) => a - b)[4].toFixed(2);
				}
				runs.push({ ...result, wasmBytes: memory.buffer.byteLength });
			}
			return runs;
		})
	);
} finally {
	await browser.close();
}
