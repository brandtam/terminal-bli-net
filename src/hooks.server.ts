import { env, waitUntil } from 'cloudflare:workers';
import type { Handle } from '@sveltejs/kit/hooks';

// Kit 3's Cloudflare adapter exposes bindings through cloudflare:workers.
// Keep the existing route contract, including deferred spend settlement.
export const handle: Handle = ({ event, resolve }) => {
	if (event.platform || !event.url.pathname.startsWith('/api/')) return resolve(event);
	return resolve({
		...event,
		platform: { env: env as unknown as App.Platform['env'], context: { waitUntil } }
	});
};
