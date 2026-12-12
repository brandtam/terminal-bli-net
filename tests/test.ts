import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function loadDesktop(page: Page) {
	await page.goto('/');
	await expect(page.locator('.menubar')).toBeVisible();
}

async function closeWelcome(page: Page) {
	const welcome = page.locator('.window:has(.title:has-text("Welcome"))');
	if (await welcome.isVisible()) {
		await welcome.locator('.window-btn.close').click();
	}
}

async function openTerminalHD(page: Page) {
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await expect(page.locator('.window .title:has-text("Terminal HD")')).toBeVisible();
}

async function openFinderFolder(page: Page, name: string) {
	await page.dblclick(`.finder-item:has-text("${name}")`);
	await expect(page.locator(`.window .title:has-text("${name}")`)).toBeVisible();
}

async function openComputerStore(page: Page) {
	await page.locator('.dock-item[title="Computer Store"]').click();
	await expect(page.locator('.window .title:has-text("Computer Store")')).toBeVisible();
}

async function openMyShelf(page: Page) {
	await page.locator('.dock-item[title="My Shelf"]').click();
	await expect(page.locator('.window .title:has-text("My Shelf")')).toBeVisible();
}

async function purchaseStoreApp(page: Page, appId: string, category: string) {
	await openComputerStore(page);
	await page.getByTestId(`store-hotspot-${category}`).click();
	await page.getByTestId(`store-box-${appId}`).first().click();
	await page.getByTestId(`store-add-${appId}`).click();
	await page.getByRole('button', { name: /CART/ }).click();
	await expect(page.getByTestId('store-ring-up')).toBeEnabled();
	await page.getByTestId('store-ring-up').click();
	await expect(page.getByTestId('store-receipt')).toBeVisible();
	await page.getByTestId('store-leave').click();
	await expect(page.locator('.window .title:has-text("Computer Store")')).not.toBeVisible();
}

async function installShelfApp(page: Page, appId: string) {
	await openMyShelf(page);
	await expect(page.getByTestId(`shelf-item-${appId}`)).toBeVisible();
	await page.getByTestId(`shelf-install-${appId}`).click();
	await expect(page.getByRole('alertdialog')).toContainText('Installing');
	await expect(page.getByRole('alertdialog')).not.toBeVisible({ timeout: 5000 });
	await expect(page.getByTestId(`shelf-uninstall-${appId}`)).toBeVisible();
}

async function waitForManifestText(page: Page, text: string) {
	await page.waitForFunction(
		(value) => window.localStorage.getItem('terminalos.manifest')?.includes(value),
		text,
		{ timeout: 5000 }
	);
}

test('desktop loads with menu bar', async ({ page }) => {
	await loadDesktop(page);
	await expect(page.locator('.menubar')).toContainText('Welcome');
});

test('first visit opens Welcome, not TV Guide', async ({ page }) => {
	await loadDesktop(page);
	await expect(page.locator('.window .title:has-text("Welcome")')).toBeVisible();
});

test('desktop icons render with alias badges', async ({ page }) => {
	await loadDesktop(page);
	await expect(page.locator('.desktop-icon:has-text("Terminal HD")')).toBeVisible();
	const icons = page.locator('.desktop-icon');
	const count = await icons.count();
	expect(count).toBeGreaterThan(0);

	const aliasIcons = page.locator('.desktop-icon.alias');
	const aliasCount = await aliasIcons.count();
	expect(aliasCount).toBeGreaterThanOrEqual(2);

	const terminalHD = page.locator('.desktop-icon:has-text("Terminal HD")');
	await expect(terminalHD).not.toHaveClass(/alias/);

	const trash = page.locator('.desktop-icon:has-text("Trash")');
	await expect(trash).not.toHaveClass(/alias/);
});

test('no README.txt or Pricing.txt on desktop', async ({ page }) => {
	await loadDesktop(page);
	await expect(page.locator('.desktop-icon:has-text("Terminal HD")')).toBeVisible();
	await expect(page.locator('.desktop-icon:has-text("README")')).not.toBeVisible();
	await expect(page.locator('.desktop-icon:has-text("Pricing")')).not.toBeVisible();
});

