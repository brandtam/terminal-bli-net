import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { verifyTurnstileTokenResult } from '$lib/server/turnstile';
import { registerCaller } from '$lib/server/dialer/auth';
import { mintSession } from '$lib/server/dialer/session';
import { dialerEnv } from '$lib/server/dialer/guard';

interface RegisterBody {
	handle?: string;
	password?: string;
	turnstileToken?: string;
	questionnaire?: unknown;
}

/** Require fresh Turnstile proof for each registration outside keyless development. */
export const POST: RequestHandler = async ({ request, platform, getClientAddress }) => {
	const env = dialerEnv(platform);

	let body: RegisterBody;
	try {
		body = (await request.json()) as RegisterBody;
	} catch {
		throw error(400, 'BAD REQUEST');
	}

	if (!env.TURNSTILE_SECRET?.trim()) {
		if (!import.meta.env.DEV) throw error(503, 'REGISTRATION UNAVAILABLE');
	} else {
		const verdict = await verifyTurnstileTokenResult(
			env.TURNSTILE_SECRET,
			body.turnstileToken ?? '',
			getClientAddress()
		);
		if (verdict === 'invalid') throw error(403, 'REGISTRATION REFUSED');
		if (verdict === 'unavailable') {
			throw error(503, 'REGISTRATION UNAVAILABLE');
		}
	}

	const now = new Date();
	const result = await registerCaller(
		env.DIALER_DB,
		body.handle ?? '',
		body.password ?? '',
		body.questionnaire === undefined ? null : JSON.stringify(body.questionnaire),
		now
	);

	if (!result.ok) {
		if (result.reason === 'taken') throw error(409, 'HANDLE ALREADY IN USE');
		if (result.reason === 'invalid-password') throw error(400, 'PASSWORD MUST BE 4-64 CHARS');
		if (result.reason === 'invalid-questionnaire') throw error(400, 'QUESTIONNAIRE TOO LONG');
		throw error(400, 'HANDLE MUST BE 2-16 CHARS: A-Z 0-9 . -');
	}

	const session = await mintSession(env.DIALER_DB, result.handle, now);
	return json({ handle: result.handle, token: session.token, expiresAt: session.expiresAt });
};
