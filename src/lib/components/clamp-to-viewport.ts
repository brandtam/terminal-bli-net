type Position = { x: number; y: number };

export function clampToViewport(el: HTMLElement, position: Position) {
	let frame = 0;
	function update({ x, y }: Position) {
		window.cancelAnimationFrame(frame);
		el.style.left = `${x}px`;
		el.style.top = `${y}px`;
		frame = requestAnimationFrame(() => {
			const rect = el.getBoundingClientRect();
			if (rect.right > window.innerWidth) el.style.left = `${Math.max(0, x - rect.width)}px`;
			if (rect.bottom > window.innerHeight) el.style.top = `${Math.max(0, y - rect.height)}px`;
		});
	}
	update(position);
	return { update, destroy: () => window.cancelAnimationFrame(frame) };
}
