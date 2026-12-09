import fs from 'fs';
import path from 'path';
import XLSX from 'xlsx';
import { fileURLToPath } from 'url';
import { createSeededRng } from '../shared/planGenerator.js';
import { makeOperatorKey } from '../src/utils/operatorKey.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const KAM_MASTER_PATH = path.resolve(ROOT_DIR, 'src', 'data', 'kam_master.json');
const MASTER_TELECOM_PATH = path.resolve(ROOT_DIR, 'src', 'data', 'master_telecom.json');
const MACRO_CACHE_PATH = path.resolve(ROOT_DIR, 'data-cache', 'macro.json');
const EXCEL_OUT_PATH = path.resolve(ROOT_DIR, 'data-source', 'sample_operator_data.xlsx');
const JSON_OUT_PATH = path.resolve(ROOT_DIR, 'src', 'data', 'sample_operators.json');
const PUBLIC_JSON_OUT_PATH = path.resolve(ROOT_DIR, 'public', 'data', 'sample_operators.json');
const REVIEW_MD_PATH = path.resolve(ROOT_DIR, 'sample_data_review.md');

// Clear non-telecom enterprise / vendor / IoT platform / insurance accounts
const ENTERPRISE_EXACT_SET = new Set([
  'Nokia Siemens Networks India',
  'Ericsson (Thailand) Limited',
  'Huawei Services (Hong Kong) Co., Ltd.',
  'Mavenir Systems USA',
  'Keysight Technologies USA',
  'GIESECKE + DEVRIENT MOBILE SECURITY TCD IBERIA SL',
  'Fidelidade',
  'Microsoft USA',
  'Akamai Technologies (FLEX) USA',
  'Popcorn Labs, Inc.',
  'TeleSign Corporation',
  'TNSI USA',
  'PT ARGA SOLUSI TECHNOLOGIES',
  'Systegra Technologies Ltd',
  'Multibyte Info Technology Hong Kong',
  '263.com',
  'INVERS Germany',
  'EIOTCLUB TECHNOLOGY CO., LIMITED',
  'Quectel Connectivity Solutions',
  'Monogoto Israel',
  'Flo Live Cyprus',
  'Aeris Communications USA',
  'Kore Wireless USA',
  'Wireless Maritime Services USA',
  'Narayana OU Estonia',
  'Viaota UAB Lithuania',
  'Links Field Networks Limited',
  'SORTech Brazil',
  'Baud Telecom Saudi Arabia',
  'Syniverse USA',
  'ABR Telecom',
  'Rakuten Symphony Singapore'
].map(s => s.toLowerCase()));

function classifyAccountType(operatorName) {
  const low = String(operatorName || '').trim().toLowerCase();
  if (ENTERPRISE_EXACT_SET.has(low)) return 'Enterprise';
  if (/(nokia|ericsson|huawei|mavenir|keysight|microsoft|akamai|giesecke|fidelidade|eiotclub|quectel|invers|telesign|syniverse|monogoto|popcorn|sorTech|systegra|solusi|multibyte|rakuten symphony)/i.test(low)) {
    return 'Enterprise';
  }
  return 'Operator';
}

function enterpriseReason(operatorName) {
  const low = String(operatorName || '').toLowerCase();
  if (/(nokia|ericsson|huawei|mavenir|keysight|giesecke|rakuten symphony)/.test(low)) return 'Telecom equipment / software / security vendor';
  if (/(fidelidade)/.test(low)) return 'Insurance & financial services enterprise';
  if (/(microsoft|akamai|popcorn|263\.com|systegra|multibyte|solusi|sortech|baud)/.test(low)) return 'Cloud, IT integration, or enterprise software/comms';
  if (/(eiotclub|quectel|invers|monogoto|flo live|aeris|kore|wireless maritime|links field|narayana|viaota)/.test(low)) return 'IoT / M2M / specialized enterprise connectivity platform';
  if (/(telesign|tnsi|syniverse|abr telecom)/.test(low)) return 'CPaaS / clearinghouse / telecom ecosystem enterprise';
  return 'Non-MNO enterprise account';
}

function randFloat(rng, min, max, decimals = 1) {
  const v = min + rng() * (max - min);
  return Number(v.toFixed(decimals));
}

function randInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const REGION_ROAMING_CORRIDORS = {
  MENA: 'UAE, Saudi Arabia, UK, Egypt, India',
  Europe: 'Germany, France, UK, Spain, USA',
  APAC: 'Singapore, Japan, Australia, China, USA',
  LATAM: 'USA, Spain, Brazil, Mexico, Canada',
  Africa: 'South Africa, UAE, UK, France, Kenya'
};

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readExistingRealRows() {
  const realOps = new Map(); // key -> row
  const realTickets = new Map();
  const realAmc = new Map(); // key -> [rows]
  const realComps = new Map(); // key -> [rows]

  if (!fs.existsSync(EXCEL_OUT_PATH)) {
    return { realOps, realTickets, realAmc, realComps };
  }

  try {
    const wb = XLSX.readFile(EXCEL_OUT_PATH);
    const readSheet = (name) => wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }) : [];

    for (const r of readSheet('Operators_Profile')) {
      if (String(r['Data Type'] || '').trim().toLowerCase() === 'real') {
        const key = makeOperatorKey(r['Country'], r['Operator']);
        realOps.set(key, r);
      }
    }
    for (const r of readSheet('Support_Tickets')) {
      if (String(r['Data Type'] || '').trim().toLowerCase() === 'real') {
        const key = makeOperatorKey(r['Country'], r['Operator']);
        realTickets.set(key, r);
      }
    }
    for (const r of readSheet('AMC_Contracts')) {
      if (String(r['Data Type'] || '').trim().toLowerCase() === 'real') {
        const key = makeOperatorKey(r['Country'], r['Operator']);
        if (!realAmc.has(key)) realAmc.set(key, []);
        realAmc.get(key).push(r);
      }
    }
    for (const r of readSheet('Competitors')) {
      if (String(r['Data Type'] || '').trim().toLowerCase() === 'real') {
        const key = makeOperatorKey(r['Country'], r['Operator']);
        if (!realComps.has(key)) realComps.set(key, []);
        realComps.get(key).push(r);
      }
    }
  } catch (err) {
    console.warn('[build:sample] Warning reading existing Excel (starting fresh):', err.message);
  }

  return { realOps, realTickets, realAmc, realComps };
}

function buildOperatorFromExcelRow(row) {
  let iaExtra = {};
  try {
    if (row['IA Extra JSON']) iaExtra = JSON.parse(row['IA Extra JSON']);
  } catch {}
  const numOrNull = (v) => (v === '' || v === null || v === undefined || v === '—') ? null : Number(v);
  return {
    operator: String(row['Operator']),
    country: String(row['Country']),
    region: String(row['Region'] || ''),
    kam_text: String(row['KAM'] || ''),
    gm_text: String(row['GM'] || ''),
    data_type: String(row['Data Type'] || 'Real'),
    account_type: String(row['Account Type'] || 'Operator'),
    is_sample_operator: String(row['Data Type'] || '').toLowerCase() === 'sample',
    sub_base_mln: numOrNull(row['Sub Base (M)']),
    market_share_pct: numOrNull(row['Market Share (%)']),
    subscriber_growth_pct: numOrNull(row['Sub Growth (%)']),
    prepaid_postpaid: row['Prepaid / Postpaid'] || '—',
    fiveG_pct: numOrNull(row['5G (%)']),
    arpu_growth: row['ARPU Growth'] || '—',
    arpu_growth_score: numOrNull(row['ARPU Score']),
    revenue_growth: row['Revenue Growth'] || 'Stable',
    revenue_growth_score: numOrNull(row['Revenue Score']),
    profitability: row['Profitability'] || 'Stable',
    profitability_score: numOrNull(row['Profitability Score']),
    capex_investment: row['CapEx Investment'] || 'Selective Modernization',
    financial_comments: row['Financial Comments'] || 'Sourced internal operator record.',
    outbound_roaming: row['Outbound Roaming'] || 'Moderate',
    outbound_roaming_score: numOrNull(row['Outbound Score']),
    inbound_roaming: row['Inbound Roaming'] || 'Moderate',
    inbound_roaming_score: numOrNull(row['Inbound Score']),
    biz_travellers: row['Biz Travellers'] || 'Moderate',
    biz_travellers_score: numOrNull(row['Biz Travellers Score']),
    top_roaming_countries: row['Top Roaming Countries'] || 'Regional corridors',
    ott_intl_calls: row['OTT Context'] || 'Standard OTT voice/messaging',
    ott_score: numOrNull(row['OTT Score']),
    roaming_comments: row['Roaming Comments'] || '',
    regulations: row['Regulations'] || '',
    regulation_impact: row['Regulation Impact'] || '',
    regulation_comments: row['Regulation Comments'] || '',
    key_events: row['Key Events'] || '',
    event_month: row['Event Month'] || '',
    event_impact: row['Event Impact'] || '',
    ia_recommended_solutions: row['Recommended Solutions'] || '',
    ia_recommended_biz_model: row['Recommended Biz Model'] || '',
    ...iaExtra
  };
}

