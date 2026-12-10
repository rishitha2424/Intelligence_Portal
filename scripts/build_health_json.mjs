import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function cleanText(s) {
  if (s === null || s === undefined) return null;
  const val = String(s).replace(/\u00a0/g, ' ').replace(/\u200b/g, ' ').replace(/\s+/g, ' ').trim();
  return val;
}

function normalizeCountry(c) {
  if (!c) return c;
  const cleanC = cleanText(c);
  const low = cleanC.toLowerCase();
  if (low === 'united arab emirates' || low === 'united arab emirates - africa' || low === 'uae') return 'UAE';
  if (low === 'usa' || low === 'united states of america' || low === 'united states') return 'United States';
  if (low === 'uk' || low === 'united kingdom') return 'United Kingdom';
  if (low === 'ivory coast' || low === "cote d'ivoire") return "Cote d'Ivoire";
  if (low === 'congo' || low === 'dr congo' || low === 'democratic republic of the congo') return 'DR Congo';
  return cleanC;
}

function safeVal(val) {
  if (val === '#N/A' || val === null || val === undefined) return null;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = cleanText(val);
    if (!cleaned || ['N/A', '#N/A', 'NA', '-'].includes(cleaned.toUpperCase())) return null;
    const numCandidate = cleaned.replace(/,/g, '').replace(/\$/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(numCandidate)) {
      const n = Number(numCandidate);
      if (Number.isFinite(n)) return n;
    }
    return cleaned;
  }
  return val;
}

function normalizeCsat(val) {
  if (!val || typeof val !== 'string') return null;
  const cLow = val.toLowerCase().trim();
  if (cLow.includes('gr')) return 'Green';
  if (cLow.includes('am')) return 'Amber';
  if (cLow.includes('re')) return 'Red';
  if (cLow === 'blue' || cLow === 'ble' || cLow === 'blu' || (cLow.includes('bl') && (cLow.includes('u') || cLow.includes('e')))) {
    return 'Blue';
  }
  return null;
}

const excelPath = path.join(ROOT, 'data-source', 'health.xlsx');
const wb = XLSX.readFile(excelPath);
const s1 = wb.Sheets['Top25 Customers Health'];
const rows1 = XLSX.utils.sheet_to_json(s1, { header: 1, defval: null });

const hdrIdx = rows1.findIndex(r => r && r.some(v => typeof v === 'string' && v.includes('Customer Name')));
if (hdrIdx === -1) throw new Error('Header row with Customer Name not found in health.xlsx');

const headers = rows1[hdrIdx].map(v => (v ? cleanText(v) : ''));
const customers = [];
const businessUnits = [];

const SCORE_CANONICAL_HEADERS = {
  48: 'Bookings Last 12 Months compared to Last 12 Months one year ago'
};

for (let r = hdrIdx + 1; r < rows1.length; r++) {
  const row = rows1[r];
  if (!row) continue;
  const customerName = cleanText(row[1]);
  if (!customerName) continue;

  const rank = row[0];
  const isCustomer = rank !== null && rank !== undefined && String(rank).trim() !== '';

  const rawCsat = safeVal(row[37]);
  const rawCsatStr = typeof rawCsat === 'string' ? rawCsat.trim() : (rawCsat !== null ? String(rawCsat) : null);
  const csat = normalizeCsat(rawCsatStr);
  const cleanedNotes = [];
  if (rawCsatStr && csat && rawCsatStr !== csat) {
    cleanedNotes.push({ kind: 'csat_typo', field: 'CSAT', from: rawCsatStr, to: csat });
  }
  const healthScore = safeVal(row[6]);
  let status = null;
  if (typeof healthScore === 'number') {
    status = healthScore >= 80 ? 'Green' : healthScore >= 50 ? 'Amber' : 'Red';
  }

  const rawCountry = safeVal(row[3]);
  const record = {
    customer_name: customerName,
    is_customer: isCustomer,
    group: safeVal(row[2]),
    country: normalizeCountry(rawCountry),
    raw_country: rawCountry,
    bu_name_or_count: safeVal(row[4]),
    revenue: safeVal(row[5]),
    health: healthScore,
    behavioral: safeVal(row[7]),
    financial: safeVal(row[8]),
    sentiment: safeVal(row[9]),
    csat_color: csat,
    status,
    cleaned_notes: cleanedNotes,
    raw_data: {},
    scores: {}
  };

  for (let idx = 0; idx < headers.length; idx++) {
    const h = headers[idx];
    if (!h) continue;
    const val = safeVal(idx < row.length ? row[idx] : null);
    if (idx >= 10 && idx <= 37) {
      if (idx === 37) record.raw_data.CSAT = csat;
      else record.raw_data[h] = val;
    } else if (idx >= 39 && idx <= 52) {
      const canonicalH = SCORE_CANONICAL_HEADERS[idx] || h;
      record.scores[canonicalH] = val;
    }
  }

  if (isCustomer) customers.push(record);
  else businessUnits.push(record);
}

const s2 = wb.Sheets['KPI Weighting & Scoring'];
const rows2 = XLSX.utils.sheet_to_json(s2, { header: 1, defval: null });
const kpiDefs = [];
for (let r = 1; r < rows2.length; r++) {
  const row = rows2[r];
  if (!row || row.length < 2) continue;
  const category = cleanText(row[0]);
  const kpiWhat = cleanText(row[1]);
  if (!kpiWhat) continue;
  const wVal = safeVal(row[3]);
  const ruleVal = cleanText(row[4]);
  kpiDefs.push({
    kpi_name: kpiWhat,
    part: category,
    weight: typeof wVal === 'number' ? wVal : 0,
    rule: ruleVal
  });
}

const dirs = [
  path.join(ROOT, 'data-cache'),
  path.join(ROOT, 'data-source'),
  path.join(ROOT, 'src', 'data'),
  path.join(ROOT, 'public', 'data')
];

function saveAll(filename, data) {
  for (const d of dirs) {
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, filename), JSON.stringify(data, null, 2), 'utf8');
  }
}

saveAll('customers.json', customers);
saveAll('business_units.json', businessUnits);
saveAll('kpi_definitions.json', kpiDefs);

console.log(`Refreshed health JSONs: ${customers.length} customers, ${businessUnits.length} BU rows, ${kpiDefs.length} KPI definitions.`);
