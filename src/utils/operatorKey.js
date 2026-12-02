/**
 * Stable slugification for operatorKey across client and server.
 * Example: ("Saudi Arabia", "STC") => "saudi-arabia__stc"
 */
export function slugifyPart(str) {
  if (!str) return 'unknown';
  return String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unknown';
}

export function makeOperatorKey(countryName, operatorName) {
  return `${slugifyPart(countryName)}__${slugifyPart(operatorName)}`;
}

export function isValidOperatorKey(key) {
  return typeof key === 'string' && /^[a-z0-9-]+__[a-z0-9-]+$/.test(key);
}
