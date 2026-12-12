/// <reference types="@cloudflare/vitest-plugin/types" />
import { env as rawEnv } from 'cloudflare:workers';
import type { D1Migration } from '@cloudflare/vitest-plugin';
import type { DialerBoardNode } from '../board-node';

/**
 * The bindings test/wrangler.jsonc provides, typed. The pool types `env` as
 * the global `Cloudflare.Env`; augmenting that global would force DIALER_*
 * onto every worker env in the repo, so this project casts locally instead.
 */
export interface DialerTestEnv {
	DIALER_DB: D1Database;
	DIALER_FILES: R2Bucket;
	DIALER_BOARD_NODE: DurableObjectNamespace<DialerBoardNode>;
	TEST_MIGRATIONS: D1Migration[];
}

export const env = rawEnv as unknown as DialerTestEnv;
