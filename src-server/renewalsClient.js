import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CONTACT_TEAMS, RENEWALS_OTHER_TEAM } from '../shared/contactsConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_ACCOUNT_MAP_PATH = path.join(ROOT_DIR, 'data-source', 'renewals_account_map.json');
const DEFAULT_TEAM_MAP_PATH = path.join(ROOT_DIR, 'data-source', 'renewals_team_map.json');
const DEFAULT_TIMEOUT_MS = 3000;

const ALLOWED_TARGET_TEAMS = new Set([...CONTACT_TEAMS, RENEWALS_OTHER_TEAM]);

export function normalizeMatchName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function getRenewalsConfig(options = {}) {
  const url = String(options.url ?? process.env.RENEWALS_INTERNAL_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const token = String(options.token ?? process.env.RENEWALS_SERVICE_TOKEN ?? '').trim();
  const parsedTimeout = parseInt(options.timeoutMs ?? process.env.RENEWALS_TIMEOUT_MS ?? '', 10);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? parsedTimeout
    : DEFAULT_TIMEOUT_MS;

  return {
    enabled: Boolean(url && token),
    url,
    token,
    timeoutMs
  };
}

function readJsonObjectSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function loadRenewalsAccountMap(options = {}) {
  const filePath = options.accountMapPath
    || process.env.RENEWALS_ACCOUNT_MAP_PATH
    || DEFAULT_ACCOUNT_MAP_PATH;
  const raw = readJsonObjectSafe(filePath);
  const normalizedMap = new Map();

  for (const [opName, accountList] of Object.entries(raw)) {
    if (opName.startsWith('_')) continue;
    const normOp = normalizeMatchName(opName);
    if (!normOp) continue;
    const values = Array.isArray(accountList)
      ? accountList
      : (typeof accountList === 'string' ? [accountList] : []);
    const cleaned = [];
    const seen = new Set();
    for (const v of values) {
      const trimmed = String(v || '').trim();
      const normV = normalizeMatchName(trimmed);
      if (trimmed && !seen.has(normV)) {
        seen.add(normV);
        cleaned.push(trimmed);
      }
    }
    normalizedMap.set(normOp, cleaned);
  }
  return normalizedMap;
}

export function loadRenewalsTeamMap(options = {}) {
  const filePath = options.teamMapPath
    || process.env.RENEWALS_TEAM_MAP_PATH
    || DEFAULT_TEAM_MAP_PATH;
  const raw = readJsonObjectSafe(filePath);
  const normalizedMap = new Map();

  for (const [buName, targetTeam] of Object.entries(raw)) {
    if (buName.startsWith('_')) continue;
    const normBu = normalizeMatchName(buName);
    const trimmedTarget = String(targetTeam || '').trim();
    if (normBu && trimmedTarget && ALLOWED_TARGET_TEAMS.has(trimmedTarget)) {
      normalizedMap.set(normBu, trimmedTarget);
    }
  }
  return normalizedMap;
}

export function resolveOperatorAccountNames(operatorName, accountMap) {
  const trimmedOp = String(operatorName || '').trim();
  const normOp = normalizeMatchName(trimmedOp);
  if (!normOp) return [];

  if (accountMap && accountMap.has(normOp)) {
    return accountMap.get(normOp) || [];
  }
  return [trimmedOp];
}

export function mapRenewalsContactToTeams(rawContact, teamMap) {
  const scope = String(rawContact?.scope || 'account').trim().toLowerCase();
  const rawBu = rawContact?.business_unit;

  if (scope === 'account' || !rawBu || !String(rawBu).trim()) {
    return [RENEWALS_OTHER_TEAM];
  }

  const tokens = String(rawBu)
    .split(';')
    .map(part => part.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return [RENEWALS_OTHER_TEAM];
  }

  const targetTeams = [];
  const seenTeams = new Set();
  for (const token of tokens) {
    const mapped = teamMap?.get(normalizeMatchName(token));
    const target = mapped && ALLOWED_TARGET_TEAMS.has(mapped) ? mapped : RENEWALS_OTHER_TEAM;
    if (!seenTeams.has(target)) {
      seenTeams.add(target);
      targetTeams.push(target);
    }
  }
  return targetTeams;
}

export function createEmptyRenewalsByTeam() {
  const grouped = {};
  for (const t of CONTACT_TEAMS) {
    grouped[t] = [];
  }
  grouped[RENEWALS_OTHER_TEAM] = [];
  return grouped;
}

function makeUpstreamError(status, upstreamStatus = null) {
  const err = new Error('Renewals contacts unavailable');
  err.status = status;
  err.code = 'renewals_unavailable';
  err.upstreamStatus = upstreamStatus;
  return err;
}

async function fetchRenewalsJson(url, token, timeoutMs) {
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        'X-Service-Token': token,
        'Accept': 'application/json'
      },
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw makeUpstreamError(isTimeout ? 504 : 502, null);
  }

  if (!res.ok) {
    throw makeUpstreamError(502, res.status);
  }

  try {
    return await res.json();
  } catch {
    throw makeUpstreamError(502, res.status);
  }
}

