import { describe, it, expect, vi } from 'vitest';
import { TerminalFS } from '$lib/terminalos/filesystem/terminal-fs';
import {
	freshProgress,
	loadProgress,
	saveProgress,
	sightNumber,
	verifySystem,
	type DialerProgress
} from './persistence';

const SESSION = { handle: 'PHREAK.99', token: 'tok-abc123', expiresAt: 1_800_000_000 };

function createDisk() {
	return TerminalFS.createCleanDisk();
}

function withSession(): DialerProgress {
	return { ...freshProgress(), handle: SESSION.handle, session: SESSION };
}

async function appDataFile(
	fs: TerminalFS,
	name: string
): Promise<{ id: string; text: string | null } | null> {
	const folder = await fs.getAppDataFolder('dialer');
	if (!folder.ok) return null;
	const listing = await fs.listFolder(folder.value);
	if (!listing.ok) return null;
	const file = listing.value.find((n) => n.kind === 'file' && n.name === name);
	return file ? { id: file.id, text: fs.readText(file.id) } : null;
}

describe('dialer progress (AppData)', () => {
	it('a fresh disk loads fresh progress', async () => {
		const fs = createDisk();
		expect(await loadProgress(fs)).toEqual(freshProgress());
	});

	it('round-trips the whole progress shape through progress.json', async () => {
		const fs = createDisk();
		const progress: DialerProgress = {
			handle: 'PHREAK.99',
			session: SESSION,
			foundNumbers: [{ number: '5558008', source: 'the Grapevine' }],
			verifiedSystems: ['rusty-diskette'],
			readPosts: ['night-circuit'],
			scanlogs: [{ block: '5550100-5550199', date: '87-10-31', lines: ['5550113 ... CARRIER'] }],
			lodestoneUnlocked: true,
			doorHighScore: 616
		};
		await saveProgress(fs, progress);
		expect(await loadProgress(fs)).toEqual(progress);

		// A second save updates the same file — no duplicates in AppData.
		await saveProgress(fs, freshProgress());
		expect(await loadProgress(fs)).toEqual(freshProgress());
		const folder = await fs.getAppDataFolder('dialer');
		if (!folder.ok) throw new Error('no appdata');
		const listing = await fs.listFolder(folder.value);
		if (!listing.ok) throw new Error('no listing');
		expect(listing.value.filter((n) => n.name === 'progress.json')).toHaveLength(1);
	});

	it('writes a human-readable PHONEBOOK.TXT alongside the state', async () => {
		const fs = createDisk();
		let progress = verifySystem(freshProgress(), 'rusty-diskette');
		progress = sightNumber(progress, '5558008', 'the Grapevine');
		await saveProgress(fs, progress);

		const phonebook = await appDataFile(fs, 'PHONEBOOK.TXT');
		expect(phonebook?.text).toContain('The Rusty Diskette');
		expect(phonebook?.text).toContain('555-2323');
		expect(phonebook?.text).toContain('555-8008');
		expect(phonebook?.text).toContain('?UNVERIFIED?');
	});

	it('heals a corrupt file to fresh progress and rewrites it', async () => {
		const fs = createDisk();
		await saveProgress(fs, withSession());
		const file = await appDataFile(fs, 'progress.json');
		if (!file) throw new Error('no progress file');
		await fs.writeText(file.id, '{not json');

		expect(await loadProgress(fs)).toEqual(freshProgress());
		const healed = await appDataFile(fs, 'progress.json');
		expect(JSON.parse(healed?.text ?? '')).toEqual(freshProgress());
	});

	it('treats a wrong-shaped session as corrupt', async () => {
		const fs = createDisk();
		await saveProgress(fs, withSession());
		const file = await appDataFile(fs, 'progress.json');
		if (!file) throw new Error('no progress file');
		await fs.writeText(file.id, JSON.stringify({ session: { handle: 42 } }));
		expect(await loadProgress(fs)).toEqual(freshProgress());
	});

	it('tolerates a legacy {session} file, filling the rest fresh', async () => {
		const fs = createDisk();
		const folder = await fs.getAppDataFolder('dialer');
		if (!folder.ok) throw new Error('no appdata');
		await fs.createFile(folder.value, 'progress.json', {
			appId: 'dialer',
			text: JSON.stringify({ session: SESSION })
		});
		const loaded = await loadProgress(fs);
		expect(loaded.session).toBeNull();
		expect(JSON.stringify(await fs.exportBackup())).not.toContain(SESSION.token);
		expect(loaded.handle).toBe('PHREAK.99');
		expect(loaded.foundNumbers).toEqual([]);
	});
});

