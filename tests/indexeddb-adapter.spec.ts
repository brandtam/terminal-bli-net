import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import type { IndexedDBBodyStore } from '../src/lib/terminalos/filesystem/storage/indexeddb-adapter';

declare global {
	interface Window {
		adapter: { IndexedDBBodyStore: typeof IndexedDBBodyStore };
		disk: IndexedDBBodyStore;
		scans: number;
	}
}

let script: string;
test.beforeAll(async () => {
	const output = await build({
		configFile: false,
		logLevel: 'error',
		build: {
			write: false,
			lib: {
				entry: 'src/lib/terminalos/filesystem/storage/indexeddb-adapter.ts',
				name: 'adapter',
				formats: ['iife']
			}
		}
	});
	if (!Array.isArray(output)) throw new Error('Expected a library bundle');
	script = output[0].output[0].code;
});

async function setup(page: Page) {
	await page.route('https://disk.test/', (route) =>
		route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
	);
	await page.goto('https://disk.test/');
	await page.addScriptTag({ content: script });
	await page.evaluate(() => {
		window.disk = new window.adapter.IndexedDBBodyStore();
		window.scans = 0;
		const cursor = window.IDBObjectStore.prototype.openCursor;
		window.IDBObjectStore.prototype.openCursor = function (...args) {
			if (this.name === 'bodies') window.scans++;
			return cursor.apply(this, args);
		};
		window.IDBObjectStore.prototype.getAll = () => {
			throw new Error('Unexpected bulk read');
		};
	});
}
test.beforeEach(async ({ page }) => setup(page));

for (const version of [1, 2]) {
	test('preserves v' + version + ' bodies and repairs once', async ({ page }) => {
		await page.evaluate(
			(version) =>
				new Promise<void>((resolve, reject) => {
					const open = indexedDB.open('terminalos', version);
					open.onupgradeneeded = () => {
						const bodies = open.result.createObjectStore('bodies');
						bodies.put(new Uint8Array([5, 6, 7]).buffer, 'a');
						bodies.put(new ArrayBuffer(8), 'b');
						if (version === 2)
							open.result.createObjectStore('bodies_staging').put(new ArrayBuffer(100), 'unused');
					};
					open.onsuccess = () => {
						open.result.close();
						resolve();
					};
					open.onerror = () => reject(open.error);
				}),
			version
		);
		expect(
			await page.evaluate(async (version) => {
				const disk = window.disk;
				if (version === 1) await disk.write('b', new ArrayBuffer(2));
				const fresh = new window.adapter.IndexedDBBodyStore();
				return {
					totals: await Promise.all([disk.getUsedBytes(), fresh.getUsedBytes()]),
					scans: window.scans,
					data: Array.from(new Uint8Array((await disk.read('a'))!))
				};
			}, version)
		).toEqual({ totals: version === 1 ? [5, 5] : [11, 11], scans: 1, data: [5, 6, 7] });
	});
}

test('serializes concurrent tabs and sees changes on open connections', async ({
	page,
	context
}) => {
	const other = await context.newPage();
	await setup(other);
	const total = (p: Page) => p.evaluate(() => window.disk.getUsedBytes());
	expect(await total(page)).toBe(0);
	await Promise.all(
		[page, other].map((p, i) =>
			p.evaluate((i) => window.disk.write(String(i), new ArrayBuffer(i + 4)), i)
		)
	);
	expect(await total(page)).toBe(9);
	await page.evaluate(async () => {
		await window.disk.write('0', new ArrayBuffer(1));
		await window.disk.delete('missing');
	});
	expect(await total(other)).toBe(6);
	await other.evaluate(() => window.disk.delete('1'));
	expect(await total(page)).toBe(1);
	await page.evaluate(() => window.disk.clear());
	expect(await total(other)).toBe(0);
	expect(await page.evaluate(() => window.scans)).toBe(0);
});

