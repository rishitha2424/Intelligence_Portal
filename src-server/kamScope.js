import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  KAM_MASTER,
  getKamDetails,
  resolveWebsiteCountryKey
} from '../src/data/kamData.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';
import { resolveLogicalCustomer, cleanString } from '../api/_lib/resolver.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

let _masterJsonCache = null;
let _customersCache = null;
let _mappingCache = null;
const _scopeCache = new Map();

function readJsonSafe(relPath, fallback) {
  try {
    const p = path.resolve(ROOT_DIR, relPath);
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function getMasterCountries() {
  if (!_masterJsonCache) {
    _masterJsonCache = readJsonSafe('src/data/master_telecom.json', { countries: {} });
  }
  return _masterJsonCache.countries || {};
}

function getCustomerDatasets() {
  if (!_customersCache) _customersCache = readJsonSafe('src/data/customers.json', []);
  if (!_mappingCache) _mappingCache = readJsonSafe('src/data/customer_mapping.json', []);
  return { customers: _customersCache, mapping: _mappingCache };
}

/**
 * Resolves the strict operator + country territory for a KAM user from kam_master.json.
 * Caches per kamName since kam_master.json is static for the server lifetime.
 */
export function getKamScope(kamName) {
  if (!kamName) {
    return {
      kamName: '',
      countries: [],
      websiteCountries: [],
      countrySetClean: new Set(),
      iso3Set: new Set(),
      operatorKeys: new Set(),
      operatorsByCountryClean: new Map(),
      accountNamesClean: new Set()
    };
  }
  if (_scopeCache.has(kamName)) return _scopeCache.get(kamName);

  const details = getKamDetails(kamName);
  const masterCountries = getMasterCountries();
  const { customers, mapping } = getCustomerDatasets();

  const countriesSet = new Set();
  const websiteCountriesSet = new Set();
  const countrySetClean = new Set();
  const iso3Set = new Set();
  const operatorKeys = new Set();
  const operatorsByCountryClean = new Map();
  const accountNamesClean = new Set();

  const registerCountry = (rawCountry) => {
    if (!rawCountry) return null;
    const resolved = resolveWebsiteCountryKey(rawCountry) || rawCountry;
    countriesSet.add(resolved);
    countrySetClean.add(cleanString(rawCountry));
    countrySetClean.add(cleanString(resolved));

    const mCountry = masterCountries[resolved] || Object.values(masterCountries).find(
      c => cleanString(c.country) === cleanString(resolved)
    );
    if (mCountry) {
      websiteCountriesSet.add(mCountry.country || resolved);
      if (mCountry.iso) iso3Set.add(String(mCountry.iso).toUpperCase());
      if (mCountry.country_id) countrySetClean.add(cleanString(mCountry.country_id));
    }
    return resolved;
  };

  const registerOperatorAndAliases = (countryName, opName) => {
    if (!countryName || !opName) return;
    const resolvedCountry = registerCountry(countryName) || countryName;

    operatorKeys.add(makeOperatorKey(countryName, opName));
    operatorKeys.add(makeOperatorKey(resolvedCountry, opName));

    const cKeyClean = cleanString(resolvedCountry);
    if (!operatorsByCountryClean.has(cKeyClean)) {
      operatorsByCountryClean.set(cKeyClean, new Set());
    }
    operatorsByCountryClean.get(cKeyClean).add(cleanString(opName));

    accountNamesClean.add(cleanString(opName));
    const logical = resolveLogicalCustomer(opName, resolvedCountry, customers, mapping);
    if (logical) {
      accountNamesClean.add(cleanString(logical));
      for (const m of mapping) {
        if (cleanString(m.logical_customer) === cleanString(logical) || cleanString(m.value) === cleanString(logical)) {
          if (m.value) accountNamesClean.add(cleanString(m.value));
          if (m.logical_customer) accountNamesClean.add(cleanString(m.logical_customer));
        }
      }
    }
    for (const m of mapping) {
      if (cleanString(m.value) === cleanString(opName) || cleanString(m.logical_customer) === cleanString(opName)) {
        if (m.value) accountNamesClean.add(cleanString(m.value));
        if (m.logical_customer) accountNamesClean.add(cleanString(m.logical_customer));
      }
    }
  };

  if (details) {
    for (const c of details.countries || []) registerCountry(c);
    for (const wc of details.website_countries || []) registerCountry(wc);
    for (const op of details.operators || []) {
      registerOperatorAndAliases(op.country, op.operator);
      for (const wm of op.website_matches || []) {
        registerOperatorAndAliases(wm.country, wm.operator);
      }
    }
  }

  for (const opInfo of Object.values(KAM_MASTER.website_operators || {})) {
    if (Array.isArray(opInfo.kams) && opInfo.kams.includes(kamName)) {
      registerOperatorAndAliases(opInfo.country, opInfo.operator);
    }
  }

  // Serialized maps for client UI consumption
  const operatorsByCountry = {};
  for (const cName of Array.from(countriesSet)) {
    const opsSet = operatorsByCountryClean.get(cleanString(cName));
    if (opsSet) {
      // Recover canonical website operator names from website_operators + details
      const canonicalOps = new Set();
      for (const opInfo of Object.values(KAM_MASTER.website_operators || {})) {
        if (cleanString(opInfo.country) === cleanString(cName) && opsSet.has(cleanString(opInfo.operator))) {
          canonicalOps.add(opInfo.operator);
        }
      }
      for (const opEntry of details?.operators || []) {
        if (cleanString(resolveWebsiteCountryKey(opEntry.country) || opEntry.country) === cleanString(cName)) {
          if (opEntry.website_matches?.length) {
            opEntry.website_matches.forEach(w => canonicalOps.add(w.operator));
          } else {
            canonicalOps.add(opEntry.operator);
          }
        }
      }
      operatorsByCountry[cName] = Array.from(canonicalOps).sort();
    }
  }

  const scope = {
    kamName,
    countries: Array.from(countriesSet).sort(),
    websiteCountries: Array.from(websiteCountriesSet).sort(),
    countrySetClean,
    iso3Set,
    operatorKeys,
    operatorsByCountryClean,
    accountNamesClean,
    operatorsByCountry,
    operatorKeyList: Array.from(operatorKeys).sort()
  };

  _scopeCache.set(kamName, scope);
  return scope;
}

export function isCountryInKamScope(user, countryName) {
  if (!user) return false;
  if (user.role !== 'kam') return true;
  if (!countryName) return false;
  const scope = getKamScope(user.kamName);
  const resolved = resolveWebsiteCountryKey(countryName) || countryName;
  return scope.countrySetClean.has(cleanString(countryName)) || scope.countrySetClean.has(cleanString(resolved));
}

export function isOperatorKeyInKamScope(user, operatorKey) {
  if (!user) return false;
  if (user.role !== 'kam') return true;
  if (!operatorKey) return false;
  const scope = getKamScope(user.kamName);
  return scope.operatorKeys.has(String(operatorKey).trim().toLowerCase());
}

export function isOperatorInKamScope(user, countryName, operatorName) {
  if (!user) return false;
  if (user.role !== 'kam') return true;
  if (!countryName || !operatorName) return false;

  const scope = getKamScope(user.kamName);
  if (scope.operatorKeys.has(makeOperatorKey(countryName, operatorName))) return true;

  const resolvedCountry = resolveWebsiteCountryKey(countryName) || countryName;
  if (scope.operatorKeys.has(makeOperatorKey(resolvedCountry, operatorName))) return true;

  const opsInCountry = scope.operatorsByCountryClean.get(cleanString(resolvedCountry));
  if (opsInCountry && opsInCountry.has(cleanString(operatorName))) return true;

  return false;
}

export function isAccountInKamScope(user, customerName, countryName = '') {
  if (!user) return false;
  if (user.role !== 'kam') return true;
  if (!customerName) return false;

  const scope = getKamScope(user.kamName);
  if (countryName && isOperatorInKamScope(user, countryName, customerName)) return true;

  const { customers, mapping } = getCustomerDatasets();
  const cClean = cleanString(customerName);
  if (scope.accountNamesClean.has(cClean)) {
    // Verify country matches if a country was explicitly specified
    if (!countryName || isCountryInKamScope(user, countryName)) {
      return true;
    }
  }

  const resolved = resolveLogicalCustomer(customerName, countryName, customers, mapping);
  if (resolved && scope.accountNamesClean.has(cleanString(resolved))) {
    if (!countryName || isCountryInKamScope(user, countryName)) {
      return true;
    }
  }
  return false;
}

export function serializeClientScope(user) {
  if (!user || user.role !== 'kam') return null;
  const s = getKamScope(user.kamName);
  return {
    kamName: s.kamName,
    countries: s.countries,
    websiteCountries: s.websiteCountries,
    operatorsByCountry: s.operatorsByCountry,
    operatorKeys: s.operatorKeyList
  };
}