describe('phonebook bookkeeping', () => {
	it('sights a number once and drops it when the system is verified', () => {
		let progress = sightNumber(freshProgress(), '5558008', 'a post');
		progress = sightNumber(progress, '5558008', 'again'); // idempotent
		expect(progress.foundNumbers).toHaveLength(1);

		progress = verifySystem(progress, 'night-circuit'); // 555-8008
		expect(progress.foundNumbers).toHaveLength(0);
		expect(progress.verifiedSystems).toContain('night-circuit');
	});

	it('never sights the number of an already-verified system', () => {
		const verified = verifySystem(freshProgress(), 'rusty-diskette');
		const same = sightNumber(verified, '5552323', 'a post');
		expect(same.foundNumbers).toHaveLength(0);
	});

	it('ignores malformed numbers', () => {
		expect(sightNumber(freshProgress(), '55523', 'x').foundNumbers).toHaveLength(0);
	});
});

describe('portable Dialer progress', () => {
	it('keeps the current login out of progress and invalidates it on same-disk restore', async () => {
		const fs = createDisk();
		await saveProgress(fs, verifySystem(withSession(), 'foundry'));
		expect((await appDataFile(fs, 'progress.json'))?.text).not.toContain(SESSION.token);
		expect((await loadProgress(fs)).session).toEqual(SESSION);
		const backup = await fs.exportBackup();
		if (!backup.ok) throw new Error('export failed');
		expect(JSON.stringify(backup.value)).not.toContain(SESSION.token);
		expect((await fs.restoreBackup(backup.value)).ok).toBe(true);
		expect(await loadProgress(fs)).toMatchObject({ session: null, verifiedSystems: ['foundry'] });
	});

	it('scrubs a legacy disk before opening Dialer, on load, and before committing a legacy restore', async () => {
		const fs = createDisk();
		await saveProgress(fs, freshProgress());
		const file = await appDataFile(fs, 'progress.json');
		if (!file) throw new Error('missing file');
		const legacy = JSON.stringify({ session: SESSION, readPosts: ['intro'] });
		await fs.writeText(file.id, legacy);
		const backup = await fs.exportBackup();
		if (!backup.ok) throw new Error('export failed');
		expect(JSON.stringify(backup.value)).not.toContain(SESSION.token);
		expect(fs.readText(file.id)).toEqual(legacy);
		expect((await loadProgress(fs)).readPosts).toEqual(['intro']);
		expect(fs.readText(file.id)).not.toContain(SESSION.token);
		const node = backup.value.nodes.find((n) => n.id === file.id);
		if (node?.kind !== 'file') throw new Error('missing backup file');
		node.bodyRef = { kind: 'inline-text', text: legacy };
		expect((await fs.restoreBackup(backup.value)).ok).toBe(true);
		expect(fs.readText(file.id)).not.toContain(SESSION.token);
		expect(await loadProgress(fs)).toMatchObject({
			session: null,
			handle: SESSION.handle,
			readPosts: ['intro']
		});
	});
});

