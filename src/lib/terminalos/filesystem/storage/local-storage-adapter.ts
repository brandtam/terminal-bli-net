import type { ManifestStore } from './storage-types';
import type { TerminalVolume, FsNode, FsResult } from '../types';
import { fsNodeSchema, terminalVolumeSchema } from '../schemas';
import { diskGraphError } from '../disk-graph';
import { ROOT_ID, SYSTEM_ID, APPDATA_ID } from '../well-known-ids';
import { ok, fail } from '../errors';
import { generateUniqueId } from '../names';
import { z } from 'zod/mini';

const STORAGE_KEY = 'terminalos.manifest';

const manifestSchema = z.object({
	localScope: z.optional(z.string()),
	volume: terminalVolumeSchema,
	nodes: z.array(fsNodeSchema)
});

export class LocalStorageManifestStore implements ManifestStore {
	// Exact bytes also detect external edits and legacy manifests without a counter.
	localScope = generateUniqueId();
	lastRevision: string | null = null;
	revision() {
		return localStorage.getItem(STORAGE_KEY);
	}

	async load(): Promise<{ localScope?: string; volume: TerminalVolume; nodes: FsNode[] } | null> {
		const raw = this.revision();
		if (raw === null) {
			this.lastRevision = null;
			return null;
		}
		const source = JSON.parse(raw);
		const disk = manifestSchema.parse(source) as {
			localScope?: string;
			volume: TerminalVolume;
			nodes: FsNode[];
		};
		// Some older installations created app folders before their container.
		// Repair just that known parent in memory, then validate the whole disk.
		if (
			!disk.nodes.some((n) => n.id === APPDATA_ID) &&
			disk.nodes.some((n) => n.parentId === APPDATA_ID && n.kind === 'folder')
		) {
			const now = Date.now();
			disk.nodes.push({
				id: APPDATA_ID,
				volumeId: disk.volume.id,
				kind: 'folder',
				parentId: SYSTEM_ID,
				name: 'AppData',
				flags: { system: true, protected: true },
				createdAt: now,
				updatedAt: now
			});
		}
		const error = diskGraphError(disk.volume.id, disk.nodes);
		if (error || disk.volume.rootNodeId !== ROOT_ID)
			throw new Error(error ?? 'Invalid volume root');
		this.localScope = disk.localScope ?? this.localScope;
		this.lastRevision = raw;
		// Under the open lock, give existing installations a stable scope even
		// when the next login changes no files. Preserve unknown legacy fields.
		if (!disk.localScope && this.revision() === raw) {
			const upgraded = JSON.stringify({ ...source, localScope: this.localScope });
			try {
				localStorage.setItem(STORAGE_KEY, upgraded);
				this.lastRevision = upgraded;
			} catch {
				// A full disk can still open. The next successful save persists the scope.
			}
		}
		return disk;
	}

	async save(
		volume: TerminalVolume,
		nodes: FsNode[],
		expected?: string | null,
		localScope = this.localScope
	): Promise<FsResult<void>> {
		try {
			if (expected !== undefined && this.revision() !== expected)
				return fail('disk_busy', 'Terminal HD changed in another tab');
			const data = JSON.stringify({ volume, nodes, localScope, revision: generateUniqueId() });
			localStorage.setItem(STORAGE_KEY, data);
			this.localScope = localScope;
			this.lastRevision = data;
			return ok(undefined);
		} catch (e) {
			return fail('quota_exceeded', 'Failed to save manifest to localStorage', e);
		}
	}

	async clear(): Promise<void> {
		localStorage.removeItem(STORAGE_KEY);
	}
}
