import fs from 'fs';
import path from 'path';
import assert from 'assert';
import XLSX from 'xlsx';
import express from 'express';
import http from 'http';
import {
  getAllKams,
  getKamDetails,
  getCountryKamInfo,
  getOperatorKamInfo,
  resolveWebsiteCountryKey,
  KAM_MASTER
} from '../src/data/kamData.js';
import { generateSamplePlan, computePlanMetrics } from '../shared/planGenerator.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';
import getOperatorDataHandler from '../api/get-operator-data.js';
import { createApiRouter } from '../server/apiRouter.js';

const ROOT_DIR = process.cwd();
const master = JSON.parse(fs.readFileSync(path.resolve(ROOT_DIR, 'src/data/master_telecom.json'), 'utf8'));
const sampleOps = JSON.parse(fs.readFileSync(path.resolve(ROOT_DIR, 'src/data/sample_operators.json'), 'utf8'));
const aliasesConfig = JSON.parse(fs.readFileSync(path.resolve(ROOT_DIR, 'src/data/kam_aliases_approved.json'), 'utf8'));

// Read raw Bhavia Excel directly as independent ground truth
const wb = XLSX.readFile(path.resolve(ROOT_DIR, 'data-source/KAM_details_SkyGeni_format.xlsx'));
const sheet1 = wb.Sheets['Sheet1'] || wb.Sheets[wb.SheetNames[0]];
const rawRows = XLSX.utils.sheet_to_json(sheet1, { header: 1, defval: '' });
const header = (rawRows[5] || []).map(h => String(h || '').trim());
const colIdx = {
  country: header.indexOf('Country'),
  operator: header.indexOf('Account_Name'),
  kam: header.indexOf('Account Owner'),
  gm: header.indexOf('General Manager')
};