it('scrubs untagged legacy AppData while leaving unrelated progress files alone', async () => {
	const fs = createDisk();
	const folder = await fs.getAppDataFolder('dialer');
	const other = await fs.getAppDataFolder('stats');
	if (!folder.ok || !other.ok) throw new Error('missing folder');
	const text = JSON.stringify({ session: SESSION, verifiedSystems: ['foundry'] });
	const file = await fs.createFile(folder.value, 'progress.json', { text });
	const unrelated = await fs.createFile(other.value, 'progress.json', { text });
	const backup = await fs.exportBackup();
	if (!backup.ok || !file.ok || !unrelated.ok) throw new Error('failed to set up disk');
	expect(
		JSON.stringify(backup.value.nodes.find((node) => node.id === file.value.id))
	).not.toContain(SESSION.token);
	expect((await fs.restoreBackup(backup.value)).ok).toBe(true);
	expect(fs.readText(unrelated.value.id)).toBe(text);
	expect(await loadProgress(fs)).toMatchObject({ session: null, verifiedSystems: ['foundry'] });
});

it('writes both changed documents together, skips unchanged saves and reports failures', async () => {
	const { InMemoryManifestStore } =
		await import('$lib/terminalos/filesystem/storage/storage-types');
	const manifest = new InMemoryManifestStore();
	const fs = await TerminalFS.open(manifest);
	await fs.getAppDataFolder('dialer');
	const save = vi.spyOn(manifest, 'save');
	await saveProgress(fs, freshProgress());
	await saveProgress(fs, freshProgress());
	expect(save).toHaveBeenCalledTimes(1);
	save.mockResolvedValueOnce({ ok: false, error: { code: 'quota_exceeded', message: 'full' } });
	await expect(saveProgress(fs, verifySystem(freshProgress(), 'foundry'))).rejects.toThrow('full');
	expect(await loadProgress(fs)).toEqual(freshProgress());
	fs.destroy();
});

it('retains a device login across reloads but invalidates it even if Dialer was closed during restore', async () => {
	const { LocalStorageManifestStore } =
		await import('$lib/terminalos/filesystem/storage/local-storage-adapter');
	const data = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => data.set(key, value)
	});
	const open = () => TerminalFS.open(new LocalStorageManifestStore());
	try {
		const fs = await open();
		await saveProgress(fs, verifySystem(withSession(), 'foundry'));
		const backup = await fs.exportBackup();
		if (!backup.ok) throw Error();
		expect(data.get('terminalos.manifest')).not.toContain(SESSION.token);
		expect(JSON.stringify(backup.value)).not.toContain(SESSION.token);
		fs.destroy();
		const returned = await open();
		expect((await loadProgress(returned)).session).toEqual(SESSION);
		returned.destroy();
		const closed = await open();
		expect((await closed.restoreBackup(backup.value)).ok).toBe(true);
		closed.destroy();
		const restored = await open();
		expect(await loadProgress(restored)).toMatchObject({
			session: null,
			verifiedSystems: ['foundry']
		});
		restored.destroy();
	} finally {
		vi.unstubAllGlobals();
	}
});

it('does not resurrect a login after a failed first save', async () => {
	const fs = createDisk();
	const folder = await fs.getAppDataFolder('dialer');
	if (!folder.ok) throw new Error(folder.error.message);
	const create = vi.spyOn(fs, 'createFile').mockResolvedValue({
		ok: false,
		error: { code: 'quota_exceeded', message: 'Disk full' }
	});
	await expect(saveProgress(fs, withSession())).rejects.toThrow('Disk full');
	create.mockRestore();
	expect(
		(
			await fs.createFile(folder.value, 'progress.json', {
				appId: 'dialer',
				text: JSON.stringify(freshProgress())
			})
		).ok
	).toBe(true);
	expect((await loadProgress(fs)).session).toBeNull();
});

it('does not let a delayed login save undo a later logout', async () => {
	const fs = createDisk();
	await saveProgress(fs, freshProgress());
	const folder = await fs.getAppDataFolder('dialer');
	const pending = Promise.withResolvers<typeof folder>();
	vi.spyOn(fs, 'getAppDataFolder').mockReturnValueOnce(pending.promise);
	const login = saveProgress(fs, withSession());
	await saveProgress(fs, freshProgress());
	pending.resolve(folder);
	await login;
	expect((await loadProgress(fs)).session).toBeNull();
	fs.destroy();
});
