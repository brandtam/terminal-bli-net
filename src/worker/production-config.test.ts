import { readFileSync } from 'node:fs';
import { parse } from 'jsonc-parser';
import { expect, it } from 'vitest';

it('requires Turnstile and explicit safe moderation settings for deployment', () => {
	const config = parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'));
	expect(config.secrets.required).toContain('TURNSTILE_SECRET');
	expect(config.vars.PUBLIC_TURNSTILE_SITE_KEY.trim()).not.toBe('');
	expect(config.vars).not.toHaveProperty('TURNSTILE_SECRET');
	expect(['live', 'hold']).toContain(config.vars.DIALER_MODERATION);
	if (config.vars.DIALER_MODERATION === 'live') {
		expect(config.secrets.required).toContain('ANTHROPIC_API_KEY');
		expect(config.vars.DIALER_MODERATION_DAILY_CAP).toMatch(/^[1-9]\d*$/);
	}
});