test('system menu shows System Preferences, not Tweaks', async ({ page }) => {
	await loadDesktop(page);
	await page.click('.apple.menu-item');
	await page.waitForTimeout(300);
	const dropdown = page.locator('.dropdown');
	await expect(dropdown).toBeVisible();
	await expect(dropdown).toContainText('System Preferences');
	await expect(dropdown).not.toContainText('Tweaks');
});

test('About This Terminal shows version', async ({ page }) => {
	await loadDesktop(page);
	await page.click('.apple.menu-item');
	await page.waitForTimeout(300);
	await page.click('.dropdown-item:has-text("About Terminal")');
	await page.waitForTimeout(500);
	const aboutWindow = page.locator('.about-terminal');
	await expect(aboutWindow).toBeVisible();
	await expect(aboutWindow).toContainText('Terminal');
	await expect(aboutWindow).toContainText('v1.0.0');
});

test('Computer Store opens from the dock', async ({ page }) => {
	await loadDesktop(page);
	await page.locator('.dock-item[title="Computer Store"]').click();
	await expect(page.locator('.window .title:has-text("Computer Store")')).toBeVisible();
});

test('feature readiness: purchase, install, Desktop alias, and launch', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);

	await purchaseStoreApp(page, 'tvguide', 'ent');
	await installShelfApp(page, 'tvguide');

	await expect(page.locator('.desktop-icon:has-text("TV Guide.app")')).toBeVisible();
	await page.dblclick('.desktop-icon:has-text("TV Guide.app")');
	await expect(page.locator('.window .title:has-text("TV Guide.app")')).toBeVisible();
});

test('feature readiness: uninstall removes installed surfaces but keeps ownership', async ({
	page
}) => {
	await loadDesktop(page);
	await closeWelcome(page);

	await purchaseStoreApp(page, 'tvguide', 'ent');
	await installShelfApp(page, 'tvguide');

	await page.getByTestId('shelf-uninstall-tvguide').click();
	const alert = page.getByRole('alertdialog');
	await expect(alert).toContainText('Uninstall TV Guide?');
	await alert.getByRole('button', { name: 'Uninstall' }).click();
	await expect(page.getByRole('alertdialog')).toContainText('Uninstalling');
	await expect(page.getByRole('alertdialog')).not.toBeVisible({ timeout: 5000 });

	await expect(page.getByTestId('shelf-item-tvguide')).toBeVisible();
	await expect(page.getByTestId('shelf-install-tvguide')).toBeVisible();
	await expect(page.locator('.desktop-icon:has-text("TV Guide.app")')).not.toBeVisible();
});

test('feature readiness: TextEdit document edits persist across reload', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);

	await page.getByRole('button', { name: 'File' }).click();
	await page.locator('.dropdown-item:has-text("New Text Document")').click();
	await expect(page.locator('.window .title:has-text("Untitled.txt")')).toBeVisible();

	const content = `persisted text ${Date.now()}`;
	await page.locator('.textedit-area').fill(content);
	await waitForManifestText(page, content);

	await page.reload();
	await expect(page.locator('.menubar')).toBeVisible();
	await expect(page.locator('.textedit-area')).toHaveValue(content);
});

test('feature readiness: Finder opens text documents through TextEdit', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);
	await openTerminalHD(page);
	await openFinderFolder(page, 'Documents');

	await page.dblclick('.finder-item:has-text("README.TXT")');
	await expect(page.locator('.window .title:has-text("README.TXT")')).toBeVisible();
	await expect(page.locator('.textedit-area')).toHaveValue(/Terminal is a desktop OS/);
});

test('feature readiness: document aliases use the same handler route', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);
	await openTerminalHD(page);
	await openFinderFolder(page, 'Documents');

	await page.locator('.finder-item:has-text("README.TXT")').click({ button: 'right' });
	await page.locator('.context-menu-item:has-text("Make Alias")').click();
	await expect(page.locator('.finder-item:has-text("README.TXT alias")')).toBeVisible();

	await page.dblclick('.finder-item:has-text("README.TXT alias")');
	await expect(page.locator('.window .title:has-text("README.TXT")')).toBeVisible();
	await expect(page.locator('.textedit-area')).toHaveValue(/Terminal is a desktop OS/);
});

