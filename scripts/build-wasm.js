import { execFileSync } from 'node:child_process';

const version = execFileSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).trim();
if (version !== 'wasm-bindgen 0.2.130')
	throw new Error('Install wasm-bindgen-cli 0.2.130 (see README)');
const target = 'wasm32-unknown-unknown';
execFileSync('cargo', ['build', '--locked', '--workspace', '--release', '--target', target], {
	stdio: 'inherit'
});
for (const name of ['cga', 'backup', 'dialer']) {
	execFileSync(
		'wasm-bindgen',
		['--target', 'web', '--out-dir', 'src/lib/generated', `target/${target}/release/${name}.wasm`],
		{ stdio: 'inherit' }
	);
}
