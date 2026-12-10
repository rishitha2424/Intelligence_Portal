import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAuthConfig } from '../src-server/authConfig.js';
import { resetMailerCache, sendTestEmail } from '../src-server/mailer.js';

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
resetMailerCache();

const recipient = String(process.argv[2] || '').trim();
if (!recipient || !recipient.includes('@')) {
  console.error('Usage: npm run mail:test -- someone@mobileum.com');
  process.exit(1);
}

const cfg = getAuthConfig();
console.log('=== Intelligence Portal SMTP Test ===');
console.log(`SMTP_HOST:                ${cfg.smtpHost || '(empty)'}`);
console.log(`SMTP_PORT:                ${cfg.smtpPort}`);
console.log(`SMTP_SECURE:              ${cfg.smtpSecure}`);
console.log(`SMTP_USER:                ${cfg.smtpUser || '(none - no login)'}`);
console.log(`SMTP_PASSWORD:            ${cfg.smtpPassword ? '(set, hidden)' : '(empty)'}`);
console.log(`SMTP_REJECT_UNAUTHORIZED: ${cfg.smtpRejectUnauthorized}`);
console.log(`SMTP_FROM:                ${cfg.smtpFrom}`);
console.log(`APP_BASE_URL:             ${cfg.appBaseUrl || '(empty)'}`);
console.log(`Testing send to:          ${recipient}`);
console.log('');

const res = await sendTestEmail({ to: recipient });
if (res.ok) {
  console.log('PASS: Test email sent successfully!');
  if (res.messageId) console.log(`Message ID: ${res.messageId}`);
  if (res.response) console.log(`Server reply: ${res.response}`);
  process.exit(0);
} else {
  console.error(`FAIL [${res.reason}]: ${res.errorMessage}`);
  if (res.rawError && res.rawError !== res.errorMessage) {
    console.error(`Server detail: ${res.rawError}`);
  }
  process.exit(1);
}
