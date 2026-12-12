<script lang="ts">
	import { getAppContext } from '$lib/os/os-context';
	const { os } = getAppContext();
</script>

<div class="window-content" role="status">
	{#if os.catalogStatus === 'error'}
		<p>Couldn’t load the TV listings.</p>
		<button class="btn" onclick={() => os.loadCatalog()}>Retry</button>
	{:else}
		<p>Loading TV listings…</p>
	{/if}
</div>
