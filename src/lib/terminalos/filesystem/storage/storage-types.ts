import type { TerminalVolume, FsNode, BodyId, FsResult } from '../types';

export type BodyEntry = {
	bodyId: BodyId;
	data: ArrayBuffer;
};

export interface ManifestStore {
	/** Revision observed by the last successful load or save, used under the disk lock. */
	readonly lastRevision?: string | null;
	/** Device-only identifier, rotated on restore and reinstall. */
	readonly localScope?: string;
	revision?(): string | null;
	load(): Promise<{ volume: TerminalVolume; nodes: FsNode[] } | null>;
	save(
		volume: TerminalVolume,
		nodes: FsNode[],
		expected?: string | null,
		localScope?: string
	): Promise<FsResult<void>>;
	clear(): Promise<void>;
}

export interface BodyStore {
	read(bodyId: BodyId): Promise<ArrayBuffer | null>;
	write(bodyId: BodyId, data: ArrayBuffer): Promise<FsResult<void>>;
	delete(bodyId: BodyId): Promise<void>;
	listBodyIds(): Promise<BodyId[]>;
	clear(): Promise<void>;
	replaceAll(entries: AsyncIterable<BodyEntry>): Promise<FsResult<void>>;
	getUsedBytes(): Promise<number>;
}

/** In-memory implementation for testing. */
export class InMemoryManifestStore implements ManifestStore {
	lastRevision: string | null = null;
	revision() {
		return this.lastRevision;
	}
	private data: { volume: TerminalVolume; nodes: FsNode[] } | null = null;

	async load() {
		return this.data;
	}
	async save(volume: TerminalVolume, nodes: FsNode[]): Promise<FsResult<void>> {
		this.data = { volume, nodes };
		this.lastRevision = String(Number(this.lastRevision) + 1);
		return { ok: true as const, value: undefined };
	}
	async clear() {
		this.data = null;
		this.lastRevision = null;
	}
}

export class InMemoryBodyStore implements BodyStore {
	private bodies = new Map<BodyId, ArrayBuffer>();

	async read(bodyId: BodyId) {
		return this.bodies.get(bodyId) ?? null;
	}
	async write(bodyId: BodyId, data: ArrayBuffer): Promise<FsResult<void>> {
		this.bodies.set(bodyId, data);
		return { ok: true as const, value: undefined };
	}
	async delete(bodyId: BodyId) {
		this.bodies.delete(bodyId);
	}
	async listBodyIds() {
		return Array.from(this.bodies.keys());
	}
	async clear() {
		this.bodies.clear();
	}
	async replaceAll(entries: AsyncIterable<BodyEntry>): Promise<FsResult<void>> {
		const next = new Map<BodyId, ArrayBuffer>();
		for await (const { bodyId, data } of entries) {
			next.set(bodyId, data);
		}
		this.bodies = next;
		return { ok: true as const, value: undefined };
	}
	async getUsedBytes() {
		let total = 0;
		for (const buf of this.bodies.values()) total += buf.byteLength;
		return total;
	}
}
