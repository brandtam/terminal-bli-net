const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

interface TurnstileRenderOptions {
	sitekey: string;
	callback: (token: string) => void;
	'error-callback'?: () => void;
	'timeout-callback'?: () => void;
}

interface TurnstileApi {
	render(el: HTMLElement, options: TurnstileRenderOptions): string;
	remove(widgetId: string): void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

let scriptPromise: Promise<void> | null = null;

// Bound the script fetch. Interactive challenges have their own timeout.
export const SCRIPT_TIMEOUT_MS = 15_000;

function loadScript(): Promise<void> {
	if (window.turnstile) return Promise.resolve();
	if (scriptPromise) return scriptPromise;

	scriptPromise = new Promise<void>((resolve, reject) => {
		const script = document.createElement('script');
		const fail = (message: string) => {
			scriptPromise = null;
			script.remove();
			reject(new Error(message));
		};
		const deadline = setTimeout(() => fail('Turnstile script timed out'), SCRIPT_TIMEOUT_MS);
		script.src = SCRIPT_URL;
		script.async = true;
		script.defer = true;
		script.onload = () => {
			clearTimeout(deadline);
			resolve();
		};
		script.onerror = () => {
			clearTimeout(deadline);
			fail('Turnstile script failed to load');
		};
		document.head.appendChild(script);
	});
	return scriptPromise;
}

export async function getTurnstileToken(siteKey: string | undefined): Promise<string | null> {
	if (!siteKey) return null;
	await loadScript();
	const turnstile = window.turnstile;
	if (!turnstile) return null;

	const container = document.createElement('div');
	container.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:9999';
	document.body.appendChild(container);
	let widgetId: string | undefined;
	try {
		return await new Promise<string>((resolve, reject) => {
			widgetId = turnstile.render(container, {
				sitekey: siteKey,
				callback: resolve,
				'error-callback': () => reject(new Error('Turnstile challenge failed')),
				'timeout-callback': () => reject(new Error('Turnstile challenge timed out'))
			});
		});
	} finally {
		try {
			if (widgetId) turnstile.remove(widgetId);
		} catch {
			// The widget may have already removed itself.
		}
		container.remove();
	}
}
