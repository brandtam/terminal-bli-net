# Hello World

Add a system app with a counter, an alert and an About box. The example runs locally without API keys. Follow [local setup](../../docs/development.md) first, then run these commands from the repository root.

## 1. Copy the window

```bash
mkdir -p src/lib/apps/hello-world
cp examples/hello-world/HelloWorldWindow.svelte src/lib/apps/hello-world/
```

[HelloWorldWindow.svelte](HelloWorldWindow.svelte) takes no props. It keeps the counter in the window and gets the OS and window handle from `getAppContext()`.

## 2. Register the app

In [manifests.ts](../../src/lib/terminalos/apps/manifests.ts), add a comma after the last `defineApp(...)` in `MANIFESTS`, then paste this entry before the closing `];`. The file already defines `serverRender` and `unavailableOnServer`.

<!-- prettier-ignore -->
```ts
defineApp({
	id: 'hello-world',
	name: 'Hello World',
	fileName: 'Hello World.app',
	category: 'utilities',
	description: 'A starter app to copy',
	icon: '👋',
	removable: false,
	desktopAliasByDefault: true,
	isSystem: true,
	iconKind: 'doc',
	windows: [
		{
			match: { kind: 'exact', id: 'hello-world' },
			role: 'app',
			title: () => 'Hello World',
			size: () => ({ w: 380, h: 320 }),
			component: serverRender
				? unavailableOnServer
				: () => import('$lib/apps/hello-world/HelloWorldWindow.svelte')
		}
	],
	aboutSpec: {
		title: 'Hello World',
		version: 'v1.0',
		tagline: 'the app you copied to make your own',
		glyph: '👋',
		glyphBg: 'var(--paper-soft)',
		glyphFg: 'var(--ink)',
		sections: [{ h: 'WHAT IT IS', body: 'A starter app. Change everything.' }]
	},
	menus: (os) => [
		{
			label: 'File',
			items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
		},
		{
			label: 'Help',
			items: [
				{ type: 'action', label: 'About Hello World', action: () => os.openAbout('hello-world') }
			]
		}
	],
	statusExtra: () => null
})
```

## 3. Launch on a fresh disk

Run `pnpm dev` and open the printed URL in a **new browser profile**. A clean Terminal HD gets the system app in Applications and an alias on the Desktop. An existing disk keeps its current files. Leave your regular profile and its data intact.

1. Close Welcome and double-click **Hello World.app** on the Desktop.
2. Increment the counter twice and choose **Say hello in an alert**. Check that the alert reports two clicks.
3. Dismiss the alert and open the About box. Close the app with **File → Close**, then reopen it. The counter starts at zero because the component owns it.

## 4. Check the catalog

[app-catalog.test.ts](../../src/lib/terminalos/apps/app-catalog.test.ts) lists the shipped app IDs explicitly. Add `'hello-world'` after `'vcr'` in both the `synthAppLibrary` and `synthApps` expectations. Update the app count in the first test title. These checks catch unintended changes to the catalog.

```bash
pnpm exec prettier --write src/lib/terminalos/apps/{manifests,app-catalog.test}.ts
pnpm check
pnpm test:unit
```

To adapt the example, change the manifest ID, exact window ID, file name, menu actions and the component’s `openAbout` call together. See [Writing an app](../../docs/writing-an-app.md) for store listings, document handlers and persistence.
