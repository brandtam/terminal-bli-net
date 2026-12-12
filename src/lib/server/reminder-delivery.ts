import { getSlotIndex } from '$lib/schedule';
import type { PublicContentCatalog } from './content-catalog';
import type { PublicBot } from '$lib/types';

export interface ReminderSubscriber {
	email: string;
	timezone: string;
	showSubscriptions: string[];
}

export interface ReminderCandidate {
	email: string;
	timezone: string;
	showSlug: string;
	showName: string;
	characterName: string;
	characterGreeting: string;
	nextAirTime: string;
	slotKey: string;
}

function localDateKey(date: Date, timezone: string): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: timezone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(date);

	const year = parts.find((part) => part.type === 'year')?.value ?? '0000';
	const month = parts.find((part) => part.type === 'month')?.value ?? '00';
	const day = parts.find((part) => part.type === 'day')?.value ?? '00';
	return `${year}-${month}-${day}`;
}

function formatSlotStart(slotIndex: number, date: Date, timezone: string): string {
	const totalMinutes = slotIndex * 30;
	const hour = Math.floor(totalMinutes / 60);
	const minute = totalMinutes % 60;
	const hour12 = ((hour + 11) % 12) + 1;
	const ampm = hour >= 12 ? 'PM' : 'AM';
	const time =
		minute === 0 ? `${hour12}:00 ${ampm}` : `${hour12}:${String(minute).padStart(2, '0')} ${ampm}`;
	const tzName =
		new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' })
			.formatToParts(date)
			.find((part) => part.type === 'timeZoneName')?.value ?? timezone;
	return `${time} ${tzName}`;
}

export function buildReminderCandidates(
	catalog: PublicContentCatalog,
	subscribers: ReminderSubscriber[],
	now: Date,
	leadMinutes: number
): ReminderCandidate[] {
	const target = new Date(now.getTime() + leadMinutes * 60_000);
	const candidates: ReminderCandidate[] = [];

	const shows = new Map(
		catalog.groups.filter((show) => show.active).map((show) => [show.slug, show])
	);
	const bots = new Map<string, PublicBot>();
	for (const bot of catalog.bots) {
		if (!bots.has(bot.group)) bots.set(bot.group, bot);
	}

	// A scan has one target instant. Reuse the formatted slot across subscribers in each zone.
	const zones = new Map<string, { airing: Set<string>; nextAirTime: string; key: string }>();
	for (const { email, timezone, showSubscriptions } of subscribers) {
		let slot = zones.get(timezone);
		if (!slot) {
			const index = getSlotIndex(target, timezone);
			const airing = new Set<string>();
			for (const channel of catalog.channels) {
				const show = channel.schedule[index];
				if (show) airing.add(show.showSlug);
			}
			slot = {
				airing,
				nextAirTime: formatSlotStart(index, target, timezone),
				key: `${timezone}:${localDateKey(target, timezone)}:${index}`
			};
			zones.set(timezone, slot);
		}

		for (const showSlug of showSubscriptions) {
			if (!slot.airing.has(showSlug)) continue;
			const show = shows.get(showSlug);
			const bot = bots.get(showSlug);
			if (!show || !bot) continue;

			candidates.push({
				email,
				timezone,
				showSlug,
				showName: show.name,
				characterName: bot.name,
				characterGreeting: bot.greeting,
				nextAirTime: slot.nextAirTime,
				slotKey: `${slot.key}:${showSlug}`
			});
		}
	}

	return candidates;
}
