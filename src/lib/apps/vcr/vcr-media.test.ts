import { afterEach, describe, it, expect, vi } from 'vitest';
import { pickPlayableFile, downloadUrl, resolvePlayableUrl } from './vcr-media';

describe('pickPlayableFile', () => {
	it('prefers h.264 over every other format', () => {
		const files = [
			{ name: 'show.ogv', format: 'Ogg Video' },
			{ name: 'show_512.mp4', format: '512Kb MPEG4' },
			{ name: 'show.mp4', format: 'h.264' }
		];
		expect(pickPlayableFile(files)).toBe('show.mp4');
	});

	it('falls down the priority order when higher formats are missing', () => {
		const files = [
			{ name: 'show.ogv', format: 'Ogg Video' },
			{ name: 'show_256.mp4', format: '256Kb MPEG4' },
			{ name: 'show_512.mp4', format: '512Kb MPEG4' }
		];
		expect(pickPlayableFile(files)).toBe('show_512.mp4');
	});

	it('picks Ogg Video as the last resort', () => {
		const files = [
			{ name: 'show.mpg', format: 'MPEG2' },
			{ name: 'show.ogv', format: 'Ogg Video' }
		];
		expect(pickPlayableFile(files)).toBe('show.ogv');
	});

	it('returns null when only non-playable formats are present', () => {
		const files = [
			{ name: 'show.mpg', format: 'MPEG2' },
			{ name: 'show.srt', format: 'SubRip' },
			{ name: 'thumb.jpg', format: 'Thumbnail' }
		];
		expect(pickPlayableFile(files)).toBeNull();
	});

	it('returns null for an empty file list', () => {
		expect(pickPlayableFile([])).toBeNull();
	});
});

describe('downloadUrl', () => {
	it('encodes spaces in the file name', () => {
		expect(downloadUrl('MyItem', 'A Show.mp4')).toBe(
			'https://archive.org/download/MyItem/A%20Show.mp4'
		);
	});

	it('encodes each path segment but preserves the slash separators', () => {
		expect(downloadUrl('Alf', 'Alf/Season 01/ALF - S01E01 SDTV.mp4')).toBe(
			'https://archive.org/download/Alf/Alf/Season%2001/ALF%20-%20S01E01%20SDTV.mp4'
		);
	});

	it('leaves a simple name untouched', () => {
		expect(downloadUrl('Item', 'video.mp4')).toBe('https://archive.org/download/Item/video.mp4');
	});
});

describe('resolvePlayableUrl', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const episode = { id: 'test', title: 'Test', year: 1990, description: '', archiveId: 'Test' };

	it.each(['headers', 'body'])(
		'abandons stalled %s and retries on the next PLAY',
		async (stage) => {
			vi.useFakeTimers();
			const tape = { ...episode, archiveId: 'Stall-' + stage };
			const fetch = vi
				.fn()
				.mockImplementationOnce((_url: string, options?: RequestInit) => {
					const stalled = () =>
						new Promise((_, reject) =>
							options?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
						);
					return stage === 'headers' ? stalled() : { ok: true, json: stalled };
				})
				.mockResolvedValueOnce(Response.json({ files: [{ format: 'h.264', name: 'ok.mp4' }] }));
			vi.stubGlobal('fetch', fetch);
			const pending = Promise.all([resolvePlayableUrl(tape), resolvePlayableUrl(tape)]);
			await vi.advanceTimersByTimeAsync(10000);
			expect(await Promise.race([pending, Promise.resolve('still pending')])).toEqual([null, null]);
			expect(await resolvePlayableUrl(tape)).toBe(downloadUrl(tape.archiveId, 'ok.mp4'));
			expect(fetch).toHaveBeenCalledTimes(2);
		}
	);

	it('shares cue and play requests and skips invalid metadata entries', async () => {
		const fetch = vi.fn().mockResolvedValue(
			Response.json({
				files: [
					null,
					{ format: 'h.264', name: 7 },
					{ format: 'h.264', name: '../other.mp4' },
					{ format: '512Kb MPEG4', name: 'clip.mp4' }
				]
			})
		);
		vi.stubGlobal('fetch', fetch);
		const url = 'https://archive.org/download/Test/clip.mp4';
		expect(await Promise.all([resolvePlayableUrl(episode), resolvePlayableUrl(episode)])).toEqual([
			url,
			url
		]);
		expect(await resolvePlayableUrl(episode)).toBe(url);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('retries failed and malformed responses but caches a valid empty list', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(Response.json({}))
			.mockResolvedValueOnce(Response.json({ files: [] }));
		vi.stubGlobal('fetch', fetch);
		for (let i = 0; i < 4; i++) {
			expect(await resolvePlayableUrl({ ...episode, archiveId: 'Empty' })).toBeNull();
		}
		expect(fetch).toHaveBeenCalledTimes(3);
	});
});
