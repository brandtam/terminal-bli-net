import { describe, expect, it, vi } from 'vitest';
import { TerminalFS } from '../filesystem/terminal-fs';
import { createDiskUsageView } from './disk-usage-view.svelte';

describe('disk usage view', () => {
	it('keeps the latest refresh when the initial read finishes last', async () => {
		const fs = TerminalFS.createCleanDisk();
		const initial = await fs.getDiskUsage();
		if (!initial.ok) throw new Error('Expected clean disk usage');
		const pending = Promise.withResolvers<typeof initial>();
		vi.spyOn(fs, 'getDiskUsage').mockReturnValueOnce(pending.promise);
		const view = createDiskUsageView(fs);
		await view.refresh();
		expect(view.loading).toBe(false);
		pending.resolve({ ok: true, value: { ...initial.value, blobBytes: 42 } });
		await pending.promise;
		expect(view.usage).toEqual(initial.value);
		view.destroy();
		fs.destroy();
	});

	it('ignores refreshes and pending reads after teardown', async () => {
		const fs = TerminalFS.createCleanDisk();
		const read = vi.spyOn(fs, 'getDiskUsage');
		const view = createDiskUsageView(fs);
		view.destroy();
		await read.mock.results[0].value;
		await view.refresh();
		expect(read).toHaveBeenCalledTimes(1);
		expect(view.usage).toBeNull();
		fs.destroy();
	});
});
