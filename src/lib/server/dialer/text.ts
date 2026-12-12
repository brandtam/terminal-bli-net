export function normalizeBody(raw: string): string {
	return (
		raw
			.replace(/\r\n?/g, '\n')
			.replace(/\t/g, ' ')
			// eslint-disable-next-line no-control-regex
			.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
	);
}