test('feature readiness: blob-backed recording survives reload and opens in Player', async ({
	page
}) => {
	await loadDesktop(page);
	await closeWelcome(page);

	await purchaseStoreApp(page, 'recorder', 'ent');
	await installShelfApp(page, 'recorder');

	await page.dblclick('.desktop-icon:has-text("Camera.app")');
	await expect(page.locator('.window .title:has-text("Camera.app")')).toBeVisible();
	await page.getByLabel('Start recording').click();
	await expect(page.getByLabel('Stop recording')).toBeVisible();
	await page.waitForTimeout(1200);
	await page.getByLabel('Stop recording').click();
	await expect(page.locator('.rec-item-play')).toBeVisible({ timeout: 7000 });
	const clipName = (await page.locator('.rec-item-play').first().innerText()).trim();
	await waitForManifestText(page, 'indexeddb-blob');

	await page.reload();
	await expect(page.locator('.menubar')).toBeVisible();
	await closeWelcome(page);
	await openTerminalHD(page);
	await openFinderFolder(page, 'Recordings');
	await page.dblclick(`.finder-item:has-text("${clipName}")`);
	await expect(page.locator(`.window .title:has-text("${clipName}")`)).toBeVisible();
	await expect(page.locator('.player-video')).toBeVisible();
});

test('Stickies render without title bar (chromeless)', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Stickies")');
	await page.waitForTimeout(500);
	const stickyWindows = page.locator('.window.chromeless');
	const count = await stickyWindows.count();
	expect(count).toBeGreaterThan(0);
	const first = stickyWindows.first();
	await expect(first).toBeVisible();
	await expect(first.locator('.window-titlebar')).not.toBeVisible();
	await expect(first.locator('.sticky-close')).toBeVisible();
});

test('Applications folder contains seeded apps', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("Applications")');
	await page.waitForTimeout(500);
	await expect(page.locator('.finder-item:has-text("Computer Store.app")')).toBeVisible();
	await expect(page.locator('.finder-item:has-text("My Shelf.app")')).toBeVisible();
	await expect(page.locator('.finder-item:has-text("Player.app")')).toBeVisible();
	await expect(page.locator('.finder-item:has-text("Stickies")')).toBeVisible();
	await expect(page.locator('.finder-item:has-text("TextEdit.app")')).toBeVisible();
	await expect(page.locator('.finder-status')).toContainText('5 items');
});

test('System folder contains AppData', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("System")');
	await page.waitForTimeout(500);
	await expect(page.locator('.finder-item:has-text("AppData")')).toBeVisible();
	await expect(page.locator('.finder-status')).toContainText('1 item');
});

test('right-click shows context menu with Make Alias for files', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("Applications")');
	await page.waitForTimeout(500);

	await page.locator('.finder-item:has-text("Player.app")').click({ button: 'right' });
	await page.waitForTimeout(300);
	const menu = page.locator('.context-menu');
	await expect(menu).toBeVisible();
	await expect(menu).toContainText('Open');
	await expect(menu).toContainText('Make Alias');
});

test('right-click on folder shows Open only, no Make Alias', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);

	await page.locator('.finder-item:has-text("System")').click({ button: 'right' });
	await page.waitForTimeout(300);
	const menu = page.locator('.context-menu');
	await expect(menu).toBeVisible();
	await expect(menu).toContainText('Open');
	await expect(menu).not.toContainText('Make Alias');
});

