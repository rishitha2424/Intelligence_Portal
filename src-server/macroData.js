import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CACHE_PATH = path.join(ROOT_DIR, 'data-cache', 'macro.json');
const MASTER_PATH = path.join(ROOT_DIR, 'src', 'data', 'master_telecom.json');
const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 2;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const MACRO_FIELDS = [
  'avg_age',
  'gdp_growth_pct',
  'gdp_per_capita_usd',
  'internet_users_pct',
  'mobile_penetration_pct',
  'mobile_users_mln',
  'population_mln'
];

// Known ISO3 aliases for portal countries whose master_telecom ISO differs from UN/IMF/WB codes
const PORTAL_ISO_ALIASES = {
  // e.g. Kosovo uses XKX in portal & World Bank; IMF uses UVK (if any)
  XKX: ['XKX', 'UVK']
};

let inFlightRefresh = null;

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`[macroData] Error reading ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(targetPath, data) {
  ensureDir(path.dirname(targetPath));
  const tmp = path.join(
    path.dirname(targetPath),
    `.${path.basename(targetPath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  );
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, targetPath);
}

async function fetchWithRetry(url, expectJson = true) {
  let lastErr = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept': expectJson ? 'application/json, text/plain, */*' : 'text/csv, text/plain, */*'
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return expectJson ? await res.json() : await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

function normalizeNameKey(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getPortalCountryRegistry() {
  const master = readJsonSafe(MASTER_PATH, { countries: {} });
  const nameToIso3 = {};
  const normalizedNameToIso3 = {};
  const portalCountries = [];

  for (const [key, c] of Object.entries(master.countries || {})) {
    const iso3 = String(c.iso || '').trim().toUpperCase();
    const displayName = c.country || key;
    if (iso3 && iso3.length === 3) {
      nameToIso3[key] = iso3;
      nameToIso3[displayName] = iso3;
      normalizedNameToIso3[normalizeNameKey(key)] = iso3;
      normalizedNameToIso3[normalizeNameKey(displayName)] = iso3;
    }
    portalCountries.push({
      key,
      name: displayName,
      iso3,
      region: c.region || ''
    });
  }

  // Common portal aliases
  const extraAliases = {
    'uk': 'GBR',
    'united kingdom': 'GBR',
    'great britain': 'GBR',
    'usa': 'USA',
    'united states': 'USA',
    'united states of america': 'USA',
    'uae': 'ARE',
    'united arab emirates': 'ARE',
    'ivory coast': 'CIV',
    "cote d'ivoire": 'CIV',
    'congo': 'COG',
    'dr congo': 'COD',
    'democratic republic of the congo': 'COD',
    'ksa': 'SAU',
    'saudi arabia': 'SAU',
    'czech republic': 'CZE',
    'czechia': 'CZE'
  };
  for (const [alias, iso] of Object.entries(extraAliases)) {
    if (!normalizedNameToIso3[alias]) {
      normalizedNameToIso3[alias] = iso;
    }
  }

  return { portalCountries, nameToIso3, normalizedNameToIso3 };
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Picks latest non-empty numeric value with year <= currentYear from an IMF year-map.
 */
function pickLatestImfValue(yearMap, currentYear, roundDecimals = 2) {
  if (!yearMap || typeof yearMap !== 'object') return null;
  const years = Object.keys(yearMap)
    .map(y => parseInt(y, 10))
    .filter(y => !isNaN(y) && y <= currentYear)
    .sort((a, b) => b - a);

  for (const yr of years) {
    const raw = yearMap[String(yr)];
    if (raw !== null && raw !== undefined && raw !== '') {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        return {
          value: Number(num.toFixed(roundDecimals)),
          year: yr,
          source: 'IMF WEO',
          cached: false
        };
      }
    }
  }
  return null;
}

/**
 * Parses a World Bank indicator payload ([meta, rows]) keeping only real countries (region !== NA),
 * year <= currentYear, latest non-null value per ISO3.
 */
function parseWorldBankIndicator(json, validWbIso3Set, currentYear, { divisor = 1, roundDecimals = 2 } = {}) {
  const out = {};
  const rows = Array.isArray(json) && Array.isArray(json[1]) ? json[1] : [];

  for (const row of rows) {
    const iso3 = String(row.countryiso3code || '').trim().toUpperCase();
    if (!iso3 || iso3.length !== 3 || !/^[A-Z]{3}$/.test(iso3)) continue;
    if (validWbIso3Set && !validWbIso3Set.has(iso3)) continue;

    const yr = parseInt(row.date, 10);
    if (isNaN(yr) || yr > currentYear) continue;
    if (row.value === null || row.value === undefined || row.value === '') continue;

    const num = Number(row.value) / divisor;
    if (!Number.isFinite(num)) continue;

    if (!out[iso3] || yr > out[iso3].year) {
      out[iso3] = {
        value: Number(num.toFixed(roundDecimals)),
        year: yr,
        source: 'World Bank',
        cached: false
      };
    }
  }
  return out;
}

/**
 * Parses OWID median-age CSV, verifying real column names and keeping only 3-letter ISO codes <= currentYear.
 */
function parseOwidMedianAgeCsv(csvText, currentYear) {
  const out = {};
  const lines = String(csvText || '').split(/\r?\n/);
  if (lines.length < 2) return out;

  const header = parseCsvLine(lines[0]).map(h => h.trim());
  const codeIdx = header.indexOf('code');
  const entityIdx = header.indexOf('entity');
  const yearIdx = header.indexOf('year');
  const estIdx = header.indexOf('median_age__sex_all__age_all__variant_estimates');
  const projIdx = header.indexOf('median_age__sex_all__age_all__variant_medium__projected');

  if (codeIdx === -1 || yearIdx === -1 || (estIdx === -1 && projIdx === -1)) {
    throw new Error(`Unexpected OWID median-age CSV columns: ${header.join(', ')}`);
  }

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const rawCode = String(cols[codeIdx] || '').trim().toUpperCase();
    const iso3 = rawCode === 'OWID_KOS' ? 'XKX' : rawCode;
    if (!/^[A-Z]{3}$/.test(iso3)) continue; // skips aggregates like OWID_WRL or empty codes

    const yr = parseInt(cols[yearIdx], 10);
    if (isNaN(yr) || yr > currentYear) continue;

    const rawEst = estIdx !== -1 ? cols[estIdx] : '';
    const rawProj = projIdx !== -1 ? cols[projIdx] : '';
    const raw = rawEst !== undefined && rawEst !== '' ? rawEst : rawProj;
    if (raw === undefined || raw === null || raw === '') continue;

    const num = Number(raw);
    if (!Number.isFinite(num)) continue;

    if (!out[iso3] || yr > out[iso3].year) {
      out[iso3] = {
        value: Number(num.toFixed(1)),
        year: yr,
        source: 'UN / OWID',
        entity: entityIdx !== -1 ? cols[entityIdx] : iso3,
        cached: false
      };
    }
  }
  return out;
}

function markFieldCached(prevEntry) {
  if (!prevEntry || prevEntry.value === null || prevEntry.value === undefined) return null;
  return { ...prevEntry, cached: true };
}

/**
 * Fetches live macro indicators once across all countries, merges by ISO3,
 * preserves last good cached values on failure (marking them cached: true),
 * and writes data-cache/macro.json atomically.
 */
export async function refreshMacroData() {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const currentYear = new Date().getFullYear();
    const existingCache = readJsonSafe(CACHE_PATH, null);
    const prevCountries = existingCache?.countries || {};
    const { portalCountries, nameToIso3, normalizedNameToIso3 } = getPortalCountryRegistry();

    const errors = {};
    const fetchedSources = {};

    // 1. Metadata allowlists (real countries only, drop aggregates)
    let imfAllowedSet = null;
    let imfCountryLabels = {};
    try {
      const imfCountriesJson = await fetchWithRetry('https://www.imf.org/external/datamapper/api/v1/countries', true);
      const map = imfCountriesJson?.countries || {};
      const keys = Object.keys(map).filter(k => /^[A-Z]{3}$/.test(k));
      if (keys.length > 0) {
        imfAllowedSet = new Set(keys);
        for (const k of keys) imfCountryLabels[k] = map[k]?.label || k;
      }
    } catch (err) {
      errors.imfCountries = err.message;
    }

    let wbAllowedSet = null;
    let wbCountryLabels = {};
    try {
      const wbCountriesJson = await fetchWithRetry('https://api.worldbank.org/v2/country?format=json&per_page=500', true);
      const list = Array.isArray(wbCountriesJson) && Array.isArray(wbCountriesJson[1]) ? wbCountriesJson[1] : [];
      const realList = list.filter(c => c.region && c.region.id !== 'NA' && /^[A-Z]{3}$/.test(c.id));
      if (realList.length > 0) {
        wbAllowedSet = new Set(realList.map(c => c.id));
        for (const c of realList) wbCountryLabels[c.id] = c.name;
      }
    } catch (err) {
      errors.wbCountries = err.message;
    }

    // 2. Primary 7 bulk indicator calls (each called once for all countries)
    const [
      imfGdpGrowthRes,
      imfGdpPcRes,
      imfPopRes,
      wbInternetRes,
      wbMobPenRes,
      wbMobTotalRes,
      owidAgeRes
    ] = await Promise.allSettled([
      fetchWithRetry('https://www.imf.org/external/datamapper/api/v1/NGDP_RPCH', true),
      fetchWithRetry('https://www.imf.org/external/datamapper/api/v1/NGDPDPC', true),
      fetchWithRetry('https://www.imf.org/external/datamapper/api/v1/LP', true),
      fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/IT.NET.USER.ZS?format=json&per_page=20000&date=2015:2026', true),
      fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/IT.CEL.SETS.P2?format=json&per_page=20000&date=2015:2026', true),
      fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/IT.CEL.SETS?format=json&per_page=20000&date=2015:2026', true),
      fetchWithRetry('https://ourworldindata.org/grapher/median-age.csv?v=1&csvType=full&useColumnShortNames=true', false)
    ]);

    const parseImfMap = (settled, code, decimals) => {
      if (settled.status !== 'fulfilled') {
        errors[code] = settled.reason?.message || 'IMF fetch failed';
        return null;
      }
      fetchedSources[code] = true;
      const valuesMap = settled.value?.values?.[code] || {};
      const out = {};
      for (const [iso3, yearMap] of Object.entries(valuesMap)) {
        if (!/^[A-Z]{3}$/.test(iso3)) continue;
        if (imfAllowedSet && !imfAllowedSet.has(iso3)) continue; // drop IMF aggregates like ADVEC, EURO, WEOWORLD
        const picked = pickLatestImfValue(yearMap, currentYear, decimals);
        if (picked) out[iso3] = picked;
      }
      return out;
    };

    const imfGdpGrowth = parseImfMap(imfGdpGrowthRes, 'NGDP_RPCH', 1);
    const imfGdpPc = parseImfMap(imfGdpPcRes, 'NGDPDPC', 0);
    const imfPop = parseImfMap(imfPopRes, 'LP', 2);

    let wbInternet = null;
    if (wbInternetRes.status === 'fulfilled') {
      fetchedSources['IT.NET.USER.ZS'] = true;
      wbInternet = parseWorldBankIndicator(wbInternetRes.value, wbAllowedSet, currentYear, { divisor: 1, roundDecimals: 1 });
    } else {
      errors['IT.NET.USER.ZS'] = wbInternetRes.reason?.message || 'WB Internet fetch failed';
    }

    let wbMobPen = null;
    if (wbMobPenRes.status === 'fulfilled') {
      fetchedSources['IT.CEL.SETS.P2'] = true;
      wbMobPen = parseWorldBankIndicator(wbMobPenRes.value, wbAllowedSet, currentYear, { divisor: 1, roundDecimals: 1 });
    } else {
      errors['IT.CEL.SETS.P2'] = wbMobPenRes.reason?.message || 'WB Mobile Pen fetch failed';
    }

    let wbMobUsers = null;
    if (wbMobTotalRes.status === 'fulfilled') {
      fetchedSources['IT.CEL.SETS'] = true;
      wbMobUsers = parseWorldBankIndicator(wbMobTotalRes.value, wbAllowedSet, currentYear, { divisor: 1_000_000, roundDecimals: 2 });
    } else {
      errors['IT.CEL.SETS'] = wbMobTotalRes.reason?.message || 'WB Mobile Subs fetch failed';
    }

    let owidAge = null;
    if (owidAgeRes.status === 'fulfilled') {
      try {
        owidAge = parseOwidMedianAgeCsv(owidAgeRes.value, currentYear);
        fetchedSources['OWID_MEDIAN_AGE'] = true;
      } catch (e) {
        errors['OWID_MEDIAN_AGE'] = e.message;
      }
    } else {
      errors['OWID_MEDIAN_AGE'] = owidAgeRes.reason?.message || 'OWID Median Age fetch failed';
    }

    // 3. World Bank fallbacks for GDP per capita, Population, and GDP growth (fetched once if needed)
    const needsFallback = portalCountries.some(pc => {
      const iso = pc.iso3;
      if (!iso) return false;
      const missingGrowth = !imfGdpGrowth || !imfGdpGrowth[iso];
      const missingGdpPc = !imfGdpPc || !imfGdpPc[iso];
      const missingPop = !imfPop || !imfPop[iso];
      return missingGrowth || missingGdpPc || missingPop;
    });

    let wbFallbackGdpPc = null;
    let wbFallbackPop = null;
    let wbFallbackGdpGrowth = null;

    if (needsFallback) {
      const [fbGdpPcRes, fbPopRes, fbGrowthRes] = await Promise.allSettled([
        fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/NY.GDP.PCAP.CD?format=json&per_page=20000&date=2015:2026', true),
        fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&per_page=20000&date=2015:2026', true),
        fetchWithRetry('https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=20000&date=2015:2026', true)
      ]);
      if (fbGdpPcRes.status === 'fulfilled') {
        wbFallbackGdpPc = parseWorldBankIndicator(fbGdpPcRes.value, wbAllowedSet, currentYear, { divisor: 1, roundDecimals: 0 });
        fetchedSources['NY.GDP.PCAP.CD'] = true;
      } else {
        errors['NY.GDP.PCAP.CD'] = fbGdpPcRes.reason?.message || 'WB fallback GDP PC failed';
      }
      if (fbPopRes.status === 'fulfilled') {
        wbFallbackPop = parseWorldBankIndicator(fbPopRes.value, wbAllowedSet, currentYear, { divisor: 1_000_000, roundDecimals: 2 });
        fetchedSources['SP.POP.TOTL'] = true;
      } else {
        errors['SP.POP.TOTL'] = fbPopRes.reason?.message || 'WB fallback Pop failed';
      }
      if (fbGrowthRes.status === 'fulfilled') {
        wbFallbackGdpGrowth = parseWorldBankIndicator(fbGrowthRes.value, wbAllowedSet, currentYear, { divisor: 1, roundDecimals: 1 });
        fetchedSources['NY.GDP.MKTP.KD.ZG'] = true;
      } else {
        errors['NY.GDP.MKTP.KD.ZG'] = fbGrowthRes.reason?.message || 'WB fallback GDP growth failed';
      }
    }

    // 4. Collect all real country ISO3 codes across portal + IMF + WB + OWID (excluding aggregates)
    const allIso3s = new Set([
      ...portalCountries.map(p => p.iso3).filter(iso => /^[A-Z]{3}$/.test(iso)),
      ...(imfAllowedSet ? [...imfAllowedSet] : []),
      ...(wbAllowedSet ? [...wbAllowedSet] : []),
      ...Object.keys(prevCountries)
    ]);

    const countriesOut = {};
    for (const iso3 of allIso3s) {
      const candidates = PORTAL_ISO_ALIASES[iso3] || [iso3];
      const pickFrom = (map) => {
        if (!map) return null;
        for (const c of candidates) {
          if (map[c]) return map[c];
        }
        return null;
      };

      const prev = prevCountries[iso3] || {};

      // Primary + fallback + cached fallback resolution
      const resolveField = (livePrimary, liveFallback, prevVal, sourceOk) => {
        const p = pickFrom(livePrimary);
        if (p) return p;
        const fb = pickFrom(liveFallback);
        if (fb) return fb;
        if (!sourceOk && prevVal) return markFieldCached(prevVal);
        return null;
      };

      const gdpGrowthOk = Boolean(imfGdpGrowth || wbFallbackGdpGrowth);
      const gdpPcOk = Boolean(imfGdpPc || wbFallbackGdpPc);
      const popOk = Boolean(imfPop || wbFallbackPop);

      const entry = {
        iso3,
        name: wbCountryLabels[iso3] || imfCountryLabels[iso3] || prev.name || iso3,
        avg_age: resolveField(owidAge, null, prev.avg_age, Boolean(owidAge)),
        gdp_growth_pct: resolveField(imfGdpGrowth, wbFallbackGdpGrowth, prev.gdp_growth_pct, gdpGrowthOk),
        gdp_per_capita_usd: resolveField(imfGdpPc, wbFallbackGdpPc, prev.gdp_per_capita_usd, gdpPcOk),
        internet_users_pct: resolveField(wbInternet, null, prev.internet_users_pct, Boolean(wbInternet)),
        mobile_penetration_pct: resolveField(wbMobPen, null, prev.mobile_penetration_pct, Boolean(wbMobPen)),
        mobile_users_mln: resolveField(wbMobUsers, null, prev.mobile_users_mln, Boolean(wbMobUsers)),
        population_mln: resolveField(imfPop, wbFallbackPop, prev.population_mln, popOk)
      };

      countriesOut[iso3] = entry;
    }

    // Track portal countries that do not match any macro record at all (0 of 7 fields)
    const unmatchedPortalCountries = portalCountries
      .filter(pc => {
        const rec = countriesOut[pc.iso3];
        if (!rec) return true;
        return MACRO_FIELDS.every(f => !rec[f]);
      })
      .map(pc => ({ country: pc.name, iso3: pc.iso3, region: pc.region }));

    const anyLiveSuccess = Object.keys(fetchedSources).length > 0;
    const payload = {
      fetchedAt: anyLiveSuccess ? new Date().toISOString() : (existingCache?.fetchedAt || new Date().toISOString()),
      currentYear,
      countries: countriesOut,
      nameToIso3,
      normalizedNameToIso3,
      unmatchedPortalCountries,
      status: {
        fetchedSources,
        errors,
        partialFallback: Object.keys(errors).length > 0
      }
    };

    writeJsonAtomic(CACHE_PATH, payload);
    console.log(
      `[macroData] Refreshed ${Object.keys(countriesOut).length} ISO3 records. ` +
      `Errors: ${Object.keys(errors).length}. Unmatched portal countries: ${unmatchedPortalCountries.length}.`
    );
    return payload;
  })();

  try {
    return await inFlightRefresh;
  } finally {
    inFlightRefresh = null;
  }
}

export async function getMacroData() {
  const cached = readJsonSafe(CACHE_PATH, null);
  if (!cached || !cached.countries) {
    return await refreshMacroData();
  }

  const fetchedMs = Date.parse(cached.fetchedAt || '');
  const isStale = isNaN(fetchedMs) || Date.now() - fetchedMs > TTL_MS;

  if (isStale) {
    // Stale-while-revalidate: serve cached immediately and refresh in background
    refreshMacroData().catch(err => console.error('[macroData] Background refresh error:', err.message));
  }

  return cached;
}

export async function getMacroByIso3(iso3) {
  const data = await getMacroData();
  const code = String(iso3 || '').trim().toUpperCase();
  const record = data.countries?.[code] || null;
  return {
    fetchedAt: data.fetchedAt,
    currentYear: data.currentYear,
    country: record
  };
}
