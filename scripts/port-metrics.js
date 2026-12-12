// Compare physical production source lines with the pre-port audit and
// count each statically reachable entry asset once, gzipped separately.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const base = '5b4f58536ff1f11740fb7a7e30dec83afa519537';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
for (const revision of [base, 'HEAD']) {
	const sources = git(
		'ls-tree',
		'-r',
		'--name-only',
		revision,
		'--',
		'src',
		'workers/reminder-agent/src',
		'crates'
	)
		.trim()
		.split('\n')
		.filter(
			(f) =>
				!f.startsWith('src/lib/generated/') &&
				/\.(js|ts|svelte|css|rs)$/.test(f) &&
				!/test|spec|\.d\.ts|vitest/.test(f)
		);
	let lines = 0,
		rust = 0;
	for (const path of sources) {
		const source = git('show', revision + ':' + path);
		const count = source.split('\n').length - Number(source.endsWith('\n'));
		if (path.endsWith('.rs')) rust += count;
		lines += count;
	}
	console.log(revision, { files: sources.length, lines, rust });
}
const dir = '.svelte-kit/output/client/';
const manifest = JSON.parse(readFileSync(dir + '.vite/manifest.json', 'utf8'));
const assets = new Set();
function visit(key) {
	const chunk = manifest[key];
	if (assets.has(chunk.file)) return;
	assets.add(chunk.file);
	for (const path of [...(chunk.css ?? []), ...(chunk.assets ?? [])]) assets.add(path);
	for (const dep of chunk.imports ?? []) visit(dep);
}
for (const name of ['entry/start', 'entry/app', 'nodes/0', 'nodes/3', 'WelcomeWindow']) {
	const key = Object.keys(manifest).find((k) => manifest[k].name === name);
	if (!key) throw Error('Missing ' + name);
	visit(key);
}
function sizes(files) {
	let raw = 0,
		gzip = 0;
	for (const file of files) {
		const data = readFileSync(dir + file);
		raw += data.length;
		gzip += gzipSync(data).length;
	}
	return { raw, gzip };
}
const initial = [...assets].filter((path) => /\.(js|css|wasm)$/.test(path));
console.log(
	'Initial',
	sizes(initial),
	'JS',
	sizes(initial.filter((f) => f.endsWith('.js'))),
	'CSS',
	sizes(initial.filter((f) => f.endsWith('.css')))
);
for (const { file } of Object.values(manifest))
	if (file.endsWith('.wasm')) console.log(file, sizes([file]));
if (initial.some((f) => f.endsWith('.wasm'))) throw Error('Unexpected eager WebAssembly');