test('Make Alias creates alias file in the same folder', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("Applications")');
	await page.waitForTimeout(500);

	// Count items before
	const statusBefore = page.locator('.finder-status');
	await expect(statusBefore).toContainText('5 items');

	// Right-click Player.app and Make Alias
	await page.locator('.finder-item:has-text("Player.app")').click({ button: 'right' });
	await page.waitForTimeout(300);
	await page.locator('.context-menu-item:has-text("Make Alias")').click();
	await page.waitForTimeout(500);

	// Alias should appear in the same folder with "alias" suffix
	await expect(page.locator('.finder-item:has-text("Player.app alias")')).toBeVisible();
	await expect(statusBefore).toContainText('6 items');

	// Alias should have the alias class on the icon
	const aliasItem = page.locator('.finder-item:has-text("Player.app alias")');
	await expect(aliasItem.locator('.finder-item-icon.alias')).toBeVisible();
});

test('alias file opens the same app as the original', async ({ page }) => {
	await loadDesktop(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("Applications")');
	await page.waitForTimeout(500);

	// Create alias of Player
	await page.locator('.finder-item:has-text("Player.app")').click({ button: 'right' });
	await page.waitForTimeout(300);
	await page.locator('.context-menu-item:has-text("Make Alias")').click();
	await page.waitForTimeout(500);

	// Double-click the alias — should open Player
	await page.dblclick('.finder-item:has-text("Player.app alias")');
	await page.waitForTimeout(500);
	await expect(page.locator('.window .title:has-text("Player")')).toBeVisible();
});

test('drag and drop moves a Finder alias through Desktop and Trash', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);
	await page.dblclick('.finder-item:has-text("Applications")');
	await page.waitForTimeout(500);

	await page.locator('.finder-item:has-text("Player.app")').click({ button: 'right' });
	await page.waitForTimeout(300);
	await page.locator('.context-menu-item:has-text("Make Alias")').click();
	await page.waitForTimeout(500);

	const finderAlias = page.locator('.finder-item:has-text("Player.app alias")');
	await expect(finderAlias).toBeVisible();
	await finderAlias.dragTo(page.locator('.desktop'), { targetPosition: { x: 1000, y: 460 } });
	await page.waitForTimeout(500);
	await expect(finderAlias).not.toBeVisible();

	const desktopAlias = page.locator('.desktop-icon:has-text("Player.app alias")');
	await expect(desktopAlias).toBeVisible();
	await desktopAlias.dragTo(page.locator('.finder-grid'), { targetPosition: { x: 40, y: 40 } });
	await page.waitForTimeout(500);
	await expect(desktopAlias).not.toBeVisible();
	await expect(finderAlias).toBeVisible();

	await finderAlias.dragTo(page.locator('.desktop-icon:has-text("Trash")'));
	await page.waitForTimeout(500);
	await expect(finderAlias).not.toBeVisible();
	await page.dblclick('.desktop-icon:has-text("Trash")');
	await page.waitForTimeout(500);
	await expect(page.locator('.window .title:has-text("Trash")')).toBeVisible();
	await expect(page.locator('.finder-item:has-text("Player.app alias")')).toBeVisible();
});

test('drag and drop moves a Desktop alias onto a Finder folder', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);
	await page.dblclick('.desktop-icon:has-text("Terminal HD")');
	await page.waitForTimeout(500);

	const shelfAlias = page.locator('.desktop-icon:has-text("My Shelf.app")');
	await expect(shelfAlias).toBeVisible();
	await shelfAlias.dragTo(page.locator('.finder-item:has-text("Documents")'));
	await page.waitForTimeout(500);
	await expect(shelfAlias).not.toBeVisible();

	await page.dblclick('.finder-item:has-text("Documents")');
	await page.waitForTimeout(500);
	await expect(page.locator('.finder-item:has-text("My Shelf.app")')).toBeVisible();
});