function generateSampleOperatorRecord(entry, countryCtx, macroCountry) {
  const { country, operator, region, kam_text, gm_text, on_website_country_list } = entry;
  const opKey = makeOperatorKey(country, operator);
  const rng = createSeededRng(opKey);
  const accountType = classifyAccountType(operator);
  const isEnterprise = accountType === 'Enterprise';

  // Country sizing anchors from master_telecom.json + macro.json
  const smallIslandFallback = /^(Aruba|Bahamas|Guam)$/i.test(country) ? randFloat(rng, 0.12, 0.45, 2) : null;
  const existingOps = countryCtx?.operators || [];
  const totalExistingSubs = existingOps.reduce((acc, o) => acc + (Number(o.sub_base_mln) || 0), 0);
  const countryMobileUsersM = Number(macroCountry?.mobile_users_mln?.value) || (totalExistingSubs > 0 ? totalExistingSubs : (smallIslandFallback || randFloat(rng, 2.5, 45.0, 1)));
  const avg5g = Number(countryCtx?.stats?.avg_5g) || (Number(macroCountry?.gdp_per_capita_usd?.value) > 25000 ? 48 : 18);
  const gdpPc = Number(macroCountry?.gdp_per_capita_usd?.value) || 12000;
  const roamingCorridors = REGION_ROAMING_CORRIDORS[region] || 'USA, UK, UAE, Germany, Singapore';

  let subBaseMln = null;
  let marketSharePct = null;
  let subGrowthPct = null;
  let prepaidPostpaid = '—';
  let fiveGPct = null;
  let arpuGrowth = '—';
  let arpuScore = null;

  if (!isEnterprise) {
    // Realistic niche/challenger/regional operator sizing (2%–18% of country mobile market)
    const shareFactor = randFloat(rng, 2.5, 16.5, 1);
    marketSharePct = shareFactor;
    subBaseMln = Number(Math.max(0.01, (countryMobileUsersM * (shareFactor / 100))).toFixed(2));
    if (subBaseMln > 85) subBaseMln = randFloat(rng, 8.0, 45.0, 1);
    subGrowthPct = randFloat(rng, -0.5, 6.2, 1);
    const prePct = gdpPc > 25000 ? randInt(rng, 18, 45) : randInt(rng, 58, 86);
    prepaidPostpaid = prePct >= 50 ? `${prePct}% Pre` : `${100 - prePct}% Post`;
    fiveGPct = Math.min(92, Math.max(5, Math.round(avg5g + randInt(rng, -12, 14))));
    arpuScore = pick(rng, [2, 3, 3, 4]);
    arpuGrowth = arpuScore >= 4 ? 'Increasing' : arpuScore === 3 ? 'Stable' : 'Pressure';
  }

  const revScore = pick(rng, [3, 3, 4, 4]);
  const revGrowth = revScore >= 4 ? 'Increasing' : 'Stable';
  const profScore = pick(rng, [3, 3, 4]);
  const profText = profScore >= 4 ? 'Up' : 'Stable';

  const outboundScore = isEnterprise ? pick(rng, [2, 3, 4]) : pick(rng, [2, 3, 4, 5]);
  const inboundScore = isEnterprise ? pick(rng, [2, 3]) : pick(rng, [2, 3, 4]);
  const bizScore = isEnterprise ? pick(rng, [3, 4]) : pick(rng, [2, 3, 4]);
  const ottScore = isEnterprise ? 2 : pick(rng, [2, 3, 4]);

  const solutionsPool = isEnterprise
    ? ['Signalling Security', 'eSIM Enablement & Testing', 'Active Roaming Testing', 'RAID 9 – Fraud Management']
    : ['Steering of Roaming (SoR)', 'Roaming DNA', 'RAID 9 – Fraud Management', 'Revenue & Provisioning Assurance', 'Signalling Security', '5G Active Testing'];

  const s1 = solutionsPool[Math.floor(rng() * solutionsPool.length)];
  const s2 = solutionsPool.filter(s => s !== s1)[Math.floor(rng() * (solutionsPool.length - 1))];
  const recommendedSolutions = `${s1}, ${s2}`;

  const bizModel = isEnterprise
    ? pick(rng, ['Enterprise SaaS – Security & Testing', 'Managed Connectivity SaaS'])
    : (gdpPc > 22000 ? 'SaaS – Tier-1 / Challenger' : 'Managed Services / Hybrid License');

  const capexPlan = isEnterprise
    ? pick(rng, ['Cloud security & enterprise API expansion', 'IoT / global connectivity platform modernization'])
    : pick(rng, ['5G core & wholesale roaming modernization', 'Core network & digital BSS upgrade']);

  const mobileumServicesText = isEnterprise
    ? `[1] ${s1.toUpperCase()}\n    -> Category: Enterprise / B2B Platform. Sample baseline profile for ${operator} (${country}).\n[2] ${s2.toUpperCase()}\n    -> Category: Assurance & Security. Sample expansion focus for 2027.`
    : `[1] ${s1.toUpperCase()}\n    -> Category: Mobileum Strategic Fit. Sample baseline for ${operator} (${country}).\n[2] ${s2.toUpperCase()}\n    -> Category: Network & Roaming Value. Sample expansion focus for 2027.`;

  const opRecord = {
    operator,
    country,
    on_website_country_list: Boolean(on_website_country_list),
    region,
    kam_text,
    gm_text,
    data_type: 'Sample',
    account_type: accountType,
    is_sample_operator: true,
    sub_base_mln: subBaseMln,
    market_share_pct: marketSharePct,
    subscriber_growth_pct: subGrowthPct,
    prepaid_postpaid: prepaidPostpaid,
    arpu_growth: arpuGrowth,
    arpu_growth_score: arpuScore,
    fiveG_pct: fiveGPct,
    revenue_growth: revGrowth,
    revenue_growth_score: revScore,
    profitability: profText,
    profitability_score: profScore,
    capex_investment: capexPlan,
    financial_comments: `Sample estimate (${accountType}) anchored to ${country} market baseline.`,
    outbound_roaming: isEnterprise ? 'B2B / Global Connectivity' : (outboundScore >= 4 ? 'High – regional & business travel' : 'Moderate – growing outbound corridors'),
    outbound_roaming_score: outboundScore,
    inbound_roaming: isEnterprise ? 'Enterprise API / Platform traffic' : (inboundScore >= 4 ? 'Growing – business & tourism' : 'Moderate – seasonal'),
    inbound_roaming_score: inboundScore,
    biz_travellers: bizScore >= 4 ? 'High enterprise segment' : 'Moderate enterprise presence',
    biz_travellers_score: bizScore,
    top_roaming_countries: roamingCorridors,
    ott_intl_calls: isEnterprise ? 'Enterprise cloud & API messaging' : 'Standard OTT voice & messaging',
    ott_score: ottScore,
    roaming_comments: `Sample account intelligence profile (${accountType}).`,
    regulations: `National telecom & data compliance framework in ${country} (Sample baseline)`,
    regulation_impact: 'Neutral – standard regulatory oversight',
    regulation_comments: `Sample regulatory context for ${country}.`,
    key_events: isEnterprise ? 'Enterprise SaaS & IoT deployments: Ongoing' : 'Seasonal travel & roaming spikes: Q2-Q4',
    event_month: 'Varies – seasonal peaks',
    event_impact: 'Moderate – seasonal traffic variance',
    ia_recommended_solutions: recommendedSolutions,
    ia_recommended_biz_model: bizModel,
    ia_financials: `Rev: ${revGrowth} | Profit: ${profText} (Sample)`,
    ia_need_ms_financial: isEnterprise ? 'Low MS Need – Enterprise API' : pick(rng, ['Medium MS Need', 'High MS Need']),
    ia_need_ms_technical: pick(rng, ['Medium MS Need', 'Low MS Need – Modern Stack']),
    ia_scope_of_ms: bizModel,
    ia_outbound_impact: outboundScore >= 4 ? 'High' : 'Moderate',
    ia_inbound_impact: inboundScore >= 4 ? 'Growing' : 'Moderate',
    ia_arpu_impact: isEnterprise ? '—' : arpuGrowth,
    ia_sub_base_growth: isEnterprise ? '—' : (subGrowthPct > 2 ? 'Growing' : 'Stable'),
    ia_apps: 'Moderate OTT Substitution Risk',
    ia_rev_growth: revGrowth,
    ia_profitability: profText,
    ia_future_investment: `Good Fit – ${s1}`,
    ia_satisfaction: 'Medium Satisfaction – Sample Baseline',
    ia_approach_replace: isEnterprise ? 'Evaluate: Enterprise SaaS / API Partnership' : 'Evaluate: License or Managed Services',
    mobileum_services_text: mobileumServicesText,
    ia_bu_gaps: `${s1}, ${s2}`
  };

  // Tickets (12M sample)
  const riskT = randInt(rng, 2, 18);
  const fraudT = randInt(rng, 3, 22);
  const roamT = randInt(rng, 4, 24);
  const netT = randInt(rng, 1, 14);
  const ciT = randInt(rng, 1, 12);
  const ticketsRecord = {
    data_type: 'Sample',
    country,
    operator,
    account_type: accountType,
    total_tickets: riskT + fraudT + roamT + netT + ciT,
    bu_risk: riskT,
    bu_fraud: fraudT,
    bu_roaming: roamT,
    bu_network_security: netT,
    bu_customer_intelligence: ciT
  };

  // AMC contracts (1-2 contracts)
  const amcCount = isEnterprise ? 1 : randInt(rng, 1, 2);
  const amcBus = ['Roaming Management', 'Risk & Fraud (RAID 9)', 'Network Security', 'Active Testing'];
  const amcRecords = [];
  for (let i = 0; i < amcCount; i++) {
    amcRecords.push({
      data_type: 'Sample',
      country,
      operator,
      contract_id: `AMC-SMPL-${opKey.slice(0, 8).toUpperCase()}-${i + 1}`,
      business_unit: amcBus[(Math.floor(rng() * amcBus.length) + i) % amcBus.length],
      outstanding_amount_usd: randInt(rng, 60, 280) * 1000,
      due_date: `2027-${String(randInt(rng, 6, 12)).padStart(2, '0')}-${String(randInt(rng, 10, 28)).padStart(2, '0')}`
    });
  }

  // Competitors (strictly anonymous Competitor A / B, Product Alpha / Beta)
  const competitorRecords = [
    {
      data_type: 'Sample',
      country,
      operator,
      name: 'Competitor A',
      category: 'Direct Competitor',
      key_offerings: `Product Alpha — Legacy assurance and clearing footprint (${accountType} sample).`,
      versus_mobileum: `Mobileum leads with ${s1} and unified cloud-native analytics.`
    },
    {
      data_type: 'Sample',
      country,
      operator,
      name: 'Competitor B',
      category: 'Direct Competitor',
      key_offerings: `Product Beta — Point testing and signaling probes (${accountType} sample).`,
      versus_mobileum: `Mobileum provides end-to-end automation and integrated security controls.`
    }
  ];

  return { opRecord, ticketsRecord, amcRecords, competitorRecords };
}

