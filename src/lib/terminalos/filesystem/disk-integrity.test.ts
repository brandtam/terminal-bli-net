import { afterEach, expect, it, vi } from 'vitest';
import { TerminalFS, DOCUMENTS_ID, ROOT_ID, APPDATA_ID } from './terminal-fs';
import { LocalStorageManifestStore } from './storage/local-storage-adapter';
import { InMemoryBodyStore, InMemoryManifestStore } from './storage/storage-types';
import { fail } from './errors';

afterEach(() => vi.unstubAllGlobals());

it.each(['', '{', '{}', '{"volume":{},"nodes":[]}', null])(
	'does not initialize unreadable storage (%s)',
	async (raw) => {
		const setItem = vi.fn();
		vi.stubGlobal('localStorage', {
			getItem: () => {
				if (raw === null) throw new Error('denied');
				return raw;
			},
			setItem
		});
		await expect(TerminalFS.open(new LocalStorageManifestStore())).rejects.toThrow();
		expect(setItem).not.toHaveBeenCalled();
	}
);

it('rejects broken graphs and bodies before preview or either store changes', async () => {
	const manifest = new InMemoryManifestStore(),
		bodies = new InMemoryBodyStore();
	const fs = await TerminalFS.open(manifest, bodies);
	await fs.createBlobFile(DOCUMENTS_ID, 'keep', new ArrayBuffer(2), {});
	const exported = await fs.exportBackup();
	if (!exported.ok) throw Error();
	const backup = exported.value;
	const { nodes } = backup;
	const folder = { ...nodes.find((n) => n.id === DOCUMENTS_ID)!, id: 'extra' };
	const file = nodes.find((n) => n.kind === 'file')!;
	const save = vi.spyOn(manifest, 'save'),
		replace = vi.spyOn(bodies, 'replaceAll');
	const before = await manifest.load();
	for (const invalid of [
		{ nodes: [] },
		{ nodes: nodes.filter((n) => n.id !== ROOT_ID) },
		{ nodes: nodes.filter((n) => n.id !== DOCUMENTS_ID) },
		{ nodes: [...nodes, nodes[0]] },
		{ nodes: [...nodes, { ...folder, parentId: 'absent' }] },
		{ nodes: [...nodes, { ...folder, parentId: file.id }] },
		{
			nodes: [
				...nodes,
				{ ...folder, parentId: 'other' },
				{ ...folder, id: 'other', parentId: 'extra' }
			]
		},
		{ bodies: {} },
		{ version: 2 },
		{ bodies: { ...backup.bodies, bad: '!' } },
		{ bodies: { [Object.keys(backup.bodies)[0]]: 'AA==' } }
	]) {
		const data = { ...backup, ...invalid };
		expect((await fs.validateBackup(data)).ok).toBe(false);
		expect((await fs.restoreBackup(data)).ok).toBe(false);
	}
	expect(save).not.toHaveBeenCalled();
	expect(replace).not.toHaveBeenCalled();
	expect(await manifest.load()).toEqual(before);
	expect(await bodies.getUsedBytes()).toBe(2);
	expect(fs.exists(DOCUMENTS_ID, 'keep')).toBe(true);
	fs.destroy();
});

it.each([1, 2, 3])('round trips a v%i disk', async (version) => {
	const source = TerminalFS.createCleanDisk();
	const result = await source.exportBackup();
	if (!result.ok) throw Error();
	const nodes = result.value.nodes.filter((n) => version === 3 || n.id !== APPDATA_ID);
	const fixture = { ...result.value, version, nodes };
	const target = TerminalFS.createCleanDisk();
	expect((await target.validateBackup(fixture)).ok).toBe(true);
	expect((await target.restoreBackup(fixture)).ok).toBe(true);
	expect(await target.exportBackup()).toMatchObject({ ok: true, value: { nodes } });
});

it('rolls back the whole batch including undo and media before a later save', async () => {
	const manifest = new InMemoryManifestStore(),
		bodies = new InMemoryBodyStore();
	const fs = await TerminalFS.open(manifest, bodies);
	await fs.createFolder(DOCUMENTS_ID, 'anchor');
	const undo = await fs.getUndoLabel();
	const watch = vi.fn();
	fs.watch(watch);
	const save = vi.spyOn(manifest, 'save').mockResolvedValueOnce(fail('quota_exceeded', 'full'));
	const results = await Promise.all([
		fs.createFolder(DOCUMENTS_ID, 'A'),
		fs.createFolder(DOCUMENTS_ID, 'B'),
		fs.createBlobFile(DOCUMENTS_ID, 'clip', new ArrayBuffer(1), {})
	]);
	expect(results.every((r) => !r.ok)).toBe(true);
	expect(save).toHaveBeenCalledTimes(1);
	expect(watch).not.toHaveBeenCalled();
	expect(await fs.getUndoLabel()).toEqual(undo);
	expect((await fs.collectGarbage()).ok).toBe(true);
	expect(await bodies.listBodyIds()).toEqual([]);
	expect((await fs.createFolder(DOCUMENTS_ID, 'later')).ok).toBe(true);
	const reopened = await TerminalFS.open(manifest, bodies);
	for (const disk of [fs, reopened]) {
		for (const name of ['A', 'B', 'clip']) expect(disk.exists(DOCUMENTS_ID, name)).toBe(false);
		expect(disk.exists(DOCUMENTS_ID, 'later')).toBe(true);
		disk.destroy();
	}
});

