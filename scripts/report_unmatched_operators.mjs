import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  getRenewalsConfig,
  loadRenewalsAccountMap,
  resolveOperatorAccountNames,
  fetchRenewalsContactAccounts,
  normalizeMatchName
} from '../src-server/renewalsClient.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile() {
  for (const name of ['.env.local', '.env']) {
    const p = path.resolve(ROOT_DIR, name);
    if (!fs.existsSync(p)) continue;
    try {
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
    } catch {
      // ignore unreadable env files
    }
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function collectIntelligenceOperators() {
  const master = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'master_telecom.json'), { countries: {} });
  const sampleOps = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'sample_operators.json'), { by_country: {}, territories: {} });

  const byKey = new Map();
  const addOp = (country, operator) => {
    const c = String(country || '').trim();
    const op = String(operator || '').trim();
    if (!c || !op) return;
    const key = makeOperatorKey(c, op);
    if (!byKey.has(key)) {
      byKey.set(key, { country: c, operator: op, operatorKey: key });
    }
  };

  for (const [country, cData] of Object.entries(master.countries || {})) {
    for (const op of cData?.operators || []) {
      addOp(country, op?.operator);
    }
  }
  for (const [country, ops] of Object.entries(sampleOps.by_country || {})) {
    for (const op of ops || []) {
      addOp(country, op?.operator);
    }
  }
  for (const [territory, tData] of Object.entries(sampleOps.territories || {})) {
    for (const op of tData?.operators || []) {
      addOp(territory, op?.operator);
    }
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.country.localeCompare(b.country) || a.operator.localeCompare(b.operator)
  );
}

export async function generateUnmatchedOperatorsReport(options = {}) {
  const cfg = getRenewalsConfig(options);
  if (!cfg.enabled) {
    throw new Error('RENEWALS_INTERNAL_URL and RENEWALS_SERVICE_TOKEN must be configured.');
  }

  const outPath = path.resolve(
    options.outPath || process.env.RENEWALS_REPORT_PATH || path.join(ROOT_DIR, 'renewals_unmatched_operators.md')
  );

  const accountsResp = await fetchRenewalsContactAccounts(options);
  const rawAccounts = Array.isArray(accountsResp?.accounts) ? accountsResp.accounts : [];
  const renewalsNamesNorm = new Set(
    rawAccounts.map(a => normalizeMatchName(a?.account_name)).filter(Boolean)
  );

  const accountMap = loadRenewalsAccountMap(options);
  const operators = collectIntelligenceOperators();

  const matched = [];
  const unmatched = [];

  for (const item of operators) {
    const candidates = resolveOperatorAccountNames(item.operator, accountMap);
    const hasMatch = candidates.some(name => renewalsNamesNorm.has(normalizeMatchName(name)));
    if (hasMatch) {
      matched.push(item);
    } else {
      unmatched.push({
        country: item.country,
        operator: item.operator,
        candidates
      });
    }
  }

  const lines = [
    '# Intelligence Operators Without a Renewals Account Match',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Total Intelligence operators: ${operators.length}`,
    `Matched operators: ${matched.length}`,
    `Unmatched operators: ${unmatched.length}`,
    `Renewals contact accounts available: ${renewalsNamesNorm.size}`,
    '',
    '| Country | Intelligence Operator | Looked-up Renewals Account Name(s) |',
    '|---|---|---|'
  ];

  for (const row of unmatched) {
    const esc = (s) => String(s || '').replace(/\|/g, '\\|');
    lines.push(`| ${esc(row.country)} | ${esc(row.operator)} | ${esc(row.candidates.join('; '))} |`);
  }
  lines.push('');

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');

  return {
    outPath,
    totalOperators: operators.length,
    matchedCount: matched.length,
    unmatchedCount: unmatched.length,
    unmatched
  };
}

function parseOutArg(argv) {
  const idx = argv.indexOf('--out');
  if (idx !== -1 && argv[idx + 1]) {
    return argv[idx + 1];
  }
  return null;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  loadEnvFile();
  const outArg = parseOutArg(process.argv.slice(2));
  generateUnmatchedOperatorsReport(outArg ? { outPath: outArg } : {})
    .then(res => {
      console.log(
        `[report_unmatched_operators] Wrote ${res.unmatchedCount} unmatched operator(s) (of ${res.totalOperators}) to ${res.outPath}`
      );
    })
    .catch(err => {
      console.error('[report_unmatched_operators] Failed:', err.message);
      process.exitCode = 1;
    });
}