function opToExcelRow(op) {
  const iaExtra = {
    biz_travellers: op.biz_travellers,
    ott_intl_calls: op.ott_intl_calls,
    roaming_comments: op.roaming_comments,
    regulations: op.regulations,
    regulation_impact: op.regulation_impact,
    regulation_comments: op.regulation_comments,
    key_events: op.key_events,
    event_month: op.event_month,
    event_impact: op.event_impact,
    ia_financials: op.ia_financials,
    ia_need_ms_financial: op.ia_need_ms_financial,
    ia_need_ms_technical: op.ia_need_ms_technical,
    ia_scope_of_ms: op.ia_scope_of_ms,
    ia_outbound_impact: op.ia_outbound_impact,
    ia_inbound_impact: op.ia_inbound_impact,
    ia_arpu_impact: op.ia_arpu_impact,
    ia_sub_base_growth: op.ia_sub_base_growth,
    ia_apps: op.ia_apps,
    ia_rev_growth: op.ia_rev_growth,
    ia_profitability: op.ia_profitability,
    ia_future_investment: op.ia_future_investment,
    ia_satisfaction: op.ia_satisfaction,
    ia_approach_replace: op.ia_approach_replace,
    mobileum_services_text: op.mobileum_services_text,
    ia_bu_gaps: op.ia_bu_gaps
  };

  return {
    'Data Type': op.data_type,
    'Account Type': op.account_type,
    'Country': op.country,
    'Region': op.region,
    'Operator': op.operator,
    'KAM': op.kam_text,
    'GM': op.gm_text,
    'Sub Base (M)': op.sub_base_mln === null ? '—' : op.sub_base_mln,
    'Market Share (%)': op.market_share_pct === null ? '—' : op.market_share_pct,
    'Sub Growth (%)': op.subscriber_growth_pct === null ? '—' : op.subscriber_growth_pct,
    'Prepaid / Postpaid': op.prepaid_postpaid,
    '5G (%)': op.fiveG_pct === null ? '—' : op.fiveG_pct,
    'ARPU Growth': op.arpu_growth,
    'ARPU Score': op.arpu_growth_score === null ? '—' : op.arpu_growth_score,
    'Revenue Growth': op.revenue_growth,
    'Revenue Score': op.revenue_growth_score,
    'Profitability': op.profitability,
    'Profitability Score': op.profitability_score,
    'CapEx Investment': op.capex_investment,
    'Outbound Roaming': op.outbound_roaming,
    'Outbound Score': op.outbound_roaming_score,
    'Inbound Roaming': op.inbound_roaming,
    'Inbound Score': op.inbound_roaming_score,
    'Biz Travellers Score': op.biz_travellers_score,
    'Top Roaming Countries': op.top_roaming_countries,
    'OTT Score': op.ott_score,
    'Recommended Solutions': op.ia_recommended_solutions,
    'Recommended Biz Model': op.ia_recommended_biz_model,
    'Financial Comments': op.financial_comments,
    'IA Extra JSON': JSON.stringify(iaExtra)
  };
}

