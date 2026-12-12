import type { WindowState } from '$lib/types';
import type { InstalledApp } from '$lib/terminalos';
import { matchWindow } from '$lib/terminalos/apps/app-catalog';

export function deriveDockOpenIds(windows: WindowState[], installedApps: InstalledApp[]): string[] {
	const ids = new Set(windows.map((w) => w.id));
	if (!installedApps.length) return [...ids];

	const owners = new Set<string>();
	for (const id of ids) {
		const match = matchWindow(id);
		if (match) owners.add(match.appId);
	}
	for (const app of installedApps) {
		if (owners.has(app.id)) ids.add(app.id);
	}
	return [...ids];
}
