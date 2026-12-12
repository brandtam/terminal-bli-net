import { RECORDINGS_ID, type TerminalFS } from '$lib/terminalos/filesystem/terminal-fs';

export function saveRecording(
	fs: TerminalFS,
	bytes: ArrayBuffer,
	contentType: string,
	duration: number
) {
	const nextName = () => {
		let number = fs.findByApp('recorder', RECORDINGS_ID).length + 1;
		while (fs.exists(RECORDINGS_ID, `Clip ${number} (${duration}s).webm`)) number++;
		return `Clip ${number} (${duration}s).webm`;
	};
	return fs.createBlobFile(RECORDINGS_ID, nextName, bytes, {
		appId: 'recorder',
		opensWith: 'player',
		fileType: 'recording',
		contentType
	});
}
