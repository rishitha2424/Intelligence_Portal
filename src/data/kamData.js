import kamMaster from './kam_master.json' with { type: 'json' };
import approvedAliases from './kam_aliases_approved.json' with { type: 'json' };

export const KAM_MASTER = kamMaster;
export const KAM_DATA = kamMaster;

export const UNMAPPED_STATUS_TEXT = 'Not verified';
export const UNMAPPED_TOOLTIP_TEXT = 'Not verified';

function cleanText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0\u200b]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const WEBSITE_COUNTRY_BY_CLEAN = {};
Object.keys(kamMaster.website_countries || {}).forEach(c => {
  WEBSITE_COUNTRY_BY_CLEAN[cleanText(c)] = c;
});

const COUNTRY_ALIASES = {};
Object.entries(approvedAliases.country_aliases || {}).forEach(([k, v]) => {
  COUNTRY_ALIASES[cleanText(k)] = v;
});

const WEBSITE_OP_BY_CLEAN = {};
Object.keys(kamMaster.website_operators || {}).forEach(fullKey => {
  const idx = fullKey.indexOf('||');
  if (idx !== -1) {
    const c = fullKey.slice(0, idx);
    const op = fullKey.slice(idx + 2);
    WEBSITE_OP_BY_CLEAN[`${cleanText(c)}||${cleanText(op)}`] = fullKey;
  }
});

const KAM_ONLY_OP_BY_CLEAN = {};
Object.keys(kamMaster.kam_only_operators || {}).forEach(fullKey => {
  const idx = fullKey.indexOf('||');
  if (idx !== -1) {
    const c = fullKey.slice(0, idx);
    const op = fullKey.slice(idx + 2);
    KAM_ONLY_OP_BY_CLEAN[`${cleanText(c)}||${cleanText(op)}`] = fullKey;
  }
});

/**
 * Resolve any country string to its canonical website country key.
 */
export function resolveWebsiteCountryKey(countryName) {
  if (!countryName) return null;
  const cClean = cleanText(countryName);
  if (WEBSITE_COUNTRY_BY_CLEAN[cClean]) {
    return WEBSITE_COUNTRY_BY_CLEAN[cClean];
  }
  const aliased = COUNTRY_ALIASES[cClean];
  if (aliased && WEBSITE_COUNTRY_BY_CLEAN[cleanText(aliased)]) {
    return WEBSITE_COUNTRY_BY_CLEAN[cleanText(aliased)];
  }
  return null;
}

/**
 * Summary counts from the KAM master dataset and website matching.
 */
export function getKamMetadata() {
  return kamMaster.metadata || {};
}

/**
 * All 42 KAM names from KAM master data (sorted).
 */
export function getAllKams() {
  return kamMaster.all_kams || [];
}

/**
 * Full KAM entry from KAM master data.
 */
export function getKamDetails(kamName) {
  if (!kamName) return null;
  return (kamMaster.kams || {})[kamName] || null;
}

/**
 * Countries managed by a KAM (normalized website country spelling).
 */
export function getCountriesByKam(kamName) {
  const d = getKamDetails(kamName);
  return d ? d.countries || [] : [];
}

/**
 * Website-listed country keys for a KAM (used for map highlighting).
 * Excludes non-website territories like Aruba, Bahamas, Guam.
 */
export function getWebsiteCountriesByKam(kamName) {
  const d = getKamDetails(kamName);
  return d ? d.website_countries || [] : [];
}

/**
 * Operators managed by a KAM directly from KAM master data.
 */
export function getOperatorsByKam(kamName) {
  const d = getKamDetails(kamName);
  return d ? d.operators || [] : [];
}

/**
 * Regions handled by a KAM based on country-to-region rules (master_telecom.json).
 */
export function getRegionsByKam(kamName) {
  const d = getKamDetails(kamName);
  if (!d) return [];
  return (d.regions || []).slice().sort();
}

/**
 * Region + sub-region labels for a KAM (e.g. "MENA - South Asia", "LATAM - North America").
 */
export function getRegionDisplaysByKam(kamName) {
  const d = getKamDetails(kamName);
  if (!d) return [];
  return (d.region_displays || []).slice().sort();
}

