// Node fetch does not support file: URLs. Initialize the same binary that
// Vite serves to browsers before importing the synchronous codec API.
import { readFileSync } from 'node:fs';
import { initSync } from '../src/lib/generated/cga';
import { initSync as initBackup } from '../src/lib/generated/backup';
initSync({ module: readFileSync('src/lib/generated/cga_bg.wasm') });
initBackup({ module: readFileSync('src/lib/generated/backup_bg.wasm') });
