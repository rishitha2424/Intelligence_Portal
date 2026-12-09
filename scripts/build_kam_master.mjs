import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const EXCEL_PATH = path.join(ROOT_DIR, 'data-source', 'KAM_details_SkyGeni_format.xlsx');
const ALIASES_PATH = path.join(ROOT_DIR, 'src', 'data', 'kam_aliases_approved.json');
const REGION_OVERRIDES_PATH = path.join(ROOT_DIR, 'src', 'data', 'kam_region_overrides.json');
const MASTER_TELECOM_PATH = path.join(ROOT_DIR, 'src', 'data', 'master_telecom.json');
const OUTPUT_PATH = path.join(ROOT_DIR, 'src', 'data', 'kam_master.json');

export function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0\u200b]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function makeOpKey(country, operator) {
  return `${country}||${operator}`;
}

function stripRegionSuffix(rawCountry) {
  return String(rawCountry || '')
    .replace(/[\u00a0\u200b]/g, ' ')
    .replace(/\s*[-–—]\s*(AFRICA|APAC|EUROPE|LATAM|NAMR|NAMR GUAVUS|South America)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeGmStrings(existingGm, incomingGm) {
  const parts = [];
  const seen = new Set();
  for (const raw of [existingGm, incomingGm]) {
    if (!raw) continue;
    for (const part of String(raw).split(';')) {
      const cleaned = part.replace(/\s+/g, ' ').trim();
      if (cleaned && !seen.has(cleaned.toLowerCase())) {
        seen.add(cleaned.toLowerCase());
        parts.push(cleaned);
      }
    }
  }
  return parts.join('; ');
}

export function buildKamMaster() {
  if (!fs.existsSync(EXCEL_PATH)) {
    throw new Error(`Missing source Excel file: ${EXCEL_PATH}`);
  }

  const masterTelecom = JSON.parse(fs.readFileSync(MASTER_TELECOM_PATH, 'utf8'));
  const aliasesConfig = fs.existsSync(ALIASES_PATH)
    ? JSON.parse(fs.readFileSync(ALIASES_PATH, 'utf8'))
    : { non_country_operator_fixes: {}, non_website_country_regions: {}, country_aliases: {}, operator_aliases: [] };
  const regionOverridesConfig = fs.existsSync(REGION_OVERRIDES_PATH)
    ? JSON.parse(fs.readFileSync(REGION_OVERRIDES_PATH, 'utf8'))
    : { overrides: {} };

  const wb = XLSX.readFile(EXCEL_PATH);
  const sheet = wb.Sheets['Sheet1'] || wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  const headerRow = (rawRows[5] || []).map(h => String(h || '').trim());
  if (!headerRow.includes('Account_Name') || !headerRow.includes('Account Owner')) {
    throw new Error(`Unexpected header on row 6: ${JSON.stringify(headerRow)}`);
  }

  const colIdx = {
    num: headerRow.indexOf('#'),
    country: headerRow.indexOf('Country'),
    operator: headerRow.indexOf('Account_Name'),
    kam: headerRow.indexOf('Account Owner'),
    gm: headerRow.indexOf('General Manager')
  };

  // Website country lookup
  const websiteCountriesObj = masterTelecom.countries || {};
  const websiteCountryByClean = {};
  for (const cName of Object.keys(websiteCountriesObj)) {
    websiteCountryByClean[normalizeText(cName)] = cName;
  }

  const countryAliasesClean = {};
  for (const [k, v] of Object.entries(aliasesConfig.country_aliases || {})) {
    countryAliasesClean[normalizeText(k)] = v;
  }

  const nonCountryOpFixes = {};
  for (const [k, v] of Object.entries(aliasesConfig.non_country_operator_fixes || {})) {
    nonCountryOpFixes[normalizeText(k)] = v;
  }

  const nonWebsiteCountryRegions = aliasesConfig.non_website_country_regions || {};
  const regionOverridesByClean = {};
  for (const [k, v] of Object.entries(regionOverridesConfig.overrides || {})) {
    regionOverridesByClean[normalizeText(k)] = v;
  }

  function cleanAndResolveCountry(rawCountry, operator) {
    const fixKey = `${normalizeText(rawCountry)}||${normalizeText(operator)}`;
    const fixedFromCompany = nonCountryOpFixes[fixKey];
    const baseCountry = fixedFromCompany || stripRegionSuffix(rawCountry);
    const cClean = normalizeText(baseCountry);
    if (!cClean) return { country: '', onWebsiteList: false };

    if (websiteCountryByClean[cClean]) {
      const exactKey = websiteCountryByClean[cClean];
      return { country: exactKey, onWebsiteList: true };
    }
    const aliased = countryAliasesClean[cClean];
    if (aliased && websiteCountryByClean[normalizeText(aliased)]) {
      const exactKey = websiteCountryByClean[normalizeText(aliased)];
      return { country: exactKey, onWebsiteList: true };
    }
    // Check non-website territories (Aruba, Bahamas, Guam)
    const nonWebMatch = Object.keys(nonWebsiteCountryRegions).find(k => normalizeText(k) === cClean);
    return { country: nonWebMatch || baseCountry, onWebsiteList: false };
  }

  function resolveRegionForCountry(countryName) {
    const cClean = normalizeText(countryName);
    const ov = regionOverridesByClean[cClean];
    if (ov && ov.region) {
      const reg = String(ov.region).trim();
      const sub = String(ov.sub_region || '').trim();
      return {
        region: reg,
        sub_region: sub,
        region_display: sub ? `${reg} - ${sub}` : reg
      };
    }

    const webKey = websiteCountryByClean[cClean];
    if (webKey && websiteCountriesObj[webKey]) {
      const reg = String(websiteCountriesObj[webKey].region || '').trim();
      const sub = String(websiteCountriesObj[webKey].sub_region || '').trim();
      return {
        region: reg,
        sub_region: sub,
        region_display: sub ? `${reg} - ${sub}` : reg
      };
    }

    const nonWebKey = Object.keys(nonWebsiteCountryRegions).find(k => normalizeText(k) === cClean);
    if (nonWebKey) {
      const reg = String(nonWebsiteCountryRegions[nonWebKey].region || '').trim();
      const sub = String(nonWebsiteCountryRegions[nonWebKey].sub_region || '').trim();
      return {
        region: reg,
        sub_region: sub,
        region_display: sub ? `${reg} - ${sub}` : reg
      };
    }

    return { region: '', sub_region: '', region_display: '' };
  }

  // Parse all Excel data rows below row 6, clean country/region, and merge duplicates
  // sharing the same (cleaned Country, Operator, KAM)
  const mergedMap = new Map();
  let rawExcelRowCount = 0;
  let mergedDuplicateCount = 0;

  for (let i = 6; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row) continue;
    const rawNum = row[colIdx.num];
    const operator = String(row[colIdx.operator] || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();
    const kam = String(row[colIdx.kam] || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!operator && !kam) continue;

    rawExcelRowCount++;
    const rawCountry = String(row[colIdx.country] || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();
    const gm = String(row[colIdx.gm] || '').replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();

    const { country, onWebsiteList } = cleanAndResolveCountry(rawCountry, operator);
    const { region, sub_region, region_display } = resolveRegionForCountry(country);

    if (!country) {
      throw new Error(`Unresolved blank country at Excel row ${i + 1}: operator=${operator}`);
    }
    if (/airtel/i.test(country)) {
      throw new Error(`Country resolved to AIRTEL at Excel row ${i + 1}: rawCountry=${rawCountry}`);
    }

    const dedupKey = `${normalizeText(country)}||${normalizeText(operator)}||${normalizeText(kam)}`;
    if (mergedMap.has(dedupKey)) {
      mergedDuplicateCount++;
      const existing = mergedMap.get(dedupKey);
      existing.gm = mergeGmStrings(existing.gm, gm);
    } else {
      mergedMap.set(dedupKey, {
        row_num: typeof rawNum === 'number' ? rawNum : rawExcelRowCount,
        region,
        sub_region,
        region_display,
        country,
        on_website_country_list: onWebsiteList,
        operator,
        kam,
        gm
      });
    }
  }

  const records = Array.from(mergedMap.values());
  const blankGmRows = records.filter(r => !r.gm).length;

  // Build explicit approved alias lookup: clean(cleanedCountry)||clean(kamOperator) -> [...]
  const approvedPairMap = new Map();
  for (const rule of (aliasesConfig.operator_aliases || [])) {
    const wCountry = websiteCountryByClean[normalizeText(rule.websiteCountry)] || rule.websiteCountry;
    const kCountry = websiteCountryByClean[normalizeText(rule.kamCountry)] || rule.kamCountry;
    const key = `${normalizeText(kCountry)}||${normalizeText(rule.kamOperator)}`;
    if (!approvedPairMap.has(key)) approvedPairMap.set(key, []);
    approvedPairMap.get(key).push({
      websiteCountry: wCountry,
      websiteOperator: rule.websiteOperator,
      source: rule.source || 'approved_alias',
      needs_confirmation: Boolean(rule.needs_confirmation),
      confirm_note: rule.confirm_note || ''
    });
  }

  // Index website operators
  const websiteOpLookup = new Map();
  let totalWebsiteOperators = 0;
  for (const [cName, cObj] of Object.entries(websiteCountriesObj)) {
    for (const opObj of (cObj.operators || [])) {
      totalWebsiteOperators++;
      websiteOpLookup.set(`${cName}||${normalizeText(opObj.operator)}`, opObj.operator);
    }
  }

  // Match KAM records against website operators
  const matchedByWebOpKey = new Map();
  const webMatchesByRecordIdx = records.map(() => []);

  records.forEach((rec, idx) => {
    const hits = [];

    if (rec.on_website_country_list) {
      const exactOp = websiteOpLookup.get(`${rec.country}||${normalizeText(rec.operator)}`);
      if (exactOp) {
        hits.push({
          websiteCountry: rec.country,
          websiteOperator: exactOp,
          match_type: 'exact',
          needs_confirmation: false,
          confirm_note: ''
        });
      }
    }

    const ruleKey = `${normalizeText(rec.country)}||${normalizeText(rec.operator)}`;
    if (approvedPairMap.has(ruleKey)) {
      for (const rule of approvedPairMap.get(ruleKey)) {
        const verifiedOp = websiteOpLookup.get(`${rule.websiteCountry}||${normalizeText(rule.websiteOperator)}`);
        if (verifiedOp) {
          const already = hits.some(h => h.websiteCountry === rule.websiteCountry && h.websiteOperator === verifiedOp);
          if (!already) {
            hits.push({
              websiteCountry: rule.websiteCountry,
              websiteOperator: verifiedOp,
              match_type: rule.source,
              needs_confirmation: rule.needs_confirmation,
              confirm_note: rule.confirm_note
            });
          }
        }
      }
    }

    webMatchesByRecordIdx[idx] = hits;
    for (const h of hits) {
      const wKey = makeOpKey(h.websiteCountry, h.websiteOperator);
      if (!matchedByWebOpKey.has(wKey)) matchedByWebOpKey.set(wKey, []);
      matchedByWebOpKey.get(wKey).push({
        region: rec.region,
        sub_region: rec.sub_region,
        region_display: rec.region_display,
        country: rec.country,
        operator: rec.operator,
        kam: rec.kam,
        gm: rec.gm,
        match_type: h.match_type,
        needs_confirmation: h.needs_confirmation,
        confirm_note: h.confirm_note
      });
    }
  });

  // Collect Bhavia-only (unmatched) operators grouped by (country, operator)
  const kamOnlyMap = new Map();
  const kamOnlyByCountry = new Map();

  records.forEach((rec, idx) => {
    if (webMatchesByRecordIdx[idx].length > 0) return;
    const kKey = makeOpKey(rec.country, rec.operator);
    if (!kamOnlyMap.has(kKey)) {
      kamOnlyMap.set(kKey, {
        country: rec.country,
        operator: rec.operator,
        on_website_country_list: rec.on_website_country_list,
        region: rec.region,
        sub_region: rec.sub_region,
        region_display: rec.region_display,
        confirmed: true,
        is_kam_only: true,
        kams: new Set(),
        gms: new Set(),
        kam_matches: []
      });
    }
    const entry = kamOnlyMap.get(kKey);
    if (rec.kam) entry.kams.add(rec.kam);
    if (rec.gm) {
      rec.gm.split(';').map(s => s.trim()).filter(Boolean).forEach(g => entry.gms.add(g));
    }
    entry.kam_matches.push({
      region: rec.region,
      sub_region: rec.sub_region,
      region_display: rec.region_display,
      country: rec.country,
      operator: rec.operator,
      kam: rec.kam,
      gm: rec.gm,
      match_type: 'kam_only',
      needs_confirmation: false,
      confirm_note: ''
    });
  });

  const kam_only_operators = {};
  for (const [kKey, raw] of kamOnlyMap.entries()) {
    const kams = Array.from(raw.kams).sort();
    const gms = Array.from(raw.gms).sort();
    const formatted = {
      country: raw.country,
      operator: raw.operator,
      on_website_country_list: raw.on_website_country_list,
      region: raw.region,
      sub_region: raw.sub_region,
      region_display: raw.region_display,
      confirmed: true,
      is_kam_only: true,
      kams,
      gms,
      kam_text: kams.join(', '),
      gm_text: gms.join('; '),
      needs_confirmation: false,
      confirm_note: '',
      kam_matches: raw.kam_matches
    };
    kam_only_operators[kKey] = formatted;
    if (!kamOnlyByCountry.has(raw.country)) kamOnlyByCountry.set(raw.country, []);
    kamOnlyByCountry.get(raw.country).push(formatted);
  }

  // Build website_operators and website_countries
  const website_operators = {};
  const website_countries = {};
  let matchedWebsiteOperators = 0;
  let unmatchedWebsiteOperators = 0;
  let totalBhaviaOnlyInWebsiteCountries = 0;
  let mappedCountriesFull = 0;
  let mappedCountriesPartial = 0;
  let mappedCountriesNone = 0;

  for (const [cName, cObj] of Object.entries(websiteCountriesObj)) {
    const ops = (cObj.operators || []).map(o => o.operator);
    let mappedWebsiteCount = 0;
    const countryKams = new Set();
    const countryGms = new Set();
    const regInfo = resolveRegionForCountry(cName);

    for (const opName of ops) {
      const wKey = makeOpKey(cName, opName);
      const matches = matchedByWebOpKey.get(wKey) || [];
      const confirmed = matches.length > 0;
      const kams = Array.from(new Set(matches.map(m => m.kam).filter(Boolean))).sort();
      const gms = Array.from(new Set(
        matches.flatMap(m => String(m.gm || '').split(';').map(s => s.trim()).filter(Boolean))
      )).sort();
      const needsConf = matches.some(m => m.needs_confirmation);
      const confNote = matches.map(m => m.confirm_note).filter(Boolean).join(' ');

      if (confirmed) {
        mappedWebsiteCount++;
        matchedWebsiteOperators++;
        kams.forEach(k => countryKams.add(k));
        gms.forEach(g => countryGms.add(g));
      } else {
        unmatchedWebsiteOperators++;
      }

      website_operators[wKey] = {
        country: cName,
        operator: opName,
        region: regInfo.region,
        sub_region: regInfo.sub_region,
        region_display: regInfo.region_display,
        confirmed,
        kams,
        gms,
        kam_text: confirmed ? kams.join(', ') : 'Not verified',
        gm_text: gms.join('; '),
        needs_confirmation: needsConf,
        confirm_note: confNote,
        kam_matches: matches
      };
    }

    const kamOnlyInCountry = kamOnlyByCountry.get(cName) || [];
    totalBhaviaOnlyInWebsiteCountries += kamOnlyInCountry.length;
    for (const ko of kamOnlyInCountry) {
      ko.kams.forEach(k => countryKams.add(k));
      ko.gms.forEach(g => countryGms.add(g));
    }

    const totalWebsiteOps = ops.length;
    const totalPortalOps = totalWebsiteOps + kamOnlyInCountry.length;
    const totalMappedOps = mappedWebsiteCount + kamOnlyInCountry.length;
    const totalUnmappedOps = totalWebsiteOps - mappedWebsiteCount;

    if (totalPortalOps > 0 && totalMappedOps === totalPortalOps) mappedCountriesFull++;
    else if (totalMappedOps > 0) mappedCountriesPartial++;
    else mappedCountriesNone++;

    const kamList = Array.from(countryKams).sort();
    const gmList = Array.from(countryGms).sort();
    website_countries[cName] = {
      country: cName,
      region: regInfo.region,
      sub_region: regInfo.sub_region,
      region_display: regInfo.region_display,
      total_website_operators: totalWebsiteOps,
      matched_website_operators: mappedWebsiteCount,
      unmatched_website_operators: totalUnmappedOps,
      kam_only_operators: kamOnlyInCountry.length,
      total_operators: totalPortalOps,
      mapped_operators: totalMappedOps,
      unmapped_operators: totalUnmappedOps,
      mapping_label: `${totalMappedOps} of ${totalPortalOps} operators mapped`,
      kams: kamList,
      gms: gmList,
      kam_text: kamList.length > 0 ? kamList.join(', ') : 'Not verified',
      gm_text: gmList.join('; ')
    };
  }

  // Non-website territories (e.g. Aruba, Bahamas, Guam)
  const non_website_territories = {};
  for (const [cName, list] of kamOnlyByCountry.entries()) {
    if (website_countries[cName]) continue;
    const regInfo = resolveRegionForCountry(cName);
    const tKams = Array.from(new Set(list.flatMap(x => x.kams))).sort();
    const tGms = Array.from(new Set(list.flatMap(x => x.gms))).sort();
    non_website_territories[cName] = {
      country: cName,
      region: regInfo.region,
      sub_region: regInfo.sub_region,
      region_display: regInfo.region_display,
      total_website_operators: 0,
      matched_website_operators: 0,
      unmatched_website_operators: 0,
      kam_only_operators: list.length,
      total_operators: list.length,
      mapped_operators: list.length,
      unmapped_operators: 0,
      mapping_label: `${list.length} of ${list.length} operators mapped`,
      kams: tKams,
      gms: tGms,
      kam_text: tKams.join(', '),
      gm_text: tGms.join('; ')
    };
  }

  // Build KAM-centric lookup (from cleaned KAM records)
  const kamGroups = new Map();
  records.forEach((rec, idx) => {
    if (!kamGroups.has(rec.kam)) kamGroups.set(rec.kam, []);
    kamGroups.get(rec.kam).push({ rec, webMatches: webMatchesByRecordIdx[idx] });
  });

  const all_kams = Array.from(kamGroups.keys()).sort();
  const kams = {};

  for (const kamName of all_kams) {
    const items = kamGroups.get(kamName);
    const regionsSet = new Set();
    const regionDisplaySet = new Set();
    const countriesSet = new Set();
    const websiteCountriesSet = new Set();
    const gmsSet = new Set();
    const uniqueOpsSet = new Set();
    const operatorsList = [];

    for (const { rec, webMatches } of items) {
      if (rec.region) regionsSet.add(rec.region);
      if (rec.region_display) regionDisplaySet.add(rec.region_display);
      if (rec.country) countriesSet.add(rec.country);
      if (rec.on_website_country_list) websiteCountriesSet.add(rec.country);
      for (const wm of webMatches) {
        if (wm.websiteCountry) websiteCountriesSet.add(wm.websiteCountry);
      }
      if (rec.gm) {
        rec.gm.split(';').map(g => g.trim()).filter(Boolean).forEach(g => gmsSet.add(g));
      }
      uniqueOpsSet.add(rec.operator);
      operatorsList.push({
        row_num: rec.row_num,
        operator: rec.operator,
        country: rec.country,
        on_website_country_list: rec.on_website_country_list,
        region: rec.region,
        sub_region: rec.sub_region,
        region_display: rec.region_display,
        gm: rec.gm,
        website_matches: webMatches.map(w => ({ country: w.websiteCountry, operator: w.websiteOperator }))
      });
    }

    operatorsList.sort((a, b) => a.country.localeCompare(b.country) || a.operator.localeCompare(b.operator));

    kams[kamName] = {
      name: kamName,
      row_count: items.length,
      operator_count: uniqueOpsSet.size,
      country_count: countriesSet.size,
      regions: Array.from(regionsSet).sort(),
      region_displays: Array.from(regionDisplaySet).sort(),
      gms: Array.from(gmsSet).sort(),
      countries: Array.from(countriesSet).sort(),
      website_countries: Array.from(websiteCountriesSet).sort(),
      operators: operatorsList
    };
  }

  const allKamOpsCount = new Set(records.map(r => r.operator)).size;

  const output = {
    metadata: {
      source_file: 'data-source/KAM_details_SkyGeni_format.xlsx',
      source_sheet: 'Sheet1',
      source_header_row: 6,
      generated_at: new Date().toISOString(),
      raw_excel_rows: rawExcelRowCount,
      merged_duplicate_rows: mergedDuplicateCount,
      total_rows: records.length,
      total_kams: all_kams.length,
      total_kam_operators: allKamOpsCount,
      blank_gm_rows: blankGmRows,
      total_website_countries: Object.keys(website_countries).length,
      total_website_operators: totalWebsiteOperators,
      matched_website_operators: matchedWebsiteOperators,
      unmatched_website_operators: unmatchedWebsiteOperators,
      kam_only_operators: Object.keys(kam_only_operators).length,
      kam_only_in_website_countries: totalBhaviaOnlyInWebsiteCountries,
      total_portal_operators: totalWebsiteOperators + totalBhaviaOnlyInWebsiteCountries,
      total_portal_operators_with_territories: totalWebsiteOperators + Object.keys(kam_only_operators).length,
      mapped_countries_full: mappedCountriesFull,
      mapped_countries_partial: mappedCountriesPartial,
      mapped_countries_none: mappedCountriesNone
    },
    all_kams,
    kams,
    website_countries,
    non_website_territories,
    website_operators,
    kam_only_operators,
    records
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf8');
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const res = buildKamMaster();
  console.log('Generated src/data/kam_master.json:');
  console.log(JSON.stringify(res.metadata, null, 2));
}
