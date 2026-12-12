import type { TerminalFS } from '../filesystem/terminal-fs';
import type { DiskUsage } from '../filesystem/usage';

export function createDiskUsageView(fs: TerminalFS) {
	let usage = $state<DiskUsage | null>(null);
	let loading = $state(true);
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	let destroyed = false;
	let revision = 0;

	async function load() {
		if (destroyed) return;
		if (debounceTimer !== null) clearTimeout(debounceTimer);
		debounceTimer = null;
		const current = ++revision;
		loading = true;
		const result = await fs.getDiskUsage();
		if (destroyed || current !== revision) return;
		if (result.ok) {
			usage = result.value;
		}
		loading = false;
	}

	load();

	const unwatch = fs.watch(() => {
		if (debounceTimer !== null) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(load, 1000);
	});

	function destroy() {
		destroyed = true;
		if (debounceTimer !== null) clearTimeout(debounceTimer);
		unwatch();
	}

	return {
		get usage() {
			return usage;
		},
		get loading() {
			return loading;
		},
		refresh: load,
		destroy
	};
}
