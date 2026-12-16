import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApiRouter } from '../server/apiRouter.js';
import {
  createContactForOperator,
  updateContactForOperator,
  listContactsForOperator,
  deleteContactForOperator
} from '../src-server/contactsStore.js';
import { getAllKams, getKamDetails } from '../src/data/kamData.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';
import { CONTACT_TEAMS } from '../shared/contactsConfig.js';

function startTestApp(mockUserRef, storePath) {
  const app = express();
  app.use('/api', (req, _res, next) => {
    if (mockUserRef.current) {
      req.user = mockUserRef.current;
    }
    next();
  });
  app.use('/api', createApiRouter({
    contactsStoreOptions: { mode: 'json', storePath }
  }));

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`
      });
    });
  });
}

async function apiReq(baseUrl, method, route, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000)
  };
  if (body !== null) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${route}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-contacts-test-'));
  const tmpStorePath = path.join(tmpDir, 'contacts.json');
  const prevDataSource = process.env.DATA_SOURCE;
  process.env.DATA_SOURCE = 'json';

  // Pick a real KAM and one in-scope + one out-of-scope operator from kam_master.json
  const kamList = getAllKams();
  assert.ok(kamList.length > 0, 'Expected KAM list to be non-empty');
  const sampleKamName = kamList.find(n => n === 'Anabela Marques') || kamList[0];
  const kamDetails = getKamDetails(sampleKamName);
  const inScopeOp = kamDetails.operators[0];
  const inScopeKey = makeOperatorKey(
    inScopeOp.website_matches?.[0]?.country || inScopeOp.country,
    inScopeOp.website_matches?.[0]?.operator || inScopeOp.operator
  );
  const outOfScopeKey = inScopeKey === 'india__bharti-airtel' ? 'saudi-arabia__stc' : 'india__bharti-airtel';

  const mockUserRef = {
    current: {
      id: 101,
      email: 'admin-test@example.invalid',
      name: 'Test Admin',
      role: 'admin',
      displayRole: 'Admin',
      isActive: true
    }
  };

  // Spy on console output to verify no emails/mobiles leak into server logs
  const consoleMessages = [];
  const origErr = console.error;
  const origLog = console.log;
  const origWarn = console.warn;
  const capture = (...args) => consoleMessages.push(args.map(String).join(' '));
  console.error = (...args) => { capture(...args); };
  console.warn = (...args) => { capture(...args); };

  const { server, baseUrl } = await startTestApp(mockUserRef, tmpStorePath);

  const syntheticEmail = 'contact.one@example.invalid';
  const syntheticEmailUpper = 'CONTACT.ONE@EXAMPLE.INVALID';
  const syntheticEmailTwo = 'contact.two@example.invalid';
  const syntheticMobile = '+1 555 010 0199';

  try {
    // 1. Unauthenticated request is rejected (401 when auth DB is up, or 503 when local dev DB is offline)
    mockUserRef.current = null;
    const unauth = await apiReq(baseUrl, 'GET', `/api/operators/${inScopeKey}/contacts`);
    assert.ok(unauth.status === 401 || unauth.status === 503, `Expected 401 or 503 for unauth request, got ${unauth.status}`);

    // 2. Empty JSON store fallback works before file exists
    mockUserRef.current = { id: 101, role: 'admin', isActive: true };
    const initialGet = await apiReq(baseUrl, 'GET', `/api/operators/${inScopeKey}/contacts`);
    assert.equal(initialGet.status, 200);
    assert.deepEqual(initialGet.json.contacts, []);
    for (const t of CONTACT_TEAMS) {
      assert.ok(Array.isArray(initialGet.json.byTeam[t]), `Missing team key ${t}`);
    }

    // 3. Create contact (JSON store fallback)
    const createRes = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Roaming',
      name: 'Alex Morgan',
      position: 'Head of Roaming',
      email: syntheticEmail,
      mobile: syntheticMobile,
      decisionAuthority: 'Yes'
    });
    assert.equal(createRes.status, 201, `Create failed: ${JSON.stringify(createRes.json)}`);
    const created = createRes.json.contact;
    assert.ok(created.id, 'Expected generated UUID');
    assert.equal(created.operatorKey, inScopeKey);
    assert.equal(created.createdBy, 101);
    assert.equal(created.updatedBy, 101);
    assert.ok(fs.existsSync(tmpStorePath), 'JSON store file should be created');

    // 4. Duplicate rejection (same operatorKey + team + case-insensitive email)
    const dupRes = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Roaming',
      name: 'Alex Clone',
      email: syntheticEmailUpper,
      decisionAuthority: 'No'
    });
    assert.equal(dupRes.status, 409, 'Duplicate case-insensitive email in same team must return 409');

    // Same email in a DIFFERENT team must succeed
    const diffTeamRes = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Signaling',
      name: 'Alex Morgan',
      email: syntheticEmail,
      decisionAuthority: null
    });
    assert.equal(diffTeamRes.status, 201, 'Same email in different team should succeed');
    assert.equal(diffTeamRes.json.contact.decisionAuthority, null, 'Null decisionAuthority must persist');

    // 5. Validation failures
    const badName = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Roaming',
      name: '   ',
      email: syntheticEmailTwo
    });
    assert.equal(badName.status, 400);

    const badEmail = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Roaming',
      name: 'Test User',
      email: 'not-an-email'
    });
    assert.equal(badEmail.status, 400);

    const badTeam = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Invalid Team',
      name: 'Test User',
      email: syntheticEmailTwo
    });
    assert.equal(badTeam.status, 400);

    const longName = await apiReq(baseUrl, 'POST', `/api/operators/${inScopeKey}/contacts`, {
      team: 'Roaming',
      name: 'A'.repeat(121),
      email: syntheticEmailTwo
    });
    assert.equal(longName.status, 400);

    // 6. Edit contact by another user updates updatedBy while preserving createdBy
    mockUserRef.current = { id: 202, role: 'management', isActive: true };
    const editRes = await apiReq(baseUrl, 'PUT', `/api/operators/${inScopeKey}/contacts/${created.id}`, {
      team: 'Roaming',
      name: 'Alex Morgan Updated',
      position: 'VP Wholesale',
      email: syntheticEmailTwo,
      mobile: '+1 555 010 0200',
      decisionAuthority: 'No'
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.json.contact.name, 'Alex Morgan Updated');
    assert.equal(editRes.json.contact.createdBy, 101);
    assert.equal(editRes.json.contact.updatedBy, 202);

    // Duplicate check on PUT (moving diffTeamRes email into Roaming with same email should 409)
    const dupEditRes = await apiReq(baseUrl, 'PUT', `/api/operators/${inScopeKey}/contacts/${diffTeamRes.json.contact.id}`, {
      team: 'Roaming',
      name: 'Conflict Test',
      email: syntheticEmailTwo.toUpperCase()
    });
    assert.equal(dupEditRes.status, 409, 'PUT creating team+email collision must return 409');

    // Cross-operator IDOR check (updating existing contact via another operatorKey must return 404)
    const crossOpEdit = await apiReq(baseUrl, 'PUT', `/api/operators/${outOfScopeKey}/contacts/${created.id}`, {
      team: 'Roaming',
      name: 'Tamper',
      email: syntheticEmailTwo
    });
    assert.equal(crossOpEdit.status, 404, 'Must not update contact under mismatched operatorKey');

    // 7. KAM scope enforcement on all 4 HTTP methods
    mockUserRef.current = { id: 303, role: 'kam', kamName: sampleKamName, isActive: true };

    const kamAllowedGet = await apiReq(baseUrl, 'GET', `/api/operators/${inScopeKey}/contacts`);
    assert.equal(kamAllowedGet.status, 200, 'KAM should access in-scope operator contacts');
    assert.equal(kamAllowedGet.json.contacts.length, 2);

    const kamDeniedGet = await apiReq(baseUrl, 'GET', `/api/operators/${outOfScopeKey}/contacts`);
    assert.equal(kamDeniedGet.status, 403, 'KAM GET outside scope must return 403');

    const kamDeniedPost = await apiReq(baseUrl, 'POST', `/api/operators/${outOfScopeKey}/contacts`, {
      team: 'Roaming',
      name: 'Unauthorized',
      email: syntheticEmailTwo
    });
    assert.equal(kamDeniedPost.status, 403, 'KAM POST outside scope must return 403');

    const kamDeniedPut = await apiReq(baseUrl, 'PUT', `/api/operators/${outOfScopeKey}/contacts/${created.id}`, {
      team: 'Roaming',
      name: 'Unauthorized',
      email: syntheticEmailTwo
    });
    assert.equal(kamDeniedPut.status, 403, 'KAM PUT outside scope must return 403');

    const kamDeniedDelete = await apiReq(baseUrl, 'DELETE', `/api/operators/${outOfScopeKey}/contacts/${created.id}`);
    assert.equal(kamDeniedDelete.status, 403, 'KAM DELETE outside scope must return 403');

    // 8. Delete contact (in scope)
    const delRes = await apiReq(baseUrl, 'DELETE', `/api/operators/${inScopeKey}/contacts/${created.id}`);
    assert.equal(delRes.status, 200);
    const afterDelGet = await apiReq(baseUrl, 'GET', `/api/operators/${inScopeKey}/contacts`);
    assert.equal(afterDelGet.json.contacts.length, 1);

    const delMissing = await apiReq(baseUrl, 'DELETE', `/api/operators/${inScopeKey}/contacts/${created.id}`);
    assert.equal(delMissing.status, 404);

    // 9. Postgres mode query & duplicate SQLSTATE 23505 mapping verification (using mock queryFn)
    const pgQueries = [];
    const fakePgQuery = async (sql, params) => {
      pgQueries.push({ sql, params });
      if (sql.includes('INSERT INTO customer_contacts')) {
        if (params[5] === 'dup@example.invalid') {
          const pgErr = new Error('duplicate key value violates unique constraint');
          pgErr.code = '23505';
          pgErr.detail = 'Key (operator_key, team, lower(email))=(...) already exists.';
          throw pgErr;
        }
        return {
          rows: [{
            id: params[0],
            operator_key: params[1],
            team: params[2],
            contact_name: params[3],
            position: params[4],
            email: params[5],
            mobile: params[6],
            decision_authority: params[7],
            created_by: params[8],
            updated_by: params[8],
            created_at: '2026-12-14T00:00:00Z',
            updated_at: '2026-12-14T00:00:00Z'
          }]
        };
      }
      if (sql.includes('UPDATE customer_contacts')) {
        return {
          rows: [{
            id: params[0],
            operator_key: params[1],
            team: params[2],
            contact_name: params[3],
            position: params[4],
            email: params[5],
            mobile: params[6],
            decision_authority: params[7],
            created_by: 1,
            updated_by: params[8],
            created_at: '2026-12-14T00:00:00Z',
            updated_at: '2026-12-14T01:00:00Z'
          }]
        };
      }
      if (sql.includes('DELETE FROM customer_contacts')) {
        return { rows: [{ id: params[0] }] };
      }
      return { rows: [] };
    };

    const pgOpts = { mode: 'postgres', queryFn: fakePgQuery };
    const pgList = await listContactsForOperator('india__bsnl', pgOpts);
    assert.deepEqual(pgList, []);
    const pgCreated = await createContactForOperator('india__bsnl', {
      team: 'Roaming',
      name: 'PG Test',
      position: '',
      email: 'pg@example.invalid',
      mobile: '',
      decisionAuthority: 'Yes'
    }, 11, pgOpts);
    assert.equal(pgCreated.createdBy, 11);

    await assert.rejects(
      () => createContactForOperator('india__bsnl', {
        team: 'Roaming',
        name: 'PG Dup',
        position: '',
        email: 'dup@example.invalid',
        mobile: '',
        decisionAuthority: null
      }, 11, pgOpts),
      (err) => err && err.status === 409 && err.code === 'duplicate'
    );

    const pgUpdated = await updateContactForOperator('india__bsnl', pgCreated.id, {
      team: 'Signaling',
      name: 'PG Updated',
      position: 'Lead',
      email: 'pg@example.invalid',
      mobile: '',
      decisionAuthority: 'No'
    }, 22, pgOpts);
    assert.equal(pgUpdated.updatedBy, 22);

    const pgDeleted = await deleteContactForOperator('india__bsnl', pgCreated.id, pgOpts);
    assert.equal(pgDeleted, true);
    assert.equal(pgQueries.length, 5);
    assert.equal(fs.readdirSync(tmpDir).filter(f => f.endsWith('.tmp')).length, 0, 'No orphaned temp files left');

    // 10. Verify migration SQL structure
    const migSql = fs.readFileSync(path.resolve('migrations/002_customer_contacts.sql'), 'utf8');
    assert.ok(migSql.includes('CREATE TABLE IF NOT EXISTS customer_contacts'));
    assert.ok(migSql.includes('REFERENCES users(id)'));
    assert.ok(migSql.includes('LOWER(email)'));
    assert.ok(!migSql.includes('intel.customer_contacts'), 'Must follow 001_auth_tables.sql unqualified schema pattern');

    // 11. Verify zero PII leaked to console
    const joinedLogs = consoleMessages.join('\n');
    assert.ok(!joinedLogs.includes(syntheticEmail), 'Logs must never contain contact email');
    assert.ok(!joinedLogs.includes(syntheticMobile), 'Logs must never contain contact mobile');

    origLog('ALL CONTACTS TESTS PASSED (11 suites: auth, JSON fallback, create, duplicate 409, validation 400, edit/audit, cross-operator isolation, KAM 403 scope, delete 200/404, PG contract + 23505, no PII logs).');
  } finally {
    console.error = origErr;
    console.warn = origWarn;
    server.close();
    if (prevDataSource === undefined) delete process.env.DATA_SOURCE;
    else process.env.DATA_SOURCE = prevDataSource;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
