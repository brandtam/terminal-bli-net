import { defineApp } from './app-manifest';
// Import folder ids from the leaf module, NOT the $lib/terminalos barrel: this
// file is read by app-catalog at module load, and the barrel pulls terminal-fs →
// app-install → app-catalog, which would be a load-order cycle.
import { ROOT_ID, TRASH_ID } from '../filesystem/well-known-ids';
import { vcrPrefs } from '$lib/apps/vcr/vcr-prefs.svelte';
import { recorderState } from '$lib/apps/recorder/recorder-state.svelte';
import { launchTextEdit } from '$lib/apps/textedit/textedit-launch';
import { launchStickies } from '$lib/apps/stickies/stickies-launch';
import { launchChatrbot } from '$lib/apps/chatrbot/chatrbot-launch';
import { dialerBus } from '$lib/apps/dialer/bus';

// Windows open only after the browser mounts the desktop. Keep their imports
// out of the SSR manifest so Kit does not preload every window's stylesheet.
const serverRender = import.meta.env.SSR && import.meta.env.PROD;
function unavailableOnServer(): never {
	throw new Error('App windows require a mounted desktop');
}

/**
 * One manifest per app — the single source of truth for app identity. The
 * catalog (app-catalog.ts) synthesizes APP_LIBRARY, APPS, WINDOW_APP_MAP,
 * getWindowDef, getAppWindowId and getAppIconKind from this array. Every value
 * here is copied verbatim from the structures it replaces; the synthesized
 * output must stay byte-identical to today.
 *
 * Phase 1 keeps these in one file. A later phase can split them into per-app
 * folders alongside their components.
 */
