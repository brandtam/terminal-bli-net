import { describe, expect, it } from 'vitest';
import { DESKTOP_ID, DOCUMENTS_ID, TerminalFS } from '$lib/terminalos/filesystem/terminal-fs';
import { createStickyNote, stickyFromFile } from './stickies-manager.svelte';

describe('Stickies documents', () => {
	it('skips conflicting folder and file names, including concurrent notes', async () => {
		const fs = TerminalFS.createCleanDisk();
		await fs.createFolder(DOCUMENTS_ID, 'untitled NOTE');
		await fs.createTextFile(DOCUMENTS_ID, 'Untitled Note 2', '');
		const ids = await Promise.all([createStickyNote(fs), createStickyNote(fs)]);
		expect(ids.map((id) => fs.peekNode(id)?.name)).toEqual(['Untitled Note 3', 'Untitled Note 4']);
	});

	it('keeps numbering after moving a note out of Documents', async () => {
		const fs = TerminalFS.createCleanDisk();
		const first = await createStickyNote(fs);
		expect((await fs.move(first, DESKTOP_ID)).ok).toBe(true);
		const second = await createStickyNote(fs);
		expect(fs.peekNode(second)?.name).toBe('Untitled Note 2');
		fs.destroy();
	});

	it('keeps valid fields when other fields contain non-string JSON values', async () => {
		const fs = TerminalFS.createCleanDisk();
		const id = await createStickyNote(fs);
		await fs.writeText(id, JSON.stringify({ title: {}, body: 'keep this', color: 42 }));
		expect(stickyFromFile(fs.peekNode(id))).toEqual({
			id,
			title: '',
			body: 'keep this',
			color: '#f9bd2b'
		});
	});
});
