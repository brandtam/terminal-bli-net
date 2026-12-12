import type { Channel, ChannelSlot, Show } from './types';

function parseTime(timeStr: string): { hours: number; minutes: number } {
	const [h, m] = timeStr.split(':').map(Number);
	return { hours: h, minutes: m };
}

export function formatTimeUntil(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	if (m === 0) return `${h}h`;
	return `${h}h ${m}m`;
}

// Use schedule time even when the browser has a fractional-hour offset.
export function minutesUntilSlotEnd(now: Date, timezone?: string): number {
	return 30 - (localMinutes(now, timezone) % 30);
}

export function formatSlotTime(start: string, duration: number): string {
	const { hours: sh, minutes: sm } = parseTime(start);
	const endTotal = sh * 60 + sm + duration;
	const eh = Math.floor(endTotal / 60) % 24;
	const em = endTotal % 60;

	const fmt = (h: number, m: number) => {
		const ampm = h >= 12 ? 'PM' : 'AM';
		const h12 = ((h + 11) % 12) + 1;
		return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2, '0')}${ampm}`;
	};

	return `${fmt(sh, sm)}–${fmt(eh, em)}`;
}

export function getSlotIndex(now: Date, timezone?: string): number {
	return Math.floor(localMinutes(now, timezone) / 30);
}

// All channels at a given instant share one lookup. Bound the cache to one zone.
let cached:
	{ zone: string; formatter: Intl.DateTimeFormat; instant?: number; minutes: number } | undefined;
function localMinutes(now: Date, zone?: string): number {
	if (!zone) return now.getHours() * 60 + now.getMinutes();
	if (cached?.zone !== zone) {
		cached = {
			zone,
			minutes: 0,
			formatter: new Intl.DateTimeFormat('en-US', {
				hour: '2-digit',
				minute: '2-digit',
				hourCycle: 'h23',
				timeZone: zone
			})
		};
	}
	const instant = now.getTime();
	if (cached.instant !== instant) {
		const parts = cached.formatter.formatToParts(now);
		const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
		const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
		cached.minutes = hour * 60 + minute;
		cached.instant = instant;
	}
	return cached.minutes;
}

export function getCurrentSlot(channel: Channel, now: Date, timezone?: string): ChannelSlot | null {
	const idx = getSlotIndex(now, timezone);
	return channel.schedule[idx] ?? null;
}

export function isShowOnAir(
	showSlug: string,
	channels: Channel[],
	now: Date,
	timezone?: string
): boolean {
	const idx = getSlotIndex(now, timezone);
	return channels.some((ch) => ch.schedule[idx]?.showSlug === showSlug);
}

export function getEpisodePremise(
	showSlug: string,
	season: number,
	episode: number,
	shows: Show[]
): string | null {
	const show = shows.find((s) => s.slug === showSlug);
	const ep = show?.episodes?.find((e) => e.season === season && e.episode === episode);
	return ep?.premise ?? null;
}