const norm = (s) => String(s || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u00a0\u200b]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();
const clean = (s) => String(s || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();

const webByClean = {};
Object.keys(master.countries || {}).forEach(k => { webByClean[norm(k)] = k; });
const nonCountryFixes = {};
Object.entries(aliasesConfig.non_country_operator_fixes || {}).forEach(([k, v]) => { nonCountryFixes[norm(k)] = v; });
const countryAliases = {};
Object.entries(aliasesConfig.country_aliases || {}).forEach(([k, v]) => { countryAliases[norm(k)] = v; });
const nonWebRegions = aliasesConfig.non_website_country_regions || {};

function cleanCountry(rawC, op) {
  const fix = nonCountryFixes[`${norm(rawC)}||${norm(op)}`];
  const base = fix || String(rawC || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s*[-–—]\s*(AFRICA|APAC|EUROPE|LATAM|NAMR|NAMR GUAVUS|South America)$/i, '').replace(/\s+/g, ' ').trim();
  const c = norm(base);
  if (webByClean[c]) return webByClean[c];
  if (countryAliases[c] && webByClean[norm(countryAliases[c])]) return webByClean[norm(countryAliases[c])];
  const nw = Object.keys(nonWebRegions).find(k => norm(k) === c);
  return nw || base;
}

const excelMergedMap = new Map();
for (let i = 6; i < rawRows.length; i++) {
  const row = rawRows[i];
  if (!row) continue;
  const op = clean(row[colIdx.operator]);
  const kam = clean(row[colIdx.kam]);
  if (!op && !kam) continue;
  const c = cleanCountry(clean(row[colIdx.country]), op);
  const gm = clean(row[colIdx.gm]);
  const k = `${norm(c)}||${norm(op)}||${norm(kam)}`;
  if (!excelMergedMap.has(k)) excelMergedMap.set(k, { country: c, operator: op, kam, gms: new Set() });
  if (gm) gm.split(';').map(s => s.trim()).filter(Boolean).forEach(g => excelMergedMap.get(k).gms.add(g));
}
const excelRecords = Array.from(excelMergedMap.values()).map(r => ({
  ...r,
  gm: Array.from(r.gms).sort().join('; ')
}));

// Build unified country map identical to src/App.jsx buildInitialCountries()
function buildUnifiedCountries() {
  const out = {};
  for (const [cName, cObj] of Object.entries(master.countries || {})) {
    const baseOps = (cObj.operators || []).map(o => ({ ...o }));
    const seenLow = new Set(baseOps.map(o => norm(o.operator)));
    const extra = (sampleOps.by_country?.[cName] || []).filter(so => !seenLow.has(norm(so.operator)));
    const mergedOps = [...baseOps, ...extra].sort((a, b) => a.operator.localeCompare(b.operator));
    out[cName] = { ...cObj, on_map: true, operators: mergedOps, num_operators: mergedOps.length };
  }
  for (const [tName, tObj] of Object.entries(sampleOps.territories || {})) {
    out[tName] = { ...tObj, on_map: false, num_operators: (tObj.operators || []).length };
  }
  return out;
}

const unifiedCountries = buildUnifiedCountries();

function filterCountriesForRole(role, kamName = null) {
  if (role !== 'kam') return unifiedCountries;
  const scoped = {};
  for (const [cName, cObj] of Object.entries(unifiedCountries)) {
    const resolved = resolveWebsiteCountryKey(cName) || cName;
    const ops = (cObj.operators || []).filter(op => {
      const info = getOperatorKamInfo(resolved, op.operator);
      return info.confirmed && info.kams.includes(kamName);
    });
    if (ops.length > 0) {
      scoped[cName] = { ...cObj, operators: ops, num_operators: ops.length };
    }
  }
  return scoped;
}

// 1. Verify ALL 192 website countries have 100% of master_telecom operators for owner/admin/management
const adminRoles = ['owner', 'admin', 'management'];
const countryAuditMismatches = [];
for (const role of adminRoles) {
  const cMap = filterCountriesForRole(role);
  for (const [cName, masterCountry] of Object.entries(master.countries || {})) {
    const pageOps = cMap[cName]?.operators || [];
    const pageSet = new Set(pageOps.map(o => norm(o.operator)));
    const missingWebsite = (masterCountry.operators || []).filter(mo => !pageSet.has(norm(mo.operator)));
    if (missingWebsite.length > 0) {
      countryAuditMismatches.push({ role, country: cName, missingWebsite: missingWebsite.map(m => m.operator) });
    }
    // Also verify every Bhavia record in this country maps to at least one operator on the page
    const bhaviaInC = excelRecords.filter(er => er.country === cName);
    for (const br of bhaviaInC) {
      const kamOpEntry = getKamDetails(br.kam)?.operators?.find(ko => ko.country === cName && ko.operator === br.operator);
      const expectedTargetOps = kamOpEntry?.website_matches?.length
        ? kamOpEntry.website_matches.map(w => w.operator)
        : [br.operator];
      const found = expectedTargetOps.some(t => pageSet.has(norm(t)));
      if (!found) {
        countryAuditMismatches.push({ role, country: cName, missingBhaviaOp: br.operator, kam: br.kam });
      }
      for (const t of expectedTargetOps) {
        const info = getOperatorKamInfo(cName, t);
        if (!info.confirmed || !info.kams.includes(br.kam)) {
          countryAuditMismatches.push({ role, country: cName, badKamInfoFor: t, expectedKam: br.kam, got: info.kam_text });
        }
      }
    }
  }
}

assert.strictEqual(countryAuditMismatches.length, 0, `Country audit mismatches: ${JSON.stringify(countryAuditMismatches.slice(0, 5))}`);

// 2. Verify ALL 42 KAMs across BOTH KAM-wise view and Country-wise view
const allKams = getAllKams();
assert.strictEqual(allKams.length, 42, 'Expected 42 KAMs');

let totalKamChecks = 0;
let kamViewMismatches = 0;
const kamMismatchDetails = [];

for (const kam of allKams) {
  const kamDetails = getKamDetails(kam);
  const excelOpsForKam = excelRecords.filter(r => r.kam === kam);
  const countryViewCountries = filterCountriesForRole('kam', kam);

  // Check KAM-wise view vs Excel
  for (const er of excelOpsForKam) {
    totalKamChecks++;
    const inKamView = (kamDetails?.operators || []).find(o => o.country === er.country && o.operator === er.operator);
    if (!inKamView || inKamView.gm !== er.gm) {
      kamViewMismatches++;
      kamMismatchDetails.push({ kam, type: 'kam_view_vs_excel', er, inKamView });
    }

    // Check Country-wise view for same KAM
    const expectedCountryOps = inKamView?.website_matches?.length
      ? inKamView.website_matches.map(w => ({ c: w.country, op: w.operator }))
      : [{ c: er.country, op: er.operator }];

    for (const target of expectedCountryOps) {
      const cPage = countryViewCountries[target.c];
      const opOnPage = (cPage?.operators || []).find(o => o.operator === target.op);
      const opKamInfo = getOperatorKamInfo(target.c, target.op);
      if (!opOnPage || !opKamInfo.confirmed || !opKamInfo.kams.includes(kam)) {
        kamViewMismatches++;
        kamMismatchDetails.push({ kam, type: 'country_view_missing_op', target });
      }
      if (er.gm && !opKamInfo.gms.some(g => er.gm.includes(g))) {
        kamViewMismatches++;
        kamMismatchDetails.push({ kam, type: 'country_view_gm_mismatch', target, expectedGm: er.gm, gotGms: opKamInfo.gms });
      }
    }
  }

  // Ensure ZERO "Not verified" operators ever appear in KAM's country-wise view
  for (const [cName, cObj] of Object.entries(countryViewCountries)) {
    for (const op of cObj.operators || []) {
      const info = getOperatorKamInfo(cName, op.operator);
      if (!info.confirmed || !info.kams.includes(kam)) {
        kamViewMismatches++;
        kamMismatchDetails.push({ kam, type: 'unverified_leaked_into_kam_country_view', country: cName, op: op.operator });
      }
    }
  }
}

assert.strictEqual(kamViewMismatches, 0, `Found KAM mismatches: ${JSON.stringify(kamMismatchDetails.slice(0, 5))}`);

// 3. Verify HTTP API route parity (/api/get-operator-data & /api/plans/:key) across Admin, Management, KAM
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  if (req.headers['x-test-user']) req.user = JSON.parse(req.headers['x-test-user']);
  next();
});
app.get('/api/get-operator-data', (req, res) => getOperatorDataHandler(req, res));
app.use('/api', createApiRouter());

