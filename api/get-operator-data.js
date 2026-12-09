import fs from 'fs';
import path from 'path';
import { query } from './_lib/db.js';
import { requireApiSession } from './_lib/authGuard.js';
import { getKamScope, isCountryInKamScope, isOperatorInKamScope } from '../src-server/kamScope.js';
import { resolveWebsiteCountryKey } from '../src/data/kamData.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';

let cachedJsonData = null;
let cachedSampleData = null;

function getMasterJsonData() {
  if (!cachedJsonData) {
    try {
      const filePath = path.resolve(process.cwd(), 'src', 'data', 'master_telecom.json');
      if (fs.existsSync(filePath)) {
        cachedJsonData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      }
    } catch (e) {
      console.error('Failed to load master_telecom.json:', e);
    }
  }
  return cachedJsonData;
}

function getSampleJsonData() {
  if (!cachedSampleData) {
    try {
      const filePath = path.resolve(process.cwd(), 'src', 'data', 'sample_operators.json');
      if (fs.existsSync(filePath)) {
        cachedSampleData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      }
    } catch (e) {
      console.error('Failed to load sample_operators.json:', e);
    }
  }
  return cachedSampleData || { by_country: {}, territories: {}, tickets_by_operator: {}, amc_by_operator: {}, competitors_by_operator: {} };
}

function findJsonCountry(countryName) {
  const master = getMasterJsonData();
  const sampleData = getSampleJsonData();
  const resolved = resolveWebsiteCountryKey(countryName) || countryName;
  const target = (resolved || '').trim().toLowerCase();

  if (master && master.countries) {
    for (const [key, cData] of Object.entries(master.countries)) {
      const name = (cData.country || key).trim().toLowerCase();
      const id = (cData.country_id || cData.iso || key).trim().toLowerCase();
      if (name === target || id === target || key.toLowerCase() === target) {
        return cData;
      }
    }
  }
  if (sampleData && sampleData.territories) {
    for (const [key, tData] of Object.entries(sampleData.territories)) {
      if (key.toLowerCase() === target || (tData.country || '').toLowerCase() === target) {
        return tData;
      }
    }
  }
  return null;
}

async function loadPostgresSampleBundleForCountry(countryName) {
  try {
    const opsRes = await query(
      `SELECT * FROM intel.sample_operators WHERE LOWER(country) = LOWER($1) ORDER BY operator ASC`,
      [countryName]
    );
    if (!opsRes.rows || opsRes.rows.length === 0) return { operators: [], tickets: {}, amc: {}, competitors: {} };

    const opKeys = opsRes.rows.map(r => r.operator_key);
    const [tRes, aRes, cRes] = await Promise.all([
      query(`SELECT * FROM intel.sample_operator_tickets WHERE operator_key = ANY($1::text[])`, [opKeys]).catch(() => ({ rows: [] })),
      query(`SELECT * FROM intel.sample_operator_amc WHERE operator_key = ANY($1::text[])`, [opKeys]).catch(() => ({ rows: [] })),
      query(`SELECT * FROM intel.sample_operator_competitors WHERE operator_key = ANY($1::text[])`, [opKeys]).catch(() => ({ rows: [] }))
    ]);

    const numOrNull = (v) => (v === null || v === undefined ? null : Number(v));
    const operators = opsRes.rows.map(r => ({
      operator: r.operator,
      country: r.country,
      region: r.region,
      kam_text: r.kam,
      gm_text: r.gm,
      data_type: r.data_type || 'Sample',
      account_type: r.account_type || 'Operator',
      is_sample_operator: String(r.data_type || '').toLowerCase() === 'sample',
      sub_base_mln: numOrNull(r.sub_base_mln),
      market_share_pct: numOrNull(r.market_share_pct),
      subscriber_growth_pct: numOrNull(r.subscriber_growth_pct),
      prepaid_postpaid: r.prepaid_postpaid || '—',
      fiveG_pct: numOrNull(r.five_g_pct),
      arpu_growth: r.arpu_growth || '—',
      arpu_growth_score: numOrNull(r.arpu_growth_score),
      revenue_growth: r.revenue_growth || 'Stable',
      revenue_growth_score: numOrNull(r.revenue_growth_score),
      profitability: r.profitability || 'Stable',
      profitability_score: numOrNull(r.profitability_score),
      capex_investment: r.capex_investment || '',
      outbound_roaming: r.outbound_roaming || '',
      outbound_roaming_score: numOrNull(r.outbound_roaming_score),
      inbound_roaming: r.inbound_roaming || '',
      inbound_roaming_score: numOrNull(r.inbound_roaming_score),
      biz_travellers_score: numOrNull(r.biz_travellers_score),
      top_roaming_countries: r.top_roaming_countries || '',
      ott_score: numOrNull(r.ott_score),
      ia_recommended_solutions: r.ia_recommended_solutions || '',
      ia_recommended_biz_model: r.ia_recommended_biz_model || '',
      financial_comments: r.financial_comments || '',
      ...(r.ia_extra && typeof r.ia_extra === 'object' ? r.ia_extra : {})
    }));

    const tickets = {};
    for (const tr of tRes.rows || []) {
      tickets[tr.operator_key] = {
        data_type: tr.data_type || 'Sample',
        total_tickets: tr.total_tickets,
        bu_risk: tr.bu_risk,
        bu_fraud: tr.bu_fraud,
        bu_roaming: tr.bu_roaming,
        bu_network_security: tr.bu_network_security,
        bu_customer_intelligence: tr.bu_customer_intelligence
      };
    }

    const amc = {};
    for (const ar of aRes.rows || []) {
      if (!amc[ar.operator_key]) amc[ar.operator_key] = [];
      amc[ar.operator_key].push({
        data_type: ar.data_type || 'Sample',
        contract_id: ar.contract_id,
        business_unit: ar.business_unit,
        client_name: ar.operator,
        outstanding_amount: Number(ar.outstanding_amount_usd) || 0,
        due_date: ar.due_date
      });
    }

    const competitors = {};
    for (const cr of cRes.rows || []) {
      if (!competitors[cr.operator_key]) competitors[cr.operator_key] = [];
      competitors[cr.operator_key].push({
        name: cr.competitor_name,
        category: cr.category,
        key_offerings: cr.key_offerings,
        versus_mobileum: cr.versus_mobileum
      });
    }

    return { operators, tickets, amc, competitors };
  } catch {
    return null; // Table may not be initialized yet; caller falls back to JSON
  }
}

