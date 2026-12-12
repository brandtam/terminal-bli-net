// Node cannot fetch the file: URL used by the web bindings.
import { readFileSync } from 'node:fs';
import { initSync } from '../src/lib/generated/dialer';
initSync({ module: readFileSync('src/lib/generated/dialer_bg.wasm') });