it('refreshes ownership on a freshly initialized tab and rejects stale edits even before delivery', async () => {
	let raw: string | null = null;
	vi.stubGlobal('localStorage', {
		getItem: () => raw,
		setItem: (_: string, v: string) => {
			raw = v;
		}
	});
	const channels: BroadcastChannel[] = [];
	vi.stubGlobal(
		'BroadcastChannel',
		class {
			constructor() {
				channels.push(this as unknown as BroadcastChannel);
			}
			postMessage() {}
			close() {}
		}
	);
	const open = () => TerminalFS.open(new LocalStorageManifestStore());
	const b = await open(),
		a = await open(),
		stale = await open();
	expect(channels).toHaveLength(3);
	expect((await a.buyApp('tvguide')).ok).toBe(true);
	channels[0].onmessage?.(
		new MessageEvent('message', {
			data: { operation: 'buy_app', changedNodeIds: [], changedFolderIds: [] }
		})
	);
	await vi.waitFor(() => expect(b.isAppOwned('tvguide')).toBe(true));
	expect(await stale.createFolder(DOCUMENTS_ID, 'lost')).toMatchObject({
		ok: false,
		error: { code: 'disk_busy' }
	});
	expect(stale.isAppOwned('tvguide')).toBe(true);
	expect(stale.exists(DOCUMENTS_ID, 'lost')).toBe(false);
	expect((await stale.createFolder(DOCUMENTS_ID, 'saved')).ok).toBe(true);
	const disk = await open();
	expect(disk.isAppOwned('tvguide')).toBe(true);
	expect(disk.exists(DOCUMENTS_ID, 'saved')).toBe(true);
	expect(disk.exists(DOCUMENTS_ID, 'lost')).toBe(false);
	for (const fs of [a, b, stale, disk]) fs.destroy();
});

it('delivers every operation in a shared revision to remote watchers', async () => {
	const manifest = new InMemoryManifestStore();
	const channels: BroadcastChannel[] = [];
	vi.stubGlobal(
		'BroadcastChannel',
		class {
			constructor() {
				channels.push(this as unknown as BroadcastChannel);
			}
			postMessage(data: unknown) {
				channels[0].onmessage?.(new MessageEvent('message', { data }));
			}
			close() {}
		}
	);
	const receiver = await TerminalFS.open(manifest);
	const sender = await TerminalFS.open(manifest);
	const events: string[] = [];
	receiver.watch((e) => events.push(e.operation));
	await Promise.all([sender.buyApp('tvguide'), sender.createFolder(DOCUMENTS_ID, 'shared')]);
	await vi.waitFor(() => expect(events).toEqual(['buy_app', 'create_folder']));
	expect(receiver.isAppOwned('tvguide')).toBe(true);
	expect(receiver.exists(DOCUMENTS_ID, 'shared')).toBe(true);
	sender.destroy();
	receiver.destroy();
});

it('holds the writer lock through a delayed save and refuses a competing stale commit', async () => {
	vi.stubGlobal('BroadcastChannel', undefined);
	const manifest = new InMemoryManifestStore();
	const first = await TerminalFS.open(manifest);
	const second = await TerminalFS.open(manifest);
	const save = manifest.save.bind(manifest);
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const writes = vi.spyOn(manifest, 'save').mockImplementationOnce(async (...args) => {
		await gate;
		return save(...args);
	});
	const purchase = first.buyApp('tvguide');
	const flush = first.flushPersist();
	const edit = second.createFolder(DOCUMENTS_ID, 'stale');
	const competing = second.flushPersist();
	await vi.waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
	const during = first.createFolder(DOCUMENTS_ID, 'during');
	const queuedStale = second.createFolder(DOCUMENTS_ID, 'queued stale');
	release();
	await Promise.all([flush, competing]);
	expect((await purchase).ok).toBe(true);
	expect(await edit).toMatchObject({ ok: false, error: { code: 'disk_busy' } });
	expect(await queuedStale).toMatchObject({ ok: false, error: { code: 'disk_busy' } });
	expect(second.isAppOwned('tvguide')).toBe(true);
	expect((await during).ok).toBe(true);
	expect(writes).toHaveBeenCalledTimes(2);
	const disk = await manifest.load();
	expect(disk?.volume.ownedApps).toContain('tvguide');
	expect(disk?.nodes.some((n) => n.name === 'during')).toBe(true);
	first.destroy();
	second.destroy();
});

