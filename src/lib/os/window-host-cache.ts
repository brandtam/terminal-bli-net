import type { ResolvedWindow } from './window-host';

// Keep this module free of runtime imports. Manifest dependencies such as
// vcr-prefs must be able to invalidate a resolution without importing the catalog.
export const resolutionCache = new Map<string, ResolvedWindow | null>();

/** Drop the memoized resolution for one window (e.g. a VCR device switch). */
export function invalidateWindow(id: string): void {
	resolutionCache.delete(id);
}
