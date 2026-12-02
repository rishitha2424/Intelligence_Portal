/**
 * Frontend client for live Country Demographics (/api/macro).
 */

export async function fetchMacroData() {
  const res = await fetch('/api/macro', { cache: 'no-store' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load macro data (${res.status})`);
  }
  return res.json();
}

export async function refreshMacroData() {
  const res = await fetch('/api/macro/refresh', { method: 'POST' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to refresh macro data (${res.status})`);
  }
  return res.json();
}

function normalizeCountryKey(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resolves a portal country's macro record strictly by ISO3 code (with nameToIso3 lookup fallback).
 */
export function resolveMacroForCountry(macroPayload, countryName, countryObj) {
  if (!macroPayload || !macroPayload.countries) return null;
  let iso3 = String(countryObj?.iso || '').trim().toUpperCase();
  if (!iso3 || iso3.length !== 3 || iso3 === 'UNK') {
    iso3 = macroPayload.nameToIso3?.[countryName] ||
      macroPayload.normalizedNameToIso3?.[normalizeCountryKey(countryName)] ||
      '';
  }
  if (!iso3) return null;
  return macroPayload.countries[iso3] || null;
}