test('warm Finder remains usable while TV catalog stalls', async ({ page }) => {
	let requests = 0;
	await page.route('**/api/data', () => {
		requests++;
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Skip startup' }).click();
	await expect(page.locator('.menubar')).toBeVisible({ timeout: 1500 });
	await closeWelcome(page);
	await openTerminalHD(page);
	await page.waitForFunction(() => localStorage.getItem('terminal.os.windows')?.includes('finder'));
	const samples: number[] = [];
	for (let i = 0; i < 20; i++) {
		await page.reload({ waitUntil: 'domcontentloaded' });
		const documents = page.locator('.finder-item:has-text("Documents")');
		await documents.click();
		samples.push(
			await page.evaluate(
				() => window.performance.measure('usable-finder', 'terminal-desktop-mount').duration
			)
		);
		await expect(documents).toHaveClass(/selected/);
		await expect.poll(() => requests).toBe(i + 2);
	}
	await openFinderFolder(page, 'Documents');
	samples.sort((a, b) => a - b);
	const percentile = (p: number) => samples[Math.ceil(samples.length * p) - 1];
	console.log('Warm mount to Finder click (ms)', {
		n: samples.length,
		p50: percentile(0.5),
		p95: percentile(0.95)
	});
	expect(percentile(0.95)).toBeLessThan(1000);
});

test('Camera stops every track granted after closing the window', async ({ page }) => {
	await loadDesktop(page);
	await closeWelcome(page);
	await purchaseStoreApp(page, 'recorder', 'ent');
	await installShelfApp(page, 'recorder');
	await page.evaluate(() => {
		navigator.mediaDevices.getUserMedia = () =>
			new Promise((resolve) => {
				document.body.dataset.camera = 'pending';
				window.addEventListener(
					'grant-camera',
					() => {
						const stream = document.createElement('canvas').captureStream();
						stream.addTrack(stream.getVideoTracks()[0].clone());
						resolve(stream);
						queueMicrotask(() => {
							document.body.dataset.camera = stream
								.getTracks()
								.map((t) => t.readyState)
								.join(',');
						});
					},
					{ once: true }
				);
			});
	});
	await page.dblclick('.desktop-icon:has-text("Camera.app")');
	await expect(page.locator('body')).toHaveAttribute('data-camera', 'pending');
	const camera = page.locator('.window:has(.title:has-text("Camera.app"))');
	await camera.locator('.window-btn.close').click();
	await expect(camera).toHaveCount(0);
	await page.evaluate(() => window.dispatchEvent(new Event('grant-camera')));
	await expect(page.locator('body')).toHaveAttribute('data-camera', 'ended,ended');
});

test('TV retries and caches by build, updating episode status across time changes', async ({
	page
}) => {
	let requests = 0;
	await page.clock.setFixedTime(new Date('2026-01-01T00:29:59Z'));
	await page.addInitScript(() =>
		localStorage.setItem('terminal.os.timezone', JSON.stringify('UTC'))
	);
	let release!: () => void;
	const waiting = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route('**/api/data', async (route) => {
		requests++;
		if (requests === 1) return route.fulfill({ status: 503 });
		await waiting;
		const episodes = Array.from({ length: 48 }, (_, episode) => ({
			season: 1,
			episode,
			title: 'Slot ' + episode,
			year: '2026'
		}));
		return route.fulfill({
			json: {
				groups: [{ slug: 'show', name: 'Show', episodes }],
				bots: [],
				channels: [
					{
						slug: 'network',
						network: 'Network',
						number: 1,
						schedule: episodes.map(({ season, episode }) => ({ showSlug: 'show', season, episode }))
					}
				]
			}
		});
	});
	await loadDesktop(page);
	await closeWelcome(page);
	await purchaseStoreApp(page, 'tvguide', 'ent');
	await installShelfApp(page, 'tvguide');
	await page.dblclick('.desktop-icon:has-text("TV Guide.app")');
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByText('Loading TV listings…')).toBeVisible();
	release();
	const title = page.locator('.tvg-preview-title');
	const chat = page.locator('.tvg-preview button');
	const badge = page.locator('.tvg-preview-time');
	await expect(title).toHaveText('"Slot 0"');
	await page.locator('.tvg-ep-cell').filter({ hasText: '"Slot 1"' }).click();
	await expect(badge).toHaveText('UPCOMING');
	await expect(chat).toHaveCount(0);
	await page.clock.setFixedTime(new Date('2026-01-01T00:30:00Z'));
	await expect(badge).toHaveText('ON NOW');
	await expect(chat).toBeVisible();
	await page.locator('.clock-toggle').click();
	await page.locator('.tz-item').filter({ hasText: 'Tokyo' }).click();
	await expect(title).toHaveText('"Slot 1"');
	await expect(badge).toHaveText('UPCOMING');
	await expect(chat).toHaveCount(0);
	await page.reload();
	await expect(title).toHaveText('"Slot 1"');
	await page.clock.setFixedTime(new Date('2026-01-01T01:00:00Z'));
	await expect(title).toHaveText('"Slot 2"');
	expect(requests).toBe(2);
	await page.evaluate(() => {
		const key = 'terminal.guide.catalog';
		window.sessionStorage.setItem(
			key,
			JSON.stringify({ ...JSON.parse(window.sessionStorage.getItem(key)!), build: 'older' })
		);
	});
	await page.reload();
	await expect(title).toBeVisible();
	expect(requests).toBe(3);
});

test('an unreadable disk offers recovery without replacing its bytes', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('terminalos.manifest', '{broken'));
	await page.goto('/');
	await expect(page.getByRole('alert')).toContainText('Terminal HD could not open');
	await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem('terminalos.manifest'))).toBe('{broken');
});

