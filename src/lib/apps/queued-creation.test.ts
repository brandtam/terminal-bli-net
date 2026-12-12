import { expect, it, vi } from 'vitest';
import { TerminalFS, DOCUMENTS_ID } from '$lib/terminalos/filesystem/terminal-fs';
import type { AppLaunchContext } from '$lib/terminalos/apps/app-manifest';
import { createStickyNote } from './stickies/stickies-manager.svelte';
import { launchTextEdit } from './textedit/textedit-launch';
import { saveRecording } from './recorder/save-recording';

it('allocates distinct names for simultaneous app saves queued behind a disk commit', async () => {
	const fs = TerminalFS.createCleanDisk();
	const openDocument = vi.fn();
	const ctx = { fs, os: { openDocument } } as unknown as AppLaunchContext;
	const pending = fs.createFolder(DOCUMENTS_ID, 'busy');
	const flush = fs.flushPersist();
	const notes = [createStickyNote(fs), createStickyNote(fs)];
	const docs = [launchTextEdit(ctx, { action: 'new' }), launchTextEdit(ctx, { action: 'new' })];
	const clips = [1, 2].map((n) => saveRecording(fs, new Uint8Array([n]).buffer, 'video/webm', 3));
	await flush;
	await fs.flushPersist();
	await Promise.all([pending, ...docs]);
	const ids = await Promise.all(notes);
	expect.soft(ids.map((id) => fs.peekNode(id)?.name)).toEqual(['Untitled Note', 'Untitled Note 2']);
	expect
		.soft(openDocument.mock.calls.map(([file]) => file.name))
		.toEqual(['Untitled.txt', 'Untitled 2.txt']);
	for (const [i, result] of (await Promise.all(clips)).entries()) {
		expect(result).toMatchObject({ ok: true, value: { name: 'Clip ' + (i + 1) + ' (3s).webm' } });
		if (!result.ok || result.value.bodyRef?.kind !== 'indexeddb-blob') throw Error('missing clip');
		expect(await fs.readBody(result.value.bodyRef.bodyId)).toEqual({
			ok: true,
			value: new Uint8Array([i + 1]).buffer
		});
	}
	fs.destroy();
});