export function generateAllSampleOperatorData() {
  const kamMaster = readJsonSafe(KAM_MASTER_PATH, null);
  const masterTelecom = readJsonSafe(MASTER_TELECOM_PATH, { countries: {} });
  const macroData = readJsonSafe(MACRO_CACHE_PATH, { countries: {}, nameToIso3: {} });

  if (!kamMaster) {
    throw new Error('src/data/kam_master.json not found. Run npm run build:kam first.');
  }

  const kamOnlyEntries = Object.values(kamMaster.kam_only_operators || {})
    .sort((a, b) => a.country.localeCompare(b.country) || a.operator.localeCompare(b.operator));

  // Preserve any rows marked "Real" in existing sample_operator_data.xlsx
  const { realOps, realTickets, realAmc, realComps } = readExistingRealRows();

  const excelOpRows = [];
  const excelTicketRows = [];
  const excelAmcRows = [];
  const excelCompRows = [];

  const byCountry = {};
  const territories = {};
  const ticketsByOp = {};
  const amcByOp = {};
  const competitorsByOp = {};
  const reviewOperators = [];
  const reviewEnterprise = [];

  let realPreservedCount = 0;
  let sampleGeneratedCount = 0;

  const processedKeys = new Set();

  for (const entry of kamOnlyEntries) {
    const key = makeOperatorKey(entry.country, entry.operator);
    processedKeys.add(key);

    const countryCtx = masterTelecom.countries?.[entry.country] || null;
    const iso3 = String(countryCtx?.iso || macroData.nameToIso3?.[entry.country] || '').toUpperCase();
    const macroCountry = macroData.countries?.[iso3] || null;

    const generated = generateSampleOperatorRecord(entry, countryCtx, macroCountry);

    let opObj;
    if (realOps.has(key)) {
      const realRow = realOps.get(key);
      // Always keep authoritative KAM, GM, Country, Region from KAM master
      opObj = buildOperatorFromExcelRow({
        ...realRow,
        Country: entry.country,
        Region: entry.region,
        KAM: entry.kam_text,
        GM: entry.gm_text
      });
      excelOpRows.push(opToExcelRow(opObj));
      realPreservedCount++;
    } else {
      opObj = generated.opRecord;
      excelOpRows.push(opToExcelRow(opObj));
      sampleGeneratedCount++;
    }

    if (realTickets.has(key)) {
      const rt = realTickets.get(key);
      excelTicketRows.push(rt);
      ticketsByOp[key] = {
        data_type: 'Real',
        total_tickets: Number(rt['Total Tickets (12M)']) || 0,
        bu_risk: Number(rt['Risk Tickets']) || 0,
        bu_fraud: Number(rt['Fraud Tickets']) || 0,
        bu_roaming: Number(rt['Roaming Tickets']) || 0,
        bu_network_security: Number(rt['Network Security Tickets']) || 0,
        bu_customer_intelligence: Number(rt['Customer Intelligence Tickets']) || 0
      };
    } else {
      const t = generated.ticketsRecord;
      excelTicketRows.push({
        'Data Type': 'Sample',
        'Country': t.country,
        'Operator': t.operator,
        'Account Type': t.account_type,
        'Total Tickets (12M)': t.total_tickets,
        'Risk Tickets': t.bu_risk,
        'Fraud Tickets': t.bu_fraud,
        'Roaming Tickets': t.bu_roaming,
        'Network Security Tickets': t.bu_network_security,
        'Customer Intelligence Tickets': t.bu_customer_intelligence
      });
      ticketsByOp[key] = t;
    }

    if (realAmc.has(key)) {
      const rList = realAmc.get(key);
      excelAmcRows.push(...rList);
      amcByOp[key] = rList.map(r => ({
        data_type: 'Real',
        contract_id: r['Contract ID'],
        business_unit: r['Business Unit'],
        client_name: r['Operator'],
        outstanding_amount: Number(r['Outstanding Amount (USD)']) || 0,
        due_date: String(r['Due Date'] || '')
      }));
    } else {
      for (const a of generated.amcRecords) {
        excelAmcRows.push({
          'Data Type': 'Sample',
          'Country': a.country,
          'Operator': a.operator,
          'Contract ID': a.contract_id,
          'Business Unit': a.business_unit,
          'Outstanding Amount (USD)': a.outstanding_amount_usd,
          'Due Date': a.due_date
        });
      }
      amcByOp[key] = generated.amcRecords.map(a => ({
        data_type: 'Sample',
        contract_id: a.contract_id,
        business_unit: a.business_unit,
        client_name: a.operator,
        outstanding_amount: a.outstanding_amount_usd,
        due_date: a.due_date
      }));
    }

    if (realComps.has(key)) {
      const cList = realComps.get(key);
      excelCompRows.push(...cList);
      competitorsByOp[key] = cList.map(c => ({
        name: c['Competitor Name'],
        category: c['Category'],
        key_offerings: c['Key Offerings'],
        versus_mobileum: c['Versus Mobileum']
      }));
    } else {
      for (const c of generated.competitorRecords) {
        excelCompRows.push({
          'Data Type': 'Sample',
          'Country': c.country,
          'Operator': c.operator,
          'Competitor Name': c.name,
          'Category': c.category,
          'Key Offerings': c.key_offerings,
          'Versus Mobileum': c.versus_mobileum
        });
      }
      competitorsByOp[key] = generated.competitorRecords;
    }

    if (entry.on_website_country_list && masterTelecom.countries?.[entry.country]) {
      if (!byCountry[entry.country]) byCountry[entry.country] = [];
      byCountry[entry.country].push(opObj);
    } else {
      if (!territories[entry.country]) {
        territories[entry.country] = {
          country: entry.country,
          region: entry.region,
          sub_region: entry.sub_region,
          cluster_name: 'Emerging Opportunity',
          on_map: false,
          operators: []
        };
      }
      territories[entry.country].operators.push(opObj);
    }

    if (opObj.account_type === 'Enterprise') {
      reviewEnterprise.push({ ...opObj, reason: enterpriseReason(opObj.operator) });
    } else {
      reviewOperators.push(opObj);
    }
  }

  // Also preserve any orphan "Real" rows (e.g. if user added Real rows for an operator now matched via alias)
  for (const [k, row] of realOps.entries()) {
    if (!processedKeys.has(k)) {
      excelOpRows.push(row);
    }
  }

  // Write Excel workbook atomically
  fs.mkdirSync(path.dirname(EXCEL_OUT_PATH), { recursive: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelOpRows), 'Operators_Profile');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelTicketRows), 'Support_Tickets');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelAmcRows), 'AMC_Contracts');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelCompRows), 'Competitors');
  const tmpExcel = `${EXCEL_OUT_PATH}.${process.pid}.tmp.xlsx`;
  XLSX.writeFile(wb, tmpExcel);
  fs.renameSync(tmpExcel, EXCEL_OUT_PATH);

  const jsonPayload = {
    metadata: {
      generated_at: new Date().toISOString(),
      source_kam_master: 'src/data/kam_master.json',
      source_excel: 'data-source/sample_operator_data.xlsx',
      total_new_operators: kamOnlyEntries.length,
      in_website_countries_count: Object.values(byCountry).reduce((a, b) => a + b.length, 0),
      non_website_territory_count: Object.values(territories).reduce((a, b) => a + b.operators.length, 0),
      enterprise_count: reviewEnterprise.length,
      telecom_operator_count: reviewOperators.length,
      sample_generated_count: sampleGeneratedCount,
      real_preserved_count: realPreservedCount
    },
    by_country: byCountry,
    territories,
    tickets_by_operator: ticketsByOp,
    amc_by_operator: amcByOp,
    competitors_by_operator: competitorsByOp
  };

  fs.writeFileSync(JSON_OUT_PATH, JSON.stringify(jsonPayload, null, 2), 'utf8');
  if (fs.existsSync(path.dirname(PUBLIC_JSON_OUT_PATH))) {
    fs.writeFileSync(PUBLIC_JSON_OUT_PATH, JSON.stringify(jsonPayload, null, 2), 'utf8');
  }

  // Generate sample_data_review.md
  const reviewLines = [
    '# Sample Operator Data Review',
    '',
    '> Generated for every account in Bhavia\'s KAM data that has no match on the website\'s `master_telecom.json` list.',
    '> All `KAM`, `GM`, `Country`, and `Region` values come strictly from `kam_master.json`. Only analytics and benchmark numbers are generated samples (`Data Type = Sample`).',
    '',
    `- **Total new accounts added:** ${kamOnlyEntries.length} (${jsonPayload.metadata.in_website_countries_count} in existing 192 website countries + ${jsonPayload.metadata.non_website_territory_count} in Aruba / Bahamas / Guam)`,
    '- **Classified as Enterprise (`account_type = Enterprise`):** ' + reviewEnterprise.length + ' (subscriber/5G/market-share/ARPU fields show `—`)',
    '- **Classified as Telecom Operator (`account_type = Operator`):** ' + reviewOperators.length,
    '',
    '## 1. Enterprise / Non-Telco Accounts (Review List)',
    '',
    'Fields that only apply to retail mobile operators (`Subscribers`, `Market Share`, `Sub Growth`, `Prepaid/Postpaid`, `5G %`, `ARPU`) show `—` for these accounts.',
    '',
    '| # | Country | Account Name | KAM | GM | Why Classified as Enterprise |',
    '| ---: | --- | --- | --- | --- | --- |',
    ...reviewEnterprise.map((e, i) =>
      `| ${i + 1} | ${e.country} | ${e.operator} | ${e.kam_text} | ${e.gm_text || '—'} | ${e.reason} |`
    ),
    '',
    '## 2. Telecom Operators & Carriers (Sample Data)',
    '',
    '| # | Country | Operator | KAM | GM | Sample Subs (M) | Sample Share (%) | Sample 5G (%) |',
    '| ---: | --- | --- | --- | --- | ---: | ---: | ---: |',
    ...reviewOperators.map((o, i) =>
      `| ${i + 1} | ${o.country} | ${o.operator} | ${o.kam_text} | ${o.gm_text || '—'} | ${o.sub_base_mln ?? '—'} | ${o.market_share_pct ?? '—'} | ${o.fiveG_pct ?? '—'} |`
    ),
    ''
  ];
  fs.writeFileSync(REVIEW_MD_PATH, reviewLines.join('\n'), 'utf8');

  return jsonPayload.metadata;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const meta = generateAllSampleOperatorData();
  console.log('Generated sample_operator_data.xlsx, src/data/sample_operators.json, and sample_data_review.md:');
  console.log(JSON.stringify(meta, null, 2));
}