test('Dialer loads only its machine on launch and navigates an offline board', async ({ page }) => {
	test.setTimeout(45000);
	const wasm: string[] = [];
	page.on('request', (request) => {
		if (request.url().endsWith('.wasm')) wasm.push(request.url());
	});
	await page.route('**/api/dialer/**', (route) => route.fulfill({ status: 503 }));
	await loadDesktop(page);
	await closeWelcome(page);
	expect(wasm).toEqual([]);
	await purchaseStoreApp(page, 'dialer', 'ent');
	await installShelfApp(page, 'dialer');
	await openTerminalHD(page);
	await openFinderFolder(page, 'Applications');
	await page.dblclick('.finder-item:has-text("Dialer.app")');
	await expect(page.locator('.dial-screen')).toBeVisible();
	expect(wasm).toHaveLength(1);
	expect(wasm[0]).toContain('dialer_bg.');
	// A real call has a 7% chance of a busy signal. Exercise the connected path.
	await page.evaluate(() => {
		const original = Math.random;
		Math.random = () => 0.1 + 0.9 * original();
	});
	await page.keyboard.type('5552323');
	await page.keyboard.press('Enter');
	const term = page.locator('.dialer .term');
	await expect(term).toContainText('PRESS ANY KEY', { timeout: 16000 });
	await page.keyboard.press('x');
	await expect(term).toContainText('MAIN MENU');
	await page.keyboard.press('m');
	await expect(term).toContainText('MESSAGE BOARDS');
	await page.keyboard.press('q');
	await page.keyboard.press('f');
	await expect(term).toContainText('FILE # TO READ');
	// A second tab replacing the disk must also terminate the old call.
	await page.evaluate(() => {
		const channel = new BroadcastChannel('terminalos-fs');
		channel.postMessage({ operation: 'reinstall', changedNodeIds: [], changedFolderIds: [] });
		channel.close();
	});
	await expect(page.locator('.dial-screen')).toBeVisible();
	expect(wasm).toHaveLength(1);
});

test('a fresh desktop fits the initial asset budget without wasm', async ({ page }) => {
	await loadDesktop(page);
	await expect(page.locator('.window .title:has-text("Welcome")')).toBeVisible();
	const paths = await page.evaluate(() =>
		window.performance
			.getEntriesByType('resource')
			.map((e) => new URL(e.name).pathname)
			.filter((path) => path.startsWith('/_app/immutable/') && /\.(css|js|wasm)$/.test(path))
	);
	const files = [...new Set(paths)];
	expect(files.some((f) => f.endsWith('.wasm'))).toBe(false);
	expect(files.some((f) => f.includes('WelcomeWindow'))).toBe(true);
	const bytes = files.reduce(
		(sum, f) => sum + gzipSync(readFileSync('.svelte-kit/output/client' + f)).length,
		0
	);
	console.log('First visit JS + CSS + WASM (gzip bytes)', bytes);
	expect(bytes).toBeLessThanOrEqual(127252);
});
