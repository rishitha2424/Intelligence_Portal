import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runAuthMigration,
  syncOwnerEmails,
  findUserByEmail,
  createInviteToken,
  setUserPasswordDirectly,
  listUsers
} from '../src-server/authDb.js';
import {
  generateOpaqueToken,
  hashPassword,
  validatePasswordStrength
} from '../src-server/authCrypto.js';
import { getAuthConfig, parseOwnerEmails } from '../src-server/authConfig.js';
import { sendInviteEmail } from '../src-server/mailer.js';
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

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return null;
  return process.argv[idx + 1] || '';
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

loadEnvFile();

async function main() {
  try {
    await runAuthMigration();
    await syncOwnerEmails();

    const emailArg = getArg('--email');
    const passwordArg = getArg('--password');
    const inviteFlag = hasFlag('--invite');
    const cfg = getAuthConfig();
    const baseUrl = cfg.appBaseUrl || `http://localhost:${process.env.PORT || 80}`;

    if (emailArg && passwordArg !== null) {
      const errMsg = validatePasswordStrength(passwordArg);
      if (errMsg) {
        console.error(`[auth:setup] ${errMsg}`);
        process.exitCode = 1;
        return;
      }
      const user = await findUserByEmail(emailArg);
      if (!user) {
        console.error(`[auth:setup] User not found: ${emailArg}`);
        process.exitCode = 1;
        return;
      }
      const pwHash = await hashPassword(passwordArg);
      await setUserPasswordDirectly(user.id, pwHash);
      console.log(`[auth:setup] Password updated cleanly for ${user.email} (role=${user.role}).`);
      return;
    }

    if (emailArg && inviteFlag) {
      const user = await findUserByEmail(emailArg);
      if (!user) {
        console.error(`[auth:setup] User not found: ${emailArg}`);
        process.exitCode = 1;
        return;
      }
      const { rawToken } = generateOpaqueToken();
      await createInviteToken(user.id, rawToken, 48);
      const emailRes = await sendInviteEmail({
        to: user.email,
        name: user.name,
        token: rawToken,
        baseUrl,
        expiresHours: 48
      });
      if (emailRes.sent) {
        console.log(`[auth:setup] Invite email sent via SMTP to ${user.email}.`);
      } else {
        console.log(`[auth:setup] SMTP not configured. One-time setup URL for ${user.email}:`);
        console.log(`  ${emailRes.setupUrl}`);
      }
      return;
    }

    // Default: issue setup links for any OWNER_EMAILS without a password yet
    const owners = Array.from(parseOwnerEmails());
    if (owners.length === 0) {
      console.log('[auth:setup] No OWNER_EMAILS configured in environment.');
    } else {
      console.log('[auth:setup] Checking permanent OWNER_EMAILS accounts:');
      for (const ownerEmail of owners) {
        const u = await findUserByEmail(ownerEmail);
        if (!u) continue;
        if (u.hasPassword) {
          console.log(`  - ${u.email}: password already set.`);
        } else if (cfg.ssoEnabled) {
          console.log(`  - ${u.email}: SSO_ENABLED=true (ready for Microsoft Entra ID login).`);
        } else {
          const { rawToken } = generateOpaqueToken();
          await createInviteToken(u.id, rawToken, 48);
          const emailRes = await sendInviteEmail({
            to: u.email,
            name: u.name,
            token: rawToken,
            baseUrl,
            expiresHours: 48
          });
          if (emailRes.sent) {
            console.log(`  - ${u.email}: invite email sent via SMTP.`);
          } else {
            console.log(`  - ${u.email}: one-time setup URL (valid 48h):`);
            console.log(`    ${emailRes.setupUrl}`);
          }
        }
      }
    }

    const all = await listUsers();
    console.log(`\nTotal users: ${all.length}`);
    console.log('Usage:');
    console.log('  node scripts/setup_auth.js --email <user@domain> --password <min8chars>');
    console.log('  node scripts/setup_auth.js --email <user@domain> --invite');
  } catch (err) {
    console.error('[auth:setup] Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await getPool().end().catch(() => {});
  }
}

main();