test('swap counts only final staged values and keeps old data on failures', async ({ page }) => {
	await page.evaluate(() => window.disk.write('old', new ArrayBuffer(42)));
	const result = await page.evaluate(async () => {
		const disk = window.disk;
		const observed: number[] = [];
		async function* entries() {
			yield { bodyId: 'a', data: new ArrayBuffer(100) };
			observed.push(await disk.getUsedBytes());
			yield { bodyId: 'a', data: new ArrayBuffer(7) };
			yield { bodyId: 'b', data: new ArrayBuffer(3) };
		}
		const put = window.IDBObjectStore.prototype.put;
		window.IDBObjectStore.prototype.put = function (...args) {
			if (this.name === 'body_metadata') throw new DOMException('full', 'QuotaExceededError');
			return put.apply(this, args);
		};
		const failed = await disk.replaceAll(entries());
		const write = await disk.write('old', new ArrayBuffer(2));
		window.IDBObjectStore.prototype.put = put;
		const old = (await disk.read('old'))?.byteLength;
		const swapped = await disk.replaceAll(entries());
		const bytes = await disk.getUsedBytes();
		await disk.replaceAll((async function* () {})());
		return {
			observed,
			old,
			failed: !failed.ok && failed.error.code,
			write: !write.ok && write.error.code,
			swapped: swapped.ok,
			bytes,
			empty: await disk.getUsedBytes(),
			scans: window.scans
		};
	});
	expect(result).toEqual({
		observed: [42, 42],
		old: 42,
		failed: 'quota_exceeded',
		write: 'quota_exceeded',
		swapped: true,
		bytes: 10,
		empty: 0,
		scans: 0
	});
});

test('repairs invalid metadata and rolls back aborted transactions', async ({ page }) => {
	expect(
		await page.evaluate(async () => {
			const disk = window.disk;
			await disk.write('a', new ArrayBuffer(16));
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const open = indexedDB.open('terminalos');
				open.onsuccess = () => resolve(open.result);
				open.onerror = () => reject(open.error);
			});
			db.transaction('body_metadata', 'readwrite')
				.objectStore('body_metadata')
				.put(-1, 'usedBytes');
			db.close();
			const repaired = await disk.getUsedBytes();
			const put = window.IDBObjectStore.prototype.put;
			window.IDBObjectStore.prototype.put = function (...args) {
				const req = put.apply(this, args);
				if (this.name === 'body_metadata') this.transaction.abort();
				return req;
			};
			const failures = await Promise.allSettled([disk.delete('a'), disk.clear()]);
			window.IDBObjectStore.prototype.put = put;
			return [
				repaired,
				...failures.map((f) => f.status),
				await disk.getUsedBytes(),
				(await disk.read('a'))?.byteLength,
				window.scans
			];
		})
	).toEqual([16, 'rejected', 'rejected', 16, 16, 1]);
});

test('a blocked upgrade can be retried after the old connection closes', async ({ page }) => {
	expect(
		await page.evaluate(async () => {
			const old = await new Promise<IDBDatabase>((resolve, reject) => {
				const open = indexedDB.open('terminalos', 2);
				open.onupgradeneeded = () =>
					open.result.createObjectStore('bodies').put(new ArrayBuffer(9), 'old');
				open.onsuccess = () => resolve(open.result);
				open.onerror = () => reject(open.error);
			});
			const blocked = await window.disk.write('new', new ArrayBuffer(8));
			old.close();
			return [blocked.ok, await window.disk.getUsedBytes(), await window.disk.listBodyIds()];
		})
	).toEqual([false, 9, ['old']]);
});

test('failed cursor repair can retry and interrupted staging preserves active data', async ({
	page
}) => {
	await page.evaluate(async () => {
		await window.disk.write('old', new ArrayBuffer(9));
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const open = indexedDB.open('terminalos');
			open.onsuccess = () => resolve(open.result);
			open.onerror = () => reject(open.error);
		});
		db.transaction('body_metadata', 'readwrite').objectStore('body_metadata').delete('usedBytes');
		db.close();
		const cursor = window.IDBObjectStore.prototype.openCursor;
		window.IDBObjectStore.prototype.openCursor = function (...args) {
			const req = cursor.apply(this, args);
			this.transaction.abort();
			return req;
		};
		const failed = await Promise.allSettled([window.disk.getUsedBytes()]);
		window.IDBObjectStore.prototype.openCursor = cursor;
		if (failed[0].status !== 'rejected') throw Error('Expected repair to abort');
	});
	await expect(
		page.evaluate(() =>
			window.disk.replaceAll(
				(async function* () {
					yield { bodyId: 'new', data: new ArrayBuffer(7) };
					throw new Error('interrupted');
				})()
			)
		)
	).rejects.toThrow('interrupted');
	expect(
		await page.evaluate(async () => [
			await window.disk.getUsedBytes(),
			await window.disk.listBodyIds(),
			window.scans
		])
	).toEqual([9, ['old'], 2]);
});
