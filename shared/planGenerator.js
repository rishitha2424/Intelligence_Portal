import { makeOperatorKey } from '../src/utils/operatorKey.js';
import { MOBILEUM_PRODUCT_CATALOG, generateSuggestedStrategy } from '../src/config/productStrategies.js';

export const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
export const QUARTER_ORDER = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };

// Deterministic FNV-1a 32-bit hash + Mulberry32 PRNG
export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seedStr) {
  let a = hashString(String(seedStr || 'default')) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function isRealValue(v) {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  return lower !== 'nan' && lower !== 'unknown' && lower !== 'null' && lower !== 'n/a' && lower !== '—' && lower !== '-';
}

/**
 * Parses strings like "70% Pre", "62% Post", "Mix: prepaid dominant (~60% prepaid)"
 * Returns { prepaidPct, postpaidPct, isSample }
 */
export function parsePrepaidPostpaid(raw, rng) {
  if (isRealValue(raw)) {
    const str = String(raw);
    const preMatch =
      str.match(/(\d+(?:\.\d+)?)\s*%\s*pre/i) ||
      str.match(/pre(?:paid)?[^0-9%]{0,20}~?(\d+(?:\.\d+)?)\s*%/i);
    if (preMatch) {
      const pre = Math.min(100, Math.max(0, Math.round(parseFloat(preMatch[1]))));
      return { prepaidPct: pre, postpaidPct: 100 - pre, isSample: false };
    }
    const postMatch =
      str.match(/(\d+(?:\.\d+)?)\s*%\s*post/i) ||
      str.match(/post(?:paid)?[^0-9%]{0,20}~?(\d+(?:\.\d+)?)\s*%/i);
    if (postMatch) {
      const post = Math.min(100, Math.max(0, Math.round(parseFloat(postMatch[1]))));
      return { prepaidPct: 100 - post, postpaidPct: post, isSample: false };
    }
  }
  const samplePre = randInt(rng, 45, 88);
  return { prepaidPct: samplePre, postpaidPct: 100 - samplePre, isSample: true };
}

/**
 * Maps SkyGeni installed product_group names to Mobileum catalog names
 * so we don't recommend an already-installed catalog product as a net-new 2027 plan item.
 */
function mapInstalledToCatalog(installedNames) {
  const mapped = new Set();
  const rules = [
    { match: /steering|sor/i, cat: 'Steering of Roaming (SoR)' },
    { match: /icampaign|campaign|roampolicy|roaming-other|roamwallet/i, cat: 'Roaming Campaign Management' },
    { match: /roaming dna|roamer analytics|rcem/i, cat: 'Roaming DNA' },
    { match: /raid.*fraud|fraud|sim box|subscription fraud|irsf/i, cat: 'RAID 9 – Fraud Management' },
    { match: /revenue assurance|provisioning|rating validation|margin assurance|billing assurance|usage assurance|raid platform/i, cat: 'Revenue & Provisioning Assurance' },
    { match: /firewall|signalling|sigtran|ei security|security/i, cat: 'Signalling Security' },
    { match: /customer intelligence|subscriber care|explorer|tracing/i, cat: 'Customer Intelligence' },
    { match: /esim/i, cat: 'eSIM Enablement & Testing' },
    { match: /roaming hub|ipx|brg|sglr/i, cat: 'Roaming Hub & IPX' },
    { match: /global roamer|test call|icqt|active roaming/i, cat: 'Active Roaming Testing' },
    { match: /managed service/i, cat: 'Managed Services' },
    { match: /5g|ntr-5g/i, cat: '5G Active Testing' }
  ];

  for (const raw of installedNames) {
    const s = String(raw || '').trim();
    if (!s) continue;
    mapped.add(s.toLowerCase());
    for (const r of rules) {
      if (r.match.test(s)) {
        mapped.add(r.cat.toLowerCase());
      }
    }
  }
  return mapped;
}

const SAMPLE_HANDSET_MIXES = [
  '68% Android / 32% iOS',
  '74% Android / 26% iOS',
  '54% Android / 46% iOS',
  '81% Android / 19% iOS',
  '61% Android / 39% iOS'
];

const SAMPLE_COMPETITOR_ITEMS = [
  'Competitor A — Product Alpha',
  'Competitor B — Product Beta',
  'Competitor C — Product Alpha',
  'Competitor A — Product Beta',
  'Competitor B — Product Alpha'
];

/**
 * Generates a deterministic 2027 plan for any country + operator.
 * Uses real portal data wherever available and marks missing fields as sample.
 */
export function generateSamplePlan({
  countryName,
  countryData = {},
  operatorData = {},
  installedProductsReal = [],
  healthSummary = null,
  healthBusinessUnits = [],
  groupFinancials = null
}) {
  const cName = countryName || countryData?.country || 'Unknown Country';
  const opName = operatorData?.operator || 'Unknown Operator';
  const operatorKey = makeOperatorKey(cName, opName);
  const rng = createSeededRng(operatorKey);

  // 1. Country Profile (real if available in countryData, else sample)
  const popReal = typeof countryData?.population_mln === 'number' && !isNaN(countryData.population_mln);
  const penReal = typeof countryData?.mobile_penetration_pct === 'number' && !isNaN(countryData.mobile_penetration_pct);
  const ageReal = typeof countryData?.avg_age === 'number' && !isNaN(countryData.avg_age);
  const country5gVal = countryData?.stats?.avg_5g;
  const fiveGCountryReal = typeof country5gVal === 'number' && !isNaN(country5gVal);

  const countryProfile = {
    populationMln: {
      value: popReal ? Number(countryData.population_mln.toFixed(1)) : Number((randInt(rng, 30, 650) / 10).toFixed(1)),
      isSample: !popReal
    },
    mobilePenetrationPct: {
      value: penReal ? Number(countryData.mobile_penetration_pct.toFixed(1)) : Number(randInt(rng, 75, 145)),
      isSample: !penReal
    },
    avgAgeSubscribers: {
      value: ageReal ? Number(countryData.avg_age.toFixed(1)) : Number((randInt(rng, 210, 440) / 10).toFixed(1)),
      isSample: !ageReal
    },
    fiveGPenetrationPct: {
      value: fiveGCountryReal ? Number(country5gVal.toFixed(1)) : Number(randInt(rng, 10, 65)),
      isSample: !fiveGCountryReal
    }
  };

  // 2. Operator Profile (Enterprise shows '—' for MNO-only metrics; sample operators mark values as sample)
  const isEnterprise = operatorData?.account_type === 'Enterprise';
  const isSampleOperator = Boolean(operatorData?.is_sample_operator || String(operatorData?.data_type || '').toLowerCase() === 'sample');
  const shareReal = !isEnterprise && typeof operatorData?.market_share_pct === 'number' && !isNaN(operatorData.market_share_pct);
  const subsReal = !isEnterprise && typeof operatorData?.sub_base_mln === 'number' && !isNaN(operatorData.sub_base_mln);
  const op5gReal = !isEnterprise && typeof operatorData?.fiveG_pct === 'number' && !isNaN(operatorData.fiveG_pct);
  const prepaidParsed = isEnterprise
    ? { prepaidPct: '—', postpaidPct: '—', isSample: false }
    : parsePrepaidPostpaid(operatorData?.prepaid_postpaid, rng);

  const operatorProfile = isEnterprise
    ? {
        marketSharePct: { value: '—', isSample: false },
        subscribersMln: { value: '—', isSample: false },
        prepaidPct: { value: '—', isSample: false },
        postpaidPct: { value: '—', isSample: false },
        fiveGPenetrationPct: { value: '—', isSample: false },
        handsetMix: { value: '—', isSample: false }
      }
    : {
        marketSharePct: {
          value: shareReal ? Number(operatorData.market_share_pct.toFixed(1)) : randInt(rng, 12, 48),
          isSample: isSampleOperator || !shareReal
        },
        subscribersMln: {
          value: subsReal ? Number(operatorData.sub_base_mln.toFixed(1)) : Number((randInt(rng, 15, 320) / 10).toFixed(1)),
          isSample: isSampleOperator || !subsReal
        },
        prepaidPct: {
          value: prepaidParsed.prepaidPct,
          isSample: isSampleOperator || prepaidParsed.isSample
        },
        postpaidPct: {
          value: prepaidParsed.postpaidPct,
          isSample: isSampleOperator || prepaidParsed.isSample
        },
        fiveGPenetrationPct: {
          value: op5gReal ? Number(operatorData.fiveG_pct.toFixed(1)) : randInt(rng, 8, 60),
          isSample: isSampleOperator || !op5gReal
        },
        handsetMix: {
          value: pick(rng, SAMPLE_HANDSET_MIXES),
          isSample: true
        }
      };

  // 3. Financial Profile (real if available in operatorData or groupFinancials, else sample)
  const revReal = !isSampleOperator && isRealValue(operatorData?.revenue_growth);
  const profReal = (!isSampleOperator && isRealValue(operatorData?.profitability)) || (groupFinancials && typeof groupFinancials.ebitda_margin_pct === 'number');
  const arpuReal = (!isSampleOperator && isRealValue(operatorData?.arpu_growth)) || (groupFinancials && isRealValue(groupFinancials.arpu));
  const capexReal = !isSampleOperator && isRealValue(operatorData?.capex_investment);

  const financialProfile = {
    revenueGrowth: {
      value: isRealValue(operatorData?.revenue_growth) ? String(operatorData.revenue_growth) : pick(rng, ['+2.8% YoY (sample)', '+4.1% YoY (sample)', '+1.5% YoY (sample)', 'Flat +0.6% (sample)']),
      isSample: !revReal
    },
    profitGrowth: {
      value: isRealValue(operatorData?.profitability)
        ? String(operatorData.profitability)
        : (groupFinancials && typeof groupFinancials.ebitda_margin_pct === 'number'
            ? `EBITDA Margin ${groupFinancials.ebitda_margin_pct}% (${groupFinancials.fy || 'Reported'})`
            : pick(rng, ['+3.2% EBITDA YoY', '+1.9% Margin Stable', '+4.5% Profit Growth'])),
      isSample: !profReal
    },
    arpuIncrease: {
      value: isEnterprise
        ? '—'
        : isRealValue(operatorData?.arpu_growth)
          ? String(operatorData.arpu_growth)
          : (groupFinancials && isRealValue(groupFinancials.arpu)
              ? `ARPU ${groupFinancials.arpu}`
              : pick(rng, ['+1.8% YoY', 'Marginal Up (+0.9%)', 'Flat (5G uplift target)'])),
      isSample: isEnterprise ? false : !arpuReal
    },
    capexPlan: {
      value: isRealValue(operatorData?.capex_investment) ? String(operatorData.capex_investment) : pick(rng, ['5G Core & OSS Modernization', 'Network Expansion & Automation', 'Cloud-Native Core Upgrade']),
      isSample: !capexReal
    }
  };

  // 4. Product Landscape
  const cleanRealInstalled = Array.from(new Set((installedProductsReal || []).map(p => String(p).trim()).filter(Boolean)));
  const hasRealInstalled = cleanRealInstalled.length > 0;
  let installedProducts;
  if (hasRealInstalled) {
    installedProducts = cleanRealInstalled;
  } else {
    const shuffled = [...MOBILEUM_PRODUCT_CATALOG].sort(() => rng() - 0.5);
    const numInstalled = randInt(rng, 2, 3);
    installedProducts = shuffled.slice(0, numInstalled);
  }

  // Pick 2 to 4 planned products from the catalog that are NOT already installed
  const installedSet = mapInstalledToCatalog(installedProducts);
  const notInstalledCatalog = MOBILEUM_PRODUCT_CATALOG.filter(
    prod => !installedSet.has(prod.toLowerCase())
  );
  const candidatePool = notInstalledCatalog.length >= 2
    ? notInstalledCatalog
    : MOBILEUM_PRODUCT_CATALOG.filter(p => !installedProducts.includes(p));
  const finalPool = candidatePool.length >= 2 ? candidatePool : [...MOBILEUM_PRODUCT_CATALOG];

  const shuffledPool = [...finalPool].sort(() => rng() - 0.5);
  const numPlanned = Math.min(finalPool.length, randInt(rng, 2, 4));

  // Spread across Q1-Q4 deterministically
  const quarterRotation = [...QUARTERS].sort(() => rng() - 0.5);

  const plannedProducts = shuffledPool.slice(0, numPlanned).map((product, idx) => {
    const valueM = Number(((randInt(rng, 4, 30)) / 10).toFixed(1)); // 0.4M to 3.0M
    const winStep = randInt(rng, 6, 14); // 6*5=30% to 14*5=70%
    const winProbability = winStep * 5;
    const quarter = quarterRotation[idx % QUARTERS.length];
    const priority = valueM >= 2.0 ? 'High' : valueM >= 1.1 ? 'Medium' : 'Low';
    const kamOwner = rng() < 0.5 ? 'KAM 1' : 'KAM 2';
    const strategyText = generateSuggestedStrategy(opName, product, quarter);

    return {
      id: `pp_${operatorKey}_${idx + 1}`,
      product,
      valueM,
      winProbability,
      quarter,
      priority,
      kamOwner,
      strategyText,
      strategyEdited: false,
      rtpStatus: 'Not Requested',
      engagementType: product === 'Managed Services' ? 'Managed Services' : 'Product'
    };
  });

  // Sort planned products by quarter order initially
  plannedProducts.sort((a, b) => (QUARTER_ORDER[a.quarter] || 9) - (QUARTER_ORDER[b.quarter] || 9));

  // Competitor products: ONLY placeholders ("Competitor A/B/C" and "Product Alpha/Beta")
  const compCount = randInt(rng, 2, 3);
  const competitorProducts = [...SAMPLE_COMPETITOR_ITEMS].sort(() => rng() - 0.5).slice(0, compCount);

  // 5. RFPs & Tickets (per product)
  const buTicketLookup = {};
  (healthBusinessUnits || []).forEach(bu => {
    const bName = String(bu.bu_name_or_count || '').toLowerCase();
    const tCount = bu.raw_data && typeof bu.raw_data['Total S1+S2+S3 Tickets created last 3 months'] === 'number'
      ? bu.raw_data['Total S1+S2+S3 Tickets created last 3 months']
      : null;
    if (bName && tCount !== null) {
      buTicketLookup[bName] = tCount;
    }
  });

  const matchRealTickets = (productName) => {
    const low = productName.toLowerCase();
    if (Object.keys(buTicketLookup).length === 0) return null;
    if ((low.includes('fraud') || low.includes('raid') || low.includes('assurance')) && buTicketLookup['risk'] !== undefined) {
      return buTicketLookup['risk'];
    }
    if ((low.includes('roam') || low.includes('sor') || low.includes('esim')) && buTicketLookup['roaming'] !== undefined) {
      return buTicketLookup['roaming'];
    }
    if ((low.includes('signalling') || low.includes('security') || low.includes('firewall')) && buTicketLookup['security'] !== undefined) {
      return buTicketLookup['security'];
    }
    if ((low.includes('testing') || low.includes('5g') || low.includes('customer')) && buTicketLookup['engagement & experience'] !== undefined) {
      return buTicketLookup['engagement & experience'];
    }
    return null;
  };

  const rfpProductList = Array.from(new Set([
    ...plannedProducts.map(p => p.product),
    ...installedProducts.slice(0, 4)
  ]));

  const rfpRows = rfpProductList.map(product => {
    const realT = matchRealTickets(product);
    return {
      product,
      rfps: randInt(rng, 0, 6),
      rfpsIsSample: true,
      tickets: realT !== null ? realT : randInt(rng, 0, 25),
      ticketsIsSample: realT === null
    };
  });

  const wonCount = randInt(rng, 0, 3);
  const lostCount = randInt(rng, 0, 2);
  const rfpsAndTickets = {
    rows: rfpRows,
    rfpsWonLostLastYear: `${wonCount} won / ${lostCount} lost`,
    rfpsWonLostIsSample: true,
    comments: `Active 2027 commercial scoping across ${plannedProducts.slice(0, 2).map(p => p.product).join(' and ')}; track RFP timelines quarterly.`,
    commentsIsSample: true
  };

  // Product Gaps (derived from real ia_bu_gaps if available, else from planned products)
  const productGaps = isRealValue(operatorData?.ia_bu_gaps) && !String(operatorData.ia_bu_gaps).toLowerCase().includes('assess via direct')
    ? String(operatorData.ia_bu_gaps).split('|').map(s => s.trim()).filter(Boolean)
    : plannedProducts.map(p => `${p.product} coverage gap`);

  // 8. Support Plan (text areas, placeholders only)
  const hasRealHealth = Boolean(healthSummary && typeof healthSummary.health === 'number');
  const supportPlan = {
    marketingSupport: `Co-branded executive workshops, 2027 telecom summit briefings, and solution ROI case studies tailored for ${opName}.`,
    renewals: `Track active AMC & support renewals across ${installedProducts.slice(0, 2).join(', ')}; align multi-year expansion bundle ahead of Q3.`,
    customerContacts: `VP Wholesale & Roaming (Contact 1) | Director Core Network & Security (Contact 2) | Head of Revenue Assurance (Contact 3)`,
    solutionHealth: hasRealHealth
      ? `Sourced Health Score: ${Math.round(healthSummary.health)}/100 (${healthSummary.status || 'Active'}). Continue proactive SLA reviews.`
      : `Nominal operational baseline across installed modules; schedule quarterly technical health check with ${opName} ops team.`,
    tickets: hasRealHealth && Object.keys(buTicketLookup).length > 0
      ? `Sourced 3-month BU tickets: ${Object.entries(buTicketLookup).map(([k, v]) => `${k}: ${v}`).join(', ')}.`
      : `Total sample tickets across tracked modules: ${rfpRows.reduce((s, r) => s + r.tickets, 0)}. No critical blockers flagged.`,
    isSample: !hasRealHealth
  };

  return {
    operatorKey,
    country: cName,
    operator: opName,
    region: countryData?.region || 'Global',
    planYear: 2027,
    isSample: true,
    updatedAt: null,
    countryProfile,
    operatorProfile,
    financialProfile,
    installedProducts,
    installedProductsIsSample: !hasRealInstalled,
    plannedProducts,
    competitorProducts,
    competitorProductsIsSample: true,
    rfpsAndTickets,
    productGaps,
    supportPlan
  };
}

/**
 * Computes live summary metrics and sorted strategies from a plan object.
 */
export function computePlanMetrics(plan) {
  const items = Array.isArray(plan?.plannedProducts) ? plan.plannedProducts : [];
  const totalPipeline = items.reduce((sum, item) => sum + (Number(item.valueM) || 0), 0);
  const weightedPipeline = items.reduce(
    (sum, item) => sum + ((Number(item.valueM) || 0) * ((Number(item.winProbability) || 0) / 100)),
    0
  );
  const initiativesCount = items.length;
  const highPriorityCount = items.filter(item => String(item.priority || '').toLowerCase() === 'high').length;
  const orderedStrategies = [...items].sort(
    (a, b) => (QUARTER_ORDER[a.quarter] || 9) - (QUARTER_ORDER[b.quarter] || 9)
  );
  return {
    totalPipeline: Number(totalPipeline.toFixed(2)),
    weightedPipeline: Number(weightedPipeline.toFixed(2)),
    initiativesCount,
    highPriorityCount,
    orderedStrategies
  };
}
