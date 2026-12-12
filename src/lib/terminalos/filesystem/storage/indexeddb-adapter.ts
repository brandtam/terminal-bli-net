/* global IDBRequest, IDBTransaction, IDBObjectStore */
import type { BodyEntry, BodyStore } from './storage-types';
import type { BodyId, FsResult } from '../types';
import { ok, fail } from '../errors';

const DB_NAME = 'terminalos';
const DB_VERSION = 3;
const STORE_NAME = 'bodies';
const STAGING_STORE_NAME = 'bodies_staging';
const META = 'body_metadata';
const TOTAL = 'usedBytes';

function openDB(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		let blocked = false;
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			if (blocked) {
				request.transaction?.abort();
				return;
			}
			const db = request.result;
			const metadata = db.createObjectStore(META);
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				metadata.put(0, TOTAL);
				db.createObjectStore(STORE_NAME);
			}
			if (!db.objectStoreNames.contains(STAGING_STORE_NAME)) {
				db.createObjectStore(STAGING_STORE_NAME);
			}
		};
		request.onblocked = () => {
			blocked = true;
			reject(new Error('Close older TerminalOS tabs to upgrade IndexedDB'));
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function isQuotaError(error: unknown): boolean {
	return (
		error !== null &&
		typeof error === 'object' &&
		'name' in error &&
		error.name === 'QuotaExceededError'
	);
}

function storageFailure(
	error: unknown,
	quotaMessage: string,
	fallbackMessage: string
): FsResult<void> {
	if (isQuotaError(error)) return fail('quota_exceeded', quotaMessage, error);
	return fail('corrupt_disk', fallbackMessage, error);
}

function result<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

// Only await IndexedDB requests inside work so the transaction stays active.
async function mutate<T>(
	db: IDBDatabase,
	stores: string[],
	work: (tx: IDBTransaction) => T | Promise<T>
): Promise<T> {
	const tx = db.transaction(stores, 'readwrite');
	const completed = new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
	});
	let value: T;
	try {
		value = await work(tx);
	} catch (error) {
		// A synchronous put/clone failure must also roll back earlier requests.
		try {
			tx.abort();
		} catch {
			/* Already aborted by IndexedDB. */
		}
		await completed.catch(() => {});
		throw error;
	}
	await completed;
	return value;
}

function size(value: unknown): number {
	return value instanceof ArrayBuffer ? value.byteLength : 0;
}

function scanBytes(store: IDBObjectStore, copyTo?: IDBObjectStore): Promise<number> {
	return new Promise((resolve, reject) => {
		let total = 0;
		const request = store.openCursor();
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) return resolve(total);
			try {
				const value = cursor.value;
				total += size(value);
				copyTo?.put(value, cursor.key);
				cursor.continue();
			} catch (error) {
				reject(error);
			}
		};
	});
}

async function readTotal(tx: IDBTransaction): Promise<number | null> {
	const total = await result(tx.objectStore(META).get(TOTAL));
	return Number.isSafeInteger(total) && total >= 0 ? total : null;
}

// Recheck under the write lock in case another tab already repaired the disk.
async function currentBytes(tx: IDBTransaction): Promise<number> {
	return (await readTotal(tx)) ?? scanBytes(tx.objectStore(STORE_NAME));
}

export class IndexedDBBodyStore implements BodyStore {
	private dbPromise: Promise<IDBDatabase> | null = null;

	private getDB(): Promise<IDBDatabase> {
		if (!this.dbPromise) {
			this.dbPromise = openDB().then(
				(db) => {
					db.onclose = db.onversionchange = () => {
						db.close();
						this.dbPromise = null;
					};
					return db;
				},
				(error) => {
					this.dbPromise = null;
					throw error;
				}
			);
		}
		return this.dbPromise;
	}

