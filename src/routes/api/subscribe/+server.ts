import { hourlyRateWindow } from '$lib/server/spend';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { readSubscription, type SubscribePayload } from '$lib/server/subscription';
import { loadPublicContentCatalog } from '$lib/server/content-catalog';

const DEFAULT_SUBSCRIBE_RATE_LIMIT_PER_HOUR = 5;

interface SubscribeRouteEnv {
	KV: KVNamespace;
	REMINDER_SERVICE?: Fetcher;
	REMINDER_SUBSCRIBE_RATE_LIMIT_PER_HOUR?: string;
}

function validateKnownShows(shows: string[]): void {
	const catalog = loadPublicContentCatalog();
	const knownShowSlugs = new Set(catalog.groups.map((show) => show.slug));
	for (const show of shows) {
		if (!knownShowSlugs.has(show)) {
			throw error(400, `show "${show}" not found`);
		}
	}
}

function resolveSubscribeRateLimit(raw: string | undefined): number {
	if (!raw) return DEFAULT_SUBSCRIBE_RATE_LIMIT_PER_HOUR;
	const parsed = Number.parseInt(raw, 10);
	if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_SUBSCRIBE_RATE_LIMIT_PER_HOUR;
	return parsed;
}

async function enforceSubscribeRateLimit(env: SubscribeRouteEnv, ip: string): Promise<void> {
	const limit = resolveSubscribeRateLimit(env.REMINDER_SUBSCRIBE_RATE_LIMIT_PER_HOUR);
	if (limit === 0) return;

	const { key, expirationTtl } = hourlyRateWindow('subscribe-rate', ip);
	const raw = await env.KV.get(key);
	const parsedCurrent = raw ? Number.parseInt(raw, 10) : 0;
	const current = Number.isFinite(parsedCurrent) && parsedCurrent >= 0 ? parsedCurrent : 0;
	if (current >= limit) {
		throw error(
			429,
			`Rate limit exceeded (${limit} subscription attempts/hour). Please wait and try again.`
		);
	}

	await env.KV.put(key, String(current + 1), { expirationTtl });
}

export const POST: RequestHandler = async ({ request, platform, getClientAddress }) => {
	const env = platform?.env;
	if (!env?.REMINDER_SERVICE) {
		throw error(503, 'Reminder service is not configured');
	}
	if (!env.KV) {
		throw error(503, 'Subscription rate limit storage is not configured');
	}

	await enforceSubscribeRateLimit(env, getClientAddress());

	let payload: SubscribePayload;
	try {
		payload = await readSubscription(request);
	} catch (err) {
		throw error(400, err instanceof Error ? err.message : 'Invalid subscription request');
	}
	validateKnownShows(payload.shows);
	const upstream = await env.REMINDER_SERVICE.fetch('https://reminder.internal/subscribe', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(payload)
	});

	if (!upstream.ok) {
		let message = 'Reminder service rejected the subscription';
		try {
			const upstreamBody = (await upstream.json()) as { error?: unknown };
			if (typeof upstreamBody.error === 'string') message = upstreamBody.error;
		} catch {
			// Keep the generic message when the service returns non-JSON.
		}
		throw error(upstream.status >= 500 ? 502 : upstream.status, message);
	}

	return new Response(upstream.body, {
		status: upstream.status,
		headers: {
			'content-type': upstream.headers.get('content-type') ?? 'application/json'
		}
	});
};
