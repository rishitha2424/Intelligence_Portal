/**
 * Shared validation and configuration constants for Customer Contacts.
 * Consumed by both Express API routes/store and CustomerContactsSection.jsx.
 */

export const CONTACT_TEAMS = [
  'Roaming',
  'Signaling',
  'Network Security',
  'Customer Intelligence'
];

export const RENEWALS_OTHER_TEAM = 'Other (from Renewals)';

export const DECISION_AUTHORITIES = ['Yes', 'No'];

export const CONTACT_FIELD_LIMITS = {
  nameMax: 120,
  positionMax: 150,
  emailMax: 254,
  mobileMax: 40
};

export const CONTACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidContactEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > CONTACT_FIELD_LIMITS.emailMax) return false;
  return CONTACT_EMAIL_REGEX.test(trimmed);
}

/**
 * Validates and normalizes an incoming contact payload from client or API.
 * Returns { valid: true, data } or { valid: false, error, field }.
 */
export function validateAndNormalizeContact(input) {
  const payload = input && typeof input === 'object' ? input : {};
  const rawTeam = typeof payload.team === 'string' ? payload.team.trim() : '';
  if (!CONTACT_TEAMS.includes(rawTeam)) {
    return {
      valid: false,
      field: 'team',
      error: `Team must be one of: ${CONTACT_TEAMS.join(', ')}.`
    };
  }

  const rawName = payload.name !== undefined ? payload.name : payload.contact_name;
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) {
    return {
      valid: false,
      field: 'name',
      error: 'Please enter a Contact Name.'
    };
  }
  if (name.length > CONTACT_FIELD_LIMITS.nameMax) {
    return {
      valid: false,
      field: 'name',
      error: `Contact Name must be ${CONTACT_FIELD_LIMITS.nameMax} characters or fewer.`
    };
  }

  const rawEmail = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (!rawEmail) {
    return {
      valid: false,
      field: 'email',
      error: 'Please enter an Email ID.'
    };
  }
  if (rawEmail.length > CONTACT_FIELD_LIMITS.emailMax) {
    return {
      valid: false,
      field: 'email',
      error: `Email ID must be ${CONTACT_FIELD_LIMITS.emailMax} characters or fewer.`
    };
  }
  if (!CONTACT_EMAIL_REGEX.test(rawEmail)) {
    return {
      valid: false,
      field: 'email',
      error: 'Please enter a valid email address (e.g. user@domain.com).'
    };
  }

  const position = typeof payload.position === 'string' ? payload.position.trim() : '';
  if (position.length > CONTACT_FIELD_LIMITS.positionMax) {
    return {
      valid: false,
      field: 'position',
      error: `Position must be ${CONTACT_FIELD_LIMITS.positionMax} characters or fewer.`
    };
  }

  const mobile = typeof payload.mobile === 'string' ? payload.mobile.trim() : '';
  if (mobile.length > CONTACT_FIELD_LIMITS.mobileMax) {
    return {
      valid: false,
      field: 'mobile',
      error: `Mobile Number must be ${CONTACT_FIELD_LIMITS.mobileMax} characters or fewer.`
    };
  }

  const rawAuth = payload.decisionAuthority !== undefined
    ? payload.decisionAuthority
    : payload.decision_authority;
  let decisionAuthority = null;
  if (rawAuth !== undefined && rawAuth !== null && String(rawAuth).trim() !== '') {
    const normAuth = String(rawAuth).trim();
    if (!DECISION_AUTHORITIES.includes(normAuth)) {
      return {
        valid: false,
        field: 'decisionAuthority',
        error: `Decision Authority must be "Yes", "No", or empty.`
      };
    }
    decisionAuthority = normAuth;
  }

  return {
    valid: true,
    data: {
      team: rawTeam,
      name,
      position,
      email: rawEmail,
      mobile,
      decisionAuthority
    }
  };
}
