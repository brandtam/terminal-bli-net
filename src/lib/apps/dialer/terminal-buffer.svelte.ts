import { compileMarkup, type Run } from './terminal';

/**
 * The reactive display buffer behind the terminal: an append-only scroll of
 * colored runs, fed through a queue so text arrives at baud speed instead of
 * all at once. The component owns the clock (it calls `tick` from a rAF
 * loop); the buffer just moves characters from queue to screen, which keeps
 * it fully testable without timers.
 */
export class TerminalBuffer {
	static readonly COLS = 80;
	static readonly MAX_LINES = 600;

	lines = $state<Run[][]>([[]]);
	typing = $state(false);

	private queue: { ch: string; fg: string | null }[] = [];
	private head = 0;
	private col = 0;

	/** Queue markup text for baud-speed output. A newline is appended. */
	print(markup: string): void {
		for (const run of compileMarkup(markup)) {
			for (const ch of run.text) this.queue.push({ ch, fg: run.fg });
		}
		this.queue.push({ ch: '\n', fg: null });
		this.typing = true;
	}

	printLines(lines: string[]): void {
		for (const line of lines) this.print(line);
	}

	/** Emit up to `count` queued characters. The rAF loop calls this. */
	tick(count: number): void {
		for (let i = 0; i < count && this.head < this.queue.length; i++) {
			this.emit(this.queue[this.head++]);
		}
		if (this.head === this.queue.length) {
			this.queue.length = 0;
			this.head = 0;
			this.typing = false;
		} else if (this.head >= 1024 && this.head >= this.queue.length / 2) {
			// Reclaim consumed entries even when new output keeps arriving.
			this.queue = this.queue.slice(this.head);
			this.head = 0;
		}
	}

	/**
	 * Complete everything queued instantly. The component calls this on any
	 * keypress mid-type (the PRD's merciful skip) and then still routes the
	 * key — type-ahead, not consumption.
	 */
	skip(): void {
		this.tick(this.queue.length);
	}

	clear(): void {
		this.lines = [[]];
		this.queue.length = 0;
		this.head = 0;
		this.col = 0;
		this.typing = false;
	}

	/**
	 * Instantly append a fully-rendered line, bypassing the baud queue. For
	 * status the caller rewrites in place (the XMODEM progress bar) rather than
	 * types out — a gauge shouldn't stream one hash at a time.
	 */
	commit(markup: string): void {
		if (this.col !== 0) {
			this.lines.push([]);
			this.col = 0;
		}
		this.lines[this.lines.length - 1] = compileMarkup(markup);
		this.lines.push([]);
		this.trim();
	}

	/** Replace the most recently committed line in place (the moving gauge). */
	replaceLast(markup: string): void {
		const index = this.col === 0 ? this.lines.length - 2 : this.lines.length - 1;
		if (index >= 0) this.lines[index] = compileMarkup(markup);
	}

	private trim(): void {
		if (this.lines.length > TerminalBuffer.MAX_LINES)
			this.lines.splice(0, this.lines.length - TerminalBuffer.MAX_LINES);
	}

	/** The whole visible screen as plain text (for tests and copy/paste). */
	toText(): string {
		return this.lines.map((line) => line.map((r) => r.text).join('')).join('\n');
	}

	private emit(token: { ch: string; fg: string | null }): void {
		if (token.ch === '\n' || this.col >= TerminalBuffer.COLS) {
			this.lines.push([]);
			this.col = 0;
			this.trim();
			if (token.ch === '\n') return;
		}
		const line = this.lines[this.lines.length - 1];
		const last = line[line.length - 1];
		if (last && last.fg === token.fg) {
			// Mutating the run in place keeps runs coalesced; reassigning the
			// array element (not just the string) keeps $state reactivity honest.
			line[line.length - 1] = { text: last.text + token.ch, fg: last.fg };
		} else {
			line.push({ text: token.ch, fg: token.fg });
		}
		this.col++;
	}
}
