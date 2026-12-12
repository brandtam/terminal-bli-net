import { normalizeNameForComparison } from '$lib/terminalos/filesystem/names';
import type { TerminalFS } from '$lib/terminalos/filesystem/terminal-fs';
import { DOCUMENTS_ID } from '$lib/terminalos/filesystem/well-known-ids';

/** Pick a name synchronously so concurrent launches see each other's creations. */
export function untitledDocumentName(fs: TerminalFS, base: string, extension = ''): string {
	const first = base + extension;
	if (!fs.exists(DOCUMENTS_ID, first)) return first;

	// Index siblings once instead of scanning the filesystem for every suffix.
	const names = new Set<string>();
	for (const node of fs.getAllNodes().values()) {
		if (node.parentId === DOCUMENTS_ID) names.add(normalizeNameForComparison(node.name));
	}
	for (let suffix = 2; ; suffix++) {
		const candidate = `${base} ${suffix}${extension}`;
		if (!names.has(normalizeNameForComparison(candidate))) return candidate;
	}
}
