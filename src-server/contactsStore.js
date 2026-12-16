import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { query as dbQuery } from '../api/_lib/db.js';
import { CONTACT_TEAMS } from '../shared/contactsConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_CONTACTS_JSON_PATH = path.join(ROOT_DIR, 'data-source', 'contacts.json');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidContactUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

function getContactsMode(options = {}) {
  if (options.mode) return options.mode;
  return String(process.env.DATA_SOURCE || 'json').toLowerCase().trim() === 'postgres'
    ? 'postgres'
    : 'json';
}

function getJsonStorePath(options = {}) {
  return options.storePath || process.env.CONTACTS_STORE_PATH || DEFAULT_CONTACTS_JSON_PATH;
}

// Serialized write queue per JSON file path to avoid lost concurrent updates
const _writeQueues = new Map();
function enqueueFileOp(filePath, taskFn) {
  const prev = _writeQueues.get(filePath) || Promise.resolve();
  const next = prev.then(taskFn, taskFn);
  _writeQueues.set(filePath, next.catch(() => {}));
  return next;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJsonStore(filePath) {
  try {
    if (!fs.existsSync(filePath)) return { version: 1, contacts: [] };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed)) return { version: 1, contacts: parsed };
    if (parsed && Array.isArray(parsed.contacts)) return { version: 1, contacts: parsed.contacts };
    return { version: 1, contacts: [] };
  } catch {
    return { version: 1, contacts: [] };
  }
}

