import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApiRouter } from '../server/apiRouter.js';
import { generateUnmatchedOperatorsReport } from './report_unmatched_operators.mjs';
import { getAllKams, getKamDetails } from '../src/data/kamData.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';
import { RENEWALS_OTHER_TEAM } from '../shared/contactsConfig.js';

/**
 * Test-only local stub simulating the Renewals internal contacts API.
 * Never imported or shipped in application code.
 */
function createRenewalsStubServer(state) {
  const server = http.createServer(async (req, res) => {
    state.receivedHeaders.push(req.headers);

    if (state.delayMs > 0) {
      await new Promise(r => setTimeout(r, state.delayMs));
      if (res.writableEnded || req.destroyed) return;
    }

    if (req.headers['x-forwarded-for'] || req.headers['forwarded']) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forwarded requests rejected' }));
      return;
    }

    if (state.forcedStatus) {
      res.writeHead(state.forcedStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Forced status ${state.forcedStatus}` }));
      return;
    }

    const token = req.headers['x-service-token'];
    if (!state.expectedToken) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Token not configured' }));
      return;
    }
    if (token !== state.expectedToken) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    if (reqUrl.pathname === '/internal/contact-accounts') {
      const accounts = Object.entries(state.accounts).map(([account_name, contacts]) => ({
        account_name,
        contact_count: contacts.length,
        account_contact_count: contacts.filter(c => c.scope === 'account').length,
        opportunity_contact_count: contacts.filter(c => c.scope === 'opportunity').length
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count: accounts.length, accounts }));
      return;
    }

    if (reqUrl.pathname === '/internal/contacts') {
      if (!reqUrl.searchParams.has('account_name')) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing account_name' }));
        return;
      }
      const rawAccount = reqUrl.searchParams.get('account_name');
      if (!rawAccount || !rawAccount.trim()) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Blank account_name' }));
        return;
      }
      const norm = rawAccount.trim().replace(/\s+/g, ' ').toLowerCase();
      const matchedEntry = Object.entries(state.accounts).find(
        ([k]) => k.trim().replace(/\s+/g, ' ').toLowerCase() === norm
      );
      const accountNameOut = matchedEntry ? matchedEntry[0] : rawAccount.trim();
      const contacts = matchedEntry ? matchedEntry[1] : [];

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        account_name: accountNameOut,
        account_name_norm: norm,
        count: contacts.length,
        contacts
      }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`
      });
    });
  });
}

