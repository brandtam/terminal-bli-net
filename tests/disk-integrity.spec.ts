import { expect, test, type Page } from '@playwright/test';

async function makeAlias(page: Page, name: string) {
	await page.getByText(name, { exact: true }).click({ button: 'right' });
	const action = page.locator('.context-menu-item:has-text("Make Alias")');
	await action.click();
	await expect(action).toBeHidden();
}

test('a stale Finder refreshes without a broadcast and can retry in place', async ({
	page,
	context
}) => {
	const stale = await context.newPage();
	// Drop only the writer's filesystem notifications. The retry must still
	// travel in the opposite direction through the real BroadcastChannel.
	await page.addInitScript(() => {
		const post = BroadcastChannel.prototype.postMessage;
		BroadcastChannel.prototype.postMessage = function (message) {
			if (this.name !== 'terminalos-fs') post.call(this, message);
		};
	});
	for (const tab of [page, stale]) {
		await tab.goto('/');
		await expect(tab.locator('.menubar')).toBeVisible();
	}
	for (const tab of [page, stale]) {
		const welcome = tab.locator('.window:has(.title:has-text("Welcome"))');
		if (await welcome.isVisible()) await welcome.locator('.window-btn.close').click();
		await tab.dblclick('.desktop-icon:has-text("Terminal HD")');
		await tab.dblclick('.finder-item:has-text("Applications")');
		await expect(tab.getByText('Player.app', { exact: true })).toBeVisible();
	}
	await makeAlias(page, 'Player.app');
	await expect(page.getByText('Player.app alias', { exact: true })).toBeVisible();
	await expect(stale.getByText('Player.app alias', { exact: true })).toBeHidden();
	await makeAlias(stale, 'TextEdit.app');
	await expect(stale.getByText('Player.app alias', { exact: true })).toBeVisible();
	await expect(stale.getByText('TextEdit.app alias', { exact: true })).toBeHidden();
	await makeAlias(stale, 'TextEdit.app');
	await expect(page.getByText('TextEdit.app alias', { exact: true })).toBeVisible();
	await expect(page.getByText('Player.app alias', { exact: true })).toBeVisible();
});
