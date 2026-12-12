// An isolated workerd probe. Neither this Rust candidate nor its bridge is
// registered with the deployed Worker. Time batches from outside the isolate.
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import assert from 'node:assert/strict';

const root = resolve('build/probe');
mkdirSync(root, { recursive: true });
execFileSync(
	'rustc',
	[
		'--crate-type=cdylib',
		'--target=wasm32-unknown-unknown',
		'-O',
		'-C',
		'strip=symbols',
		'-o',
		root + '/slot.wasm',
		'-'
	],
	{
		input: `
#[no_mangle]
pub extern "C" fn slot(hour: u32, minute: u32) -> u32 { hour * 2 + minute / 30 }
`
	}
);
const lib = await build({
	configFile: false,
	logLevel: 'error',
	resolve: { alias: { $lib: resolve('src/lib') } },
	build: {
		write: false,
		lib: {
			entry: {
				schedule: 'src/lib/schedule.ts',
				ledger: 'src/lib/server/spend-ledger/ledger-core.ts'
			},
			formats: ['es']
		},
		minify: false
	}
});
const modules = lib[0].output.map((c) => ({
	type: 'ESModule',
	path: root + '/' + c.fileName,
	contents: c.code
}));
const entry = (name) => lib[0].output.find((c) => c.name === name).fileName;
const source = `
import {LedgerCore} from './${entry('ledger')}';
import {getSlotIndex} from './${entry('schedule')}';
import mod from './slot.wasm';
const wasm = new WebAssembly.Instance(mod).exports;
const date=new Date('2026-01-01T10:17:00Z');
export default {fetch(request){
 const mode=new URL(request.url).pathname.slice(1);
 let sum=0;
 if(mode==='ledger'){
 let id=0;
 const core=new LedgerCore({ceilings:{dailySpendUsd:100000,dailyRequests:100000,monthlyProviderUsd:{claude:100000,openai:100000}},reservationTtlMs:60000,idFactory:()=>String(++id)});
 const req={candidates:[{provider:'openai',model:'gpt-4o-mini'}],maxInputTokens:8000,maxOutputTokens:300};
 for(let i=0;i<10000;i++){
 const res=core.reserve(req,date);
 if(!res.ok)throw Error('unexpected refusal');
 core.reconcile(res.reservationId,{provider:'openai',usd:0.001},date);
 sum++;
 }
 }else if(mode==='advancing'){
 const clock = new Date(date);
 for(let i=0;i<10000;i++){
 clock.setTime(date.getTime()+i);
 sum+=getSlotIndex(clock,'Asia/Kathmandu');
 }
 }else if(mode==='intl'){
 for(let i=0;i<10000;i++)sum+=getSlotIndex(date,'Asia/Kathmandu');
 }else{
 for(let i=0;i<1000000;i++){
 const hour=i%24,minute=i%60;
 sum+=mode==='wasm'?wasm.slot(hour,minute):hour*2+Math.floor(minute/30);
 }
 }
 return new Response(String(sum));
}};
`;
const mf = new Miniflare(
	convertV4MiniflareOptions({
		modulesRoot: root,
		modules: [
			{ type: 'ESModule', path: root + '/index.js', contents: source },
			...modules,
			{ type: 'CompiledWasm', path: root + '/slot.wasm' }
		],
		compatibilityDate: '2026-05-24'
	})
);
try {
	console.log('Standalone slot wasm bytes', readFileSync(root + '/slot.wasm').length);
	for (const mode of ['js', 'wasm', 'intl', 'advancing', 'ledger']) {
		const times = [];
		for (let i = 0; i < 11; i++) {
			const start = performance.now();
			const result = await mf.dispatchFetch('http://bench.local/' + mode);
			const sum = Number(await result.text());
			assert.equal(
				sum,
				mode === 'ledger' ? 10000 : ['intl', 'advancing'].includes(mode) ? 320000 : 23499862
			);
			if (i >= 2) times.push(performance.now() - start);
		}
		console.log(mode, times.sort((a, b) => a - b)[4].toFixed(3), 'ms per batch');
	}
} finally {
	await mf.dispose();
}