it('checks names after a failed save rolls back and batches queued edits in order', async () => {
	const manifest = new InMemoryManifestStore();
	const fs = await TerminalFS.open(manifest);
	const save = vi.spyOn(manifest, 'save').mockResolvedValueOnce(fail('quota_exceeded', 'full'));
	const failed = fs.createFolder(DOCUMENTS_ID, 'retry');
	const flushing = fs.flushPersist();
	const retry = fs.createFolder(DOCUMENTS_ID, 'retry');
	const duplicate = fs.createFolder(DOCUMENTS_ID, 'retry');
	const another = fs.createFolder(DOCUMENTS_ID, 'next');
	await fs.flushPersist();
	await flushing;
	expect((await failed).ok).toBe(false);
	expect((await retry).ok).toBe(true);
	expect(await duplicate).toMatchObject({ error: { code: 'duplicate_name' } });
	expect((await another).ok).toBe(true);
	expect(save).toHaveBeenCalledTimes(2);
	fs.destroy();
});

it('rejects queued edits and overlapping replacements when restore claims the disk', async () => {
	const fs = TerminalFS.createCleanDisk();
	const backup = await fs.exportBackup();
	if (!backup.ok) throw Error();
	const first = fs.createFolder(DOCUMENTS_ID, 'before');
	const flush = fs.flushPersist();
	const queued = fs.createFolder(DOCUMENTS_ID, 'queued');
	const restore = fs.restoreBackup(backup.value);
	const during = fs.createFolder(DOCUMENTS_ID, 'during');
	const concurrent = fs.restoreBackup(backup.value);
	await flush;
	expect((await first).ok).toBe(true);
	expect((await restore).ok).toBe(true);
	for (const edit of [queued, during, concurrent])
		expect(await edit).toMatchObject({ error: { code: 'disk_busy' } });
	for (const name of ['before', 'queued', 'during'])
		expect(fs.exists(DOCUMENTS_ID, name)).toBe(false);
	fs.destroy();
});

it('does not apply a restore after its pending batch discovers a newer disk', async () => {
	vi.stubGlobal('BroadcastChannel', undefined);
	const store = new InMemoryManifestStore();
	const first = await TerminalFS.open(store);
	const stale = await TerminalFS.open(store);
	const backup = await stale.exportBackup();
	if (!backup.ok) throw Error();
	await first.createFolder(DOCUMENTS_ID, 'newer');
	const pending = stale.createFolder(DOCUMENTS_ID, 'obsolete');
	expect(await stale.restoreBackup(backup.value)).toMatchObject({ error: { code: 'disk_busy' } });
	expect(await pending).toMatchObject({ error: { code: 'disk_busy' } });
	expect(stale.exists(DOCUMENTS_ID, 'newer')).toBe(true);
	expect(stale.exists(DOCUMENTS_ID, 'obsolete')).toBe(false);
	expect((await store.load())?.nodes.some((n) => n.name === 'newer')).toBe(true);
	first.destroy();
	stale.destroy();
});

it('keeps an edit queued during save ahead of a follow-up from the first caller', async () => {
	const fs = TerminalFS.createCleanDisk();
	const file = await fs.createTextFile(DOCUMENTS_ID, 'notes', '');
	if (!file.ok) throw Error();
	const id = file.value.id;
	const first = fs.writeText(id, 'one');
	const flush = fs.flushPersist();
	const second = fs.writeText(id, 'two');
	await first;
	const third = fs.writeText(id, 'three');
	await fs.flushPersist();
	await Promise.all([flush, second, third]);
	expect(await fs.getNode(id)).toMatchObject({ value: { bodyRef: { text: 'three' } } });
	fs.destroy();
});

it('reads queued recordings and exports a committed snapshot during a save', async () => {
	const fs = TerminalFS.createCleanDisk();
	const saving = fs.createBlobFile(DOCUMENTS_ID, 'pending', new Uint8Array([42]).buffer, {});
	const file = [...fs.getAllNodes().values()].find((n) => n.name === 'pending');
	if (file?.kind !== 'file' || file.bodyRef?.kind !== 'indexeddb-blob') throw Error();
	const { bodyId } = file.bodyRef;
	const read = fs.readBody(bodyId);
	const backup = await fs.exportBackup();
	expect((await saving).ok).toBe(true);
	expect(await read).toEqual({ ok: true, value: new Uint8Array([42]).buffer });
	expect(backup.ok && backup.value.bodies[bodyId]).toBe('Kg==');
});

