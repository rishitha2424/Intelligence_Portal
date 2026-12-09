import fs from 'fs';
import path from 'path';
import XLSX from 'xlsx';
import { fileURLToPath } from 'url';
import { getPool } from '../api/_lib/db.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const EXCEL_PATH = path.resolve(ROOT_DIR, 'data-source', 'sample_operator_data.xlsx');

function loadEnvFile() {
  for (const name of ['.env.local', '.env']) {
    const p = path.resolve(ROOT_DIR, name);
    if (!fs.existsSync(p)) continue;
    const content = fs.readFileSync(p, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith('#') && t.includes('=')) {
        const [k, ...v] = t.split('=');
        const key = k.trim();
        const val = v.join('=').trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

function getTargetDatabaseName(dbUrl) {
  try {
    const parsed = new URL(dbUrl);
    return parsed.pathname.replace(/^\/+/, '').trim();
  } catch {
    return '';
  }
}

function numOrNull(v) {
  if (v === '' || v === null || v === undefined || v === '—') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

async function main() {
  loadEnvFile();
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  if (!dbUrl) {
    console.error('[load:sample] STOP: DATABASE_URL is not set.');
    process.exit(1);
  }

  // Strict safety guard: STOP if database name is not intel_db
  const dbName = getTargetDatabaseName(dbUrl);
  if (dbName !== 'intel_db') {
    console.error(`[load:sample] SAFETY STOP: Target database is "${dbName || '(unknown)'}", expected "intel_db". Refusing to run.`);
    process.exit(1);
  }

  if (!fs.existsSync(EXCEL_PATH)) {
    console.error(`[load:sample] STOP: ${EXCEL_PATH} not found. Run npm run build:sample first.`);
    process.exit(1);
  }

  const wb = XLSX.readFile(EXCEL_PATH);
  const readSheet = (name) => wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }) : [];

  const opRows = readSheet('Operators_Profile');
  const ticketRows = readSheet('Support_Tickets');
  const amcRows = readSheet('AMC_Contracts');
  const compRows = readSheet('Competitors');

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query('CREATE SCHEMA IF NOT EXISTS intel');

    await client.query(`
      CREATE TABLE IF NOT EXISTS intel.sample_operators (
        operator_key TEXT PRIMARY KEY,
        data_type TEXT NOT NULL DEFAULT 'Sample',
        account_type TEXT NOT NULL DEFAULT 'Operator',
        country TEXT NOT NULL,
        region TEXT NOT NULL DEFAULT '',
        operator TEXT NOT NULL,
        kam TEXT NOT NULL DEFAULT '',
        gm TEXT NOT NULL DEFAULT '',
        sub_base_mln NUMERIC NULL,
        market_share_pct NUMERIC NULL,
        subscriber_growth_pct NUMERIC NULL,
        prepaid_postpaid TEXT NOT NULL DEFAULT '—',
        five_g_pct NUMERIC NULL,
        arpu_growth TEXT NOT NULL DEFAULT '—',
        arpu_growth_score NUMERIC NULL,
        revenue_growth TEXT NOT NULL DEFAULT 'Stable',
        revenue_growth_score NUMERIC NULL,
        profitability TEXT NOT NULL DEFAULT 'Stable',
        profitability_score NUMERIC NULL,
        capex_investment TEXT NOT NULL DEFAULT '',
        outbound_roaming TEXT NOT NULL DEFAULT '',
        outbound_roaming_score NUMERIC NULL,
        inbound_roaming TEXT NOT NULL DEFAULT '',
        inbound_roaming_score NUMERIC NULL,
        biz_travellers_score NUMERIC NULL,
        top_roaming_countries TEXT NOT NULL DEFAULT '',
        ott_score NUMERIC NULL,
        ia_recommended_solutions TEXT NOT NULL DEFAULT '',
        ia_recommended_biz_model TEXT NOT NULL DEFAULT '',
        financial_comments TEXT NOT NULL DEFAULT '',
        ia_extra JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS sample_operators_country_idx ON intel.sample_operators (LOWER(country));

      CREATE TABLE IF NOT EXISTS intel.sample_operator_tickets (
        operator_key TEXT PRIMARY KEY,
        data_type TEXT NOT NULL DEFAULT 'Sample',
        country TEXT NOT NULL,
        operator TEXT NOT NULL,
        account_type TEXT NOT NULL DEFAULT 'Operator',
        total_tickets INTEGER NOT NULL DEFAULT 0,
        bu_risk INTEGER NOT NULL DEFAULT 0,
        bu_fraud INTEGER NOT NULL DEFAULT 0,
        bu_roaming INTEGER NOT NULL DEFAULT 0,
        bu_network_security INTEGER NOT NULL DEFAULT 0,
        bu_customer_intelligence INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS intel.sample_operator_amc (
        id SERIAL PRIMARY KEY,
        operator_key TEXT NOT NULL,
        data_type TEXT NOT NULL DEFAULT 'Sample',
        country TEXT NOT NULL,
        operator TEXT NOT NULL,
        contract_id TEXT NOT NULL,
        business_unit TEXT NOT NULL,
        outstanding_amount_usd NUMERIC NOT NULL DEFAULT 0,
        due_date TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS sample_operator_amc_key_idx ON intel.sample_operator_amc (operator_key);

      CREATE TABLE IF NOT EXISTS intel.sample_operator_competitors (
        id SERIAL PRIMARY KEY,
        operator_key TEXT NOT NULL,
        data_type TEXT NOT NULL DEFAULT 'Sample',
        country TEXT NOT NULL,
        operator TEXT NOT NULL,
        competitor_name TEXT NOT NULL,
        category TEXT NOT NULL,
        key_offerings TEXT NOT NULL DEFAULT '',
        versus_mobileum TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS sample_operator_comp_key_idx ON intel.sample_operator_competitors (operator_key);
    `);

    // Replace ONLY our own sample tables inside schema intel
    await client.query(`
      TRUNCATE TABLE
        intel.sample_operators,
        intel.sample_operator_tickets,
        intel.sample_operator_amc,
        intel.sample_operator_competitors
      RESTART IDENTITY;
    `);

    for (const r of opRows) {
      const opKey = makeOperatorKey(r['Country'], r['Operator']);
      let iaExtra = {};
      try {
        if (r['IA Extra JSON']) iaExtra = JSON.parse(r['IA Extra JSON']);
      } catch {}
      await client.query(
        `INSERT INTO intel.sample_operators (
          operator_key, data_type, account_type, country, region, operator, kam, gm,
          sub_base_mln, market_share_pct, subscriber_growth_pct, prepaid_postpaid, five_g_pct,
          arpu_growth, arpu_growth_score, revenue_growth, revenue_growth_score,
          profitability, profitability_score, capex_investment, outbound_roaming, outbound_roaming_score,
          inbound_roaming, inbound_roaming_score, biz_travellers_score, top_roaming_countries, ott_score,
          ia_recommended_solutions, ia_recommended_biz_model, financial_comments, ia_extra
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          $9, $10, $11, $12, $13,
          $14, $15, $16, $17,
          $18, $19, $20, $21, $22,
          $23, $24, $25, $26, $27,
          $28, $29, $30, $31::jsonb
        )`,
        [
          opKey,
          String(r['Data Type'] || 'Sample'),
          String(r['Account Type'] || 'Operator'),
          String(r['Country']),
          String(r['Region'] || ''),
          String(r['Operator']),
          String(r['KAM'] || ''),
          String(r['GM'] || ''),
          numOrNull(r['Sub Base (M)']),
          numOrNull(r['Market Share (%)']),
          numOrNull(r['Sub Growth (%)']),
          String(r['Prepaid / Postpaid'] || '—'),
          numOrNull(r['5G (%)']),
          String(r['ARPU Growth'] || '—'),
          numOrNull(r['ARPU Score']),
          String(r['Revenue Growth'] || 'Stable'),
          numOrNull(r['Revenue Score']),
          String(r['Profitability'] || 'Stable'),
          numOrNull(r['Profitability Score']),
          String(r['CapEx Investment'] || ''),
          String(r['Outbound Roaming'] || ''),
          numOrNull(r['Outbound Score']),
          String(r['Inbound Roaming'] || ''),
          numOrNull(r['Inbound Score']),
          numOrNull(r['Biz Travellers Score']),
          String(r['Top Roaming Countries'] || ''),
          numOrNull(r['OTT Score']),
          String(r['Recommended Solutions'] || ''),
          String(r['Recommended Biz Model'] || ''),
          String(r['Financial Comments'] || ''),
          JSON.stringify(iaExtra)
        ]
      );
    }

    for (const t of ticketRows) {
      const opKey = makeOperatorKey(t['Country'], t['Operator']);
      await client.query(
        `INSERT INTO intel.sample_operator_tickets (
          operator_key, data_type, country, operator, account_type,
          total_tickets, bu_risk, bu_fraud, bu_roaming, bu_network_security, bu_customer_intelligence
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          opKey,
          String(t['Data Type'] || 'Sample'),
          String(t['Country']),
          String(t['Operator']),
          String(t['Account Type'] || 'Operator'),
          parseInt(t['Total Tickets (12M)'] || 0, 10),
          parseInt(t['Risk Tickets'] || 0, 10),
          parseInt(t['Fraud Tickets'] || 0, 10),
          parseInt(t['Roaming Tickets'] || 0, 10),
          parseInt(t['Network Security Tickets'] || 0, 10),
          parseInt(t['Customer Intelligence Tickets'] || 0, 10)
        ]
      );
    }

    for (const a of amcRows) {
      const opKey = makeOperatorKey(a['Country'], a['Operator']);
      await client.query(
        `INSERT INTO intel.sample_operator_amc (
          operator_key, data_type, country, operator, contract_id, business_unit, outstanding_amount_usd, due_date
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          opKey,
          String(a['Data Type'] || 'Sample'),
          String(a['Country']),
          String(a['Operator']),
          String(a['Contract ID']),
          String(a['Business Unit']),
          Number(a['Outstanding Amount (USD)']) || 0,
          String(a['Due Date'] || '')
        ]
      );
    }

    for (const c of compRows) {
      const opKey = makeOperatorKey(c['Country'], c['Operator']);
      await client.query(
        `INSERT INTO intel.sample_operator_competitors (
          operator_key, data_type, country, operator, competitor_name, category, key_offerings, versus_mobileum
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          opKey,
          String(c['Data Type'] || 'Sample'),
          String(c['Country']),
          String(c['Operator']),
          String(c['Competitor Name']),
          String(c['Category']),
          String(c['Key Offerings'] || ''),
          String(c['Versus Mobileum'] || '')
        ]
      );
    }

    await client.query('COMMIT');
    console.log(`[load:sample] Loaded into intel.sample_* inside database "${dbName}":`);
    console.log(`  Operators: ${opRows.length}, Tickets: ${ticketRows.length}, AMC: ${amcRows.length}, Competitors: ${compRows.length}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[load:sample] Rolled back transaction due to error:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

main();
