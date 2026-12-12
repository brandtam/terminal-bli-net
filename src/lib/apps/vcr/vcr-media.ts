import type { VCREpisode } from './vcr-data';

/**
 * Archive.org `format` values we can hand straight to a native <video>.
 *
 * Order is the priority we pick in: h.264 first because it's the full-quality
 * original mp4 (best picture). The MPEG4 transcodes are smaller and start a
 * little faster, then Ogg as a last resort.
 */
const PLAYABLE_FORMATS = [
	'h.264',
	'512Kb MPEG4',
	'256Kb MPEG4',
	'HiRes MPEG4',
	'Ogg Video'
] as const;

type ArchiveFile = { name: string; format: string };

/**
 * Return the best browser-playable file name from an archive.org file list,
 * by our format priority, or null if nothing matches.
 */
export function pickPlayableFile(files: ArchiveFile[]): string | null {
	for (const format of PLAYABLE_FORMATS) {
		const match = files.find(
			(f) =>
				f?.format === format &&
				typeof f.name === 'string' &&
				f.name.length > 0 &&
				!f.name.split('/').some((part) => part === '.' || part === '..')
		);
		if (match) return match.name;
	}
	return null;
}

/**
 * Build a download URL for a file inside an archive.org item.
 *
 * File names can contain spaces and slashes — encode each path segment but
 * keep the `/` separators so the path still resolves on the media server.
 */
export function downloadUrl(archiveId: string, fileName: string): string {
	const encoded = fileName
		.split('/')
		.map((segment) => encodeURIComponent(segment))
		.join('/');
	return `https://archive.org/download/${archiveId}/${encoded}`;
}

// Cue and PLAY can overlap. Share their lookup and retain valid misses.
const METADATA_TIMEOUT_MS = 10_000;
const urlCache = new Map<string, Promise<string | null>>();

async function lookupPlayableUrl(archiveId: string): Promise<string | null> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS);
	try {
		const res = await fetch(`https://archive.org/metadata/${archiveId}`, {
			signal: controller.signal
		});
		if (!res.ok) throw new Error('Archive metadata unavailable');
		const json = (await res.json()) as { files?: unknown } | null;
		if (!Array.isArray(json?.files)) throw new Error('Missing archive file list');
		const name = pickPlayableFile(json.files);
		return name ? downloadUrl(archiveId, name) : null;
	} finally {
		clearTimeout(timer);
	}
}

/** Return null for iframe fallback. Failed requests can be retried on the next PLAY. */
export async function resolvePlayableUrl(episode: VCREpisode): Promise<string | null> {
	const { archiveId, archiveFile } = episode;
	if (archiveFile?.toLowerCase().endsWith('.mp4')) {
		return downloadUrl(archiveId, archiveFile);
	}

	let lookup = urlCache.get(archiveId);
	if (!lookup) {
		lookup = lookupPlayableUrl(archiveId).catch(() => {
			urlCache.delete(archiveId);
			return null;
		});
		urlCache.set(archiveId, lookup);
	}
	return lookup;
}
