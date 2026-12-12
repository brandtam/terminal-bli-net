import type { FsAlias, FsFile, FsFolder, FsNode } from '$lib/terminalos';

export type FilesystemOpenRouter = {
	resolveAlias: (alias: FsAlias) => FsNode | null;
	openFolder: (folder: FsFolder) => void;
	launchApp: (appId: string) => void;
	openDocument: (file: FsFile) => void;
};

// Icons and opens follow the same alias chain, including deep or cyclic imports.
export function resolveFilesystemNode(
	node: FsNode,
	lookup: FilesystemOpenRouter['resolveAlias'],
	seen?: Set<string>
): FsFile | FsFolder | null {
	while (node.kind === 'alias') {
		seen ??= new Set();
		if (seen.has(node.id)) return null;
		seen.add(node.id);
		const target = lookup(node);
		if (!target) return null;
		node = target;
	}
	return node;
}

export function openFilesystemNode(
	input: FsNode,
	router: FilesystemOpenRouter,
	seen?: Set<string>
): void {
	const node = resolveFilesystemNode(input, router.resolveAlias, seen);
	if (!node) return;
	if (node.kind === 'folder') {
		router.openFolder(node);
		return;
	}

	if (node.fileType === 'app' && node.appId) {
		router.launchApp(node.appId);
		return;
	}

	router.openDocument(node);
}
