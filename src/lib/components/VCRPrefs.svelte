<script lang="ts">
	import './preferences.css';
	import { vcrPrefs, type VcrDevice } from '$lib/apps/vcr/vcr-prefs.svelte';
	import Dropdown from '$lib/components/Dropdown.svelte';

	const DEVICE_OPTIONS: { value: VcrDevice; label: string }[] = [
		{ value: 'ag500r', label: 'Panasonic AG-500R' },
		{ value: 'generic', label: 'Generic' }
	];

	function selectDevice(value: string) {
		if (value === 'ag500r' || value === 'generic') vcrPrefs.setDevice(value);
	}
</script>

<div class="window-content prefs-content">
	<h3 class="prefs-heading">VCR PREFERENCES</h3>
	<div class="pref-row">
		<div class="pref-label">DEVICE</div>
		<Dropdown options={DEVICE_OPTIONS} bind:value={() => vcrPrefs.device, selectDevice} />
		<div class="pref-hint">
			The AG-500R is the default — a heavy Panasonic monitor/player. Generic is the plain deck. Same
			tapes, different machine.
		</div>
	</div>
</div>
