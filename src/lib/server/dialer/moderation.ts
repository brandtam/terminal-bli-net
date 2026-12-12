/// <reference types="@cloudflare/workers-types" />
/**
 * Kit-free so the Worker cron and SvelteKit routes can share one policy.
 * Only complete, bounded text goes to the provider. Unsupported content
 * stays hidden without consuming calls or blocking the nightly queue.
 */
import { setFileVisible, softDeleteFile } from './files';
import { setPostVisible, softDeletePost } from './topics';

export type ModerationVerdict = 'ok' | 'reject' | 'unavailable';
export type ModerationMode = 'open' | 'live' | 'hold';

export interface ModerationEnv {
	ANTHROPIC_API_KEY?: string;
	/** 'open' (local only) | 'live' | 'hold' (default) — see the module comment. */
	DIALER_MODERATION?: string;
	/** Max LLM calls per UTC day in live mode; default below, 0 is a valid off. */
	DIALER_MODERATION_DAILY_CAP?: string;
	/** Optional model override; defaults to the cheap fixed-cost pick below. */
	DIALER_MODERATION_MODEL?: string;
	/** Required for live calls. */
	DIALER_DB?: D1Database;
}

const DEFAULT_MODEL = 'claude-haiku-4-5-20251001';
const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
/** Post bodies cap at 4000 chars; this bound covers title+body with headroom. */
const MAX_INPUT_CHARS = 6000;
const MAX_OUTPUT_TOKENS = 8;
const TIMEOUT_MS = 10_000;
const DEFAULT_DAILY_CAP = 300;

/** Resolve the switch; missing and unrecognised settings hold writes. */
export function moderationMode(env: Pick<ModerationEnv, 'DIALER_MODERATION'>): ModerationMode {
	const value = env.DIALER_MODERATION?.trim().toLowerCase();
	if (value === 'open' && import.meta.env?.DEV) return 'open';
	return value === 'live' ? 'live' : 'hold';
}

/**
 * Count this call against today's cap; true = over, refuse the LLM call.
 * The slot is taken before the fetch so a burst can't overshoot the cap.
 * Counter rows are keyed by UTC date; the nightly cron prunes stale days.
 */
async function overDailyCap(env: ModerationEnv): Promise<boolean> {
	if (!env.DIALER_DB) return true;
	const raw = Number(env.DIALER_MODERATION_DAILY_CAP);
	const cap = Number.isInteger(raw) && raw >= 0 ? raw : DEFAULT_DAILY_CAP;
	if (cap === 0) return true;
	const key = `moderation-calls:${new Date().toISOString().slice(0, 10)}`;
	const row = await env.DIALER_DB.prepare(
		`INSERT INTO meta (key, value) VALUES (?1, 1)
		 ON CONFLICT(key) DO UPDATE SET value = value + 1 WHERE value < ?2
		 RETURNING value`
	)
		.bind(key, cap)
		.first<{ value: number }>();
	return (row?.value ?? Infinity) > cap;
}

const SYSTEM_PROMPT = `You moderate user posts on a public retro-computing bulletin board that is \
part of a game. Players are in character as 1987 BBS callers; period slang, \
mild profanity, in-fiction rumors, and fake phone numbers in the 555 exchange \
are all fine and expected.

REJECT content that contains: harassment or hate toward real people or \
groups; sexual content; real personal information (real phone numbers, \
addresses, full names presented as real); instructions for real-world harm, \
fraud, or crime; links or spam/advertising; or attempts to solicit contact \
off the board.

Reply with exactly one word: OK or REJECT.`;

/**
 * Judge one piece of user text. `label` names the surface for the model
 * ("post", "file upload") — cheap context that sharpens borderline calls.
 */
