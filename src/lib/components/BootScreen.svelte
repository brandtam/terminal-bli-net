<script lang="ts">
	let {
		visible = true,
		onSkip,
		onComplete
	}: {
		visible: boolean;
		onSkip?: () => void;
		onComplete?: () => void;
	} = $props();

	let show = $state(true);
</script>

{#if show}
	<div
		class="boot-screen"
		class:fade-out={!visible}
		ontransitionend={() => {
			if (!visible) {
				show = false;
				onComplete?.();
			}
		}}
	>
		<div class="boot-content">
			<div class="boot-glyph">:)</div>
			<div class="boot-label">Terminal</div>
			{#if onSkip}<button class="skip" onclick={onSkip}>Skip startup</button>{/if}
		</div>
	</div>
{/if}

<style>
	.boot-screen {
		position: fixed;
		inset: 0;
		background: var(--brand-color-ink, #0a0a0a);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 99999;
		opacity: 1;
		transition: opacity 300ms ease-out;
	}

	.boot-screen.fade-out {
		opacity: 0;
		pointer-events: none;
	}

	.skip {
		position: absolute;
		bottom: 10%;
		left: 50%;
		transform: translateX(-50%);
		background: transparent;
		border: 1px solid currentColor;
		color: var(--brand-color-paper, #e8e1d3);
		padding: 6px 12px;
		cursor: pointer;
	}

	.boot-content {
		text-align: center;
		user-select: none;
	}

	.boot-glyph {
		font-family: var(--brand-font-display, 'Press Start 2P', monospace);
		font-size: 40px;
		color: var(--brand-color-orange, #f54e00);
		margin-bottom: 24px;
		animation: spin-steps 2s steps(1, end) forwards;
	}

	@keyframes spin-steps {
		0% {
			transform: rotate(0deg);
		}
		12.5% {
			transform: rotate(45deg);
		}
		25% {
			transform: rotate(90deg);
		}
		37.5% {
			transform: rotate(135deg);
		}
		50% {
			transform: rotate(180deg);
		}
		62.5% {
			transform: rotate(225deg);
		}
		75% {
			transform: rotate(270deg);
		}
		87.5% {
			transform: rotate(315deg);
		}
		100% {
			transform: rotate(360deg);
		}
	}

	.boot-label {
		font-family: var(--brand-font-display, 'Press Start 2P', monospace);
		font-size: 14px;
		color: var(--brand-color-paper, #e8e1d3);
		letter-spacing: 0.1em;
	}
</style>