	async read(bodyId: BodyId): Promise<ArrayBuffer | null> {
		const db = await this.getDB();
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const store = tx.objectStore(STORE_NAME);
			const request = store.get(bodyId);
			request.onsuccess = () => resolve(request.result ?? null);
			request.onerror = () => reject(request.error);
		});
	}

	private async changeBody(bodyId: BodyId, data: ArrayBuffer | null): Promise<void> {
		const db = await this.getDB();
		await mutate(db, [STORE_NAME, META], async (tx) => {
			const store = tx.objectStore(STORE_NAME);
			const total = await currentBytes(tx);
			const oldSize = size(await result(store.get(bodyId)));
			const remaining = total < oldSize ? (await scanBytes(store)) - oldSize : total - oldSize;
			if (data === null) store.delete(bodyId);
			else store.put(data, bodyId);
			tx.objectStore(META).put(remaining + size(data), TOTAL);
		});
	}

	async write(bodyId: BodyId, data: ArrayBuffer): Promise<FsResult<void>> {
		try {
			await this.changeBody(bodyId, data);
			return ok(undefined);
		} catch (e) {
			return storageFailure(e, 'IndexedDB storage quota exceeded', 'Failed to write to IndexedDB');
		}
	}

	delete(bodyId: BodyId): Promise<void> {
		return this.changeBody(bodyId, null);
	}

	async listBodyIds(): Promise<BodyId[]> {
		const db = await this.getDB();
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const store = tx.objectStore(STORE_NAME);
			const request = store.getAllKeys();
			request.onsuccess = () => {
				resolve(request.result.filter((key): key is BodyId => typeof key === 'string'));
			};
			request.onerror = () => reject(request.error);
		});
	}

	async clear(): Promise<void> {
		const db = await this.getDB();
		await mutate(db, [STORE_NAME, STAGING_STORE_NAME, META], (tx) => {
			tx.objectStore(STORE_NAME).clear();
			tx.objectStore(STAGING_STORE_NAME).clear();
			tx.objectStore(META).put(0, TOTAL);
		});
	}

	async replaceAll(entries: AsyncIterable<BodyEntry>): Promise<FsResult<void>> {
		let db: IDBDatabase;
		try {
			db = await this.getDB();
		} catch (e) {
			return storageFailure(e, 'IndexedDB storage quota exceeded', 'Failed to open IndexedDB');
		}

		const cleared = await this.clearStaging(db);
		if (!cleared.ok) return cleared;

		try {
			for await (const { bodyId, data } of entries) {
				const written = await this.writeStaging(db, bodyId, data);
				if (!written.ok) {
					await this.clearStaging(db);
					return written;
				}
			}
		} catch (e) {
			await this.clearStaging(db);
			throw e;
		}

		const swapped = await this.swapStagingIntoActive(db);
		if (!swapped.ok) await this.clearStaging(db);
		return swapped;
	}

	private async clearStaging(db: IDBDatabase): Promise<FsResult<void>> {
		try {
			await mutate(db, [STAGING_STORE_NAME], (tx) => {
				tx.objectStore(STAGING_STORE_NAME).clear();
			});
			return ok(undefined);
		} catch (error) {
			return storageFailure(
				error,
				'IndexedDB storage quota exceeded',
				'Failed to clear IndexedDB body staging store'
			);
		}
	}

	private async writeStaging(
		db: IDBDatabase,
		bodyId: BodyId,
		data: ArrayBuffer
	): Promise<FsResult<void>> {
		try {
			await mutate(db, [STAGING_STORE_NAME], (tx) => {
				tx.objectStore(STAGING_STORE_NAME).put(data, bodyId);
			});
			return ok(undefined);
		} catch (error) {
			return storageFailure(
				error,
				'IndexedDB storage quota exceeded while staging backup bodies',
				'Failed to stage backup body in IndexedDB'
			);
		}
	}

	private async swapStagingIntoActive(db: IDBDatabase): Promise<FsResult<void>> {
		try {
			await mutate(db, [STORE_NAME, STAGING_STORE_NAME, META], async (tx) => {
				const active = tx.objectStore(STORE_NAME);
				const staging = tx.objectStore(STAGING_STORE_NAME);
				active.clear();
				const total = await scanBytes(staging, active);
				tx.objectStore(META).put(total, TOTAL);
				staging.clear();
			});
			return ok(undefined);
		} catch (error) {
			return storageFailure(
				error,
				'IndexedDB storage quota exceeded while replacing backup bodies',
				'Failed to replace IndexedDB bodies'
			);
		}
	}

	async getUsedBytes(): Promise<number> {
		const db = await this.getDB();
		const total = await readTotal(db.transaction(META));
		if (total !== null) return total;

		return mutate(db, [STORE_NAME, META], async (tx) => {
			const bytes = await currentBytes(tx);
			tx.objectStore(META).put(bytes, TOTAL);
			return bytes;
		});
	}
}
