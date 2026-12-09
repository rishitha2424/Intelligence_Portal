import XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import {
  getAllKams,
  getKamMetadata,
  getKamDetails,
  getCountriesByKam,
  getOperatorsByKam,
  getRegionsByKam,
  getRegionDisplaysByKam,
  getCountryKamInfo,
  getOperatorKamInfo,
  getCountryRegionInKam,
  getCountryRegionDisplay,
  buildKamCsvString,
  UNMAPPED_STATUS_TEXT,
  KAM_MASTER
} from '../src/data/kamData.js';

console.log('=== RUNNING KAM MASTER AUDIT (STEP 4 + 5 FIXES) ===\n');

const masterTelecom = JSON.parse(fs.readFileSync(path.resolve('src/data/master_telecom.json'), 'utf8'));
const aliasesConfig = JSON.parse(fs.readFileSync(path.resolve('src/data/kam_aliases_approved.json'), 'utf8'));
const excelPath = path.resolve('data-source/KAM_details_SkyGeni_format.xlsx');
const workbook = XLSX.readFile(excelPath);
const sheet1 = workbook.Sheets['Sheet1'] || workbook.Sheets[workbook.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(sheet1, { header: 1, defval: '' });
const header = (rows[5] || []).map(h => String(h || '').trim());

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

// Mirror country cleanup for direct Excel audit
const webByClean = {};
Object.keys(masterTelecom.countries || {}).forEach(k => { webByClean[norm(k)] = k; });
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

const dedup = new Map();
let rawCount = 0;
let rawBlankGms = 0;

for (let i = 6; i < rows.length; i++) {
  const row = rows[i];
  if (!row) continue;
  const op = clean(row[colIdx.operator]);
  const kam = clean(row[colIdx.kam]);
  if (!op && !kam) continue;
  rawCount++;
  const rawC = clean(row[colIdx.country]);
  const gm = clean(row[colIdx.gm]);
  if (!gm) rawBlankGms++;
  const c = cleanCountry(rawC, op);
  const key = `${norm(c)}||${norm(op)}||${norm(kam)}`;
  if (!dedup.has(key)) {
    dedup.set(key, { country: c, operator: op, kam, gms: new Set() });
  }
  if (gm) gm.split(';').map(s => s.trim()).filter(Boolean).forEach(g => dedup.get(key).gms.add(g));
}

const mergedRecords = Array.from(dedup.values());
const meta = getKamMetadata();
const portalKams = getAllKams();
const excelKamSet = new Set(mergedRecords.map(r => r.kam));
const excelKams = Array.from(excelKamSet).sort();
const uniqueOps = new Set(mergedRecords.map(r => r.operator)).size;
const mergedBlankGms = mergedRecords.filter(r => r.gms.size === 0).length;

console.log(`Excel raw    -> Rows: ${rawCount}, Blank GMs: ${rawBlankGms}`);
console.log(`Merged master-> Rows: ${meta.total_rows} (merged ${meta.merged_duplicate_rows} AIRTEL dupes), KAMs: ${meta.total_kams}, Unique Ops: ${meta.total_kam_operators}, Blank GMs: ${meta.blank_gm_rows}`);
console.log(`Website ops  -> Total: ${meta.total_website_operators}, Confirmed (Blue): ${meta.matched_website_operators}, Amber: ${meta.unmatched_website_operators}`);

assert.strictEqual(rawCount, 534, 'Expected 534 raw Excel rows');
assert.strictEqual(rawBlankGms, 47, 'Expected 47 raw Excel blank GM rows');
assert.strictEqual(meta.merged_duplicate_rows, 3, 'Expected 3 merged AIRTEL duplicate rows');
assert.strictEqual(meta.total_rows, 531, 'Expected 531 rows after merging 3 AIRTEL duplicates');
assert.strictEqual(meta.blank_gm_rows, 45, 'Expected 45 blank GM rows after merging 3 AIRTEL duplicates');
assert.strictEqual(meta.total_kams, 42, 'Expected 42 KAMs');
assert.strictEqual(portalKams.length, 42, 'Portal KAMs should be 42');
assert.strictEqual(uniqueOps, 422, 'Expected 422 unique operators');
assert.strictEqual(meta.total_kam_operators, 422, 'Portal unique operators should be 422');
assert.strictEqual(meta.matched_website_operators + meta.unmatched_website_operators, meta.total_website_operators);
assert.strictEqual(UNMAPPED_STATUS_TEXT, 'Not verified');
console.log('PASS: Headline numbers verified (534 raw -> 531 merged, 47 raw -> 45 merged blank GMs, 42 KAMs, 422 ops).\n');

// 2. Verify NO AIRTEL country, NO " - REGION" suffix, NO country with >1 region
const regionByCountry = new Map();
const regionSuffixRe = /\s*[-–—]\s*(AFRICA|APAC|EUROPE|LATAM|NAMR|NAMR GUAVUS|South America)$/i;
for (const r of (KAM_MASTER.records || [])) {
  assert.ok(!/^airtel$/i.test(r.country), `Found AIRTEL country in record: ${JSON.stringify(r)}`);
  assert.ok(!regionSuffixRe.test(r.country), `Found -REGION suffix in record: ${r.country}`);
  if (!regionByCountry.has(r.country)) regionByCountry.set(r.country, new Set());
  regionByCountry.get(r.country).add(r.region);
}
for (const [c, regs] of regionByCountry.entries()) {
  assert.strictEqual(regs.size, 1, `Country "${c}" appeared under >1 region: ${Array.from(regs).join(', ')}`);
}
console.log(`PASS: 0 AIRTEL countries, 0 " - REGION" suffixes, and all ${regionByCountry.size} KAM countries map to exactly 1 region.\n`);

// 3. Test ALL 42 KAMs
let kamMismatches = 0;
assert.deepStrictEqual(portalKams, excelKams, 'KAM lists must match identically');
for (const kam of excelKams) {
  const expectedCountries = Array.from(new Set(mergedRecords.filter(r => r.kam === kam).map(r => r.country))).sort();
  const actualCountries = getCountriesByKam(kam).slice().sort();
  if (JSON.stringify(expectedCountries) !== JSON.stringify(actualCountries)) {
    console.error(`Country mismatch for KAM "${kam}": expected ${expectedCountries}, got ${actualCountries}`);
    kamMismatches++;
  }
  const expectedOps = mergedRecords.filter(r => r.kam === kam).map(r => `${r.country}||${r.operator}`).sort();
  const actualOps = getOperatorsByKam(kam).map(o => `${o.country}||${o.operator}`).sort();
  if (JSON.stringify(expectedOps) !== JSON.stringify(actualOps)) {
    console.error(`Operator mismatch for KAM "${kam}"`);
    kamMismatches++;
  }
}
assert.strictEqual(kamMismatches, 0, 'Found KAM mismatches');

// Specific spot checks requested: Niraj Kumar, Anabela Marques, Bernard Sin
const niraj = getKamDetails('Niraj Kumar');
assert.strictEqual(niraj.row_count, 21, 'Niraj Kumar should have 21 rows after merging 3 AIRTEL dupes');
assert.strictEqual(niraj.operator_count, 21, 'Niraj Kumar should have 21 unique operators');
const nirajIndia = niraj.operators.find(o => o.country === 'India' && o.operator === 'Airtel India');
assert.ok(nirajIndia && nirajIndia.region === 'MENA' && nirajIndia.sub_region === 'South Asia', 'Niraj India must use master_telecom MENA - South Asia');
assert.deepStrictEqual(getRegionsByKam('Niraj Kumar'), ['Africa', 'LATAM', 'MENA']);

const anabela = getKamDetails('Anabela Marques');
assert.strictEqual(anabela.operator_count, 4);
assert.strictEqual(anabela.country_count, 4);

const bernard = getKamDetails('Bernard Sin');
assert.strictEqual(bernard.operator_count, 2);
assert.deepStrictEqual(getCountriesByKam('Bernard Sin'), ['TAIWAN']);
assert.strictEqual(getRegionDisplaysByKam('Bernard Sin')[0], 'APAC - East Asia');
const interAsia = bernard.operators.find(o => o.operator === 'InterAsia Taiwan');
assert.strictEqual(interAsia.gm, '', 'InterAsia Taiwan GM must remain blank');
console.log('PASS: All 42 KAMs verified (Niraj Kumar: 21 ops / Africa+LATAM+MENA, Anabela: 4/4, Bernard Sin: Taiwan APAC - East Asia, InterAsia GM blank).\n');

// 4. Country & Operator checks (Angola, India, DR Congo, Canada, UAE, etc.)
const angolaInfo = getCountryKamInfo('Angola');
assert.strictEqual(angolaInfo.mapping_label, '1 of 3 operators mapped');
assert.strictEqual(getOperatorKamInfo('Angola', 'Unitel Angola').confirmed, true);
assert.strictEqual(getOperatorKamInfo('Angola', 'Africell Angola').kam_text, UNMAPPED_STATUS_TEXT);
assert.strictEqual(getOperatorKamInfo('Angola', 'Movicel').kam_text, UNMAPPED_STATUS_TEXT);

const checks = [
  { country: 'Cape Verde', label: '1 of 2 operators mapped', op: 'CVMovel (Unitel T+)', confirmed: true, kam: 'Anabela Marques' },
  { country: 'Cape Verde', label: '1 of 2 operators mapped', op: 'Unitel T+', confirmed: false, kam: 'Not verified' },
  { country: 'Armenia', label: '5 of 5 operators mapped', op: 'VivaCell-MTS', confirmed: true, kam: 'Kirill Sergienko' },
  { country: 'Armenia', label: '5 of 5 operators mapped', op: 'Team Telecom Armenia', confirmed: true, kam: 'Vladyslav Koba' },
  { country: 'Cyprus', op: 'MTN Cyprus (Epic)', confirmed: true, kam: 'Zdravko Stambolov' },
  { country: 'Georgia', label: '4 of 6 operators mapped', op: 'Cellfie Mobile', confirmed: true, kam: 'Vladyslav Koba' },
  { country: 'Germany', op: '1 und 1 Germany (1&1)', confirmed: true, kam: 'Branko Prskalo' },
  { country: 'Turkey', op: 'Turk Telekom (TT)', confirmed: true, kam: 'Zdravko Stambolov' },
  { country: 'India', regionDisplay: 'MENA - South Asia', op: 'Airtel (Bharti)', confirmed: true, kam: 'Niraj Kumar' },
  { country: 'DR Congo', regionDisplay: 'Africa - Central Africa', op: 'Airtel DRC', confirmed: true, kam: 'Niraj Kumar' },
  { country: 'Canada', regionDisplay: 'LATAM - North America', op: 'Telus', confirmed: true, kam: 'Ian Gebbett' },
  { country: 'UAE', regionDisplay: 'MENA - Gulf / GCC', op: 'du', confirmed: true, kam: 'Eyad Amoum' },
  { country: 'UAE', regionDisplay: 'MENA - Gulf / GCC', op: 'Virgin Mobile UAE (MVNO/Beyond ONE)', confirmed: false, kam: 'Not verified' },
  { country: 'BRUNEI', regionDisplay: 'APAC - Southeast Asia', op: 'DST Communications', confirmed: false, kam: 'Not verified' },
  { country: 'Netherlands', op: 'iBasis', confirmed: false, kam: 'Not verified' },
  { country: 'Lithuania', op: 'Narayana OU Estonia', confirmed: false, kam: 'Not verified' },
  { country: 'United Kingdom', op: 'Microsoft USA', confirmed: false, kam: 'Not verified' },
  { country: 'Egypt (Sinai)', op: 'Vodafone Egypt', confirmed: false, kam: 'Not verified' }
];
for (const sc of checks) {
  if (sc.label) {
    assert.strictEqual(getCountryKamInfo(sc.country).mapping_label, sc.label, `${sc.country} label mismatch`);
  }
  if (sc.regionDisplay) {
    assert.strictEqual(getCountryRegionDisplay(sc.country), sc.regionDisplay, `${sc.country} region display mismatch`);
  }
  const opInfo = getOperatorKamInfo(sc.country, sc.op);
  assert.strictEqual(opInfo.confirmed, sc.confirmed, `${sc.country}/${sc.op} confirmed mismatch`);
  assert.ok(opInfo.kam_text.includes(sc.kam), `${sc.country}/${sc.op} KAM mismatch: got ${opInfo.kam_text}`);
}
assert.strictEqual(getCountryRegionInKam('Sri Lanka'), 'MENA');
console.log('PASS: Angola, India, DR Congo, Canada, UAE, and unmapped exclusions verified.\n');

// 5. CSV check
const fullCsv = buildKamCsvString().replace(/^\uFEFF/, '').trim().split(/\r?\n/);
assert.strictEqual(fullCsv[0], 'Region,Country,Operator,Account Owner (KAM),General Manager,Status');
assert.strictEqual(fullCsv.length, 1 + 531 + meta.unmatched_website_operators, `Expected ${1 + 531 + meta.unmatched_website_operators} CSV lines, got ${fullCsv.length}`);
assert.ok(!fullCsv.join('\n').toLowerCase().includes('bhavia'), 'CSV must not contain the word Bhavia');
assert.ok(!fullCsv.some(line => /^[^,]*,AIRTEL,/i.test(line)), 'CSV must not contain AIRTEL as Country');
assert.ok(fullCsv.some(line => line.endsWith(`,${UNMAPPED_STATUS_TEXT}`)), 'CSV must contain renamed amber status');
console.log(`PASS: CSV verified (${fullCsv.length - 1} rows, renamed Status, 0 AIRTEL countries, 0 Bhavia strings).\n`);

console.log('========================================');
console.log('ALL KAM MASTER CHECKS PASSED (0 MISMATCHES)');
console.log('========================================');
