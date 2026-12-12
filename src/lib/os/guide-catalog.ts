import type { Channel, GroupMeta, PublicBot } from '$lib/types';

interface GuideCatalog {
	groups: GroupMeta[];
	bots: PublicBot[];
	channels: Channel[];
}

const cacheKey = 'terminal.guide.catalog';

function usable(value: unknown): value is GuideCatalog {
	const data = value as Partial<GuideCatalog> | null;
	return (
		Array.isArray(data?.groups) &&
		data.groups.length > 0 &&
		data.groups.every(
			(group) =>
				typeof group?.slug === 'string' && (!group.episodes || Array.isArray(group.episodes))
		) &&
		Array.isArray(data.bots) &&
		data.bots.every((bot) => typeof bot?.name === 'string') &&
		Array.isArray(data.channels) &&
		data.channels.length > 0 &&
		data.channels.every(
			(channel) => Array.isArray(channel?.schedule) && channel.schedule.length === 48
		)
	);
}

export async function loadGuideCatalog(
	build: string | undefined,
	signal: AbortSignal
): Promise<GuideCatalog> {
	// Keep one public snapshot per tab, separate from Terminal HD and its backups.
	if (build) {
		try {
			const cached = JSON.parse(window.sessionStorage.getItem(cacheKey) ?? 'null');
			if (cached?.build === build && usable(cached.data)) return cached.data;
		} catch {
			// Unavailable storage or corrupt cache. Fall through to the network.
		}
	}

	const response = await fetch('/api/data', { signal });
	if (!response.ok) throw new Error('Guide unavailable');
	const data = await response.json();
	if (!usable(data)) throw new Error('Invalid guide');
	if (build && !signal.aborted) {
		try {
			window.sessionStorage.setItem(cacheKey, JSON.stringify({ build, data }));
		} catch {
			// A full cache must not prevent viewing the guide.
		}
	}
	return data;
}
