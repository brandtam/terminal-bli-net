#!/usr/bin/env node

/**
 * Verifies every persistence key in persistence.ts is listed in the
 * BACKUP COVERAGE REGISTRY in backup.ts. Fails if a key is missing,
 * forcing a conscious decision about whether it should be backed up.
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const PERSISTENCE_PATH = resolve(ROOT, 'src/lib/persistence.ts');
const BACKUP_PATH = resolve(ROOT, 'src/lib/terminalos/filesystem/backup.ts');

const source = readFileSync(PERSISTENCE_PATH, 'utf8');
const keys = source.match(/const KEYS\s*=\s*\{([^}]+)\}/)?.[1];
const entries = keys ? [...keys.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
if (!entries.length) throw Error('No persistence keys found in persistence.ts');

const backup = readFileSync(BACKUP_PATH, 'utf8');
const registry = backup.match(/BACKUP COVERAGE REGISTRY[\s\S]*?\*\//)?.[0];
if (!registry) throw Error('Missing BACKUP COVERAGE REGISTRY in backup.ts');

// Match whole keys and require an explicit decision, even for excluded credentials.
const rows = registry.matchAll(/^\s*\*\s+(\S+)[^|\n]*\|\s*(?:Yes|No)\b/gm);
const covered = new Set([...rows].map((row) => row[1]));
const missing = [...entries, 'terminalos.manifest'].filter((key) => !covered.has(key));
if (missing.length) throw Error('Missing backup coverage in backup.ts for ' + missing.join(', '));
console.log(`${entries.length} persistence keys and manifest covered by the backup registry.`);