export const MANIFESTS = [
	// ── OS core (protected, not removable) ──────────────────────────────────
	defineApp({
		id: 'finder',
		name: 'Finder',
		fileName: 'Finder',
		category: 'system',
		description: 'File manager and desktop shell',
		icon: ':)',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'hd',
		// No About box of its own: the system About (window id 'about') is owned by
		// the `system` app. Finder's Help → About Terminal routes there via
		// os.openAbout(null), and matchWindow resolves 'about' → system, so the menu
		// bar reads "Terminal" when it's focused (not "Finder").
		// Finder and Trash are the SAME component pointed at two folders, declared as
		// exact flat windows carrying a static `folder` arg (the static-arg-on-exact
		// mechanism, #35). The trash entry lives on the finder manifest so
		// matchWindow('trash') → appId 'finder' and the menu bar reads "Finder" for
		// both. No `opens`: neither is a document handler. Legacy window/component
		// stay additively until the collapse.
		windows: [
			{
				match: { kind: 'exact', id: 'finder', args: { folder: ROOT_ID } },
				role: 'app',
				title: () => 'Terminal HD',
				size: () => ({ w: 480, h: 420 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/FinderWindow.svelte')
			},
			{
				match: { kind: 'prefix', prefix: 'finder:', arg: 'folder' },
				role: 'app',
				title: ({ args, fs }) => fs.peekNode(args.folder)?.name ?? 'Finder',
				size: () => ({ w: 480, h: 420 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/FinderWindow.svelte')
			},
			{
				match: { kind: 'exact', id: 'trash', args: { folder: TRASH_ID } },
				role: 'chrome',
				title: () => 'Trash',
				size: () => ({ w: 380, h: 320 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/FinderWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'Terminal',
			version: 'Version 1.0 "Pilot"',
			tagline: 'terminal.bli.net · one tab, one desktop',
			glyph: ':)',
			glyphBg: 'var(--accent-2)',
			glyphFg: 'var(--ink)',
			sections: [
				{
					h: 'WHAT',
					body: 'An operating system that runs in a tab. Windows that drag, icons you double-click, a menu bar at the top, a dock at the bottom. The aesthetic is mid-90s desktop computing, played straight.'
				},
				{
					h: 'WHY',
					body: 'Because slick web apps got boring. Because chunky borders and pixel fonts age better than gradients. Because a desktop is a place to keep things, and the web mostly stopped doing that.'
				},
				{
					h: 'APPS',
					body: "Terminal ships with a few apps. Each one is its own thing — open an app's window, then look at the menu bar; it changes to match the focused app. Each app keeps its own About and Preferences under its Help menu. Lore lives there, not here."
				},
				{ h: 'WHO', body: "One person, an old iMac G3 they don't actually own. Ships on Sundays." },
				{ h: 'CREDITS', body: 'The people who made early Mac OS. You, for hanging out.' }
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{ type: 'action', label: 'New Folder', shortcut: '⌘N', disabled: true },
					{
						type: 'action',
						label: 'New Text Document',
						shortcut: '⌘T',
						action: () => os.launchApp('textedit', { action: 'new' })
					},
					{ type: 'separator' },
					{ type: 'action', label: 'Get Info', disabled: true },
					{ type: 'action', label: 'Sleep (good luck)', disabled: true }
				]
			},
			{
				label: 'Edit',
				items: [
					{ type: 'action', label: 'Undo', shortcut: '⌘Z', disabled: true },
					{ type: 'action', label: 'Cut', shortcut: '⌘X', disabled: true },
					{ type: 'action', label: 'Copy', shortcut: '⌘C', disabled: true },
					{ type: 'action', label: 'Paste', shortcut: '⌘V', disabled: true }
				]
			},
			{
				label: 'View',
				items: [
					{ type: 'action', label: 'as Icons', disabled: true },
					{ type: 'action', label: 'as List', disabled: true },
					{ type: 'separator' },
					{ type: 'action', label: 'Show Stats', action: () => os.openWindow('stats') },
					{
						type: 'action',
						label: 'Show Pricing',
						action: () => os.launchApp('textedit', { open: 'Pricing.txt' })
					}
				]
			},
			{
				label: 'Special',
				items: [
					{
						type: 'action',
						label: 'Empty Trash',
						action: () =>
							os.alert({
								title: 'Empty Trash',
								body: 'Are you sure you want to permanently delete the items in the Trash?',
								buttons: [
									{ label: 'Cancel' },
									{
										label: 'Empty',
										primary: true,
										action: () => os.emptyTrash()
									}
								]
							})
					},
					{ type: 'separator' },
					{
						type: 'action',
						label: 'Backup Terminal HD…',
						action: () => os.exportBackup()
					},
					{
						type: 'action',
						label: 'Restore Terminal HD…',
						action: () => os.restoreBackup()
					},
					{ type: 'separator' },
					{ type: 'action', label: 'Restart', action: () => os.openWindow('error') },
					{ type: 'action', label: "Shut Down (don't)", action: () => os.openWindow('error') }
				]
			},
			{
				label: 'Help',
				items: [
					{ type: 'action', label: 'About Terminal', action: () => os.openAbout(null) },
					{
						type: 'action',
						label: 'README.txt',
						action: () => os.launchApp('textedit', { open: 'README.TXT' })
					}
				]
			}
		],
		statusExtra: () => null
	}),

	// The system app owns the OS chrome dialogs — About This Terminal, the
	// per-app About boxes (about:<id>), System Preferences, and maintenance.
	// They render through the flat Window Host like any other window, and the menu
	// bar reads this app's name ("Terminal") whenever one of them is focused. It
	// folds away the old `system-prefs` + `about-terminal` pseudo-manifests. None
	// of its windows declare `opens`, so the system app is not a document handler.
	defineApp({
		id: 'system',
		name: 'Terminal',
		fileName: 'Terminal',
		category: 'system',
		description: 'System chrome — About, System Preferences, Maintenance',
		icon: ':)',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'hd',
		windows: [
			{
				match: { kind: 'exact', id: 'about' },
				role: 'about',
				title: () => 'About This Terminal',
				size: () => ({ w: 380, h: 380 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/AboutTerminal.svelte')
			},
			{
				// Per-app About box. The id names which app (about:vcr → vcr); the
				// shared AboutAppWindow reads args.appId and renders that app's spec.
				// The title resolves the app's display name from the static manifest
				// registry — SpecCtx has no `os`, so it must look the name up purely
				// over MANIFESTS (see manifestName below). Listed AFTER the exact
				// 'about' entry so the bare 'about' id never falls into this prefix.
				match: { kind: 'prefix', prefix: 'about:', arg: 'appId' },
				role: 'about',
				title: ({ args }) => `About ${manifestName(args.appId)}`,
				size: () => ({ w: 420, h: 460 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/AboutAppWindow.svelte')
			},
			{
				match: { kind: 'exact', id: 'terminal-prefs' },
				role: 'prefs',
				title: () => 'System Preferences',
				size: () => ({ w: 380, h: 360 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/TerminalPrefs.svelte')
			},
			{
				match: { kind: 'exact', id: 'system-maintenance' },
				role: 'chrome',
				title: () => 'System Maintenance',
				size: () => ({ w: 520, h: 460, minW: 460, minH: 390 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/SystemMaintenance.svelte')
			}
		],
		// A non-empty aboutSpec.title is what puts an app in APPS (the hasRegistryEntry
		// gate), and the menu bar reads APPS[activeAppId] for the name + menus. The
		// system app never shows its own About box, so the rest stays empty.
		aboutSpec: {
			title: 'Terminal',
			version: '',
			tagline: '',
			glyph: '',
			glyphBg: '',
			sections: []
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'Help',
				items: [
					{ type: 'action', label: 'About Terminal', action: () => os.openAbout(null) },
					{ type: 'action', label: 'Welcome', action: () => os.launchApp('welcome') }
				]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'welcome',
		name: 'Welcome',
		fileName: 'Welcome.app',
		category: 'system',
		description: 'Guided tour and reference app',
		icon: '★',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'doc',
		windows: [
			{
				match: { kind: 'exact', id: 'welcome' },
				role: 'app',
				title: () => 'Welcome.app',
				size: () => ({ w: 460, h: 540 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/welcome/WelcomeWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'Welcome',
			version: 'v1.0',
			tagline: 'the AppContext reference app',
			glyph: '★',
			glyphBg: 'var(--accent)',
			glyphFg: 'var(--paper)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'The first app Terminal opens. It is also the small worked example for the app host: one manifest window, one AppContext, no bespoke props.'
				},
				{
					h: 'HOW IT WORKS',
					body: 'Its buttons drive the real OS through ctx.os, so the tour is the same path any app author can use.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About Welcome', action: () => os.openAbout('welcome') }]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'software-shop',
		name: 'My Shelf',
		fileName: 'My Shelf.app',
		category: 'system',
		description: 'Your owned apps',
		icon: '💾',
		removable: false,
		desktopAliasByDefault: true,
		isSystem: true,
		iconKind: 'floppy',
		// One fixed window; SoftwareShopWindow reads os/fs off getAppContext(), no props.
		windows: [
			{
				match: { kind: 'exact', id: 'software-shop' },
				role: 'app',
				title: () => 'My Shelf',
				size: () => ({ w: 420, h: 520 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/software-shop/SoftwareShopWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'My Shelf',
			version: 'v1.0',
			tagline: 'your owned apps',
			glyph: '📚',
			glyphBg: 'var(--accent)',
			glyphFg: 'var(--paper)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'Your library of owned software. Apps you buy at the Computer Store appear here. Install or uninstall them to your desktop from this shelf.'
				},
				{
					h: 'HOW IT WORKS',
					body: 'Click "Install" to put an app on your desktop. Click "Uninstall" to remove it (it stays on your shelf). Visit the Computer Store to find new software.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'About My Shelf',
						action: () => os.openAbout('software-shop')
					}
				]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'computer-store',
		name: 'Computer Store',
		fileName: 'Computer Store.app',
		category: 'system',
		description: 'Browse and buy software',
		icon: '🏪',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'floppy',
		// ComputerStoreWindow reads os/fs off getAppContext(), no props.
		windows: [
			{
				match: { kind: 'exact', id: 'computer-store' },
				role: 'app',
				title: () => 'Computer Store',
				size: () => ({ w: 740, h: 620 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/computer-store/ComputerStoreWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'Computer Store',
			version: 'v1.0',
			tagline: 'the 8-bit shopping experience',
			glyph: '🏪',
			glyphBg: '#f5b34f',
			glyphFg: '#0a0a0a',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A software store. Walk in, browse the aisles, pick up a box, read the back, drop it in your cart, and check out at the counter. Everything costs $0.00. The store metaphor is the whole point.'
				},
				{
					h: 'HOW IT WORKS',
					body: 'Click an aisle to step closer. Click a software box to pick it up. Add it to your cart. Head to the counter and ring up. Purchased apps appear on My Shelf, ready to install.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'About Computer Store',
						action: () => os.openAbout('computer-store')
					}
				]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'trash',
		name: 'Trash',
		fileName: 'Trash',
		category: 'system',
		description: 'Deleted items',
		icon: '🗑',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'doc',
		// Trash's window lives on the finder manifest (matchWindow('trash') → finder,
		// the shared FinderWindow scoped to the Trash folder), so this app declares
		// no window of its own — it carries only the Trash library/desktop identity.
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	// ── System apps bundled with OS (not in the Computer Store) ─────────────
	defineApp({
		id: 'textedit',
		name: 'TextEdit',
		fileName: 'TextEdit.app',
		category: 'productivity',
		description: 'Plain text editor',
		icon: 'txt',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'doc',
		// One window minted per open document, keyed `textedit:<fileId>`. The `:`
		// separator matches chat:/player:/about: (file-ids contain `-`; the tail is
		// sliced by prefix length, unambiguous either way). The title is the file's
		// name, read purely from the fs node since SpecCtx is {args, fs}.
		windows: [
			{
				match: { kind: 'prefix', prefix: 'textedit:', arg: 'fileId' },
				role: 'app',
				title: ({ args, fs }) => fs.peekNode(args.fileId)?.name ?? 'Untitled.txt',
				size: () => ({ w: 420, h: 400 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/textedit/TextEditWindow.svelte'),
				opens: { fileTypes: ['text'] }
			}
		],
		launch: { kind: 'custom', handler: launchTextEdit },
		aboutSpec: {
			title: 'TextEdit',
			version: 'v1.0',
			tagline: 'opens .txt files',
			glyph: 'txt',
			glyphBg: 'var(--paper)',
			glyphFg: 'var(--ink)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A plain text editor. Opens .txt files on the Terminal desktop. README.txt, Pricing.txt, and any new files you create.'
				},
				{
					h: 'CREDITS',
					body: 'The original Mac TextEdit. The .txt format, for outliving everything else.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New',
						shortcut: '⌘N',
						action: () => os.launchApp('textedit', { action: 'new' })
					},
					{
						type: 'action',
						label: 'Open…',
						shortcut: '⌘O',
						action: () => os.launchApp('textedit', { action: 'open' })
					},
					{ type: 'separator' },
					{ type: 'action', label: 'Save', shortcut: '⌘S' },
					{ type: 'separator' },
					{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Edit',
				items: [
					{ type: 'action', label: 'Undo', shortcut: '⌘Z', disabled: true },
					{ type: 'action', label: 'Cut', shortcut: '⌘X', disabled: true },
					{ type: 'action', label: 'Copy', shortcut: '⌘C', disabled: true },
					{ type: 'action', label: 'Paste', shortcut: '⌘V', disabled: true }
				]
			},
			{
				label: 'Format',
				items: [
					{ type: 'action', label: 'Plain Text', disabled: true },
					{ type: 'action', label: 'Word Wrap', disabled: true }
				]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'Preferences…',
						shortcut: '⌘,',
						action: () => os.openSystemPreferences()
					},
					{ type: 'action', label: 'About TextEdit', action: () => os.openAbout('textedit') }
				]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'stickies',
		name: 'Stickies',
		fileName: 'Stickies',
		category: 'productivity',
		description: 'Desktop sticky notes',
		icon: '▤',
		removable: false,
		desktopAliasByDefault: true,
		isSystem: true,
		iconKind: 'stickies',
		// Each note is a flat prefix window `sticky:<noteId>`. chromeless: true is
		// spec-driven (Desktop reads it off the resolved spec) — stickies draw their
		// own chrome, so the title is cosmetic.
		windows: [
			{
				match: { kind: 'prefix', prefix: 'sticky:', arg: 'noteId' },
				role: 'app',
				chromeless: true,
				title: () => 'Stickies',
				size: () => ({ w: 240, h: 220 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/stickies/StickiesNote.svelte'),
				opens: { fileTypes: ['sticky'] }
			}
		],
		launch: { kind: 'custom', handler: launchStickies },
		aboutSpec: {
			title: 'Stickies',
			version: 'v1.0',
			tagline: 'desktop sticky notes',
			glyph: '▤',
			glyphBg: '#f9bd2b',
			glyphFg: '#0a0a0a',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'Post-it notes that live on your desktop. Write a thought, close the window, find it right where you left it next time.'
				},
				{ h: 'COLORS', body: 'Yellow, pink, green, blue, orange. Pick one from the Color menu.' },
				{
					h: 'CREDITS',
					body: "Apple's Stickies from System 7.5 (1994). The real Post-it note, invented by accident."
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New Note',
						shortcut: '⌘N',
						action: () => os.launchApp('stickies', { action: 'new' })
					},
					{ type: 'action', label: 'Close Note', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Color',
				items: [
					{
						type: 'action',
						label: '● Yellow',
						action: () => os.launchApp('stickies', { action: 'color', color: '#f9bd2b' })
					},
					{
						type: 'action',
						label: '● Pink',
						action: () => os.launchApp('stickies', { action: 'color', color: '#ee63b3' })
					},
					{
						type: 'action',
						label: '● Green',
						action: () => os.launchApp('stickies', { action: 'color', color: '#a6f000' })
					},
					{
						type: 'action',
						label: '● Blue',
						action: () => os.launchApp('stickies', { action: 'color', color: '#6bb5ff' })
					},
					{
						type: 'action',
						label: '● Orange',
						action: () => os.launchApp('stickies', { action: 'color', color: '#f54e00' })
					}
				]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About Stickies', action: () => os.openAbout('stickies') }]
			}
		],
		statusExtra: () => null
	}),

	// ── Store apps (must be bought at the Computer Store) ────────────────────
	defineApp({
		id: 'tvguide',
		name: 'TV Guide',
		fileName: 'TV Guide.app',
		category: 'entertainment',
		description: 'Channel guide and schedule',
		icon: 'TV',
		removable: true,
		desktopAliasByDefault: true,
		isSystem: false,
		status: 'released',
		iconKind: 'tvguide',
		store: {
			category: 'ent',
			publisher: 'PREVUE',
			tagline: "What's on now.",
			boxIcon: 'tvguide',
			sticker: 'STAFF_PICK',
			back: "The cable guide. Six channels, 48 half-hour slots, scrolling right-to-left like the Prevue Channel did. Tells you what's on so you know when to come back.",
			inside: ['Six channels', '24-hour rolling grid', 'Marquee at the bottom'],
			reqs: 'Terminal OS 1.0'
		},
		// A fixed main window + a prefs dialog. TVGuide / TVGuidePrefs read
		// everything (channels, clock, tweaks) off getAppContext(), so neither takes props.
		windows: [
			{
				match: { kind: 'exact', id: 'tv-guide' },
				role: 'app',
				title: () => 'TV Guide.app',
				size: () => ({ w: 660, h: 700 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/TVGuide.svelte')
			},
			{
				match: { kind: 'exact', id: 'tvguide-prefs' },
				role: 'prefs',
				title: () => 'TV Guide Preferences',
				size: () => ({ w: 360, h: 360 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/TVGuidePrefs.svelte')
			}
		],
		aboutSpec: {
			title: 'TV Guide',
			version: 'v1.0',
			tagline: 'the scheduling app for Terminal',
			glyph: 'TV',
			glyphBg: '#0000aa',
			glyphFg: '#f9bd2b',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'The cable guide. Six channels, 48 half-hour slots, twenty-four hours of programming scrolling right-to-left like the real Prevue Channel did in 1995.'
				},
				{
					h: 'HOW TO USE IT',
					body: "Single click a show to preview it in the top pane. Double click a show that's on now to start a chatrbot conversation. Wait for off-air shows to come on — the schedule rolls forward in real time. Change your timezone by clicking the OS clock; the guide follows."
				},
				{
					h: "WHAT IT DOESN'T DO",
					body: "It doesn't let you skip ahead. It doesn't pick favorites. It runs whatever's scheduled."
				},
				{
					h: 'CREDITS',
					body: 'The Prevue Channel. Those primetime must-see-TV promo bumpers circa 1996. The font designers who made VT323 free.'
				},
				{
					h: 'FAN PROJECT',
					body: 'Unofficial, non-commercial parody. The networks, channels, and shows listed here are fictional or parody references — not affiliated with or endorsed by any broadcaster, studio, or rights holder. All trademarks belong to their respective owners.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New Guide Window',
						shortcut: '⌘N',
						action: () => os.openWindow('tv-guide')
					},
					{ type: 'action', label: 'Close Window', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Shows',
				items: os.guide.shows().map((s) => ({
					type: 'action' as const,
					label: `${s.name}${s.onAir ? '' : '  (off air)'}`,
					disabled: !s.onAir,
					action: () => os.launchApp('chatrbot', { showId: s.id })
				}))
			},
			{
				label: 'View',
				items: [
					{ type: 'action', label: 'Jump to Live', shortcut: '⌘L', disabled: true },
					{ type: 'separator' },
					{
						type: 'check',
						label: 'Pause on hover',
						checked: os.tweaks.tvPauseOnHover,
						toggle: () => os.setTweak('tvPauseOnHover', !os.tweaks.tvPauseOnHover)
					}
				]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'Preferences…',
						shortcut: '⌘,',
						action: () => os.openPreferences('tvguide')
					},
					{ type: 'separator' },
					{ type: 'action', label: 'About TV Guide', action: () => os.openAbout('tvguide') },
					{
						type: 'action',
						label: 'How airing works',
						action: () => os.launchApp('textedit', { open: 'README.TXT' })
					}
				]
			}
		],
		statusExtra: (os) => {
			const count = os.guide.liveCount();
			if (count === 0) return null;
			return { label: `${count} LIVE`, kind: 'live' };
		}
	}),

	defineApp({
		id: 'chatrbot',
		name: 'chatrbot',
		fileName: 'chatrbot.app',
		category: 'entertainment',
		description: 'Chat with TV characters',
		icon: 'cb',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'released',
		iconKind: 'doc',
		store: {
			category: 'ent',
			publisher: 'TERMINAL',
			tagline: "They'll text back.",
			boxIcon: 'cb',
			sticker: 'NEW',
			back: 'Talks to AI versions of TV characters. Only when their show is airing on the TV Guide. Wait for your show. Like real TV. This is the entire point of Terminal.',
			inside: ['Six show casts', 'Group chat (sometimes)', 'No save function'],
			reqs: 'Terminal OS 1.0 · TV Guide'
		},
		// One minted instance per show, keyed `chat:<slug>`, plus a prefs dialog. The
		// `:` separator (not `-`) keeps the arg unambiguous since show slugs contain
		// `-` (e.g. `breaking-bad`). The title is derived from the slug alone —
		// SpecCtx is just {args, fs}, so the live group name is read inside ChatWindow.
		windows: [
			{
				match: { kind: 'prefix', prefix: 'chat:', arg: 'slug' },
				role: 'app',
				title: ({ args }) =>
					(args.slug ?? '')
						.split('-')
						.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
						.join(' ') || 'Chat',
				size: () => ({ w: 440, h: 560 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/ChatWindow.svelte')
			},
			{
				match: { kind: 'exact', id: 'chatrbot-prefs' },
				role: 'prefs',
				title: () => 'chatrbot Preferences',
				size: () => ({ w: 360, h: 280 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/ChatrbotPrefs.svelte')
			}
		],
		launch: { kind: 'custom', handler: launchChatrbot },
		aboutSpec: {
			title: 'chatrbot',
			version: 'v1.0',
			tagline: 'the chat app inside Terminal',
			glyph: 'cb',
			glyphBg: 'var(--accent)',
			glyphFg: 'var(--paper)',
			sections: [
				{
					h: 'WHAT IT DOES',
					body: "chatrbot lets you talk to AI versions of characters from shows people can't shut up about. Jerry, Michael, Logan Roy. Sometimes too in character. They'll text back."
				},
				{
					h: 'THE RULE',
					body: "You can only chat with characters from a show that is currently broadcasting on the TV Guide. If The Office isn't on right now, you can't text Michael. Wait for the next airing — like real TV. This is the point of the whole thing. Scarcity is the feature."
				},
				{
					h: "WHAT IT WON'T DO",
					body: "Characters will not break the fourth wall. They will not write your essay. They will not be polite if their character isn't polite. Some of them will be mean to you. That's between you and the character, not you and us."
				},
				{
					h: 'CREDITS',
					body: 'The cast and crew of every show we lovingly satirize. Anthropic, for the engine. You, for hanging out.'
				},
				{
					h: 'NOT THE REAL THING',
					body: 'Unofficial, non-commercial parody. Every character here is an AI parody inspired by a fictional TV character — not the real person, actor, or studio — and chatrbot is not affiliated with or endorsed by any rights holder. All trademarks and character rights belong to their respective owners.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New Conversation',
						shortcut: '⌘N',
						action: () => os.startNewConversation()
					},
					{
						type: 'action',
						label: 'Close Conversation',
						shortcut: '⌘W',
						action: () => os.closeFocused()
					},
					{ type: 'separator' },
					{ type: 'action', label: 'Browse TV Guide', action: () => os.openWindow('tv-guide') }
				]
			},
			{
				label: 'Conversation',
				items: [
					{ type: 'action', label: 'Clear transcript', disabled: true },
					{ type: 'action', label: 'Export as .txt', disabled: true },
					{ type: 'separator' },
					{ type: 'action', label: 'End chat (politely)', action: () => os.closeFocused() }
				]
			},
			{
				label: 'View',
				items: [
					{ type: 'action', label: 'Show timestamps', disabled: true },
					{ type: 'action', label: 'Compact bubbles', disabled: true }
				]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'Preferences…',
						shortcut: '⌘,',
						action: () => os.openPreferences('chatrbot')
					},
					{
						type: 'action',
						label: "Why can't I chat now?",
						action: () =>
							os.alert({
								title: 'The airing rule',
								body: "You can only chat with characters from shows that are currently broadcasting. Wait for your show to come on — like real TV. The TV Guide tells you what's on.",
								buttons: [{ label: 'Got it', primary: true }]
							})
					},
					{ type: 'separator' },
					{ type: 'action', label: 'About chatrbot', action: () => os.openAbout('chatrbot') }
				]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'recorder',
		name: 'Camera',
		fileName: 'Camera.app',
		category: 'utilities',
		description: 'Record short webcam clips',
		icon: 'REC',
		removable: true,
		desktopAliasByDefault: true,
		isSystem: false,
		status: 'released',
		iconKind: 'tv',
		store: {
			category: 'ent',
			publisher: 'POLAROID-ISH',
			tagline: 'Short clips.',
			boxIcon: 'camera',
			back: 'Records 8-second video clips from your webcam. They are square. They are low resolution. You will use this exactly twice and then never again.',
			inside: ['Record button', 'Flip front/back', 'One sepia filter'],
			reqs: 'Terminal OS 1.0 · A webcam'
		},
		// Camera is exact-only: one fixed `recorder` window. There is NO
		// `recorder-`/`recorder:` prefix — recorded clips are tagged
		// opensWith:'player' and open in the system Player (the bug_002 fix) — and
		// no `opens` here (the Camera UI isn't a doc handler).
		windows: [
			{
				match: { kind: 'exact', id: 'recorder' },
				role: 'app',
				title: () => 'Camera.app',
				size: () => ({ w: 360, h: 480 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/recorder/RecorderWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'Camera',
			version: 'v1.0',
			tagline: 'record short clips from your webcam',
			glyph: 'REC',
			glyphBg: 'var(--accent)',
			glyphFg: 'var(--paper)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A camcorder on your desktop. Open Camera, look at the lens, record up to 30 seconds. Clips are saved locally in your browser.'
				},
				{
					h: 'LIMITS',
					body: 'Max 30 seconds per clip. Clips are limited by free disk space — Camera warns before saving when Terminal HD is nearly full. The disk manifest lives in localStorage; clip bytes live in IndexedDB, so backup before clearing site data.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New Recording',
						shortcut: '⌘N',
						action: () => os.openWindow('recorder')
					},
					{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About Camera', action: () => os.openAbout('recorder') }]
			}
		],
		// The "● REC" menu-bar badge rides the active-app status channel: it shows
		// only while Camera is focused and recording. recorderState flips on
		// start/stop, and MenuBar's $derived(app.statusExtra?.(os)) re-runs on the flip.
		statusExtra: () => (recorderState.recording ? { label: 'REC', kind: 'rec' } : null)
	}),

	defineApp({
		id: 'player',
		name: 'Player',
		fileName: 'Player.app',
		category: 'system',
		description: 'Plays video files',
		icon: '▶',
		removable: false,
		desktopAliasByDefault: false,
		isSystem: true,
		iconKind: 'tv',
		// Flat window model: the Player has no fixed window, only minted
		// player:<fileId> instances. It is a GENERAL video document handler —
		// declaring the content-types it opens is what routes any video file here
		// via os.openDocument, with no per-app switch. A clip made by the
		// (removable) Camera app opens here even after Camera is uninstalled,
		// because the Player is a system app that is always present.
		windows: [
			{
				// The Player's own launch window. Opening Player.app from Applications
				// (no document) lands here and shows an empty state. It resolves
				// through the flat matcher — exact id 'player' — so the Player needs
				// no fixed `window` field; getAppWindowId('player') still returns
				// 'player'. Distinct from the minted player:<fileId> instances below.
				match: { kind: 'exact', id: 'player' },
				role: 'app',
				title: () => 'Player',
				size: () => ({ w: 480, h: 380, minW: 320, minH: 240 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/player/MediaPlayerWindow.svelte')
			},
			{
				match: { kind: 'prefix', prefix: 'player:', arg: 'fileId' },
				role: 'app',
				title: ({ args, fs }) => fs.peekNode(args.fileId)?.name ?? 'Player',
				size: () => ({ w: 480, h: 380, minW: 320, minH: 240 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/player/MediaPlayerWindow.svelte'),
				opens: { contentTypes: ['video/webm', 'video/mp4'], fileTypes: ['recording'] }
			}
		],
		aboutSpec: {
			title: 'Player',
			version: 'v1.0',
			tagline: 'play video clips',
			glyph: '▶',
			glyphBg: 'var(--accent)',
			glyphFg: 'var(--paper)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'The system video player. Opens any video file — clips recorded with Camera, or other video saved to disk — and plays it in its own window.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About Player', action: () => os.openAbout('player') }]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'stats',
		name: 'Stats',
		fileName: 'Stats.app',
		category: 'utilities',
		description: 'System statistics',
		icon: '≡',
		removable: true,
		desktopAliasByDefault: true,
		isSystem: false,
		status: 'released',
		iconKind: 'calc',
		store: {
			category: 'ent',
			publisher: 'NUMBERS LTD.',
			tagline: 'Suspicious data.',
			boxIcon: 'chart',
			back: 'Shows numbers about your Terminal usage. None of the numbers are real. The bar chart is for vibes. "Messages sent today: 14,209." No there weren\'t.',
			inside: ['Three charts', 'One leaderboard', 'Honesty (none)'],
			reqs: 'Terminal OS 1.0'
		},
		// One fixed window; StatsWindow reads its counts off getAppContext(), no props.
		windows: [
			{
				match: { kind: 'exact', id: 'stats' },
				role: 'app',
				title: () => 'Stats.app',
				size: () => ({ w: 360, h: 360 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/stats/StatsWindow.svelte')
			}
		],
		aboutSpec: {
			title: 'Stats',
			version: 'v0.1',
			tagline: 'the very simple stats app',
			glyph: '≡',
			glyphBg: 'var(--paper-soft)',
			glyphFg: 'var(--ink)',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A very simple stats app. Currently shows placeholders; eventually it might pull real numbers from analytics. Undecided.'
				},
				{
					h: 'ACCURACY',
					body: "None of these numbers are accurate. They are jokes. Don't quote us."
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }]
			},
			{
				label: 'View',
				items: [{ type: 'action', label: 'Refresh (does nothing yet)', disabled: true }]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About Stats', action: () => os.openAbout('stats') }]
			}
		],
		statusExtra: () => null
	}),

	defineApp({
		id: 'error',
		name: 'DO_NOT_OPEN',
		fileName: 'DO_NOT_OPEN',
		category: 'utilities',
		description: 'Mystery app',
		icon: '⚠',
		removable: true,
		desktopAliasByDefault: true,
		isSystem: false,
		status: 'released',
		iconKind: 'floppy',
		store: {
			category: 'business',
			publisher: '???',
			tagline: "Don't.",
			boxIcon: 'bomb',
			back: 'You were told not to open this. The name is right there. DO_NOT_OPEN. And yet here you are, reading the back of the box. There is no refund. There is no support. There is only whatever happens next.',
			inside: ['One warning', 'One consequence', 'No undo'],
			reqs: 'Terminal OS 1.0 · Hubris',
			// Shelved after Calc and Pixel Paint even though its manifest entry
			// comes first (manifest order is OS identity order, not shelf order).
			shelfOrder: 1
		},
		// ErrorDialog reads its close action off getAppContext().window, no props. role:'app'
		// because this is a launchable window (error has a desktop alias, so
		// getAppWindowId('error') must resolve to it). Its menu-bar identity reads as
		// Finder via the one remaining WINDOW_APP_OVERRIDES entry (checked before
		// matchWindow), even though this manifest's appId is 'error'.
		windows: [
			{
				match: { kind: 'exact', id: 'error' },
				role: 'app',
				title: () => 'System Error',
				size: () => ({ w: 420, h: 260 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/finder/ErrorDialog.svelte')
			}
		],
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'tetra',
		name: 'Tetra',
		fileName: 'Tetra.app',
		category: 'entertainment',
		description: 'Falling block puzzle',
		icon: '▦',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// App-supplied sprite (falling blocks) — proves the open icon model: no
		// PixelIcon glyph branch, just palette rows rendered generically.
		iconSprite: [
			'................',
			'................',
			'..KKKK..........',
			'..KBBK..........',
			'..KBBK....KKKK..',
			'..KKKK....KPPK..',
			'..KKKK....KPPK..',
			'..KBBK....KKKK..',
			'..KBBK....KKKK..',
			'..KKKK....KPPK..',
			'..KKKKKKKKKPPK..',
			'..KBBKKBBKKKKK..',
			'..KBBKKBBK......',
			'..KKKKKKKK......',
			'................',
			'................'
		],
		store: {
			category: 'games',
			publisher: 'ELORG-ISH',
			tagline: "Stack 'em up.",
			boxIcon: 'tetra',
			sticker: 'STAFF_PICK',
			back: "Falling blocks. Build rows. Don't lose. There are no levels, no story, no characters. The blocks fall faster the longer you play. That's the whole game and that has always been enough.",
			inside: ['Endless mode', 'Two-player attack', 'MIDI soundtrack'],
			reqs: 'Terminal OS 1.0 · 256K RAM'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'solitaire',
		name: 'Solitaire',
		fileName: 'Solitaire.app',
		category: 'entertainment',
		description: 'Card game',
		icon: '♠',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// A diamond playing card.
		iconSprite: [
			'................',
			'....KKKKKKKK....',
			'....KWWWWWWK....',
			'....KRWWWWWK....',
			'....KWWRRWWK....',
			'....KWRRRRWK....',
			'....KRRRRRRK....',
			'....KRRRRRRK....',
			'....KWRRRRWK....',
			'....KWWRRWWK....',
			'....KWWWWWWK....',
			'....KWWWWWWK....',
			'....KWWWWWRK....',
			'....KKKKKKKK....',
			'................',
			'................'
		],
		store: {
			category: 'games',
			publisher: 'KLONDIKE CO.',
			tagline: 'A patience.',
			boxIcon: 'card',
			back: 'The version of solitaire your aunt plays during conference calls. Drag cards. Win or restart. The deck shuffles. It is, in fact, winnable.',
			inside: ['Klondike', 'FreeCell', 'Spider (broken)'],
			reqs: 'Terminal OS 1.0'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'minesweep',
		name: 'Minesweep',
		fileName: 'Minesweep.app',
		category: 'entertainment',
		description: 'Grid puzzle with bombs',
		icon: '💣',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// A round bomb with a lit fuse.
		iconSprite: [
			'................',
			'................',
			'.........KY.....',
			'.........KKO....',
			'................',
			'.....KKKKKK.....',
			'....KKKKKKKK....',
			'...KKAAKKKKKK...',
			'...KKAKKKKKKK...',
			'...KKKKKKKKKK...',
			'...KKKKKKKKKK...',
			'...KKKKKKKKKK...',
			'...KKKKKKKKKK...',
			'....KKKKKKKK....',
			'.....KKKKKK.....',
			'................'
		],
		store: {
			category: 'games',
			publisher: 'BOMB SQUAD',
			tagline: 'Click. Pray.',
			boxIcon: 'bomb',
			sticker: 'SALE',
			back: "A grid. Some squares have bombs. Most don't. Numbers tell you how many bombs are adjacent. You will lose. Repeatedly. Then suddenly you'll be very good at this.",
			inside: ['Beginner / Intermediate / Expert', 'Hi-score table', 'One unfair custom mode'],
			reqs: 'Terminal OS 1.0'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'zorquest',
		name: 'ZorQuest',
		fileName: 'ZorQuest.app',
		category: 'entertainment',
		description: 'Text adventure',
		icon: '📜',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// A parchment scroll with wooden rollers.
		iconSprite: [
			'................',
			'................',
			'..SSKKKKKKKKSS..',
			'..SSKCCCCCCKSS..',
			'..SSKCCCCCCKSS..',
			'..SSKCCCCCCKSS..',
			'....KCDDDDCK....',
			'....KCCCCCCK....',
			'....KCDDDCCK....',
			'....KCCCCCCK....',
			'..SSKCDDDDCKSS..',
			'..SSKCCCCCCKSS..',
			'..SSKCCCCCCKSS..',
			'..SSKKKKKKKKSS..',
			'................',
			'................'
		],
		store: {
			category: 'games',
			publisher: 'INFOCOMME',
			tagline: 'Eaten by a grue.',
			boxIcon: 'scroll',
			back: 'A text adventure. You type GO NORTH. The game says "It is dark. You are likely to be eaten by a grue." Then it eats you. This goes on for about 60 hours.',
			inside: ['Map (sold separately)', 'Adventure parser', 'One unsolvable puzzle'],
			reqs: 'Terminal OS 1.0 · A pencil'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'calc',
		name: 'Calc.app',
		fileName: 'Calc.app',
		category: 'productivity',
		description: 'Calculator',
		icon: '🧮',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// A desk calculator with a green display.
		iconSprite: [
			'................',
			'...KKKKKKKKKK...',
			'...KGGGGGGGGK...',
			'...KGGGGGKKGK...',
			'...KGGGGGGGGK...',
			'...KTTTTTTTTK...',
			'...KKKTKKTKKK...',
			'...KTTTTTTTTK...',
			'...KKKTKKTKKK...',
			'...KTTTTTTTTK...',
			'...KKKTKKTKKK...',
			'...KTTTTTTTTK...',
			'...KKKTKKTOOK...',
			'...KTTTTTTTTK...',
			'...KKKKKKKKKK...',
			'................'
		],
		store: {
			category: 'business',
			publisher: 'TI-ISH',
			tagline: 'Adds numbers.',
			boxIcon: 'calc',
			back: 'A calculator. It adds, subtracts, multiplies, divides. There is one button labeled "sqrt". There is no "log". You don\'t need "log".',
			inside: ['Basic mode', 'Programmer mode (broken)', 'Tape printout'],
			reqs: 'Terminal OS 1.0'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'paint',
		name: 'Pixel Paint',
		fileName: 'Pixel Paint.app',
		category: 'productivity',
		description: 'Bitmap painting',
		icon: '🖌',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		status: 'coming-soon',
		iconKind: 'doc',
		// A canvas of paint dabs beside a brush.
		iconSprite: [
			'................',
			'...........OO...',
			'...........OO...',
			'...........OO...',
			'..........SSSS..',
			'.KKKKKKKKKSSSS..',
			'.KWOWBWGWK.DD...',
			'.KWWWWWWWK.DD...',
			'.KWYWPWVWK......',
			'.KWWWWWWWK......',
			'.KWGWOWBWK......',
			'.KWWWWWWWK......',
			'.KKKKKKKKK......',
			'................',
			'................',
			'................'
		],
		store: {
			category: 'business',
			publisher: 'CLARIS-ISH',
			tagline: '256 colors.',
			boxIcon: 'brush',
			sticker: 'STAFF_PICK',
			back: "A bitmap painting program. Click to make pixels. The pixels are square. The pixels are the point. Saves to .bmp because .png hadn't been invented.",
			inside: ['256-color palette', 'Bucket fill', "One spray-paint tool that doesn't work right"],
			reqs: 'Terminal OS 1.0 · 1MB RAM'
		},
		menus: () => [],
		aboutSpec: { title: '', version: '', tagline: '', glyph: '', glyphBg: '', sections: [] }
	}),

	defineApp({
		id: 'dialer',
		name: 'The Dialer',
		fileName: 'Dialer.app',
		category: 'entertainment',
		description: 'Dial-up terminal. Four boards. Maybe more.',
		icon: '☎',
		removable: true,
		desktopAliasByDefault: false,
		isSystem: false,
		// Live: the app is whole — dial screen, live boards, files, the door
		// game, the Back Room, the hunt, and the Autodialer, over its own
		// /api/dialer/* server side (docs/adr/0008 route-ownership guardrail).
		status: 'released',
		iconKind: 'doc',
		// A desk telephone, manifest-owned (no shared PixelIcon glyph edit).
		iconSprite: [
			'................',
			'................',
			'..KKKKKKKKKKKK..',
			'.KRRKKKKKKKKRRK.',
			'.KRRRRRRRRRRRRK.',
			'.KKRRKKKKKKRRKK.',
			'..KKKKRRRRKKKK..',
			'....KRRRRRRK....',
			'...KRRRRRRRRK...',
			'..KRRWWRRWWRRK..',
			'..KRRWWRRWWRRK..',
			'..KRRWWRRWWRRK..',
			'..KRRRRRRRRRRK..',
			'..KKKKKKKKKKKK..',
			'................',
			'................'
		],
		store: {
			category: 'ent',
			publisher: 'CROSSTALK SYSTEMS',
			tagline: 'Your modem misses you.',
			boxIcon: 'phone',
			back: 'A 2400-baud terminal and a phone line into a town that never logged off. Four boards answer — and the callers are real. Rumor says a fifth board answers too, if you know where to look.',
			inside: ['Real handshake audio', 'Live boards, real callers', 'One number nobody posts'],
			reqs: 'Terminal OS 1.0 · Speakers on'
		},
		windows: [
			{
				match: { kind: 'exact', id: 'dialer' },
				role: 'app',
				title: () => 'The Dialer',
				size: () => ({ w: 720, h: 540 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/dialer/DialerWindow.svelte')
			},
			{
				match: { kind: 'exact', id: 'dialer-prefs' },
				role: 'prefs',
				title: () => 'Dialer Preferences',
				size: () => ({ w: 360, h: 380 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/apps/dialer/DialerPrefs.svelte')
			}
		],
		// The menu bar reaches the window through the dialerBus module store —
		// menus(os) closures can't touch component state directly.
		menus: (os) => [
			{
				label: 'File',
				items: [
					{ type: 'action', label: 'Hang Up', shortcut: '⌘H', action: () => dialerBus.hangUp() },
					{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Line',
				items: [
					{ type: 'action', label: 'Phonebook…', action: () => dialerBus.showPhonebook() },
					{ type: 'action', label: 'Autodialer…', action: () => dialerBus.startSweep() },
					{
						type: 'action',
						label: 'Preferences…',
						shortcut: '⌘,',
						action: () => os.openWindow('dialer-prefs')
					}
				]
			},
			{
				label: 'Help',
				items: [{ type: 'action', label: 'About The Dialer', action: () => os.openAbout('dialer') }]
			}
		],
		aboutSpec: {
			title: 'The Dialer',
			version: 'v1.0',
			tagline: 'shall we place a call?',
			glyph: '☎',
			glyphBg: '#1a1206',
			glyphFg: '#ffb000',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A 2400-baud modem, a phone line, and every board in the 616 that still answers. Dial the number on the sticky note, sit through the handshake, and you are on The Rusty Diskette. The boards are real: the callers, the posts, the files, and the person in [C]hat are all live.'
				},
				{
					h: 'HOW TO USE IT',
					body: 'Type a number and press DIAL. Read the boards, post, upload a file (upload one, earn three downloads). Numbers you see on screen get filed in the Phonebook — dial them to find more boards. The Autodialer sweeps a block of the exchange, one a night. There is a fifth number nobody posts.'
				},
				{
					h: 'THE RULES OF THE HOUSE',
					body: 'Forty-five minutes of connect time a day. One post a minute. The sysop cleans up overnight — mind your manners and he stays out of your way. Lose your password and you register a new handle; that was period-correct too.'
				},
				{
					h: 'CREDITS',
					body: 'Captain Vector, Mainframe Mary, Slag, and one operator who never came back. Built on Terminal OS. No real modems were harmed.'
				}
			]
		}
	}),

	defineApp({
		id: 'vcr',
		name: 'VCR',
		fileName: 'VCR.app',
		category: 'entertainment',
		description: 'Retro video player',
		icon: '📼',
		removable: true,
		desktopAliasByDefault: true,
		isSystem: false,
		status: 'released',
		iconKind: 'tv',
		store: {
			category: 'ent',
			publisher: 'ARCHIVE LABS',
			tagline: 'Be kind, rewind.',
			boxIcon: 'vcr',
			sticker: 'NEW',
			back: 'A video cassette recorder for your desktop. Loads tapes from the Internet Archive — full episodes of The Computer Chronicles, BBS: The Documentary, and other relics of early computing. Hit play. Watch Stewart Cheifet explain the World Wide Web in 1996.',
			inside: ['Four show collections', 'Internet Archive streaming', 'CRT display mode'],
			reqs: 'Terminal OS 1.0 · Internet'
		},
		// The main VCR window + its prefs dialog. The main window's
		// title/size/component are device-aware: SpecCtx bans the reactive `os` but
		// NOT module stores, so these read `vcrPrefs.device` directly (generic carries
		// minW 480 / minH 470). The two decks are separate imports so only the
		// selected one enters the bundle (#28). A device switch while a vcr window is
		// open calls invalidateWindow('vcr') (see vcr-prefs.svelte) so the next
		// resolve picks the new deck + size.
		windows: [
			{
				match: { kind: 'exact', id: 'vcr' },
				role: 'app',
				title: () => 'VCR.app',
				size: () =>
					vcrPrefs.device === 'generic'
						? { w: 560, h: 523, minW: 480, minH: 470 }
						: { w: 900, h: 560, minW: 620, minH: 420 },
				component: serverRender
					? unavailableOnServer
					: () =>
							vcrPrefs.device === 'ag500r'
								? import('$lib/apps/vcr/VCRWindowAG500R.svelte')
								: import('$lib/apps/vcr/VCRWindow.svelte')
			},
			{
				match: { kind: 'exact', id: 'vcr-prefs' },
				role: 'prefs',
				title: () => 'VCR Preferences',
				size: () => ({ w: 360, h: 300 }),
				component: serverRender
					? unavailableOnServer
					: () => import('$lib/components/VCRPrefs.svelte')
			}
		],
		aboutSpec: {
			title: 'VCR',
			version: 'v1.0',
			tagline: 'be kind, rewind',
			glyph: '📼',
			glyphBg: '#1a1a1a',
			glyphFg: '#3f3',
			sections: [
				{
					h: 'WHAT IT IS',
					body: 'A video cassette recorder for your desktop. Loads tapes from the Internet Archive — full episodes of retro computing shows, streamed directly to your CRT.'
				},
				{
					h: 'THE LIBRARY',
					body: 'The Computer Chronicles (1983–2002), BBS: The Documentary, The Computer Programme, the 1972 ARPANET documentary, and Net Cafe. More tapes being added.'
				},
				{
					h: 'HOW IT WORKS',
					body: 'Pick a show from the tape library. Pick an episode. Hit play. The video streams from archive.org. No account needed, no ads, no fees.'
				},
				{
					h: 'CREDITS',
					body: 'The Internet Archive, for preserving everything. Stewart Cheifet, for 20 years of Computer Chronicles. Jason Scott, for the BBS Documentary. The BBC, for The Computer Programme.'
				}
			]
		},
		menus: (os) => [
			{
				label: 'File',
				items: [
					{
						type: 'action',
						label: 'New VCR Window',
						shortcut: '⌘N',
						action: () => os.openWindow('vcr')
					},
					{ type: 'action', label: 'Close', shortcut: '⌘W', action: () => os.closeFocused() }
				]
			},
			{
				label: 'Help',
				items: [
					{
						type: 'action',
						label: 'Preferences…',
						shortcut: '⌘,',
						action: () => os.openPreferences('vcr')
					},
					{ type: 'separator' },
					{ type: 'action', label: 'About VCR', action: () => os.openAbout('vcr') }
				]
			}
		],
		statusExtra: () => null
	})
];

/**
 * App display name from the static manifest registry. The system app's per-app
 * About title (`about:<id>`) needs it, and that title runs inside getWindowDef
 * with no `os` (SpecCtx is { args, fs }) — so it resolves the name purely over
 * MANIFESTS, which is a fully-initialized module constant by the time any window
 * opens. Declared after MANIFESTS; the title closure above is only invoked at
 * window-open time, long after this module finishes loading.
 */
function manifestName(appId: string): string {
	return MANIFESTS.find((m) => m.id === appId)?.name ?? '';
}
