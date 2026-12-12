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
	expect((await b.createFolder(DOCUMENTS_ID, 'saved')).ok).toBe(true);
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
	expect(await first.createFolder(DOCUMENTS_ID, 'during')).toMatchObject({
		ok: false,
		error: { code: 'disk_busy' }
	});
	release();
	await Promise.all([flush, competing]);
	expect((await purchase).ok).toBe(true);
	expect(await edit).toMatchObject({ ok: false, error: { code: 'disk_busy' } });
	expect(writes).toHaveBeenCalledTimes(1);
	expect((await manifest.load())?.volume.ownedApps).toContain('tvguide');
});
