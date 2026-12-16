import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { makeOperatorKey, isValidOperatorKey } from '../src/utils/operatorKey.js';
import { validateAndNormalizeContact } from '../shared/contactsConfig.js';
import {
  listContactsForOperator,
  groupContactsByTeam,
  createContactForOperator,
  updateContactForOperator,
  deleteContactForOperator,
  isValidContactUuid
} from '../src-server/contactsStore.js';
import {
  getRenewalsConfig,
  fetchMergedRenewalsContactsForOperator
} from '../src-server/renewalsClient.js';
import { generateSamplePlan } from '../shared/planGenerator.js';
import { resolveLogicalCustomer, cleanString } from '../api/_lib/resolver.js';
import { getMacroData, getMacroByIso3, refreshMacroData } from '../src-server/macroData.js';
import { requireAuth, requireRoles } from '../src-server/authMiddleware.js';
import {
  fetchCustomerHealth,
  fetchAllCustomerHealthBU,
  fetchKpiDefs
} from '../api/_lib/data_layer.js';
import { buildHealthAnalyticsDataset } from '../shared/healthAnalytics.js';
import {
  getKamScope,
  isCountryInKamScope,
  isOperatorInKamScope,
  isOperatorKeyInKamScope
} from '../src-server/kamScope.js';
import {
  getKamMetadata,
  getAllKams,
  getKamDetails,
  getCountryKamInfo,
  getOperatorKamInfo,
  buildKamCsvString,
  KAM_MASTER
} from '../src/data/kamData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PLANS_DIR = path.join(ROOT_DIR, 'data-source', 'plans');
const UPLOADS_DIR = path.join(ROOT_DIR, 'data-source', 'uploads');
const TRASH_DIR = path.join(UPLOADS_DIR, 'trash');
const UPLOADS_INDEX_PATH = path.join(UPLOADS_DIR, 'index.json');
const LISTED_SOURCES_PATH = path.join(UPLOADS_DIR, 'listed_sources.json');

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB per file

