// Database helpers for Cunga Stock Enterprise (needs SUPABASE_DB_URL in .env.local or .env — Supabase › Connect › Session pooler).
//   node scripts/db.mjs seed   → runs supabase/seed.sql statement by statement (re-runnable demo data)
//   node scripts/db.mjs test   → runs every supabase/tests/*.sql (each rolls back) and prints the result line
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['.env.local', '.env']) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error('SUPABASE_DB_URL is not set. Add it to .env.local (see .env.example), or run the SQL in the Supabase SQL editor.');
  process.exit(1);
}
const sql = postgres(url, { max: 1, idle_timeout: 5, connect_timeout: 20, onnotice: () => {} });
const cmd = process.argv[2];

try {
  if (cmd === 'seed') {
    const text = fs.readFileSync(path.join(root, 'supabase', 'seed.sql'), 'utf8');
    const statements = text.split('\n').filter(l => /^\s*select /i.test(l)).map(l => l.replace(/--.*$/, '').trim());
    for (const s of statements) {
      const t = Date.now();
      await sql.unsafe(s);
      console.log(`✓ ${s} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    }
    console.log('Demo data ready. Sign in with any demo account, password Demo@2026.');
  } else if (cmd === 'test') {
    const dir = path.join(root, 'supabase', 'tests');
    let failed = 0;
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.sql')).sort()) {
      try {
        const res = await sql.unsafe(fs.readFileSync(path.join(dir, f), 'utf8'));
        const last = [res].flat().at(-1);
        const row = Array.isArray(last) ? last[0] : last;
        console.log(`✓ ${f}: ${row ? Object.values(row)[0] : 'ok'}`);
      } catch (e) {
        failed++;
        console.error(`✗ ${f}: ${e.message}`);
      }
    }
    if (failed) process.exitCode = 1;
  } else {
    console.log('Usage: node scripts/db.mjs seed | test');
  }
} finally {
  await sql.end();
}