/**
 * Filter KAMs operating in a given website region (Africa, APAC, Europe, LATAM, MENA, all).
 */
export function getKamsByRegion(region) {
  if (!region || region === 'all') {
    return getAllKams();
  }
  const norm = cleanText(region);
  return getAllKams().filter(kam => {
    const d = getKamDetails(kam);
    const regs = d?.regions || [];
    return regs.some(r => cleanText(r) === norm);
  }).sort();
}

/**
 * Country-level KAM coverage summary.
 */
export function getCountryKamInfo(countryName) {
  const cKey = resolveWebsiteCountryKey(countryName) || countryName;
  const entry = (kamMaster.website_countries || {})[cKey] || (kamMaster.non_website_territories || {})[cKey] || (kamMaster.non_website_territories || {})[countryName];
  if (entry) return entry;
  return {
    country: cKey || countryName || '',
    region: '',
    sub_region: '',
    region_display: '',
    total_operators: 0,
    mapped_operators: 0,
    unmapped_operators: 0,
    mapping_label: '0 of 0 operators mapped',
    kams: [],
    gms: [],
    kam_text: UNMAPPED_STATUS_TEXT,
    gm_text: ''
  };
}

/**
 * Comma-separated KAM name(s) for a country, or "Not verified".
 */
export function getKamByCountry(countryName) {
  if (!countryName) return UNMAPPED_STATUS_TEXT;
  const info = getCountryKamInfo(countryName);
  return info.kams && info.kams.length > 0 ? info.kams.join(', ') : UNMAPPED_STATUS_TEXT;
}

/**
 * Country's authoritative website region (e.g. "MENA", "Africa", "LATAM", "Europe", "APAC").
 */
export function getCountryRegionInKam(countryName) {
  if (!countryName) return null;
  const info = getCountryKamInfo(countryName);
  return info.region || null;
}

/**
 * Country's region + sub-region label (e.g. "MENA - South Asia").
 */
export function getCountryRegionDisplay(countryName) {
  if (!countryName) return null;
  const info = getCountryKamInfo(countryName);
  return info.region_display || info.region || null;
}

/**
 * Operator-level KAM & GM confirmation status for any website (country, operator).
 */
export function getOperatorKamInfo(countryName, operatorName) {
  if (!countryName || !operatorName) {
    return {
      country: countryName || '',
      operator: operatorName || '',
      region: '',
      sub_region: '',
      region_display: '',
      confirmed: false,
      kams: [],
      gms: [],
      kam_text: UNMAPPED_STATUS_TEXT,
      gm_text: '',
      needs_confirmation: false,
      confirm_note: '',
      kam_matches: []
    };
  }
  const cKey = resolveWebsiteCountryKey(countryName) || countryName;
  const exactKey = `${cKey}||${operatorName}`;
  const opsMap = kamMaster.website_operators || {};
  if (opsMap[exactKey]) return opsMap[exactKey];

  const resolvedKey = WEBSITE_OP_BY_CLEAN[`${cleanText(cKey)}||${cleanText(operatorName)}`];
  if (resolvedKey && opsMap[resolvedKey]) return opsMap[resolvedKey];

  // Check KAM-only operators (e.g. TATA Communications (Canada) Ltd., InterAsia Taiwan)
  const kamOnlyMap = kamMaster.kam_only_operators || {};
  if (kamOnlyMap[exactKey]) return kamOnlyMap[exactKey];
  const rawKey = `${countryName}||${operatorName}`;
  if (kamOnlyMap[rawKey]) return kamOnlyMap[rawKey];
  const kamOnlyCleanKey =
    KAM_ONLY_OP_BY_CLEAN[`${cleanText(cKey)}||${cleanText(operatorName)}`] ||
    KAM_ONLY_OP_BY_CLEAN[`${cleanText(countryName)}||${cleanText(operatorName)}`];
  if (kamOnlyCleanKey && kamOnlyMap[kamOnlyCleanKey]) return kamOnlyMap[kamOnlyCleanKey];

  return {
    country: cKey,
    operator: operatorName,
    region: '',
    sub_region: '',
    region_display: '',
    confirmed: false,
    kams: [],
    gms: [],
    kam_text: UNMAPPED_STATUS_TEXT,
    gm_text: '',
    needs_confirmation: false,
    confirm_note: '',
    kam_matches: []
  };
}