const DEFAULT_LISTED_SOURCES = [
  {
    id: 'src_un_pop',
    field: 'Total population & subscriber average age',
    source: 'UN Population Prospects',
    edition: '2024 Revision',
    url: 'https://population.un.org/wpp/',
    section: 'countryProfile'
  },
  {
    id: 'src_itu_ict',
    field: 'Mobile users per capita (penetration)',
    source: 'ITU World Telecommunication/ICT Indicators',
    edition: '2024',
    url: 'https://www.itu.int/en/ITU-D/Statistics/',
    section: 'countryProfile'
  },
  {
    id: 'src_datareportal',
    field: 'Digital adoption & subscriber demographics',
    source: 'DataReportal',
    edition: '2024–2025',
    url: 'https://datareportal.com/',
    section: 'countryProfile'
  },
  {
    id: 'src_gsma',
    field: '5G penetration, market share & subscriber counts',
    source: 'GSMA Intelligence',
    edition: 'Q4 2024',
    url: 'https://www.gsmaintelligence.com/',
    section: 'operatorProfile'
  },
  {
    id: 'src_imf_weo',
    field: 'Macroeconomic & GDP growth outlook',
    source: 'IMF World Economic Outlook (WEO)',
    edition: 'Oct 2024',
    url: 'https://www.imf.org/en/Publications/WEO',
    section: 'countryProfile'
  },
  {
    id: 'src_world_bank',
    field: 'GDP per capita & national telecom benchmarks',
    source: 'World Bank Open Data',
    edition: '2024',
    url: 'https://data.worldbank.org/',
    section: 'countryProfile'
  },
  {
    id: 'src_operator_ir',
    field: 'Revenue growth, profit, ARPU & CapEx plans',
    source: 'Operator Investor Pages & Annual Filings',
    edition: 'FY 2024–2025',
    url: 'https://www.gsmaintelligence.com/',
    section: 'financialProfile'
  },
  {
    id: 'src_portal_internal',
    field: 'Installed products, RFPs, tickets & 2027 plan',
    source: 'Portal Account Dataset & Sample Estimates',
    edition: '2027 Plan Baseline',
    url: '',
    section: 'productLandscape'
  }
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeJsonAtomic(targetPath, data) {
  ensureDir(path.dirname(targetPath));
  const tmpName = `.${path.basename(targetPath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(path.dirname(targetPath), tmpName);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    console.error(`[apiRouter] Failed to read ${filePath}:`, e);
    return fallback;
  }
}

// Lazy-loaded portal datasets for deterministic sample generation
let _portalDatasets = null;
function getPortalDatasets() {
  if (_portalDatasets) return _portalDatasets;
  const master = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'master_telecom.json'), { countries: {} });
  const skygeni = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'skygeni.json'), []);
  const customers = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'customers.json'), []);
  const customerMapping = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'customer_mapping.json'), []);
  const businessUnits = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'business_units.json'), []);
  const finData = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'operator_financials.json'), { groups: {}, operator_to_group: {} });
  const sampleOpsData = readJsonSafe(path.join(ROOT_DIR, 'src', 'data', 'sample_operators.json'), { by_country: {}, territories: {} });

  // Index operators by operatorKey for O(1) lookup (website operators + Bhavia-only sample/real operators)
  const operatorIndex = new Map();
  for (const [countryName, cData] of Object.entries(master.countries || {})) {
    const ops = cData.operators || [];
    for (const op of ops) {
      const key = makeOperatorKey(countryName, op.operator);
      if (!operatorIndex.has(key)) {
        operatorIndex.set(key, { countryName, countryData: cData, operatorData: op });
      }
    }
  }
  for (const [countryName, sampleOps] of Object.entries(sampleOpsData.by_country || {})) {
    const cData = master.countries?.[countryName] || { country: countryName };
    for (const op of sampleOps || []) {
      const key = makeOperatorKey(countryName, op.operator);
      if (!operatorIndex.has(key)) {
        operatorIndex.set(key, { countryName, countryData: cData, operatorData: op });
      }
    }
  }
  for (const [tName, tData] of Object.entries(sampleOpsData.territories || {})) {
    for (const op of tData.operators || []) {
      const key = makeOperatorKey(tName, op.operator);
      if (!operatorIndex.has(key)) {
        operatorIndex.set(key, { countryName: tName, countryData: tData, operatorData: op });
      }
    }
  }

  _portalDatasets = { master, skygeni, customers, customerMapping, businessUnits, finData, operatorIndex };
  return _portalDatasets;
}

function resolveRealDataForOperator(countryName, operatorName) {
  const { skygeni, customers, customerMapping, businessUnits, finData } = getPortalDatasets();

  // 1. Resolve canonical customer name across Health / SkyGeni
  const canonicalName = resolveLogicalCustomer(operatorName, countryName, customers, customerMapping) || operatorName;
  const matchedMappings = customerMapping.filter(
    m =>
      cleanString(m.logical_customer) === cleanString(canonicalName) ||
      cleanString(m.value) === cleanString(canonicalName) ||
      cleanString(m.value) === cleanString(operatorName) ||
      cleanString(m.logical_customer) === cleanString(operatorName)
  );

  const accountNames = new Set([
    cleanString(canonicalName),
    cleanString(operatorName),
    ...matchedMappings.map(m => cleanString(m.value)),
    ...matchedMappings.map(m => cleanString(m.logical_customer))
  ]);

  let custSkygeni = skygeni.filter(r => accountNames.has(cleanString(r.account_name)));
  if (custSkygeni.length === 0 && countryName) {
    const cClean = cleanString(countryName);
    const countrySkygeni = skygeni.filter(r => cleanString(r.country) === cClean || cleanString(r.raw_country) === cClean);
    const opClean = cleanString(operatorName);
    const matched = countrySkygeni.find(r => {
      const acc = cleanString(r.account_name);
      return acc.includes(opClean) || opClean.includes(acc) || (opClean.split(' ')[0] && acc.includes(opClean.split(' ')[0]));
    });
    if (matched) {
      custSkygeni = countrySkygeni.filter(r => cleanString(r.account_name) === cleanString(matched.account_name));
    }
  }

  const installedProductsReal = Array.from(new Set(custSkygeni.map(r => r.product_group).filter(Boolean)));

  // 2. Health summary & BU tickets
  const healthSummary = customers.find(c => cleanString(c.customer_name) === cleanString(canonicalName)) || null;
  const healthBusinessUnits = healthSummary
    ? businessUnits.filter(b => cleanString(b.customer_name) === cleanString(healthSummary.customer_name))
    : [];

  // 3. Group financials
  const groups = finData.groups || {};
  const opToGroup = finData.operator_to_group || {};
  let groupFinancials = null;
  const grpKey = opToGroup[operatorName];
  if (grpKey && groups[grpKey]) {
    groupFinancials = groups[grpKey];
  } else {
    const low = String(operatorName || '').toLowerCase();
    for (const [k, v] of Object.entries(groups)) {
      if (low.includes(k.toLowerCase()) || k.toLowerCase().includes(low)) {
        groupFinancials = v;
        break;
      }
    }
  }

  return { installedProductsReal, healthSummary, healthBusinessUnits, groupFinancials };
}

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || 'file'));
  const noCtrl = Array.from(base)
    .map(ch => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? '_' : ch))
    .join('');
  const cleaned = noCtrl
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'uploaded_file').slice(0, 180);
}

/**
 * Inspects magic bytes only — NEVER trusts browser-supplied MIME types or extensions for executability.
 */
function inspectFileMagic(buffer, sanitizedName) {
  const ext = path.extname(sanitizedName).toLowerCase();
  const len = buffer.length;

  // PDF: %PDF-
  if (len >= 5 && buffer.slice(0, 5).toString('ascii') === '%PDF-') {
    return { isPreviewable: true, previewType: 'pdf', verifiedMime: 'application/pdf', typeLabel: 'PDF' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (len >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
    return { isPreviewable: true, previewType: 'image', verifiedMime: 'image/png', typeLabel: 'PNG Image' };
  }

  // JPEG: FF D8 FF
  if (len >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isPreviewable: true, previewType: 'image', verifiedMime: 'image/jpeg', typeLabel: 'JPEG Image' };
  }

  // GIF: GIF87a or GIF89a
  if (len >= 6) {
    const sig = buffer.slice(0, 6).toString('ascii');
    if (sig === 'GIF87a' || sig === 'GIF89a') {
      return { isPreviewable: true, previewType: 'image', verifiedMime: 'image/gif', typeLabel: 'GIF Image' };
    }
  }

  // WEBP: RIFF....WEBP
  if (len >= 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return { isPreviewable: true, previewType: 'image', verifiedMime: 'image/webp', typeLabel: 'WEBP Image' };
  }

  // ZIP / OOXML (xlsx, docx, pptx) - Download only
  if (len >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05) && (buffer[3] === 0x04 || buffer[3] === 0x06)) {
    const map = { '.xlsx': 'Excel (.xlsx)', '.xlsm': 'Excel (.xlsm)', '.docx': 'Word (.docx)', '.pptx': 'PowerPoint (.pptx)', '.zip': 'ZIP Archive' };
    return { isPreviewable: false, previewType: 'download', verifiedMime: 'application/octet-stream', typeLabel: map[ext] || 'Office / ZIP' };
  }

  // Legacy OLE2 (.xls, .doc, .ppt) - Download only
  if (len >= 8 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    const map = { '.xls': 'Excel (.xls)', '.doc': 'Word (.doc)', '.ppt': 'PowerPoint (.ppt)' };
    return { isPreviewable: false, previewType: 'download', verifiedMime: 'application/octet-stream', typeLabel: map[ext] || 'Office Document' };
  }

  // Text / CSV (strictly download-only; never execute/render HTML/SVG/scripts)
  const textLabels = { '.csv': 'CSV', '.txt': 'Text', '.json': 'JSON', '.md': 'Markdown', '.log': 'Log' };
  if (textLabels[ext]) {
    return { isPreviewable: false, previewType: 'download', verifiedMime: 'application/octet-stream', typeLabel: textLabels[ext] };
  }

  return { isPreviewable: false, previewType: 'download', verifiedMime: 'application/octet-stream', typeLabel: ext ? ext.replace('.', '').toUpperCase() : 'Binary File' };
}

function getListedSources() {
  const existing = readJsonSafe(LISTED_SOURCES_PATH, null);
  if (Array.isArray(existing)) return existing;
  writeJsonAtomic(LISTED_SOURCES_PATH, DEFAULT_LISTED_SOURCES);
  return DEFAULT_LISTED_SOURCES;
}

function getUploadsIndex() {
  const idx = readJsonSafe(UPLOADS_INDEX_PATH, []);
  return Array.isArray(idx) ? idx : [];
}

export function createApiRouter(options = {}) {
  const router = express.Router();
  router.use(express.json({ limit: '5mb' }));
  router.use(requireAuth);

  const requireEditor = requireRoles('owner', 'admin', 'management');

  // =========================================================================
  // 0. MACRO DEMOGRAPHICS API (Live IMF / World Bank / OWID)
  // =========================================================================

  router.get('/macro', async (req, res) => {
    try {
      const data = await getMacroData();
      res.setHeader('Cache-Control', 'no-store');
      if (req.user?.role === 'kam') {
        const scope = getKamScope(req.user.kamName);
        const filteredCountries = {};
        for (const [iso3, rec] of Object.entries(data?.countries || {})) {
          if (scope.iso3Set.has(iso3.toUpperCase())) {
            filteredCountries[iso3] = rec;
          }
        }
        const filteredMap = {};
        for (const [cName, iso] of Object.entries(data?.nameToIso3 || {})) {
          if (scope.iso3Set.has(String(iso).toUpperCase()) || isCountryInKamScope(req.user, cName)) {
            filteredMap[cName] = iso;
          }
        }
        return res.json({
          ...data,
          countries: filteredCountries,
          nameToIso3: filteredMap
        });
      }
      res.json(data);
    } catch (err) {
      console.error('[GET /api/macro] Error:', err);
      res.status(500).json({ error: err.message || 'Failed to load macro demographics' });
    }
  });

  router.post('/macro/refresh', requireEditor, async (req, res) => {
    try {
      const data = await refreshMacroData();
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      console.error('[POST /api/macro/refresh] Error:', err);
      res.status(500).json({ error: err.message || 'Failed to refresh macro demographics' });
    }
  });

  router.get('/macro/:iso3', async (req, res) => {
    try {
      if (req.user?.role === 'kam') {
        const scope = getKamScope(req.user.kamName);
        if (!scope.iso3Set.has(String(req.params.iso3 || '').toUpperCase())) {
          return res.status(403).json({ error: 'Forbidden: country is outside your KAM scope' });
        }
      }
      const result = await getMacroByIso3(req.params.iso3);
      if (!result.country) {
        return res.status(404).json({ error: `No macro data found for ISO3 '${req.params.iso3}'` });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      console.error(`[GET /api/macro/${req.params.iso3}] Error:`, err);
      res.status(500).json({ error: err.message || 'Failed to load country macro demographics' });
    }
  });

  // =========================================================================
  // 1. PLANS API (2027 Operator Plans)
  // =========================================================================

  // GET /api/plans - list of operator keys that have a saved plan
  router.get('/plans', (req, res) => {
    try {
      ensureDir(PLANS_DIR);
      const files = fs.readdirSync(PLANS_DIR).filter(f => f.endsWith('.json') && !f.startsWith('.'));
      const plans = [];
      const operatorKeys = [];
      for (const f of files) {
        const key = f.replace(/\.json$/, '');
        if (req.user?.role === 'kam' && !isOperatorKeyInKamScope(req.user, key)) {
          continue;
        }
        const data = readJsonSafe(path.join(PLANS_DIR, f), null);
        if (data) {
          operatorKeys.push(key);
          plans.push({
            operatorKey: key,
            country: data.country || '',
            operator: data.operator || '',
            updatedAt: data.updatedAt || null
          });
        }
      }
      res.json({ operatorKeys, plans });
    } catch (err) {
      console.error('[GET /api/plans] Error:', err);
      res.status(500).json({ error: 'Failed to list saved plans' });
    }
  });

  // GET /api/plans/:operatorKey - returns saved plan or deterministic sample plan
  router.get('/plans/:operatorKey', async (req, res) => {
    const { operatorKey } = req.params;
    if (!isValidOperatorKey(operatorKey)) {
      return res.status(400).json({ error: 'Invalid operatorKey format' });
    }
    if (req.user?.role === 'kam' && !isOperatorKeyInKamScope(req.user, operatorKey)) {
      return res.status(403).json({ error: 'Forbidden: operator plan is outside your KAM scope' });
    }

    try {
      const savedPath = path.join(PLANS_DIR, `${operatorKey}.json`);
      if (fs.existsSync(savedPath)) {
        const saved = readJsonSafe(savedPath, null);
        if (saved) {
          return res.json({ ...saved, operatorKey, isSample: false });
        }
      }

      // Generate deterministic sample plan without writing to disk
      const { operatorIndex } = getPortalDatasets();
      const match = operatorIndex.get(operatorKey);
      const countryName = match ? match.countryName : (req.query.country || operatorKey.split('__')[0]);
      const operatorName = match ? match.operatorData.operator : (req.query.operator || operatorKey.split('__')[1]);
      let countryData = match ? match.countryData : { country: countryName };
      const operatorData = match ? match.operatorData : { operator: operatorName };

      // Enrich countryData with live macro data from /api/macro cache
      try {
        const macro = await getMacroData();
        const iso3 = String(countryData.iso || macro?.nameToIso3?.[countryName] || '').toUpperCase();
        const mRec = macro?.countries?.[iso3];
        if (mRec) {
          countryData = {
            ...countryData,
            population_mln: mRec.population_mln?.value ?? null,
            mobile_penetration_pct: mRec.mobile_penetration_pct?.value ?? null,
            avg_age: mRec.avg_age?.value ?? null,
            gdp_growth_pct: mRec.gdp_growth_pct?.value ?? null,
            gdp_per_capita_usd: mRec.gdp_per_capita_usd?.value ?? null,
            internet_users_pct: mRec.internet_users_pct?.value ?? null,
            mobile_users_mln: mRec.mobile_users_mln?.value ?? null
          };
        }
      } catch {
        // Ignore macro enrichment failure; sample generator falls back safely
      }

      const realCtx = resolveRealDataForOperator(countryName, operatorName);
      const samplePlan = generateSamplePlan({
        countryName,
        countryData,
        operatorData,
        ...realCtx
      });

      return res.json(samplePlan);
    } catch (err) {
      console.error(`[GET /api/plans/${operatorKey}] Error:`, err);
      res.status(500).json({ error: 'Failed to load operator plan' });
    }
  });

  // PUT /api/plans/:operatorKey - save plan with optimistic concurrency check + atomic write
  // Allowed for owner/admin/management (any operator) and kam (strictly own assigned operators).
  router.put('/plans/:operatorKey', (req, res) => {
    const { operatorKey } = req.params;
    if (!isValidOperatorKey(operatorKey)) {
      return res.status(400).json({ error: 'Invalid operatorKey format' });
    }
    if (req.user?.role === 'kam' && !isOperatorKeyInKamScope(req.user, operatorKey)) {
      return res.status(403).json({ error: 'Forbidden: operator plan is outside your KAM scope' });
    }

    try {
      const payload = req.body || {};
      const incomingPlan = payload.plan || payload;
      const expectedUpdatedAt = payload.expectedUpdatedAt ?? null;
      const forceOverwrite = Boolean(payload.forceOverwrite);

      const savedPath = path.join(PLANS_DIR, `${operatorKey}.json`);
      if (fs.existsSync(savedPath)) {
        const existing = readJsonSafe(savedPath, null);
        if (existing && !forceOverwrite && existing.updatedAt !== expectedUpdatedAt) {
          return res.status(409).json({
            error: 'conflict',
            message: 'This plan was updated by someone else. Reload or overwrite?',
            serverPlan: { ...existing, operatorKey, isSample: false }
          });
        }
      }

      const nowIso = new Date().toISOString();
      const toSave = {
        ...incomingPlan,
        operatorKey,
        planYear: 2027,
        isSample: false,
        updatedAt: nowIso,
        updatedBy: req.user ? { name: req.user.name, email: req.user.email, role: req.user.displayRole } : undefined
      };
      delete toSave.expectedUpdatedAt;
      delete toSave.forceOverwrite;

      writeJsonAtomic(savedPath, toSave);
      return res.json(toSave);
    } catch (err) {
      console.error(`[PUT /api/plans/${operatorKey}] Error:`, err);
      res.status(500).json({ error: 'Failed to save operator plan' });
    }
  });

  // =========================================================================
  // 2. DATA SOURCES API (Listed Sources + Uploaded Files)
  // =========================================================================

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 20 }
  });

  // GET /api/sources - list all listed sources + non-trashed uploaded files
  router.get('/sources', (req, res) => {
    try {
      const listedSources = getListedSources();
      const files = getUploadsIndex().filter(f => !f.trashed);
      res.json({ listedSources, files });
    } catch (err) {
      console.error('[GET /api/sources] Error:', err);
      res.status(500).json({ error: 'Failed to load data sources' });
    }
  });

  // Part A: Listed sources CRUD (owner, admin, management only; KAM is read-only)
  router.post('/sources/listed', requireEditor, (req, res) => {
    try {
      const { field, source, edition, url, section } = req.body || {};
      if (!field || !source) {
        return res.status(400).json({ error: 'Field and Source are required.' });
      }
      const list = getListedSources();
      const entry = {
        id: `src_${crypto.randomUUID().slice(0, 8)}`,
        field: String(field).trim(),
        source: String(source).trim(),
        edition: String(edition || '').trim(),
        url: String(url || '').trim(),
        section: String(section || 'all').trim()
      };
      list.push(entry);
      writeJsonAtomic(LISTED_SOURCES_PATH, list);
      res.status(201).json(entry);
    } catch (err) {
      console.error('[POST /api/sources/listed] Error:', err);
      res.status(500).json({ error: 'Failed to add listed source' });
    }
  });

  router.patch('/sources/listed/:id', requireEditor, (req, res) => {
    try {
      const { id } = req.params;
      const list = getListedSources();
      const idx = list.findIndex(item => item.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Listed source not found' });

      const { field, source, edition, url, section } = req.body || {};
      list[idx] = {
        ...list[idx],
        ...(field !== undefined ? { field: String(field).trim() } : {}),
        ...(source !== undefined ? { source: String(source).trim() } : {}),
        ...(edition !== undefined ? { edition: String(edition).trim() } : {}),
        ...(url !== undefined ? { url: String(url).trim() } : {}),
        ...(section !== undefined ? { section: String(section).trim() } : {})
      };
      writeJsonAtomic(LISTED_SOURCES_PATH, list);
      res.json(list[idx]);
    } catch (err) {
      console.error('[PATCH /api/sources/listed/:id] Error:', err);
      res.status(500).json({ error: 'Failed to update listed source' });
    }
  });

  router.delete('/sources/listed/:id', requireEditor, (req, res) => {
    try {
      const { id } = req.params;
      const list = getListedSources();
      const next = list.filter(item => item.id !== id);
      if (next.length === list.length) {
        return res.status(404).json({ error: 'Listed source not found' });
      }
      writeJsonAtomic(LISTED_SOURCES_PATH, next);
      res.json({ deleted: id });
    } catch (err) {
      console.error('[DELETE /api/sources/listed/:id] Error:', err);
      res.status(500).json({ error: 'Failed to delete listed source' });
    }
  });

  // Part B: Upload multiple files (owner, admin, management only; KAM is read-only)
  router.post('/sources/upload', requireEditor, (req, res) => {
    upload.array('files', 20)(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({ error: 'Upload failed: file exceeds the 25 MB limit per file.' });
        }
        return res.status(400).json({ error: err.message || 'Upload failed.' });
      }

      const uploaded = req.files || [];
      if (uploaded.length === 0) {
        return res.status(400).json({ error: 'No files were attached.' });
      }

      try {
        ensureDir(UPLOADS_DIR);
        const index = getUploadsIndex();
        const linkedTo = String(req.body?.linkedTo || 'all').trim();
        const note = String(req.body?.note || '').trim().slice(0, 500);
        const created = [];

        for (const f of uploaded) {
          const originalName = sanitizeFileName(f.originalname);
          const magic = inspectFileMagic(f.buffer, originalName);
          const id = crypto.randomUUID();
          const storedName = `${id}.bin`;
          const destPath = path.join(UPLOADS_DIR, storedName);

          // Atomic write via temp file then rename
          const tmpPath = path.join(UPLOADS_DIR, `.${storedName}.tmp`);
          fs.writeFileSync(tmpPath, f.buffer);
          fs.renameSync(tmpPath, destPath);

          const record = {
            id,
            storedName,
            originalName,
            typeLabel: magic.typeLabel,
            verifiedMime: magic.verifiedMime,
            isPreviewable: magic.isPreviewable,
            previewType: magic.previewType,
            size: f.size,
            uploadedAt: new Date().toISOString(),
            linkedTo,
            note,
            trashed: false
          };

          index.unshift(record);
          created.push(record);
        }

        writeJsonAtomic(UPLOADS_INDEX_PATH, index);
        res.status(201).json({ files: created });
      } catch (saveErr) {
        console.error('[POST /api/sources/upload] Save error:', saveErr);
        res.status(500).json({ error: 'Failed to store uploaded files on server.' });
      }
    });
  });

  // Safe file serving (images & PDFs inline; everything else download-only with nosniff)
  router.get('/sources/file/:id', (req, res) => {
    try {
      const { id } = req.params;
      const index = getUploadsIndex();
      const record = index.find(f => f.id === id && !f.trashed);
      if (!record) {
        return res.status(404).json({ error: 'File not found' });
      }

      const filePath = path.join(UPLOADS_DIR, path.basename(record.storedName));
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'File missing on disk' });
      }

      const forceDownload = req.query.download === '1' || !record.isPreviewable;
      const safeDownloadName = sanitizeFileName(record.originalName).replace(/"/g, '');

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'none'; object-src 'self'");

      if (forceDownload) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      } else {
        res.setHeader('Content-Type', record.verifiedMime || 'application/octet-stream');
        res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
      }

      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      console.error('[GET /api/sources/file/:id] Error:', err);
      res.status(500).json({ error: 'Failed to serve file' });
    }
  });

  // PATCH /api/sources/:id - edit linkedTo tag and note (owner, admin, management only)
  router.patch('/sources/:id', requireEditor, (req, res) => {
    try {
      const { id } = req.params;
      const index = getUploadsIndex();
      const idx = index.findIndex(f => f.id === id && !f.trashed);
      if (idx === -1) {
        return res.status(404).json({ error: 'File not found' });
      }
      const { linkedTo, note } = req.body || {};
      if (linkedTo !== undefined) {
        index[idx].linkedTo = String(linkedTo).trim().slice(0, 80);
      }
      if (note !== undefined) {
        index[idx].note = String(note).trim().slice(0, 500);
      }
      writeJsonAtomic(UPLOADS_INDEX_PATH, index);
      res.json(index[idx]);
    } catch (err) {
      console.error('[PATCH /api/sources/:id] Error:', err);
      res.status(500).json({ error: 'Failed to update source metadata' });
    }
  });

  // DELETE /api/sources/:id - move file to trash folder instead of deleting permanently (owner, admin, management only)
  router.delete('/sources/:id', requireEditor, (req, res) => {
    try {
      const { id } = req.params;
      const index = getUploadsIndex();
      const idx = index.findIndex(f => f.id === id && !f.trashed);
      if (idx === -1) {
        return res.status(404).json({ error: 'File not found' });
      }

      const record = index[idx];
      const srcPath = path.join(UPLOADS_DIR, path.basename(record.storedName));
      ensureDir(TRASH_DIR);
      const trashPath = path.join(TRASH_DIR, path.basename(record.storedName));

      if (fs.existsSync(srcPath)) {
        fs.renameSync(srcPath, trashPath);
      }

      index[idx] = {
        ...record,
        trashed: true,
        trashedAt: new Date().toISOString()
      };
      writeJsonAtomic(UPLOADS_INDEX_PATH, index);
      res.json({ trashed: id });
    } catch (err) {
      console.error('[DELETE /api/sources/:id] Error:', err);
      res.status(500).json({ error: 'Failed to remove file' });
    }
  });

  // =========================================================================
  // KAM MASTER ROUTES (Single Source of Truth: KAM master dataset)
  // =========================================================================

  router.get('/kam', (req, res) => {
    const { kam, country, operator } = req.query;
    if (req.user?.role === 'kam') {
      const assignedKam = req.user.kamName;
      if (kam && String(kam) !== assignedKam) {
        return res.status(403).json({ error: 'Forbidden: requested KAM is outside your scope' });
      }
      if (country && !isCountryInKamScope(req.user, String(country))) {
        return res.status(403).json({ error: 'Forbidden: country is outside your KAM scope' });
      }
      if (country && operator) {
        if (!isOperatorInKamScope(req.user, String(country), String(operator))) {
          return res.status(403).json({ error: 'Forbidden: operator is outside your KAM scope' });
        }
        return res.json(getOperatorKamInfo(String(country), String(operator)));
      }
      if (country) {
        const info = getCountryKamInfo(String(country));
        const scope = getKamScope(assignedKam);
        const scopedCount = (scope.operatorsByCountry[info.country] || []).length;
        return res.json({
          ...info,
          kams: assignedKam ? [assignedKam] : [],
          kam_text: assignedKam || info.kam_text,
          total_operators: scopedCount,
          mapped_operators: scopedCount,
          unmapped_operators: 0,
          mapping_label: `${scopedCount} of ${scopedCount} operators mapped`
        });
      }
      const details = getKamDetails(assignedKam);
      if (kam) {
        if (!details) return res.status(404).json({ error: `KAM not found: ${kam}` });
        return res.json(details);
      }
      const scope = getKamScope(assignedKam);
      const scopedCountries = {};
      for (const cName of scope.websiteCountries) {
        if (KAM_MASTER.website_countries?.[cName]) {
          scopedCountries[cName] = KAM_MASTER.website_countries[cName];
        }
      }
      const scopedOperators = {};
      for (const [k, opInfo] of Object.entries(KAM_MASTER.website_operators || {})) {
        if (Array.isArray(opInfo.kams) && opInfo.kams.includes(assignedKam)) {
          scopedOperators[k] = opInfo;
        }
      }
      return res.json({
        metadata: getKamMetadata(),
        all_kams: assignedKam ? [assignedKam] : [],
        kams: details ? { [assignedKam]: details } : {},
        website_countries: scopedCountries,
        website_operators: scopedOperators
      });
    }

    if (country && operator) {
      return res.json(getOperatorKamInfo(String(country), String(operator)));
    }
    if (country) {
      return res.json(getCountryKamInfo(String(country)));
    }
    if (kam) {
      const details = getKamDetails(String(kam));
      if (!details) return res.status(404).json({ error: `KAM not found: ${kam}` });
      return res.json(details);
    }
    return res.json({
      metadata: getKamMetadata(),
      all_kams: getAllKams(),
      kams: KAM_MASTER.kams || {},
      website_countries: KAM_MASTER.website_countries || {},
      website_operators: KAM_MASTER.website_operators || {}
    });
  });

  router.get('/kam/export.csv', (req, res) => {
    let kamName = req.query.kam ? String(req.query.kam) : null;
    const countryName = req.query.country ? String(req.query.country) : null;
    if (req.user?.role === 'kam') {
      if (kamName && kamName !== req.user.kamName) {
        return res.status(403).json({ error: 'Forbidden: requested KAM CSV is outside your scope' });
      }
      if (countryName && !isCountryInKamScope(req.user, countryName)) {
        return res.status(403).json({ error: 'Forbidden: country is outside your KAM scope' });
      }
      kamName = req.user.kamName;
    }
    const csv = buildKamCsvString({ kamName, countryName });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kam_master_export.csv"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(csv);
  });

  // =========================================================================
  // CUSTOMER HEALTH ANALYTICS (Admin, Owner, and Management roles ONLY)
  // =========================================================================
  router.get('/analytics/health', requireAuth, requireRoles('owner', 'admin', 'management'), async (req, res) => {
    try {
      const [customersRaw, businessUnitsRaw, kpiDefsRaw] = await Promise.all([
        fetchCustomerHealth(),
        fetchAllCustomerHealthBU(),
        fetchKpiDefs()
      ]);
      const payload = buildHealthAnalyticsDataset({ customersRaw, businessUnitsRaw, kpiDefsRaw });
      res.setHeader('Cache-Control', 'no-store');
      return res.json(payload);
    } catch (err) {
      console.error('[GET /api/analytics/health] Error:', err);
      return res.status(500).json({ error: 'Failed to load Customer Health analytics.' });
    }
  });

  // =========================================================================
  // CUSTOMER CONTACTS API (Shared Postgres / local JSON fallback)
  // =========================================================================

  function checkContactsOperatorAccess(req, res, operatorKey) {
    if (!isValidOperatorKey(operatorKey)) {
      res.status(400).json({ error: 'Invalid operatorKey format' });
      return false;
    }
    if (req.user?.role === 'kam' && !isOperatorKeyInKamScope(req.user, operatorKey)) {
      res.status(403).json({ error: 'Forbidden: operator contacts are outside your KAM scope' });
      return false;
    }
    return true;
  }

  const contactsStoreOpts = options.contactsStoreOptions || {};
  const renewalsOptions = options.renewalsOptions || {};

  // GET /api/operators/:operatorKey/renewals-contacts
  // Read-only server-to-server proxy to Renewals internal contacts API.
  router.get('/operators/:operatorKey/renewals-contacts', async (req, res) => {
    const { operatorKey } = req.params;
    if (!checkContactsOperatorAccess(req, res, operatorKey)) return;

    res.setHeader('Cache-Control', 'no-store');

    const renewalsCfg = getRenewalsConfig(renewalsOptions);
    if (!renewalsCfg.enabled) {
      return res.json({
        enabled: false,
        unavailable: false,
        operatorKey,
        contacts: [],
        byTeam: {}
      });
    }

    const { operatorIndex } = getPortalDatasets();
    const match = operatorIndex.get(operatorKey);
    const operatorName = match
      ? match.operatorData.operator
      : (req.query.operator ? String(req.query.operator).trim() : '');

    if (!operatorName) {
      return res.status(404).json({ error: 'Operator not found' });
    }

    try {
      const result = await fetchMergedRenewalsContactsForOperator(operatorName, renewalsOptions);
      if (result.unavailable) {
        return res.status(result.status || 502).json({
          enabled: true,
          unavailable: true,
          operatorKey,
          error: 'Renewals contacts unavailable'
        });
      }

      return res.json({
        enabled: true,
        unavailable: false,
        operatorKey,
        contacts: result.contacts,
        byTeam: result.byTeam
      });
    } catch (err) {
      console.error('[GET /api/operators/:operatorKey/renewals-contacts] Error:', err?.status || 502);
      return res.status(502).json({
        enabled: true,
        unavailable: true,
        operatorKey,
        error: 'Renewals contacts unavailable'
      });
    }
  });

  // GET /api/operators/:operatorKey/contacts
  router.get('/operators/:operatorKey/contacts', async (req, res) => {
    const { operatorKey } = req.params;
    if (!checkContactsOperatorAccess(req, res, operatorKey)) return;

    try {
      const contacts = await listContactsForOperator(operatorKey, contactsStoreOpts);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        operatorKey,
        contacts,
        byTeam: groupContactsByTeam(contacts)
      });
    } catch (err) {
      // Never log contact PII (emails/mobiles) or raw PG err.detail
      console.error('[GET /api/operators/:operatorKey/contacts] Error:', err?.code || err?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to load operator contacts.' });
    }
  });

  // POST /api/operators/:operatorKey/contacts
  router.post('/operators/:operatorKey/contacts', async (req, res) => {
    const { operatorKey } = req.params;
    if (!checkContactsOperatorAccess(req, res, operatorKey)) return;

    const validation = validateAndNormalizeContact(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'validation_error',
        field: validation.field,
        message: validation.error
      });
    }

    try {
      const contact = await createContactForOperator(
        operatorKey,
        validation.data,
        req.user?.id ?? null,
        contactsStoreOpts
      );
      return res.status(201).json({ contact });
    } catch (err) {
      if (err && err.status === 409) {
        return res.status(409).json({
          error: 'duplicate',
          message: err.message
        });
      }
      console.error('[POST /api/operators/:operatorKey/contacts] Error:', err?.code || err?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to create contact.' });
    }
  });

  // PUT /api/operators/:operatorKey/contacts/:id
  router.put('/operators/:operatorKey/contacts/:id', async (req, res) => {
    const { operatorKey, id } = req.params;
    if (!checkContactsOperatorAccess(req, res, operatorKey)) return;
    if (!isValidContactUuid(id)) {
      return res.status(400).json({ error: 'Invalid contact id format' });
    }

    const validation = validateAndNormalizeContact(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'validation_error',
        field: validation.field,
        message: validation.error
      });
    }

    try {
      const contact = await updateContactForOperator(
        operatorKey,
        id,
        validation.data,
        req.user?.id ?? null,
        contactsStoreOpts
      );
      if (!contact) {
        return res.status(404).json({ error: 'Contact not found' });
      }
      return res.json({ contact });
    } catch (err) {
      if (err && err.status === 409) {
        return res.status(409).json({
          error: 'duplicate',
          message: err.message
        });
      }
      console.error('[PUT /api/operators/:operatorKey/contacts/:id] Error:', err?.code || err?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to update contact.' });
    }
  });

  // DELETE /api/operators/:operatorKey/contacts/:id
  router.delete('/operators/:operatorKey/contacts/:id', async (req, res) => {
    const { operatorKey, id } = req.params;
    if (!checkContactsOperatorAccess(req, res, operatorKey)) return;
    if (!isValidContactUuid(id)) {
      return res.status(400).json({ error: 'Invalid contact id format' });
    }

    try {
      const deleted = await deleteContactForOperator(operatorKey, id, contactsStoreOpts);
      if (!deleted) {
        return res.status(404).json({ error: 'Contact not found' });
      }
      return res.json({ deleted: id });
    } catch (err) {
      console.error('[DELETE /api/operators/:operatorKey/contacts/:id] Error:', err?.code || err?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to delete contact.' });
    }
  });

  return router;
}
