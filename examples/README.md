# Example apps

Start with [Hello World](hello-world/README.md). Copy one window, register the app, open it on a fresh Terminal HD, then check the catalog. Files here stay outside the shipped app tree until you copy them into `src/lib/apps/`.

For a working store app, see [Stats](../src/lib/apps/stats/StatsWindow.svelte) and the `stats` entry in [manifests.ts](../src/lib/terminalos/apps/manifests.ts). The [app author guide](../docs/writing-an-app.md) explains how to make an app installable, handle documents and use OS services.
