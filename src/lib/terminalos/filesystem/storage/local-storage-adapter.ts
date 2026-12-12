import type { ManifestStore } from './storage-types';
import type { TerminalVolume, FsNode, FsResult } from '../types';
import { fsNodeSchema, terminalVolumeSchema } from '../schemas';
import { diskGraphError } from '../disk-graph';
import { ROOT_ID } from '../well-known-ids';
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
		const disk = manifestSchema.parse(JSON.parse(raw)) as {
			localScope?: string;
			volume: TerminalVolume;
			nodes: FsNode[];
		};
		const error = diskGraphError(disk.volume.id, disk.nodes);
		if (error || disk.volume.rootNodeId !== ROOT_ID)
			throw new Error(error ?? 'Invalid volume root');
		this.localScope = disk.localScope ?? this.localScope;
		this.lastRevision = raw;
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
