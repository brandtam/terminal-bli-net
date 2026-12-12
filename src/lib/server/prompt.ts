import type { Channel, ChannelSlot, Show } from '$lib/types';
import { getSlotIndex } from '$lib/schedule';

/**
 * Builds the system prompt for a chat bot, optionally prepending episode context
 * if the show is currently airing on any channel.
 */
export function buildSystemPrompt(
	basePrompt: string,
	showSlug: string,
	channels: Channel[],
	shows: Show[],
	now: Date,
	timezone?: string
): string {
	const index = getSlotIndex(now, timezone);
	const show = shows.find((s) => s.slug === showSlug);
	if (show)
		for (const channel of channels) {
			const slot = channel.schedule[index];
			if (slot?.showSlug === showSlug) return promptForSlot(basePrompt, show, slot);
		}
	return basePrompt;
}

export function promptForSlot(basePrompt: string, show: Show, slot: ChannelSlot): string {
	const episode = show.episodes?.find(
		(e) => e.season === slot.season && e.episode === slot.episode
	);
	if (!episode?.premise) return basePrompt;
	const { premise, title = 'Unknown' } = episode;
	return `[SCENE CONTEXT: Currently airing S${slot.season}E${slot.episode} "${title}" — ${premise}]\n\n${basePrompt}`;
}
