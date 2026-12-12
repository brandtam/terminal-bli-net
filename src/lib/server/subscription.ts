import { readRequestJson } from './request-json';

const MAX_SUBSCRIPTIONS = 50;

export interface SubscribePayload {
	email: string;
	timezone: string;
	shows: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateEmail(raw: unknown): string {
	if (typeof raw !== 'string') {
		throw new Error('email is required');
	}
	const email = raw.trim().toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		throw new Error('email is invalid');
	}
	return email;
}

export function validateTimezone(raw: unknown): string {
	if (typeof raw !== 'string' || raw.trim() === '') {
		throw new Error('timezone is required');
	}
	const timezone = raw.trim();
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(0));
	} catch {
		throw new Error(`timezone "${timezone}" is invalid`);
	}
	return timezone;
}

function validateShows(raw: unknown): string[] {
	if (!Array.isArray(raw)) {
		throw new Error('shows must be an array');
	}
	const shows = raw.map((show) => (typeof show === 'string' ? show.trim() : '')).filter(Boolean);
	if (shows.length === 0) {
		throw new Error('shows must include at least one show');
	}
	if (shows.length > MAX_SUBSCRIPTIONS) {
		throw new Error(`shows exceeds max of ${MAX_SUBSCRIPTIONS}`);
	}
	return [...new Set(shows)];
}

export function parseSubscribePayload(raw: unknown): SubscribePayload {
	if (!isRecord(raw)) {
		throw new Error('Request body must be a JSON object');
	}
	return {
		email: validateEmail(raw.email),
		timezone: validateTimezone(raw.timezone),
		shows: validateShows(raw.shows)
	};
}

export async function readSubscription(request: Request): Promise<SubscribePayload> {
	let raw: unknown;
	try {
		raw = await readRequestJson(request);
	} catch {
		throw new Error('Invalid JSON body');
	}
	return parseSubscribePayload(raw);
}