it('opens a legacy disk missing the AppData container and shares its login scope', async () => {
	const fs = TerminalFS.createCleanDisk();
	await fs.getAppDataFolder('dialer');
	let raw = JSON.stringify({
		volume: fs.getVolume(),
		nodes: [...fs.getAllNodes().values()].filter((n) => n.id !== APPDATA_ID)
	});
	vi.stubGlobal('localStorage', {
		getItem: () => raw,
		setItem: (_: string, value: string) => {
			raw = value;
		}
	});
	const first = await TerminalFS.open(new LocalStorageManifestStore());
	const second = await TerminalFS.open(new LocalStorageManifestStore());
	expect(first.localScope).toBeTruthy();
	expect(second.localScope).toBe(first.localScope);
	expect(first.getAllNodes().has(APPDATA_ID)).toBe(true);
	first.destroy();
	second.destroy();
});

it('refreshes a stale backup exporter before retry even without broadcasts', async () => {
	vi.stubGlobal('BroadcastChannel', undefined);
	const manifest = new InMemoryManifestStore();
	const writer = await TerminalFS.open(manifest);
	const reader = await TerminalFS.open(manifest);
	try {
		expect((await writer.createFolder(DOCUMENTS_ID, 'new folder')).ok).toBe(true);
		expect(await reader.exportBackup()).toMatchObject({ ok: false, error: { code: 'disk_busy' } });
		const retry = await reader.exportBackup();
		if (!retry.ok) throw new Error(retry.error.message);
		expect(retry.value.nodes.some((node) => node.name === 'new folder')).toBe(true);
	} finally {
		writer.destroy();
		reader.destroy();
	}
});

it('copies, deletes and empties deeply nested folders without recursion', async () => {
	const fs = TerminalFS.createCleanDisk();
	const backup = await fs.exportBackup();
	if (!backup.ok) throw Error();
	const depth = 10000;
	for (let i = 0; i < depth; i++) {
		backup.value.nodes.push({
			id: String(i),
			volumeId: backup.value.disk.id,
			kind: 'folder',
			parentId: i === 0 ? DOCUMENTS_ID : String(i - 1),
			name: String(i),
			createdAt: 0,
			updatedAt: 0
		});
	}
	expect((await fs.restoreBackup(backup.value)).ok).toBe(true);
	const copy = fs.duplicate('0');
	await fs.flushPersist();
	const result = await copy;
	if (!result.ok) throw Error();
	const last = Array.from(fs.getAllNodes().values()).at(-1)!;
	expect(last.name).toBe(String(depth - 1));
	expect(last.id).not.toBe(last.name);
	const path = await fs.getPath(last.id);
	if (!path.ok) throw Error();
	expect(path.value.split('/')).toEqual([
		'Terminal HD',
		'Documents',
		'0 copy',
		...Array.from({ length: depth - 1 }, (_, i) => String(i + 1))
	]);

	expect((await fs.deleteNode('0')).ok).toBe(true);
	expect(fs.peekNode(String(depth - 1))).toBeUndefined();
	expect(fs.peekNode(last.id)).toBeDefined();
	const undo = fs.undoLast();
	await fs.flushPersist();
	expect((await undo).ok).toBe(true);
	const trash = fs.trash(result.value.id);
	expect(await fs.emptyTrash()).toEqual({ ok: true, value: { deletedCount: depth } });
	expect((await trash).ok).toBe(true);
	expect(fs.peekNode(last.id)).toBeUndefined();
	expect(fs.peekNode(String(depth - 1))).toBeDefined();
});

it('skips case-insensitive copy name conflicts within a pending batch', async () => {
	const fs = TerminalFS.createCleanDisk();
	const file = fs.createTextFile(DOCUMENTS_ID, 'Memo', '');
	const conflict = fs.createFolder(DOCUMENTS_ID, 'MEMO COPY');
	await fs.flushPersist();
	const result = await file;
	if (!result.ok) throw Error();
	expect((await conflict).ok).toBe(true);
	const second = fs.duplicate(result.value.id);
	const third = fs.duplicate(result.value.id);
	await fs.flushPersist();
	expect(await second).toMatchObject({ ok: true, value: { name: 'Memo copy 2' } });
	expect(await third).toMatchObject({ ok: true, value: { name: 'Memo copy 3' } });
});