/**
 * Merges base website operators (Postgres + master_telecom JSON fallback so no website operator like MTNL is ever lost)
 * with sample/real Bhavia-only operators, deduplicating cleanly by lowercase trimmed operator name.
 */
function mergeOperatorLists(primaryOps = [], jsonOps = [], sampleOps = []) {
  const byLower = new Map();

  for (const op of jsonOps || []) {
    const name = String(op.operator || op.operator_name || '').trim();
    if (!name) continue;
    byLower.set(name.toLowerCase(), { ...op, operator: name });
  }

  for (const op of primaryOps || []) {
    const name = String(op.operator || op.operator_name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const prev = byLower.get(key) || {};
    byLower.set(key, { ...prev, ...op, operator: name });
  }

  for (const sop of sampleOps || []) {
    const name = String(sop.operator || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byLower.has(key)) {
      byLower.set(key, { ...sop, operator: name });
    }
  }

  return Array.from(byLower.values()).sort((a, b) => a.operator.localeCompare(b.operator));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;

  const { country, meta } = req.query;
  const sampleData = getSampleJsonData();

  // 1. Meta request: return total countries & region lists
  if (!country || meta === 'true') {
    const master = getMasterJsonData();
    const extraInWebsiteCountries = sampleData?.metadata?.in_website_countries_count || 0;

    if (process.env.DATA_SOURCE === 'postgres') {
      try {
        const result = await query(
          `SELECT country_id, country_name, region, gdp_per_capita 
           FROM countries 
           ORDER BY country_name ASC`
        );

        if (result.rows && result.rows.length > 0) {
          let countriesList = result.rows;
          if (user.role === 'kam') {
            countriesList = countriesList.filter(c => isCountryInKamScope(user, c.country_name || c.country_id));
          }
          const regions = [...new Set(countriesList.map(c => c.region).filter(Boolean))];
          const kamOpsCount = user.role === 'kam'
            ? Object.values(getKamScope(user.kamName).operatorsByCountry).reduce((a, b) => a + b.length, 0)
            : (658 + extraInWebsiteCountries);
          return res.status(200).json({
            total_countries: countriesList.length,
            total_operators: kamOpsCount,
            regions,
            countries: countriesList
          });
        }
      } catch (err) {
        console.warn('DB query failed for meta, falling back to JSON:', err.message);
      }
    }

    if (master && master.countries) {
      let entries = Object.entries(master.countries);
      if (user.role === 'kam') {
        entries = entries.filter(([key, c]) => isCountryInKamScope(user, c.country || key));
      }
      const countriesList = entries.map(([key, c]) => ({
        country_id: c.country || key,
        country_name: c.country || key,
        region: c.region,
        iso: c.iso
      }));
      const regions = [...new Set(countriesList.map(c => c.region).filter(Boolean))];
      const totalOps = user.role === 'kam'
        ? Object.values(getKamScope(user.kamName).operatorsByCountry).reduce((a, b) => a + b.length, 0)
        : entries.reduce((acc, [key, c]) => {
            const sampleOpsCount = (sampleData.by_country?.[c.country || key] || []).length;
            return acc + (c.operators?.length || c.num_operators || 0) + sampleOpsCount;
          }, 0);
      return res.status(200).json({
        total_countries: countriesList.length,
        total_operators: totalOps || (user.role === 'kam' ? 0 : 658 + extraInWebsiteCountries),
        regions,
        countries: countriesList
      });
    }

    return res.status(500).json({ error: 'Failed to retrieve metadata' });
  }

  // 2. Fetch data for a specific country (or non-map territory like Aruba / Bahamas / Guam)
  const canonicalCountry = resolveWebsiteCountryKey(country) || country;
  if (user.role === 'kam' && !isCountryInKamScope(user, canonicalCountry) && !isCountryInKamScope(user, country)) {
    return res.status(403).json({ error: 'Forbidden: country is outside your KAM scope' });
  }

  const jsonCountry = findJsonCountry(canonicalCountry) || findJsonCountry(country);
  const sampleOpsFromJson = (sampleData.by_country?.[canonicalCountry] || sampleData.by_country?.[country] || jsonCountry?.operators || []).filter(
    op => sampleData.by_country?.[canonicalCountry] || jsonCountry?.on_map === false
  );

  if (process.env.DATA_SOURCE === 'postgres') {
    try {
      const countryResult = await query(
        `SELECT * FROM countries 
         WHERE LOWER(country_name) = LOWER($1) OR LOWER(country_id) = LOWER($1)`,
        [canonicalCountry]
      );

      const pgSampleBundle = await loadPostgresSampleBundleForCountry(canonicalCountry);
      const sampleOps = pgSampleBundle ? pgSampleBundle.operators : sampleOpsFromJson;

      if (countryResult.rows && countryResult.rows.length > 0) {
        const countryRow = countryResult.rows[0];
        const operatorsResult = await query(
          `SELECT * FROM operators 
           WHERE LOWER(country_id) = LOWER($1) 
           ORDER BY operator_name ASC`,
          [countryRow.country_id]
        );

        const operators = operatorsResult.rows || [];
        const operatorIds = operators.map(op => op.operator_id).filter(Boolean);

        let financials = [];
        if (operatorIds.length > 0) {
          const financialsResult = await query(
            `SELECT * FROM operator_financials_5y 
             WHERE operator_id = ANY($1::int[]) 
             ORDER BY year DESC`,
            [operatorIds]
          );
          financials = financialsResult.rows;
        }

        const mergedCountry = {
          ...(jsonCountry || {}),
          ...countryRow,
          country: countryRow.country_name || countryRow.country_id
        };

        const mergedPostgresOps = operators.map(op => {
          if (op.impact_analysis && typeof op.impact_analysis === 'object') {
            return { ...op.impact_analysis, ...op, operator: op.operator_name || op.operator };
          }
          return { ...op, operator: op.operator_name || op.operator };
        });

        // Always merge jsonCountry.operators so operators missing in Postgres (e.g. MTNL) are never dropped!
        let finalOps = mergeOperatorLists(
          mergedPostgresOps,
          jsonCountry?.on_map === false ? [] : (jsonCountry?.operators || []),
          sampleOps
        );

        if (user.role === 'kam') {
          const targetCountryName = mergedCountry.country || canonicalCountry;
          finalOps = finalOps.filter(op => isOperatorInKamScope(user, targetCountryName, op.operator));
        }

        const allowedKeys = new Set(finalOps.map(o => makeOperatorKey(mergedCountry.country || canonicalCountry, o.operator)));
        const filterObjByKey = (obj) => {
          const out = {};
          for (const [k, v] of Object.entries(obj || {})) {
            if (allowedKeys.has(k)) out[k] = v;
          }
          return out;
        };

        return res.status(200).json({
          country: { ...mergedCountry, num_operators: finalOps.length },
          operators: finalOps,
          financials,
          tickets_by_operator: filterObjByKey(pgSampleBundle ? pgSampleBundle.tickets : sampleData.tickets_by_operator),
          amc_by_operator: filterObjByKey(pgSampleBundle ? pgSampleBundle.amc : sampleData.amc_by_operator),
          competitors_by_operator: filterObjByKey(pgSampleBundle ? pgSampleBundle.competitors : sampleData.competitors_by_operator)
        });
      }
    } catch (err) {
      console.warn(`DB fetch failed for country '${country}', attempting JSON fallback:`, err.message);
    }
  }

  // JSON fallback (or territory in sample_operators.json)
  if (jsonCountry) {
    let ops = mergeOperatorLists(
      [],
      jsonCountry.on_map === false ? [] : (jsonCountry.operators || []),
      sampleOpsFromJson
    );
    const targetName = jsonCountry.country || canonicalCountry;
    if (user.role === 'kam') {
      ops = ops.filter(op => isOperatorInKamScope(user, targetName, op.operator));
    }
    const allowedKeys = new Set(ops.map(o => makeOperatorKey(targetName, o.operator)));
    const filterObjByKey = (obj) => {
      const out = {};
      for (const [k, v] of Object.entries(obj || {})) {
        if (allowedKeys.has(k)) out[k] = v;
      }
      return out;
    };

    return res.status(200).json({
      country: { ...jsonCountry, num_operators: ops.length },
      operators: ops,
      financials: [],
      tickets_by_operator: filterObjByKey(sampleData.tickets_by_operator),
      amc_by_operator: filterObjByKey(sampleData.amc_by_operator),
      competitors_by_operator: filterObjByKey(sampleData.competitors_by_operator)
    });
  }

  return res.status(404).json({ error: `Country '${country}' not found` });
}