/**
 * Match by operator name + optional country across KAM master records.
 */
export function findKamMatchesForAccount(accountName, countryName = '') {
  const cClean = cleanText(countryName);
  const resolvedCountry = resolveWebsiteCountryKey(countryName) || countryName;
  const rClean = cleanText(resolvedCountry);
  const aClean = cleanText(accountName);
  if (!aClean) return [];

  if (countryName) {
    const info = getOperatorKamInfo(countryName, accountName);
    if (info.confirmed) return info.kam_matches || [];
  }

  return (kamMaster.records || []).filter(r => {
    const opMatch = cleanText(r.operator) === aClean;
    if (!opMatch) return false;
    if (!cClean) return true;
    const recC = cleanText(r.country);
    return recC === cClean || recC === rClean;
  });
}

function escapeCsvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Build CSV content for KAM master data or a single KAM / Country filter.
 * Columns: Region, Country, Operator, Account Owner (KAM), General Manager, Status
 */
export function buildKamCsvString({ kamName = null, countryName = null, includeUnmapped = true } = {}) {
  const header = ['Region', 'Country', 'Operator', 'Account Owner (KAM)', 'General Manager', 'Status'];
  const rows = [header];

  if (kamName) {
    const kamOps = getOperatorsByKam(kamName);
    for (const item of kamOps) {
      rows.push([
        item.region_display || item.region || '',
        item.country || '',
        item.operator || '',
        kamName,
        item.gm || '',
        'Confirmed'
      ]);
    }
  } else if (countryName) {
    const cKey = resolveWebsiteCountryKey(countryName) || countryName;
    const cInfo = getCountryKamInfo(cKey);
    const opsMap = kamMaster.website_operators || {};
    const prefix = `${cKey}||`;
    const countryOps = Object.entries(opsMap)
      .filter(([k]) => k.startsWith(prefix))
      .map(([, v]) => v)
      .sort((a, b) => a.operator.localeCompare(b.operator));

    for (const op of countryOps) {
      if (op.confirmed) {
        for (const m of (op.kam_matches || [])) {
          rows.push([
            m.region_display || m.region || cInfo.region_display || cInfo.region || '',
            op.country,
            op.operator,
            m.kam || '',
            m.gm || '',
            'Confirmed'
          ]);
        }
      } else if (includeUnmapped) {
        rows.push([
          op.region_display || op.region || cInfo.region_display || cInfo.region || '',
          op.country,
          op.operator,
          UNMAPPED_STATUS_TEXT,
          '',
          UNMAPPED_STATUS_TEXT
        ]);
      }
    }
  } else {
    // Full export: all confirmed KAM rows, then all unmapped website operators
    for (const r of (kamMaster.records || [])) {
      rows.push([
        r.region_display || r.region || '',
        r.country || '',
        r.operator || '',
        r.kam || '',
        r.gm || '',
        'Confirmed'
      ]);
    }
    if (includeUnmapped) {
      const unmapped = Object.values(kamMaster.website_operators || {})
        .filter(op => !op.confirmed)
        .sort((a, b) => a.country.localeCompare(b.country) || a.operator.localeCompare(b.operator));
      for (const op of unmapped) {
        rows.push([
          op.region_display || op.region || '',
          op.country,
          op.operator,
          UNMAPPED_STATUS_TEXT,
          '',
          UNMAPPED_STATUS_TEXT
        ]);
      }
    }
  }

  return '\uFEFF' + rows.map(r => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export function triggerKamCsvDownload(options = {}) {
  const csv = buildKamCsvString(options);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const slug = options.kamName
    ? options.kamName.replace(/[^a-zA-Z0-9]+/g, '_')
    : (options.countryName ? options.countryName.replace(/[^a-zA-Z0-9]+/g, '_') : 'All_Operators');
  const dateStr = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `KAM_Master_${slug}_${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
