import { APPDATA_ID } from '$lib/terminalos/filesystem/well-known-ids';
import type { FsNode } from '$lib/terminalos/filesystem/types';

/** Older Dialer versions put bearer credentials in inline progress. Include
 * renamed or duplicated Dialer files without rewriting unrelated documents. */
export function scrubDialerSessions(nodes: FsNode[]): void {
	const folders = new Set(
		nodes
			.filter(
				(node) => node.kind === 'folder' && node.parentId === APPDATA_ID && node.name === 'dialer'
			)
			.map((node) => node.id)
	);
	for (const [index, node] of nodes.entries()) {
		if (node.kind !== 'file' || node.bodyRef?.kind !== 'inline-text') continue;
		const progress = node.name === 'progress.json' && folders.has(node.parentId);
		if (!progress && node.appId !== 'dialer' && node.opensWith !== 'dialer') continue;
		const text = scrubSession(node.bodyRef.text);
		if (text !== null) nodes[index] = { ...node, bodyRef: { kind: 'inline-text', text } };
	}
}

function scrubSession(text: string): string | null {
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		return null;
	}
	if (!data?.session) return null;
	if (typeof data.handle !== 'string' && typeof data.session.handle === 'string') {
		data.handle = data.session.handle;
	}
	data.session = null;
	return JSON.stringify(data, null, '\t');
}