function startApiTestApp(mockUserRef, renewalsOptionsRef, contactsStorePath) {
  const app = express();
  app.use('/api', (req, _res, next) => {
    if (mockUserRef.current) req.user = mockUserRef.current;
    next();
  });
  app.use('/api', createApiRouter({
    contactsStoreOptions: { mode: 'json', storePath: contactsStorePath },
    renewalsOptions: new Proxy({}, {
      get(_t, prop) {
        return renewalsOptionsRef.current[prop];
      }
    })
  }));

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function getJson(baseUrl, route) {
  const res = await fetch(`${baseUrl}${route}`, { signal: AbortSignal.timeout(6000) });
  const json = await res.json();
  return { status: res.status, json, headers: res.headers };
}

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-renewals-test-'));
  const contactsStorePath = path.join(tmpDir, 'contacts.json');
  const reportOutPath = path.join(tmpDir, 'unmatched.md');

  const testToken = 'stub-test-service-token-xyz';
  const testEmail1 = 'split.contact@example.invalid';
  const testEmail2 = 'acct.contact@example.invalid';
  const testPhone1 = '+61 400 000 111';

  const stubState = {
    expectedToken: testToken,
    forcedStatus: 0,
    delayMs: 0,
    receivedHeaders: [],
    accounts: {
      'Optus Australia': [
        {
          contact_name: 'Maya Lin',
          position: 'Head of Security & Roaming',
          decision_authority: 'Yes',
          email: testEmail1,
          phone: testPhone1,
          scope: 'opportunity',
          business_unit: 'Roaming; Security',
          updated_at: '2026-12-01T10:00:00Z'
        },
        {
          contact_name: 'Maya Lin Duplicate',
          position: null,
          decision_authority: 'Yes',
          email: testEmail1.toUpperCase(),
          phone: null,
          scope: 'opportunity',
          business_unit: 'Roaming',
          updated_at: '2026-11-01T10:00:00Z'
        },
        {
          contact_name: 'Sam Patel',
          position: null,
          decision_authority: null,
          email: testEmail2,
          phone: null,
          scope: 'account',
          business_unit: null,
          updated_at: null
        },
        {
          contact_name: 'Noah Grant',
          position: 'Billing Manager',
          decision_authority: 'No',
          email: 'noah.grant@example.invalid',
          phone: '+61 400 000 222',
          scope: 'opportunity',
          business_unit: 'Analytics; Messaging',
          updated_at: null
        }
      ],
      'Telstra Australia': [
        {
          contact_name: 'Telstra Rep',
          position: 'Director',
          decision_authority: 'Yes',
          email: 'rep@example.invalid',
          phone: '+61 400 000 333',
          scope: 'account',
          business_unit: null,
          updated_at: null
        }
      ],
      'claro   argentina': [
        {
          contact_name: 'Claro Fallback',
          position: 'Ops Lead',
          decision_authority: null,
          email: 'claro@example.invalid',
          phone: null,
          scope: 'opportunity',
          business_unit: 'Security',
          updated_at: null
        }
      ]
    }
  };

  const stub = await createRenewalsStubServer(stubState);
  const mockUserRef = {
    current: { id: 1, role: 'admin', isActive: true }
  };
  const renewalsOptionsRef = {
    current: { url: stub.url, token: testToken, timeoutMs: 2000 }
  };

  const api = await startApiTestApp(mockUserRef, renewalsOptionsRef, contactsStorePath);

  // Capture logs to verify no tokens, emails, or mobiles appear
  const capturedLogs = [];
  const origWarn = console.warn;
  const origErr = console.error;
  const origLog = console.log;
  console.warn = (...args) => capturedLogs.push(args.map(String).join(' '));
  console.error = (...args) => capturedLogs.push(args.map(String).join(' '));

  try {
    // 1. Disabled config turns itself off quietly (no block, no error)
    renewalsOptionsRef.current = { url: '', token: '', timeoutMs: 3000 };
    const disabledRes = await getJson(api.baseUrl, '/api/operators/australia__optus-singtel/renewals-contacts');
    assert.equal(disabledRes.status, 200);
    assert.equal(disabledRes.json.enabled, false);
    assert.equal(stubState.receivedHeaders.length, 0, 'Disabled config must not call Renewals');

    renewalsOptionsRef.current = { url: stub.url, token: testToken, timeoutMs: 2000 };

    // 2. Success + renewals_account_map.json + BU split + duplicate removal + account-level & unmapped Other bucket
    const optusRes = await getJson(api.baseUrl, '/api/operators/australia__optus-singtel/renewals-contacts');
    assert.equal(optusRes.status, 200);
    assert.equal(optusRes.json.enabled, true);
    assert.equal(optusRes.json.unavailable, false);
    assert.equal(optusRes.headers.get('cache-control'), 'no-store');

    const { byTeam } = optusRes.json;
    // Roaming has Maya Lin ONCE (duplicate uppercase email removed, newer/richer kept)
    assert.equal(byTeam['Roaming'].length, 1);
    assert.equal(byTeam['Roaming'][0].name, 'Maya Lin');
    assert.equal(byTeam['Roaming'][0].mobile, testPhone1);
    assert.equal(byTeam['Roaming'][0].position, 'Head of Security & Roaming');
    assert.equal(byTeam['Roaming'][0].decisionAuthority, 'Yes');

    // Security mapped to Network Security via renewals_team_map.json
    assert.equal(byTeam['Network Security'].length, 1);
    assert.equal(byTeam['Network Security'][0].email, testEmail1);

    // Account-level Sam Patel + unmapped "Analytics; Messaging" Noah Grant (deduped into 1 entry inside Other)
    assert.equal(byTeam[RENEWALS_OTHER_TEAM].length, 2);
    const otherNames = byTeam[RENEWALS_OTHER_TEAM].map(c => c.name).sort();
    assert.deepEqual(otherNames, ['Noah Grant', 'Sam Patel']);

    // Verify X-Service-Token header sent server-to-server & NOT exposed in JSON
    assert.equal(stubState.receivedHeaders[0]['x-service-token'], testToken);
    assert.ok(!JSON.stringify(optusRes.json).includes(testToken), 'Token must never reach browser');

    // 3. Fallback case- & whitespace-insensitive match (Claro Argentina -> claro   argentina)
    const claroRes = await getJson(api.baseUrl, '/api/operators/argentina__claro-argentina/renewals-contacts');
    assert.equal(claroRes.status, 200);
    assert.equal(claroRes.json.byTeam['Network Security'].length, 1);
    assert.equal(claroRes.json.byTeam['Network Security'][0].name, 'Claro Fallback');

    // 4. Empty result (200 count: 0)
    const emptyRes = await getJson(api.baseUrl, '/api/operators/saudi-arabia__stc/renewals-contacts');
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.json.enabled, true);
    assert.equal(emptyRes.json.unavailable, false);
    assert.equal(emptyRes.json.contacts.length, 0);

    // 5. Upstream 401 (bad token)
    stubState.forcedStatus = 401;
    const unauthUpstream = await getJson(api.baseUrl, '/api/operators/australia__telstra/renewals-contacts');
    assert.equal(unauthUpstream.status, 502);
    assert.equal(unauthUpstream.json.unavailable, true);
    assert.equal(unauthUpstream.json.error, 'Renewals contacts unavailable');

    // 6. Upstream 503 (token not configured)
    stubState.forcedStatus = 503;
    const unconfUpstream = await getJson(api.baseUrl, '/api/operators/australia__telstra/renewals-contacts');
    assert.equal(unconfUpstream.status, 502);
    assert.equal(unconfUpstream.json.unavailable, true);
    assert.equal(unconfUpstream.json.error, 'Renewals contacts unavailable');
    stubState.forcedStatus = 0;

    // 7. Timeout
    renewalsOptionsRef.current = { url: stub.url, token: testToken, timeoutMs: 120 };
    stubState.delayMs = 350;
    const timeoutRes = await getJson(api.baseUrl, '/api/operators/australia__telstra/renewals-contacts');
    assert.equal(timeoutRes.status, 504);
    assert.equal(timeoutRes.json.unavailable, true);
    assert.equal(timeoutRes.json.error, 'Renewals contacts unavailable');
    stubState.delayMs = 0;
    renewalsOptionsRef.current = { url: stub.url, token: testToken, timeoutMs: 2000 };

    // 8. KAM scope enforcement (in-scope allowed, out-of-scope 403)
    const kams = getAllKams();
    const kamName = kams.find(k => k === 'Anabela Marques') || kams[0];
    const kamDetails = getKamDetails(kamName);
    const op0 = kamDetails.operators[0];
    const inScopeKey = makeOperatorKey(
      op0.website_matches?.[0]?.country || op0.country,
      op0.website_matches?.[0]?.operator || op0.operator
    );
    const outOfScopeKey = inScopeKey === 'australia__telstra' ? 'india__bharti-airtel' : 'australia__telstra';

    mockUserRef.current = { id: 9, role: 'kam', kamName, isActive: true };
    const kamOk = await getJson(api.baseUrl, `/api/operators/${inScopeKey}/renewals-contacts`);
    assert.equal(kamOk.status, 200);
    const kamForbidden = await getJson(api.baseUrl, `/api/operators/${outOfScopeKey}/renewals-contacts`);
    assert.equal(kamForbidden.status, 403);

    // 9. Unmatched operators report script against stub /internal/contact-accounts
    const report = await generateUnmatchedOperatorsReport({
      url: stub.url,
      token: testToken,
      timeoutMs: 2000,
      outPath: reportOutPath
    });
    assert.ok(report.totalOperators > 100);
    assert.equal(report.matchedCount, 3, 'Expected Optus (Singtel), Telstra, and Claro Argentina to match');
    const reportBody = fs.readFileSync(reportOutPath, 'utf8');
    assert.ok(reportBody.includes('| Country | Intelligence Operator |'));
    assert.ok(!reportBody.includes('| Optus (Singtel) |'));
    assert.ok(!reportBody.includes('| Telstra |'));
    assert.ok(!reportBody.includes('| Claro Argentina |'));
    assert.ok(!reportBody.includes(testEmail1), 'Report must contain names only, no emails');
    assert.ok(!reportBody.includes(testPhone1), 'Report must contain names only, no phones');

    // 10. Zero PII or token leaks in server logs
    const logBlob = capturedLogs.join('\n');
    assert.ok(!logBlob.includes(testToken), 'Service token leaked into logs');
    assert.ok(!logBlob.includes(testEmail1), 'Email leaked into logs');
    assert.ok(!logBlob.includes(testPhone1), 'Phone leaked into logs');

    origLog('ALL RENEWALS CONTACTS TESTS PASSED (disabled mode, account map + fallback match, BU split, dedupe, 401/503/timeout, KAM scope, unmatched report, zero PII/token logs).');
  } finally {
    console.warn = origWarn;
    console.error = origErr;
    api.server.close();
    stub.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('RENEWALS TEST FAILED:', err);
  process.exit(1);
});
