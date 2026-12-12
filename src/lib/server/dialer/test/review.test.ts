import { afterEach, expect, it, vi } from 'vitest';
import { env } from './env';
import { registerCaller } from '../auth';
import { dialerNightly } from '../cron';
import { moderateText, reviewFile, reviewPost } from '../moderation';
import { createPost, createTopic, listTopics } from '../topics';
import {
	listFiles,
	setFileVisible,
	uploadImageFile,
	uploadTextFile,
	UPLOAD_CREDITS
} from '../files';
import { pngFixture } from './png-fixture';

const db = env.DIALER_DB;
const live = {
	DIALER_DB: db,
	DIALER_FILES: env.DIALER_FILES,
	DIALER_MODERATION: 'live',
	ANTHROPIC_API_KEY: 'fixture'
};
const now = new Date('2026-07-12T12:00:00Z');
const board = 'foundry';

afterEach(() => vi.unstubAllGlobals());

async function credits(handle: string) {
	return db
		.prepare('SELECT ratio_credits FROM callers WHERE handle = ?1')
		.bind(handle)
		.first<number>('ratio_credits');
}

it('reviews the same stored title and body after an outage and keeps unsupported files hidden', async () => {
	const handle = 'NIGHTREVIEW';
	await registerCaller(db, handle, 'password', null, now);
	const topic = await createTopic(
		db,
		board,
		handle,
		{ section: 'demo-den', title: 'Bad   title', body: 'clean\r\nbody' },
		now,
		true
	);
	const image = await uploadImageFile(
		db,
		env.DIALER_FILES,
		board,
		handle,
		{ name: 'PIXEL.PNG', bytes: pngFixture() },
		now
	);
	const long = await uploadTextFile(
		db,
		board,
		handle,
		{ name: 'BIG.TXT', kind: 'txt', body: 'a'.repeat(6000) + 'bad tail' },
		now
	);
	const short = await uploadTextFile(
		db,
		board,
		handle,
		{ name: 'ok.txt', kind: 'txt', body: 'safe\r\ntext' },
		now
	);
	if (!topic.ok || !image.ok || !long.ok || !short.ok) throw new Error('setup failed');

	expect(
		await createPost(
			db,
			board,
			topic.topicId,
			handle,
			'reply',
			new Date(now.getTime() + 61000),
			true
		)
	).toEqual({ ok: false, reason: 'no-topic' });
	const inputs: string[] = [];
	const provider = vi.fn(async (_url: string, init: RequestInit) => {
		const input = JSON.parse(String(init.body)).messages[0].content;
		inputs.push(input);
		if (inputs.length === 1) return new Response(null, { status: 503 });
		return Response.json({
			content: [{ type: 'text', text: input.includes('Bad title') ? 'REJECT' : 'OK' }]
		});
	});
	vi.stubGlobal('fetch', provider);
	expect(await reviewFile(live, image.id, now)).toBe('unavailable');
	expect(await reviewFile(live, long.id, now)).toBe('unavailable');
	expect(provider).not.toHaveBeenCalled();
	expect(await reviewPost(live, topic.postId, now)).toBe('unavailable');
	await dialerNightly(live);
	await dialerNightly(live);
	expect(inputs).toHaveLength(3);
	expect(inputs[0]).toContain('Bad title\nclean\nbody');
	expect(inputs[1]).toBe(inputs[0]);
	expect(inputs[2]).toContain('OK.TXT\nsafe\ntext');
	expect((await listTopics(db, board)).some((t) => t.id === topic.topicId)).toBe(false);
	expect(
		await db.prepare('SELECT id FROM topics WHERE id = ?1').bind(topic.topicId).first()
	).toBeNull();
	expect(
		(await listFiles(db, board)).filter((f) => f.uploader === handle).map((f) => f.id)
	).toEqual([short.id]);
	expect(
		await db
			.prepare(
				'SELECT COUNT(*) AS n FROM files WHERE uploader = ?1 AND flagged = 1 AND deleted_at IS NULL'
			)
			.bind(handle)
			.first('n')
	).toBe(2);
	expect(await credits(handle)).toBe(3 + UPLOAD_CREDITS);
});

it('rolls back an interrupted approval and pays once across competing retries', async () => {
	const handle = 'RETRYFILE';
	await registerCaller(db, handle, 'password', null, now);
	const file = await uploadTextFile(
		db,
		board,
		handle,
		{ name: 'RETRY.TXT', kind: 'txt', body: 'test' },
		now
	);
	if (!file.ok) throw new Error('setup failed');
	await db
		.prepare(
			`CREATE TRIGGER interrupt_approval BEFORE UPDATE OF flagged ON files
		WHEN OLD.uploader = 'RETRYFILE' BEGIN SELECT RAISE(ABORT, 'interrupted'); END`
		)
		.run();
	try {
		await expect(setFileVisible(db, file.id)).rejects.toThrow(/interrupted/);
		expect(await credits(handle)).toBe(3);
		expect(
			await db.prepare('SELECT flagged FROM files WHERE id = ?1').bind(file.id).first('flagged')
		).toBe(1);
	} finally {
		await db.prepare('DROP TRIGGER interrupt_approval').run();
	}
	await Promise.all([setFileVisible(db, file.id), setFileVisible(db, file.id)]);
	expect(await credits(handle)).toBe(3 + UPLOAD_CREDITS);
	expect((await listFiles(db, board)).some((f) => f.id === file.id)).toBe(true);
});

it('stops incrementing the D1 counter when the live review budget is exhausted', async () => {
	const key = 'moderation-calls:' + new Date().toISOString().slice(0, 10);
	await db.prepare('DELETE FROM meta WHERE key = ?1').bind(key).run();
	const provider = vi.fn(async () => Response.json({ content: [{ type: 'text', text: 'OK' }] }));
	vi.stubGlobal('fetch', provider);
	const limited = { ...live, DIALER_MODERATION_DAILY_CAP: '1' };
	expect(await moderateText(limited, 'post', 'one')).toBe('ok');
	expect(await moderateText(limited, 'post', 'two')).toBe('unavailable');
	expect(provider).toHaveBeenCalledOnce();
	expect(await db.prepare('SELECT value FROM meta WHERE key = ?1').bind(key).first('value')).toBe(
		1
	);
});