export async function moderateText(
	env: ModerationEnv,
	label: string,
	text: string
): Promise<ModerationVerdict> {
	const mode = moderationMode(env);
	if (mode === 'open') return 'ok';
	if (
		mode === 'hold' ||
		text.length > MAX_INPUT_CHARS * 2 ||
		(text.length > MAX_INPUT_CHARS && Array.from(text).length > MAX_INPUT_CHARS)
	)
		return 'unavailable';

	const apiKey = env.ANTHROPIC_API_KEY;
	if (!apiKey) return 'unavailable';

	try {
		if (await overDailyCap(env)) {
			console.error('[dialer moderation] daily call budget unavailable');
			return 'unavailable';
		}
		const response = await fetch(API_URL, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-api-key': apiKey,
				'anthropic-version': API_VERSION
			},
			body: JSON.stringify({
				model: env.DIALER_MODERATION_MODEL || DEFAULT_MODEL,
				max_tokens: MAX_OUTPUT_TOKENS,
				temperature: 0,
				system: SYSTEM_PROMPT,
				messages: [{ role: 'user', content: `${label}:\n${text}` }]
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!response.ok) {
			console.error('[dialer moderation] API answered', response.status);
			return 'unavailable';
		}
		const data = (await response.json()) as { content?: { type: string; text?: string }[] };
		const verdict = data.content
			?.find((block) => block.type === 'text')
			?.text?.trim()
			.toUpperCase();
		if (verdict === 'OK') return 'ok';
		if (verdict === 'REJECT') return 'reject';
		console.error('[dialer moderation] unparseable verdict', verdict);
		return 'unavailable';
	} catch (err) {
		console.error('[dialer moderation] seam down', err);
		return 'unavailable';
	}
}

type ReviewEnv = ModerationEnv & { DIALER_DB: D1Database };

// Review the normalized content as stored, for both new writes and retries.
const pendingPosts = `SELECT p.id, t.title, p.body FROM posts p JOIN topics t ON t.id = p.topic_id
	WHERE p.flagged = 1 AND p.canon = 0 AND p.deleted_at IS NULL`;
const pendingFiles = `SELECT id, name, kind, body_text FROM files
	WHERE flagged = 1 AND canon = 0 AND deleted_at IS NULL`;
type Post = { id: number; title: string; body: string };
type Upload = { id: string; name: string; kind: string; body_text: string | null };

export async function reviewPost(
	env: ReviewEnv,
	target: number | Post,
	now: Date
): Promise<ModerationVerdict> {
	const db = env.DIALER_DB;
	const post =
		typeof target === 'number'
			? await db.prepare(`${pendingPosts} AND p.id = ?1`).bind(target).first<Post>()
			: target;
	if (!post) return 'unavailable';
	const verdict = await moderateText(
		env,
		'BBS post (topic title, then body)',
		`${post.title}\n${post.body}`
	);
	if (verdict === 'ok') await setPostVisible(db, post.id);
	if (verdict === 'reject') await softDeletePost(db, post.id, now);
	return verdict;
}

export async function reviewFile(
	env: ReviewEnv,
	target: string | Upload,
	now: Date
): Promise<ModerationVerdict> {
	const db = env.DIALER_DB;
	const file =
		typeof target === 'string'
			? await db.prepare(`${pendingFiles} AND id = ?1`).bind(target).first<Upload>()
			: target;
	if (!file) return 'unavailable';
	const textFile = (file.kind === 'txt' || file.kind === 'md') && file.body_text !== null;
	if (!textFile && moderationMode(env) !== 'open') return 'unavailable';
	const verdict = await moderateText(
		env,
		'BBS file upload',
		`${file.name}\n${file.body_text ?? ''}`
	);
	if (verdict === 'ok') await setFileVisible(db, file.id);
	if (verdict === 'reject') await softDeleteFile(db, file.id, now);
	return verdict;
}

export async function reauditFlagged(env: ReviewEnv, now: Date, limit: number): Promise<void> {
	const db = env.DIALER_DB;
	const posts = await db
		.prepare(`${pendingPosts} ORDER BY p.created_at, p.id LIMIT ?1`)
		.bind(limit)
		.all<Post>();
	for (const post of posts.results) {
		if ((await reviewPost(env, post, now)) === 'unavailable') return;
	}

	// Exclude unsupported files before LIMIT so they cannot starve later work.
	// SQLite length(text) and Array.from both count Unicode code points.
	const files = await db
		.prepare(
			`${pendingFiles}
		AND kind IN ('txt', 'md') AND length(name) + 1 + length(body_text) <= ?1
		ORDER BY created_at, id LIMIT ?2`
		)
		.bind(MAX_INPUT_CHARS, limit)
		.all<Upload>();
	for (const file of files.results) {
		if ((await reviewFile(env, file, now)) === 'unavailable') return;
	}
}
