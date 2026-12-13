// ── Store in-memory con persistenza write-through su file (data/db.json) ────
// In produzione: PostgreSQL (CTE ricorsive per il grafo referral) + Redis
// (classifiche real-time, rate limiting). Qui: singleton + JSON per demo.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DbState } from './types';
import { buildSeed, SCHEMA_VERSION } from './seed';

const DB_PATH = join(process.cwd(), 'data', 'db.json');

function load(): DbState {
  try {
    if (existsSync(DB_PATH)) {
      const raw = readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as DbState;
      if (
        parsed &&
        parsed.schema_version === SCHEMA_VERSION &&
        Array.isArray(parsed.recipes) &&
        parsed.recipes.length > 0
      ) {
        return parsed;
      }
    }
  } catch {
    // fallback al seed
  }
  const seed = buildSeed();
  persist(seed);
  return seed;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function persist(state: DbState): void {
  if (process.env.MARCHE_NO_PERSIST === '1') return; // usato dai test
  try {
    mkdirSync(join(process.cwd(), 'data'), { recursive: true });
    writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // filesystem read-only: resta in memoria
  }
}

export function persistSoon(state: DbState): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist(state), 300);
}

declare global {
  // eslint-disable-next-line no-var
  var __marcheDb: DbState | undefined;
}

export function db(): DbState {
  if (!globalThis.__marcheDb) globalThis.__marcheDb = load();
  return globalThis.__marcheDb;
}

export function resetDb(): DbState {
  const seed = buildSeed();
  globalThis.__marcheDb = seed;
  persist(seed);
  return seed;
}
