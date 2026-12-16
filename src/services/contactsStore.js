import { CONTACT_TEAMS, RENEWALS_OTHER_TEAM } from '../../shared/contactsConfig.js';

function emptyByTeam() {
  const grouped = {};
  for (const team of CONTACT_TEAMS) {
    grouped[team] = [];
  }
  return grouped;
}

function emptyRenewalsByTeam() {
  const grouped = emptyByTeam();
  grouped[RENEWALS_OTHER_TEAM] = [];
  return grouped;
}

async function parseApiError(res, fallbackMessage) {
  let body = {};
  try {
    body = await res.json();
  } catch {
    // ignore non-JSON error bodies
  }
  const err = new Error(body.message || body.error || `${fallbackMessage} (${res.status})`);
  err.status = res.status;
  err.code = body.error || null;
  err.field = body.field || null;
  return err;
}

export async function fetchOperatorContacts(operatorKey) {
  const res = await fetch(`/api/operators/${encodeURIComponent(operatorKey)}/contacts`, {
    cache: 'no-store'
  });
  if (!res.ok) {
    throw await parseApiError(res, 'Failed to load contacts');
  }
  const data = await res.json();
  return {
    operatorKey: data.operatorKey || operatorKey,
    contacts: Array.isArray(data.contacts) ? data.contacts : [],
    byTeam: data.byTeam || emptyByTeam()
  };
}

export async function createOperatorContact(operatorKey, contact) {
  const res = await fetch(`/api/operators/${encodeURIComponent(operatorKey)}/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(contact)
  });
  if (!res.ok) {
    throw await parseApiError(res, 'Failed to save contact');
  }
  const data = await res.json();
  return data.contact;
}

export async function updateOperatorContact(operatorKey, contactId, contact) {
  const res = await fetch(
    `/api/operators/${encodeURIComponent(operatorKey)}/contacts/${encodeURIComponent(contactId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(contact)
    }
  );
  if (!res.ok) {
    throw await parseApiError(res, 'Failed to update contact');
  }
  const data = await res.json();
  return data.contact;
}

export async function deleteOperatorContact(operatorKey, contactId) {
  const res = await fetch(
    `/api/operators/${encodeURIComponent(operatorKey)}/contacts/${encodeURIComponent(contactId)}`,
    {
      method: 'DELETE'
    }
  );
  if (!res.ok) {
    throw await parseApiError(res, 'Failed to delete contact');
  }
  return res.json();
}

export async function fetchRenewalsContacts(operatorKey, operatorName = '') {
  const qs = operatorName ? `?operator=${encodeURIComponent(operatorName)}` : '';
  const res = await fetch(
    `/api/operators/${encodeURIComponent(operatorKey)}/renewals-contacts${qs}`,
    { cache: 'no-store' }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 502 || res.status === 504 || body.unavailable) {
      return {
        enabled: true,
        unavailable: true,
        error: body.error || 'Renewals contacts unavailable',
        contacts: [],
        byTeam: emptyRenewalsByTeam()
      };
    }
    throw new Error(body.error || 'Renewals contacts unavailable');
  }
  return {
    enabled: Boolean(body.enabled),
    unavailable: Boolean(body.unavailable),
    contacts: Array.isArray(body.contacts) ? body.contacts : [],
    byTeam: body.byTeam || emptyRenewalsByTeam()
  };
}