function mergeNormalizedContact(existing, incoming) {
  const existingTime = existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
  const incomingTime = incoming.updatedAt ? Date.parse(incoming.updatedAt) : 0;
  const preferIncoming = Number.isFinite(incomingTime) && (!Number.isFinite(existingTime) || incomingTime > existingTime);
  const primary = preferIncoming ? incoming : existing;
  const secondary = preferIncoming ? existing : incoming;

  return {
    ...primary,
    name: primary.name || secondary.name,
    position: primary.position || secondary.position || '',
    email: primary.email || secondary.email || '',
    mobile: primary.mobile || secondary.mobile || '',
    decisionAuthority: primary.decisionAuthority ?? secondary.decisionAuthority ?? null,
    scope: primary.scope || secondary.scope || 'account',
    businessUnit: primary.businessUnit || secondary.businessUnit || null,
    updatedAt: primary.updatedAt || secondary.updatedAt || null
  };
}

export async function fetchMergedRenewalsContactsForOperator(operatorName, options = {}) {
  const config = getRenewalsConfig(options);
  if (!config.enabled) {
    return {
      enabled: false,
      unavailable: false,
      accountNames: [],
      contacts: [],
      byTeam: createEmptyRenewalsByTeam()
    };
  }

  const accountMap = loadRenewalsAccountMap(options);
  const teamMap = loadRenewalsTeamMap(options);
  const accountNames = resolveOperatorAccountNames(operatorName, accountMap);

  if (accountNames.length === 0) {
    return {
      enabled: true,
      unavailable: false,
      accountNames: [],
      contacts: [],
      byTeam: createEmptyRenewalsByTeam()
    };
  }

  let payloads;
  try {
    payloads = await Promise.all(
      accountNames.map(accountName => {
        const endpoint = `${config.url}/internal/contacts?account_name=${encodeURIComponent(accountName)}`;
        return fetchRenewalsJson(endpoint, config.token, config.timeoutMs);
      })
    );
  } catch (err) {
    // Log only non-PII diagnostic codes (never token, email, or phone/mobile)
    console.warn('[renewalsClient] Failed to fetch Renewals contacts:', err?.status || 502, err?.upstreamStatus || 'network');
    return {
      enabled: true,
      unavailable: true,
      status: err?.status || 502,
      error: 'Renewals contacts unavailable',
      accountNames,
      contacts: [],
      byTeam: createEmptyRenewalsByTeam()
    };
  }

  const byTeam = createEmptyRenewalsByTeam();
  const dedupeIndexByTeam = new Map();

  for (let i = 0; i < payloads.length; i += 1) {
    const payload = payloads[i] || {};
    const rawContacts = Array.isArray(payload.contacts) ? payload.contacts : [];
    const sourceAccount = String(payload.account_name || accountNames[i] || '').trim();

    for (const raw of rawContacts) {
      if (!raw || typeof raw !== 'object') continue;
      const name = String(raw.contact_name || '').trim();
      const email = String(raw.email || '').trim();
      const mobile = raw.phone !== null && raw.phone !== undefined ? String(raw.phone).trim() : '';
      const position = raw.position !== null && raw.position !== undefined ? String(raw.position).trim() : '';
      const rawAuth = raw.decision_authority;
      const decisionAuthority = rawAuth === 'Yes' || rawAuth === 'No' ? rawAuth : null;
      const scope = String(raw.scope || 'account').trim().toLowerCase() === 'opportunity' ? 'opportunity' : 'account';
      const businessUnit = raw.business_unit !== null && raw.business_unit !== undefined
        ? String(raw.business_unit).trim() || null
        : null;
      const updatedAt = raw.updated_at ? String(raw.updated_at).trim() : null;

      if (!name && !email) continue;

      const targetTeams = mapRenewalsContactToTeams(raw, teamMap);
      for (const team of targetTeams) {
        const emailLower = email.toLowerCase();
        const dedupeKey = emailLower
          ? `${team}::email::${emailLower}`
          : `${team}::name::${name.toLowerCase()}::mobile::${mobile}`;

        const candidate = {
          id: `renewals::${team}::${emailLower || `${name.toLowerCase()}_${mobile}`}`,
          team,
          name,
          position,
          email,
          mobile,
          decisionAuthority,
          scope,
          businessUnit,
          source: 'renewals',
          sourceAccount,
          updatedAt
        };

        if (dedupeIndexByTeam.has(dedupeKey)) {
          const existingRef = dedupeIndexByTeam.get(dedupeKey);
          const merged = mergeNormalizedContact(existingRef.list[existingRef.index], candidate);
          existingRef.list[existingRef.index] = merged;
        } else {
          const list = byTeam[team] || (byTeam[team] = []);
          list.push(candidate);
          dedupeIndexByTeam.set(dedupeKey, { list, index: list.length - 1 });
        }
      }
    }
  }

  const contacts = [];
  for (const team of [...CONTACT_TEAMS, RENEWALS_OTHER_TEAM]) {
    contacts.push(...(byTeam[team] || []));
  }

  return {
    enabled: true,
    unavailable: false,
    accountNames,
    contacts,
    byTeam
  };
}

export async function fetchRenewalsContactAccounts(options = {}) {
  const config = getRenewalsConfig(options);
  if (!config.enabled) {
    throw new Error('RENEWALS_INTERNAL_URL or RENEWALS_SERVICE_TOKEN is not configured.');
  }
  const endpoint = `${config.url}/internal/contact-accounts`;
  return fetchRenewalsJson(endpoint, config.token, config.timeoutMs);
}
