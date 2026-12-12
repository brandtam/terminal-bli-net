import type { ReminderAgent, SpendLedgerDO } from '../src/index';

// Bindings provided to the local Worker by the Vitest plugin.
declare global {
	namespace Cloudflare {
		interface Env {
			REMINDER_AGENT: DurableObjectNamespace<ReminderAgent>;
			SPEND_LEDGER_DO: DurableObjectNamespace<SpendLedgerDO>;
			EMAIL_SECRET: string;
			REMINDER_CONTENT_URL: string;
			REMINDER_LEAD_MINUTES: string;
			DAILY_SPEND_CAP_USD: string;
			DAILY_REQUEST_CAP: string;
			ANTHROPIC_MONTHLY_SPEND_CAP: string;
			OPENAI_MONTHLY_SPEND_CAP: string;
		}
	}
}
