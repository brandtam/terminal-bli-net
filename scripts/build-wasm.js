// Ordinary builds only verify the checked-in web modules. Rust contributors
// regenerate explicitly, and CI independently reproduces every output byte.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const web = 'src/lib/generated';
const lock = 'wasm.lock';
const names = ['backup', 'cga', 'dialer'];
const inputs = [
	'rust-toolchain.toml',
	'Cargo.toml',
	'Cargo.lock',
	'scripts/build-wasm.js',
	...readdirSync('crates', { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/'))
].sort();
function fingerprint(directory) {
	const outputs = readdirSync(directory).sort();
	const expected = names
		.flatMap((name) => ['.js', '.d.ts', '_bg.wasm', '_bg.wasm.d.ts'].map((ext) => name + ext))
		.sort();
	if (outputs.join() !== expected.join()) throw Error('Unexpected Wasm output set. Run pnpm wasm.');
	const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
	return (
		[
			...inputs.map((file) => hash(file) + '  ' + file),
			...outputs.map((file) => hash(join(directory, file)) + '  ' + web + '/' + file)
		].join('\n') + '\n'
	);
}

function compile(directory) {
	const version = execFileSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).trim();
	if (version !== 'wasm-bindgen 0.2.130')
		throw new Error('Install wasm-bindgen-cli 0.2.130 (see README)');
	const target = 'wasm32-unknown-unknown';
	const cargo = resolve(process.env.CARGO_HOME || join(homedir(), '.cargo'));
	const registry = join(cargo, 'registry', 'src');
	execFileSync(
		'cargo',
		['build', '--locked', '--workspace', '--release', '--target', target, '--target-dir', 'target'],
		{
			stdio: 'inherit',
			// Rust panic locations otherwise embed the build user's home directory.
			env: {
				...process.env,
				CARGO_ENCODED_RUSTFLAGS: '--remap-path-prefix=' + registry + '=/cargo'
			}
		}
	);
	for (const name of names) {
		execFileSync(
			'wasm-bindgen',
			['--target', 'web', '--out-dir', directory, `target/${target}/release/${name}.wasm`],
			{ stdio: 'inherit' }
		);
	}
}

const mode = process.argv[2] ?? '--verify';
if (mode !== '--write') {
	if (fingerprint(web) !== readFileSync(lock, 'utf8'))
		throw Error(
			'Rust inputs or generated modules changed. Run pnpm wasm and commit the outputs and wasm.lock.'
		);
}
if (mode === '--write' || mode === '--rebuild') {
	const dir = mkdtempSync(join(tmpdir(), 'terminal-wasm-'));
	try {
		compile(dir);
		const regenerated = fingerprint(dir);
		if (mode === '--write') {
			mkdirSync(web, { recursive: true });
			for (const file of readdirSync(dir)) copyFileSync(join(dir, file), join(web, file));
			writeFileSync(lock, regenerated);
		} else if (regenerated !== fingerprint(web)) {
			throw Error('Pinned Rust rebuild differs from the checked-in web modules.');
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
} else if (mode !== '--verify') throw Error('Unknown Wasm build mode');
