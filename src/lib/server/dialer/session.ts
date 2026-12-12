/// <reference types="@cloudflare/workers-types" />
/**
 * Opaque bearer sessions (architecture item 4): 32 random bytes base64url; D1
 * stores only the SHA-256, so a leaked database can't mint valid tokens.
 * 30-day sliding expiry, bumped at most once a day so a busy caller doesn't
 * write on every request. The client keeps the token outside portable progress.
 */
import { epochSeconds } from './auth';
import { bytesToBase64Url, sha256Base64Url } from './encoding';

const SESSION_TTL_S = 30 * 24 * 60 * 60;
const BUMP_INTERVAL_S = 24 * 60 * 60;
const TOKEN_BYTES = 32;

// Old hashes may correspond to credentials in portable backups. Never accept
// or renew those rows. They expire through the normal session sweep.
function sessionDigest(token: string) {
	return sha256Base64Url('dialer:device:v2:' + token);
}

export interface MintedSession {
	token: string;
	expiresAt: number;
}

export async function mintSession(
	db: D1Database,
	handle: string,
	now: Date
): Promise<MintedSession> {
	const token = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
	const nowS = epochSeconds(now);
	const expiresAt = nowS + SESSION_TTL_S;
	await db
		.prepare(
			'INSERT INTO sessions (token_hash, handle, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)'
		)
		.bind(await sessionDigest(token), handle, nowS, expiresAt)
		.run();
	return { token, expiresAt };
}

/** The handle the token belongs to, or null. Slides expiry (max once/day). */
export async function validateSession(
	db: D1Database,
	token: string,
	now: Date
): Promise<string | null> {
	if (!token) return null;
	const tokenHash = await sessionDigest(token);
	const row = await db
		.prepare('SELECT handle, expires_at FROM sessions WHERE token_hash = ?1')
		.bind(tokenHash)
		.first<{ handle: string; expires_at: number }>();

	const nowS = epochSeconds(now);
	if (!row || row.expires_at <= nowS) return null;

	if (row.expires_at < nowS + SESSION_TTL_S - BUMP_INTERVAL_S) {
		await db
			.prepare('UPDATE sessions SET expires_at = ?1 WHERE token_hash = ?2')
			.bind(nowS + SESSION_TTL_S, tokenHash)
			.run();
	}
	return row.handle;
}

/** A random, single-upgrade credential. Only its digest crosses into D1. */
export async function mintSocketTicket(
	db: D1Database,
	board: string,
	token: string,
	now: Date
): Promise<string | null> {
	if (!(await validateSession(db, token, now))) return null;
	const ticket = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
	const nowS = epochSeconds(now);
	const [, insert] = await db.batch([
		db.prepare('DELETE FROM socket_tickets WHERE expires_at <= ?1').bind(nowS),
		db
			.prepare(
				`INSERT INTO socket_tickets(ticket_hash, session_hash, board, expires_at)
			SELECT ?1, token_hash, ?2, ?3 FROM sessions WHERE token_hash = ?4 AND expires_at > ?5`
			)
			.bind(await sha256Base64Url(ticket), board, nowS + 30, await sessionDigest(token), nowS)
	]);
	return insert.meta.changes === 1 ? ticket : null;
}

/** Claim atomically and check the issuing session again at upgrade time. */
export async function consumeSocketTicket(
	db: D1Database,
	board: string,
	ticket: string,
	now: Date
): Promise<string | null> {
	if (!ticket) return null;
	const row = await db
		.prepare(
			`DELETE FROM socket_tickets
		WHERE ticket_hash = ?1 AND board = ?2 AND expires_at > ?3
		RETURNING (SELECT handle FROM sessions WHERE token_hash = socket_tickets.session_hash AND expires_at > ?3) AS handle`
		)
		.bind(await sha256Base64Url(ticket), board, epochSeconds(now))
		.first<{ handle: string | null }>();
	return row?.handle ?? null;
}