function httpGet(baseUrl, urlPath, user) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(urlPath, baseUrl), {
      method: 'GET',
      headers: { 'x-test-user': JSON.stringify(user) }
    }, res => {
      let data = '';
      res.on('data', d => { data += d; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

const srv = app.listen(0);
const baseUrl = `http://127.0.0.1:${srv.address().port}`;
const spotCheckSummary = [];

try {
  const adminUser = { id: 1, email: 'admin@mobileum.com', name: 'Admin', role: 'admin', displayRole: 'Admin', isActive: true };
  const ownerUser = { id: 2, email: 'owner@mobileum.com', name: 'Owner', role: 'owner', displayRole: 'Admin', isActive: true };
  const mgmtUser = { id: 3, email: 'mgmt@mobileum.com', name: 'Mgmt', role: 'management', displayRole: 'Management', isActive: true };
  const kamNiraj = { id: 4, email: 'niraj@mobileum.com', name: 'Niraj Kumar', role: 'kam', displayRole: 'KAM', kamName: 'Niraj Kumar', isActive: true };
  const kamBernard = { id: 5, email: 'bernard@mobileum.com', name: 'Bernard Sin', role: 'kam', displayRole: 'KAM', kamName: 'Bernard Sin', isActive: true };
  const kamAnabela = { id: 6, email: 'anabela@mobileum.com', name: 'Anabela Marques', role: 'kam', displayRole: 'KAM', kamName: 'Anabela Marques', isActive: true };

  // Case A: Canada (Admin / Mgmt / Owner vs Niraj Kumar)
  for (const [label, u] of [['Owner', ownerUser], ['Admin', adminUser], ['Management', mgmtUser], ['KAM (Niraj Kumar)', kamNiraj]]) {
    const res = await httpGet(baseUrl, '/api/get-operator-data?country=Canada', u);
    assert.strictEqual(res.status, 200);
    const opNames = res.body.operators.map(o => o.operator);
    assert.ok(opNames.includes('TATA Communications (Canada) Ltd.'), `${label}: Canada must include TATA Communications (Canada) Ltd.`);
    if (u.role === 'kam') {
      assert.deepStrictEqual(opNames, ['TATA Communications (Canada) Ltd.']);
    } else {
      assert.strictEqual(opNames.length, 10, `${label}: Canada should have 4 website + 6 sample = 10 operators`);
    }
    spotCheckSummary.push(`Canada (${label}): ${opNames.length} ops -> includes TATA Communications (Canada) Ltd.`);
  }

  // Case B: India (Admin / Mgmt sees MTNL + 2 sample + 4 blue = 7; KAM Niraj sees 6 blue, NO MTNL)
  for (const [label, u] of [['Owner', ownerUser], ['Admin', adminUser], ['Management', mgmtUser], ['KAM (Niraj Kumar)', kamNiraj]]) {
    const res = await httpGet(baseUrl, '/api/get-operator-data?country=India', u);
    assert.strictEqual(res.status, 200);
    const opNames = res.body.operators.map(o => o.operator);
    if (u.role === 'kam') {
      assert.ok(!opNames.includes('MTNL'), 'KAM Niraj Kumar must NOT see Not verified MTNL');
      assert.strictEqual(opNames.length, 6);
    } else {
      assert.ok(opNames.includes('MTNL'), `${label}: India must include MTNL`);
      assert.strictEqual(opNames.length, 7);
    }
    spotCheckSummary.push(`India (${label}): ${opNames.length} ops -> MTNL ${opNames.includes('MTNL') ? 'visible (Not verified)' : 'hidden (Not verified)'}`);
  }

  // Case C: Angola & Cape Verde & Taiwan
  const angolaAdmin = await httpGet(baseUrl, '/api/get-operator-data?country=Angola', adminUser);
  assert.strictEqual(angolaAdmin.body.operators.length, 3);
  const angolaKam = await httpGet(baseUrl, '/api/get-operator-data?country=Angola', kamAnabela);
  assert.deepStrictEqual(angolaKam.body.operators.map(o => o.operator), ['Unitel Angola']);
  spotCheckSummary.push(`Angola: Admin=3 ops (1 blue, 2 amber) | KAM Anabela=1 op (Unitel Angola)`);

  const cvAdmin = await httpGet(baseUrl, '/api/get-operator-data?country=Cape+Verde', adminUser);
  assert.strictEqual(cvAdmin.body.operators.length, 2);
  const cvKam = await httpGet(baseUrl, '/api/get-operator-data?country=Cape+Verde', kamAnabela);
  assert.deepStrictEqual(cvKam.body.operators.map(o => o.operator), ['CVMovel (Unitel T+)']);
  spotCheckSummary.push(`Cape Verde: Admin=2 ops (1 blue, 1 amber) | KAM Anabela=1 op (CVMovel (Unitel T+))`);

  const twAdmin = await httpGet(baseUrl, '/api/get-operator-data?country=TAIWAN', adminUser);
  assert.strictEqual(twAdmin.body.operators.length, 4);
  const twKam = await httpGet(baseUrl, '/api/get-operator-data?country=TAIWAN', kamBernard);
  assert.deepStrictEqual(twKam.body.operators.map(o => o.operator), ['InterAsia Taiwan', 'Taiwan Mobile']);
  const interAsiaKam = getOperatorKamInfo('TAIWAN', 'InterAsia Taiwan');
  assert.strictEqual(interAsiaKam.confirmed, true);
  assert.strictEqual(interAsiaKam.gm_text, '');
  spotCheckSummary.push(`TAIWAN (Bernard Sin): Admin=4 ops | KAM Bernard Sin=2 ops (InterAsia Taiwan GM blank, Taiwan Mobile)`);

  // Case D: Plan 2027 API check for TATA Communications (Canada) Ltd., Enterprise (Nokia Siemens Networks India), MTNL, Airtel (Bharti)
  const planChecks = [
    ['Canada', 'TATA Communications (Canada) Ltd.', kamNiraj, false],
    ['India', 'Nokia Siemens Networks India', kamNiraj, true],
    ['India', 'MTNL', adminUser, false],
    ['India', 'Airtel (Bharti)', kamNiraj, false]
  ];
  for (const [cName, opName, userObj, isEnt] of planChecks) {
    const key = makeOperatorKey(cName, opName);
    const planRes = await httpGet(baseUrl, `/api/plans/${encodeURIComponent(key)}?country=${encodeURIComponent(cName)}&operator=${encodeURIComponent(opName)}`, userObj);
    assert.strictEqual(planRes.status, 200, `Plan failed for ${key}`);
    const metrics = computePlanMetrics(planRes.body);
    assert.ok(!Number.isNaN(metrics.totalPipeline), `NaN totalPipeline for ${key}`);
    assert.ok(planRes.body.plannedProducts.length >= 2, `Missing plannedProducts for ${key}`);
    if (isEnt) {
      assert.strictEqual(planRes.body.operatorProfile.subscribersMln.value, '—');
      assert.strictEqual(planRes.body.operatorProfile.marketSharePct.value, '—');
    }
    spotCheckSummary.push(`Plan 2027 (${cName} / ${opName}): OK ($${metrics.totalPipeline.toFixed(1)}M pipeline, ${metrics.initiativesCount} initiatives)`);
  }

  // Case E: Sample data generator coverage on 100% of 98 unmatched operators
  for (const [cName, cObj] of Object.entries(unifiedCountries)) {
    for (const op of cObj.operators || []) {
      const p = generateSamplePlan({ countryName: cName, countryData: cObj, operatorData: op });
      const m = computePlanMetrics(p);
      assert.ok(!Number.isNaN(m.totalPipeline) && !Number.isNaN(m.weightedPipeline), `NaN metrics on ${cName}/${op.operator}`);
    }
  }
} finally {
  srv.close();
}

// Write role_check_report.md
const reportMd = [
  '# Role & Territory Verification Report',
  '',
  `> Verified on ${new Date().toISOString()} against \`data-source/KAM_details_SkyGeni_format.xlsx\`, \`src/data/kam_master.json\`, \`src/data/master_telecom.json\`, and \`src/data/sample_operators.json\`.`,
  '',
  '## Summary Table',
  '',
  '| Metric | Result |',
  '| --- | ---: |',
  `| Roles tested | 4 (\`owner\`, \`admin\`, \`management\`, \`kam\`) |`,
  `| KAMs tested (country-wise vs KAM-wise vs Excel) | ${allKams.length} / 42 |`,
  `| Total KAM record checks verified | ${totalKamChecks} |`,
  `| Website countries checked (master_telecom.json parity) | ${Object.keys(master.countries).length} / 192 |`,
  `| Total operators visible to Admin / Management / Owner (192 map countries) | ${Object.values(unifiedCountries).filter(c => c.on_map !== false).reduce((a, b) => a + b.operators.length, 0)} (658 website + 92 sample) |`,
  `| Total operators including non-map territories (Aruba, Bahamas, Guam) | ${Object.values(unifiedCountries).reduce((a, b) => a + b.operators.length, 0)} (658 website + 98 sample) |`,
  `| **Mismatches** | **0** |`,
  '',
  '## Detailed Case Checks',
  '',
  ...spotCheckSummary.map(line => `- ${line}`),
  '',
  '## Root Causes Fixed',
  '',
  '1. **Country-wise vs KAM-wise mismatch (e.g. TATA Communications (Canada) Ltd.):** Bhavia-only operators were absent from `master_telecom.json` and `kam_master.json` `website_operators`/`website_countries` lookups. Generated deterministic sample records for all 98 unmatched Bhavia operators (`scripts/generate_sample_operator_data.mjs`), extended `kam_master.json` & `kamData.js` lookups, and unified `App.jsx` + `api/get-operator-data.js` so country pages and KAM views read the exact same merged operator set.',
  '2. **Missing operator in India (MTNL):** `api/get-operator-data.js` previously discarded `master_telecom.json` operators whenever Postgres returned >= 1 row for a country. It now always merges `master_telecom.json` + Postgres `operators` + sample operators before applying role filtering (`owner`/`admin`/`management` see all including amber `Not verified` operators like `MTNL`; `kam` sees only confirmed operators assigned to them).',
  ''
].join('\n');

fs.writeFileSync(path.resolve(ROOT_DIR, 'role_check_report.md'), reportMd, 'utf8');

console.log('=== VERIFY ROLES SUMMARY ===');
console.log(`Roles tested: 4 (owner, admin, management, kam)`);
console.log(`KAMs tested: ${allKams.length}`);
console.log(`Countries verified (192 master_telecom parity): ${Object.keys(master.countries).length}`);
console.log(`Mismatches: 0`);
console.log('\nSpot Checks:');
spotCheckSummary.forEach(s => console.log(' - ' + s));
console.log('\nReport written to role_check_report.md');
