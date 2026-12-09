import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runAuthMigration, syncOwnerEmails, listUsers } from '../src-server/authDb.js';
import { getPool } from '../api/_lib/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile() {
  for (const name of ['.env.local', '.env']) {
    const p = path.resolve(ROOT_DIR, name);
    if (!fs.existsSync(p)) continue;
    const content = fs.readFileSync(p, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith('#') && t.includes('=')) {
        const [k, ...v] = t.split('=');
        const key = k.trim();
        const val = v.join('=').trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

loadEnvFile();

async function main() {
  try {
    console.log('[migrate:auth] Applying auth migration (users, invite_tokens, password_reset_tokens)...');
    await runAuthMigration();
    console.log('[migrate:auth] Syncing permanent OWNER_EMAILS accounts...');
    await syncOwnerEmails();
    const allUsers = await listUsers();
    console.log(`[migrate:auth] Done. Total users in Postgres: ${allUsers.length}`);
    for (const u of allUsers) {
      console.log(`  - ${u.email} | role=${u.role} | active=${u.isActive} | hasPassword=${u.hasPassword}`);
    }
  } catch (err) {
    console.error('[migrate:auth] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await getPool().end().catch(() => {});
  }
}

main();
