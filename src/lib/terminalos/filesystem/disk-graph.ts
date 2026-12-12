import type { FsFolder, FsNode } from './types';
import {
	ROOT_ID,
	APPLICATIONS_ID,
	DOCUMENTS_ID,
	DESKTOP_ID,
	SYSTEM_ID,
	RECORDINGS_ID,
	TRASH_ID,
	APPDATA_ID
} from './well-known-ids';

export const VOLUME_ID = 'volume_terminal_hd';
const roots = [APPLICATIONS_ID, DOCUMENTS_ID, DESKTOP_ID, SYSTEM_ID, RECORDINGS_ID, TRASH_ID];

export function appDataFolder(volumeId: string, now: number): FsFolder {
	return {
		id: APPDATA_ID,
		volumeId,
		kind: 'folder',
		parentId: SYSTEM_ID,
		name: 'AppData',
		flags: { system: true, protected: true },
		createdAt: now,
		updatedAt: now
	};
}

// A pure, iterative walk. Mark completed paths so even deep inputs take linear time.
export function diskGraphError(
	volumeId: string,
	nodes: readonly FsNode[],
	bodySizes?: ReadonlyMap<string, number>
): string | undefined {
	if (volumeId !== VOLUME_ID) return 'Invalid Terminal HD volume';
	const byId = new Map<string, FsNode>();
	for (const node of nodes) {
		if (!node.id || byId.has(node.id) || node.volumeId !== volumeId)
			return 'Invalid or duplicate node identity';
		byId.set(node.id, node);
		if (node.kind === 'file' && node.bodyRef?.kind === 'indexeddb-blob') {
			const { bodyId, size } = node.bodyRef;
			if (
				!bodyId ||
				!Number.isSafeInteger(size) ||
				size < 0 ||
				(bodySizes && bodySizes.get(bodyId) !== size)
			)
				return 'Missing or invalid blob body';
		}
	}
	const root = byId.get(ROOT_ID);
	if (root?.kind !== 'folder' || root.parentId !== null) return 'Invalid root folder';
	for (const id of roots) {
		const folder = byId.get(id);
		if (folder?.kind !== 'folder' || folder.parentId !== ROOT_ID)
			return 'Missing or misplaced system folder';
	}
	// Older disks create AppData lazily.
	const apps = byId.get(APPDATA_ID);
	if (apps && (apps.kind !== 'folder' || apps.parentId !== SYSTEM_ID))
		return 'Invalid AppData folder';
	const complete = new Set([ROOT_ID]);
	for (let node of nodes) {
		if (complete.has(node.id)) continue;
		const path = new Set<string>();
		while (!complete.has(node.id)) {
			if (path.has(node.id)) return 'Folder ancestry contains a cycle';
			path.add(node.id);
			const parent = node.parentId === null ? undefined : byId.get(node.parentId);
			if (parent?.kind !== 'folder') return 'Missing or invalid parent folder';
			node = parent;
		}
		for (const id of path) complete.add(id);
	}
}
