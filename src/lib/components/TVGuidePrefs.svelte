<script lang="ts">
	import './preferences.css';
	import { getAppContext } from '$lib/os/os-context';

	const { os } = getAppContext();
	const tweaks = $derived(os.tweaks);
</script>

<div class="window-content prefs-content">
	<h3 class="prefs-heading">TV GUIDE PREFERENCES</h3>
	<div class="pref-row">
		<div class="pref-label">GRID LOOP</div>
		<input
			type="range"
			min={30}
			max={400}
			step={5}
			value={tweaks.tvGridLoop}
			oninput={(e) => os.setTweak('tvGridLoop', e.currentTarget.valueAsNumber)}
			style="width: 100%;"
		/>
		<div class="pref-hint">
			{tweaks.tvGridLoop}s · how long for the timeline to scroll a full 24 hours
		</div>
	</div>
	<div class="pref-row">
		<div class="pref-label">MARQUEE LOOP</div>
		<input
			type="range"
			min={10}
			max={120}
			step={2}
			value={tweaks.marqueeLoop}
			oninput={(e) => os.setTweak('marqueeLoop', e.currentTarget.valueAsNumber)}
			style="width: 100%;"
		/>
		<div class="pref-hint">{tweaks.marqueeLoop}s · bottom chyron drift speed</div>
	</div>
	<div class="pref-row">
		<div class="pref-label">PAUSE ON HOVER</div>
		<label style="display: flex; gap: 8px; align-items: center; cursor: pointer;">
			<input
				type="checkbox"
				checked={tweaks.tvPauseOnHover}
				onchange={(e) => os.setTweak('tvPauseOnHover', e.currentTarget.checked)}
			/>
			<span>{tweaks.tvPauseOnHover ? 'on' : 'off'}</span>
		</label>
		<div class="pref-hint">freeze the auto-scroll when your mouse is over the grid</div>
	</div>
	<p class="muted" style="margin-top: 16px; font-size: 15px;">
		Wallpaper, accent color, and other OS-wide settings live in the <span class="kbd">●</span> menu →
		Tweaks…
	</p>
</div>