function writeJsonStoreAtomic(filePath, payload) {
  ensureDir(path.dirname(filePath));
  const tmpName = `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(path.dirname(filePath), tmpName);
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function formatContactRecord(row) {
  return {
    id: row.id,
    operatorKey: row.operator_key,
    team: row.team,
    name: row.contact_name,
    position: row.position || '',
    email: row.email,
    mobile: row.mobile || '',
    decisionAuthority: row.decision_authority ?? null,
    createdBy: row.created_by ?? null,
    updatedBy: row.updated_by ?? null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
  };
}

export function groupContactsByTeam(contacts = []) {
  const byTeam = {};
  for (const t of CONTACT_TEAMS) {
    byTeam[t] = [];
  }
  for (const c of contacts) {
    if (byTeam[c.team]) {
      byTeam[c.team].push(c);
    }
  }
  return byTeam;
}

function makeHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function sortContacts(list) {
  return [...list].sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

export async function listContactsForOperator(operatorKey, options = {}) {
  const mode = getContactsMode(options);
  if (mode === 'postgres') {
    const runQuery = options.queryFn || dbQuery;
    const { rows } = await runQuery(
      `SELECT id, operator_key, team, contact_name, position, email, mobile,
              decision_authority, created_by, updated_by, created_at, updated_at
       FROM customer_contacts
       WHERE operator_key = $1
       ORDER BY created_at ASC, contact_name ASC`,
      [operatorKey]
    );
    return rows.map(formatContactRecord);
  }

  const filePath = getJsonStorePath(options);
  const store = readJsonStore(filePath);
  return sortContacts(
    store.contacts
      .filter(row => row && row.operator_key === operatorKey)
      .map(formatContactRecord)
  );
}

export async function createContactForOperator(operatorKey, data, userId = null, options = {}) {
  const mode = getContactsMode(options);
  const id = crypto.randomUUID();
  const actorId = Number.isInteger(userId) ? userId : null;

  if (mode === 'postgres') {
    const runQuery = options.queryFn || dbQuery;
    try {
      const { rows } = await runQuery(
        `INSERT INTO customer_contacts (
           id, operator_key, team, contact_name, position, email, mobile,
           decision_authority, created_by, updated_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
         RETURNING id, operator_key, team, contact_name, position, email, mobile,
                   decision_authority, created_by, updated_by, created_at, updated_at`,
        [
          id,
          operatorKey,
          data.team,
          data.name,
          data.position,
          data.email,
          data.mobile,
          data.decisionAuthority,
          actorId
        ]
      );
      return formatContactRecord(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw makeHttpError(409, 'duplicate', 'A contact with this email already exists in this team for this operator.');
      }
      throw err;
    }
  }

  const filePath = getJsonStorePath(options);
  return enqueueFileOp(filePath, () => {
    const store = readJsonStore(filePath);
    const emailLower = data.email.toLowerCase();
    const duplicate = store.contacts.some(
      row =>
        row &&
        row.operator_key === operatorKey &&
        row.team === data.team &&
        String(row.email || '').toLowerCase() === emailLower
    );
    if (duplicate) {
      throw makeHttpError(409, 'duplicate', 'A contact with this email already exists in this team for this operator.');
    }

    const nowIso = new Date().toISOString();
    const record = {
      id,
      operator_key: operatorKey,
      team: data.team,
      contact_name: data.name,
      position: data.position,
      email: data.email,
      mobile: data.mobile,
      decision_authority: data.decisionAuthority,
      created_by: actorId,
      updated_by: actorId,
      created_at: nowIso,
      updated_at: nowIso
    };
    store.contacts.push(record);
    writeJsonStoreAtomic(filePath, store);
    return formatContactRecord(record);
  });
}

export async function updateContactForOperator(operatorKey, contactId, data, userId = null, options = {}) {
  const mode = getContactsMode(options);
  const actorId = Number.isInteger(userId) ? userId : null;

  if (mode === 'postgres') {
    const runQuery = options.queryFn || dbQuery;
    try {
      const { rows } = await runQuery(
        `UPDATE customer_contacts
         SET team = $3,
             contact_name = $4,
             position = $5,
             email = $6,
             mobile = $7,
             decision_authority = $8,
             updated_by = $9,
             updated_at = NOW()
         WHERE id = $1 AND operator_key = $2
         RETURNING id, operator_key, team, contact_name, position, email, mobile,
                   decision_authority, created_by, updated_by, created_at, updated_at`,
        [
          contactId,
          operatorKey,
          data.team,
          data.name,
          data.position,
          data.email,
          data.mobile,
          data.decisionAuthority,
          actorId
        ]
      );
      return rows[0] ? formatContactRecord(rows[0]) : null;
    } catch (err) {
      if (err && err.code === '23505') {
        throw makeHttpError(409, 'duplicate', 'A contact with this email already exists in this team for this operator.');
      }
      throw err;
    }
  }

  const filePath = getJsonStorePath(options);
  return enqueueFileOp(filePath, () => {
    const store = readJsonStore(filePath);
    const idx = store.contacts.findIndex(
      row => row && row.id === contactId && row.operator_key === operatorKey
    );
    if (idx === -1) return null;

    const emailLower = data.email.toLowerCase();
    const duplicate = store.contacts.some(
      row =>
        row &&
        row.id !== contactId &&
        row.operator_key === operatorKey &&
        row.team === data.team &&
        String(row.email || '').toLowerCase() === emailLower
    );
    if (duplicate) {
      throw makeHttpError(409, 'duplicate', 'A contact with this email already exists in this team for this operator.');
    }

    const existing = store.contacts[idx];
    const updated = {
      ...existing,
      team: data.team,
      contact_name: data.name,
      position: data.position,
      email: data.email,
      mobile: data.mobile,
      decision_authority: data.decisionAuthority,
      updated_by: actorId,
      updated_at: new Date().toISOString()
    };
    store.contacts[idx] = updated;
    writeJsonStoreAtomic(filePath, store);
    return formatContactRecord(updated);
  });
}

export async function deleteContactForOperator(operatorKey, contactId, options = {}) {
  const mode = getContactsMode(options);

  if (mode === 'postgres') {
    const runQuery = options.queryFn || dbQuery;
    const { rows } = await runQuery(
      `DELETE FROM customer_contacts
       WHERE id = $1 AND operator_key = $2
       RETURNING id`,
      [contactId, operatorKey]
    );
    return rows.length > 0;
  }

  const filePath = getJsonStorePath(options);
  return enqueueFileOp(filePath, () => {
    const store = readJsonStore(filePath);
    const next = store.contacts.filter(
      row => !(row && row.id === contactId && row.operator_key === operatorKey)
    );
    if (next.length === store.contacts.length) return false;
    writeJsonStoreAtomic(filePath, { version: 1, contacts: next });
    return true;
  });
}
