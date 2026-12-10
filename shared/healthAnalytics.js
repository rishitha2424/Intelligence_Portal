/**
 * Shared Customer Health Analytics normalization, cleaning, recomputation, and insights engine.
 * Works identically on server (Express + Postgres/JSON) and client (filtering, charts, reports).
 */

export const PILLAR_WEIGHTS = {
  Behavioral: 37,
  Financial: 25,
  Sentiment: 38
};

export const STATUS_COLORS = {
  Green: '#059669',
  Amber: '#D97706',
  Red: '#DC2626',
  Blue: '#2563EB'
};

export const HEALTH_KPI_SPECS = [
  {
    id: 'max_age_s1_s2',
    shortLabel: 'Max Age S1/S2',
    label: 'Maximum Age of Currently Open S1 & S2',
    pillar: 'Behavioral',
    category: 'CS & MS Tickets',
    weight: 5,
    scoreKeys: ['Maximum Age of Currently Open S1 & S2'],
    rawKeys: ['Maximum Age of Currently Open S1 & S2'],
    defKeys: ['Maximum Age of Currently Open S1 & S2'],
    rawUnit: 'days'
  },
  {
    id: 'total_tickets',
    shortLabel: 'Tickets (3m)',
    label: 'Total S1+S2+S3 Tickets created last 3 months',
    pillar: 'Behavioral',
    category: 'CS & MS Tickets',
    weight: 5,
    scoreKeys: ['Total S1+S2+S3 Tickets created last 3 months'],
    rawKeys: ['Total S1+S2+S3 Tickets created last 3 months'],
    defKeys: ['Total S1+S2+S3 Tickets created last 3 months'],
    rawUnit: 'tickets'
  },
  {
    id: 'sla_breaches',
    shortLabel: 'SLA Breaches',
    label: 'S1 & S2 SLA Breaches in the last 3 months',
    pillar: 'Behavioral',
    category: 'CS & MS Tickets',
    weight: 2,
    scoreKeys: ['S1 & S2 SLA Breaches in the last 3 months', 'S1 & S2 SLA Breaches (Last 3 months)'],
    rawKeys: ['S1 & S2 SLA Breaches in the last 3 months', 'S1 & S2 SLA Breaches (Last 3 months)'],
    defKeys: ['S1 & S2 SLA Breaches (Last 3 months)', 'S1 & S2 SLA Breaches in the last 3 months'],
    rawUnit: 'breaches'
  },
  {
    id: 'open_defects',
    shortLabel: 'Open Defects',
    label: 'Critical + Major Defects Currently Open',
    pillar: 'Behavioral',
    category: 'Defects',
    weight: 10,
    scoreKeys: ['Critical + Major Defects Currently Open'],
    rawKeys: ['Critical + Major Defects Currently Open'],
    defKeys: ['Critical + Major Defects Currently Open'],
    rawUnit: 'defects'
  },
  {
    id: 'delayed_projects',
    shortLabel: 'Delayed Projects',
    label: '# Projects In Progress delayed more than 3 Quarters',
    pillar: 'Behavioral',
    category: 'GDS Projects',
    weight: 12,
    scoreKeys: ['# Projects In Progress delayed more than 3 Quarters', '# Projects In Progress Delayed more than 3 Quarters'],
    rawKeys: ['# Projects In Progress delayed more than 3 Quarters', '# Projects In Progress Delayed more than 3 Quarters'],
    defKeys: ['# Projects In Progress Delayed more than 3 Quarters', '# Projects In Progress delayed more than 3 Quarters'],
    rawUnit: 'projects'
  },
  {
    id: 'product_change',
    shortLabel: 'Product YoY',
    label: '# Products last 3 months compared to one year ago',
    pillar: 'Behavioral',
    category: 'Product Adoption',
    weight: 3,
    scoreKeys: ['# Products last 3 months compared to the same one year ago', ' # Products last 3 months compared to the same one year ago'],
    rawKeys: ['# Products last 3 months compared to the same one year ago', ' # Products last 3 months compared to the same one year ago'],
    defKeys: ['# Products last 3 months compared to the same one year ago', ' # Products last 3 months compared to the same one year ago'],
    rawUnit: 'delta'
  },
  {
    id: 'non_rec_rev_yoy',
    shortLabel: 'Non-Rec Rev YoY',
    label: 'Non-Recurring Revenue last 12m vs one year ago',
    pillar: 'Financial',
    category: 'Revenues',
    weight: 2,
    scoreKeys: ['Non-Recurring Revenue last 12 months compared to the same one year ago'],
    rawKeys: ['Non-Recurring Revenue last 12 months compared to the same one year ago'],
    defKeys: ['Non-Recurring Revenue last 12 months compared to the same one year ago'],
    rawUnit: 'currency'
  },
  {
    id: 'rec_rev_yoy',
    shortLabel: 'Recurring Rev YoY',
    label: 'Recurring Revenue last 12m vs one year ago',
    pillar: 'Financial',
    category: 'Revenues',
    weight: 8,
    scoreKeys: ['Recurring Revenue last 12 months compared to the same one year ago'],
    rawKeys: ['Recurring Revenue last 12 months compared to the same one year ago'],
    defKeys: ['Recurring Revenue last 12 months compared to the same one year ago'],
    rawUnit: 'currency'
  },
  {
    id: 'ar_90_days',
    shortLabel: 'AR >90 Days',
    label: 'Unpaid Bills >90 days past due (AR)',
    pillar: 'Financial',
    category: 'Billing',
    weight: 5,
    scoreKeys: ['Unpaid Bills >90 days past due (Accounts Receivable)', '>90 days Accounts Receivable'],
    rawKeys: ['Unpaid Bills >90 days past due (Accounts Receivable)', '>90 days Accounts Receivable'],
    defKeys: ['>90 days Accounts Receivable', 'Unpaid Bills >90 days past due (Accounts Receivable)'],
    rawUnit: 'currency'
  },
  {
    id: 'bookings_yoy',
    shortLabel: 'Bookings YoY',
    label: 'Bookings last 12m vs one year ago',
    pillar: 'Financial',
    category: 'Bookings',
    weight: 5,
    scoreKeys: [
      'Bookings Last 12 Months compared to Last 12 Months one year ago',
      'Bookings Last 12 Months compared to the same one year ago'
    ],
    rawKeys: [
      'Bookings Last 12 Months compared to Last 12 Months one year ago',
      'Bookings Last 12 Months compared to the same one year ago'
    ],
    defKeys: [
      'Bookings Last 12 Months compared to Last 12 Months one year ago',
      'Bookings Last 12 Months compared to the same one year ago'
    ],
    rawUnit: 'currency'
  },
  {
    id: 'pipeline_yoy',
    shortLabel: 'Pipeline 70%+ YoY',
    label: 'Pipeline 70%+ next 12m vs one year ago',
    pillar: 'Financial',
    category: 'Bookings',
    weight: 5,
    scoreKeys: ['Pipeline 70% and above next 12 months compared to the same one year ago'],
    rawKeys: ['Pipeline 70% and above next 12 months compared to the same one year ago'],
    defKeys: ['Pipeline 70% and above next 12 months compared to the same one year ago'],
    rawUnit: 'currency'
  },
  {
    id: 'nps',
    shortLabel: 'NPS',
    label: 'NPS',
    pillar: 'Sentiment',
    category: 'Sentiment',
    weight: 0,
    scoreKeys: ['NPS'],
    rawKeys: ['NPS'],
    defKeys: ['NPS'],
    rawUnit: 'score',
    noDataYet: true
  },
  {
    id: 'escalations',
    shortLabel: 'Escalations',
    label: 'Customer Escalations',
    pillar: 'Sentiment',
    category: 'Sentiment',
    weight: 0,
    scoreKeys: ['Customer Escalations'],
    rawKeys: ['Customer Escalations'],
    defKeys: ['Customer Escalations'],
    rawUnit: 'count',
    noDataYet: true
  },
  {
    id: 'csat',
    shortLabel: 'CSAT',
    label: 'CSAT',
    pillar: 'Sentiment',
    category: 'CSAT',
    weight: 38,
    scoreKeys: ['CSAT', 'CSAT Score'],
    rawKeys: ['CSAT', 'CSAT Score'],
    defKeys: ['CSAT Score', 'CSAT'],
    rawUnit: 'color'
  }
];

export function cleanNumber(val, cleanedLog = null, context = '') {
  if (val === null || val === undefined || val === '' || val === '#N/A') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || ['#N/A', 'N/A', 'NA', '-'].includes(trimmed.toUpperCase())) return null;
    const stripped = trimmed.replace(/[$,%\s]/g, '').replace(/,/g, '');
    if (/^-?\d+(\.\d+)?$/.test(stripped)) {
      const n = Number(stripped);
      if (Number.isFinite(n)) {
        if (cleanedLog && trimmed !== String(n)) {
          cleanedLog.push({ context, kind: 'text_to_number', from: trimmed, to: n });
        }
        return n;
      }
    }
  }
  return null;
}

export function normalizeCsatColor(val, cleanedLog = null, context = '') {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (!s || ['#N/A', 'N/A', 'NA'].includes(s.toUpperCase())) return null;
  const low = s.toLowerCase();
  let canonical = null;
  if (low.includes('gr')) canonical = 'Green';
  else if (low.includes('am')) canonical = 'Amber';
  else if (low.includes('re')) canonical = 'Red';
  else if (low === 'blue' || low === 'ble' || low === 'blu' || (low.includes('bl') && (low.includes('u') || low.includes('e')))) {
    canonical = 'Blue';
  }
  if (canonical && canonical !== s && cleanedLog) {
    cleanedLog.push({ context, kind: 'csat_typo', from: s, to: canonical });
  }
  return canonical;
}

export function getHealthStatus(score) {
  if (score === null || score === undefined || Number.isNaN(score)) return 'Unknown';
  if (score >= 80) return 'Green';
  if (score >= 50) return 'Amber';
  return 'Red';
}

function lookupDictValue(dict, keys) {
  if (!dict || typeof dict !== 'object') return undefined;
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(dict, k) && dict[k] !== undefined) return dict[k];
    const trimmed = k.trim();
    for (const dk of Object.keys(dict)) {
      if (dk.trim().toLowerCase() === trimmed.toLowerCase()) return dict[dk];
    }
  }
  return undefined;
}

function findKpiRuleText(kpiDefs, spec) {
  if (!Array.isArray(kpiDefs)) return '';
  for (const def of kpiDefs) {
    const dName = String(def?.kpi_name || '').trim().toLowerCase();
    const dPart = String(def?.part || '').trim().toLowerCase();
    for (const candidate of spec.defKeys || spec.scoreKeys) {
      const cLow = candidate.trim().toLowerCase();
      if (dName === cLow || dPart === cLow) {
        if (typeof def.rule === 'string' && def.rule.trim()) return def.rule.trim();
      }
    }
  }
  return '';
}

function parseMaybeJson(val) {
  if (!val) return {};
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch { return {}; }
  }
  return {};
}

export function normalizeHealthCountryName(countryName) {
  if (!countryName) return '';
  const cleaned = String(countryName).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const low = cleaned.toLowerCase();
  if (low === 'united arab emirates' || low === 'united arab emirates - africa' || low === 'uae') return 'UAE';
  if (low === 'usa' || low === 'united states of america' || low === 'united states') return 'United States';
  if (low === 'uk' || low === 'united kingdom') return 'United Kingdom';
  if (low === 'ivory coast' || low === "cote d'ivoire") return "Cote d'Ivoire";
  if (low === 'congo' || low === 'dr congo' || low === 'democratic republic of the congo') return 'DR Congo';
  return cleaned;
}

export function findLinkForOperator(linksList, countryName, operatorName) {
  if (!Array.isArray(linksList) || !countryName || !operatorName) return null;
  const cNorm = normalizeHealthCountryName(countryName).toLowerCase();
  const oNorm = String(operatorName).trim().toLowerCase();
  return linksList.find(l =>
    l.website_operator &&
    normalizeHealthCountryName(l.website_country).toLowerCase() === cNorm &&
    String(l.website_operator).trim().toLowerCase() === oNorm
  ) || null;
}

export function findLinksForCountry(linksList, countryName) {
  if (!Array.isArray(linksList) || !countryName) return [];
  const cNorm = normalizeHealthCountryName(countryName).toLowerCase();
  return linksList.filter(l => normalizeHealthCountryName(l.website_country).toLowerCase() === cNorm);
}

export function computeCountryHealthRollup(dataset, linksList, countryName) {
  if (!dataset || !Array.isArray(dataset.customers) || !countryName) {
    return { countryName, customers: [], summary: null, topDragKpis: [] };
  }
  const countryLinks = findLinksForCountry(linksList, countryName);
  const matchedCustomers = [];
  const seenCust = new Set();

  for (const lnk of countryLinks) {
    const cust = dataset.customers.find(c => c.customer_name.toLowerCase() === String(lnk.customer).toLowerCase());
    if (cust && !seenCust.has(cust.customer_name.toLowerCase())) {
      seenCust.add(cust.customer_name.toLowerCase());
      matchedCustomers.push({
        ...cust,
        linkType: lnk.link_type || (lnk.website_operator ? 'operator' : 'country_only'),
        websiteOperator: lnk.website_operator || null,
        linkReason: lnk.reason || ''
      });
    }
  }

  // Fallback by cleaned country name if any customer wasn't listed in linksList
  const cNorm = normalizeHealthCountryName(countryName).toLowerCase();
  for (const cust of dataset.customers) {
    if (!seenCust.has(cust.customer_name.toLowerCase()) && normalizeHealthCountryName(cust.country).toLowerCase() === cNorm) {
      seenCust.add(cust.customer_name.toLowerCase());
      matchedCustomers.push({
        ...cust,
        linkType: 'country_only',
        websiteOperator: null,
        linkReason: 'Matched by country name'
      });
    }
  }

  if (matchedCustomers.length === 0) {
    return { countryName, customers: [], summary: null, topDragKpis: [] };
  }

  const summary = computePortfolioSummary(matchedCustomers, dataset.kpiCatalog);
  const topDragKpis = (summary.activePareto || []).filter(k => k.pointsLost > 0).slice(0, 3);
  return {
    countryName,
    customers: matchedCustomers.sort((a, b) => (b.revenue || 0) - (a.revenue || 0)),
    summary,
    topDragKpis
  };
}

function normalizeRecordObject(rawObj, scoresObj, cleanedLog, contextPrefix) {
  rawObj = parseMaybeJson(rawObj);
  scoresObj = parseMaybeJson(scoresObj);
  const cleanRaw = {};
  const cleanScores = {};
  let missingCount = 0;

  if (rawObj && typeof rawObj === 'object') {
    for (const [k, v] of Object.entries(rawObj)) {
      const keyClean = k.trim();
      if (keyClean.toLowerCase() === 'csat') {
        const c = normalizeCsatColor(v, cleanedLog, `${contextPrefix} > CSAT`);
        cleanRaw.CSAT = c;
        if (c === null) missingCount++;
      } else if (keyClean.toLowerCase().includes('bookings last 12 months compared to the same one year ago')) {
        // Legacy parser misrouted AW score here; handle in scores fallback below
        const n = cleanNumber(v, cleanedLog, `${contextPrefix} > ${keyClean}`);
        if (n !== null && cleanScores['Bookings Last 12 Months compared to Last 12 Months one year ago'] === undefined) {
          cleanScores['Bookings Last 12 Months compared to Last 12 Months one year ago'] = n;
        }
      } else {
        const n = cleanNumber(v, cleanedLog, `${contextPrefix} > ${keyClean}`);
        if (n !== null) cleanRaw[keyClean] = n;
        else {
          cleanRaw[keyClean] = (typeof v === 'string' && !['#N/A', 'N/A', 'NA', '-', ''].includes(v.trim().toUpperCase())) ? v.trim() : null;
          if (cleanRaw[keyClean] === null) missingCount++;
        }
      }
    }
  }

  if (scoresObj && typeof scoresObj === 'object') {
    for (const [k, v] of Object.entries(scoresObj)) {
      const keyClean = k.trim();
      const n = cleanNumber(v, cleanedLog, `${contextPrefix} > score:${keyClean}`);
      cleanScores[keyClean] = n;
      if (n === null) missingCount++;
    }
  }

  return { cleanRaw, cleanScores, missingCount };
}

function recomputePillarFromScores(scoresMap, pillar) {
  let num = 0;
  let den = 0;
  for (const spec of HEALTH_KPI_SPECS) {
    if (spec.pillar !== pillar || spec.weight <= 0) continue;
    const val = lookupDictValue(scoresMap, spec.scoreKeys);
    const numVal = typeof val === 'number' ? val : cleanNumber(val);
    if (numVal !== null) {
      num += numVal * spec.weight;
      den += spec.weight;
    }
  }
  return den > 0 ? num / den : null;
}

export function buildCustomerReasons(customer) {
  const reasons = [];
  const raw = customer.raw || {};
  const scores = customer.scores || {};

  for (const spec of HEALTH_KPI_SPECS) {
    if (spec.weight <= 0) continue;
    const sc = lookupDictValue(scores, spec.scoreKeys);
    if (typeof sc !== 'number') continue;
    const ptsLost = (spec.weight * (100 - sc)) / 100;
    if (ptsLost <= 0.05) continue;

    const rawVal = lookupDictValue(raw, spec.rawKeys);
    let sentence = '';
    if (spec.id === 'delayed_projects') {
      const openProj = lookupDictValue(raw, ['Open Delivery Projects']);
      if (typeof rawVal === 'number' && typeof openProj === 'number' && openProj > 0) {
        sentence = `${rawVal} of ${openProj} open projects are delayed more than 3 quarters — lost ${ptsLost.toFixed(1)} pts (score ${sc.toFixed(0)}/100, weight ${spec.weight}).`;
      } else {
        sentence = `${rawVal ?? '—'} delayed delivery projects (>3 quarters) — lost ${ptsLost.toFixed(1)} pts (score ${sc.toFixed(0)}/100, weight ${spec.weight}).`;
      }
    } else if (spec.id === 'csat') {
      const csatLbl = customer.csat_color || rawVal || 'Red';
      sentence = `CSAT is ${csatLbl} (${sc.toFixed(0)}/100) — lost ${ptsLost.toFixed(1)} pts (weight ${spec.weight}).`;
    } else if (spec.id === 'open_defects') {
      sentence = `${rawVal ?? '—'} open critical/major defects — lost ${ptsLost.toFixed(1)} pts (score ${sc.toFixed(0)}/100, weight ${spec.weight}).`;
    } else if (spec.id === 'ar_90_days') {
      const recRev = lookupDictValue(raw, ['Recurring Revenue Last 12 Months']);
      const pct = recRev > 0 && typeof rawVal === 'number' ? ` (${((rawVal / recRev) * 100).toFixed(1)}% of recurring rev)` : '';
      sentence = `Unpaid bills >90 days${pct} — lost ${ptsLost.toFixed(1)} pts (score ${sc.toFixed(0)}/100, weight ${spec.weight}).`;
    } else if (spec.rawUnit === 'currency') {
      sentence = `${spec.label} score is ${sc.toFixed(0)}/100 — lost ${ptsLost.toFixed(1)} pts (weight ${spec.weight}).`;
    } else {
      sentence = `${spec.label}: ${rawVal ?? '—'} — lost ${ptsLost.toFixed(1)} pts (score ${sc.toFixed(0)}/100, weight ${spec.weight}).`;
    }
    reasons.push({ kpiId: spec.id, label: spec.label, weight: spec.weight, score: sc, pointsLost: ptsLost, sentence });
  }

  reasons.sort((a, b) => b.pointsLost - a.pointsLost);
  return reasons;
}

export function buildHealthAnalyticsDataset({ customersRaw = [], businessUnitsRaw = [], kpiDefsRaw = [] } = {}) {
  const cleanedValues = [];
  let missingValuesCount = 0;

  const kpiCatalog = HEALTH_KPI_SPECS.map(spec => ({
    ...spec,
    rule: findKpiRuleText(kpiDefsRaw, spec) || (spec.noDataYet ? 'Data points missing (currently weight 0).' : '')
  }));

  const normalizedBUs = (Array.isArray(businessUnitsRaw) ? businessUnitsRaw : []).map(b => {
    const buName = String(b.bu_name || b.bu_name_or_count || '').trim();
    const custName = String(b.customer_name || '').trim();
    const ctx = `${custName} / ${buName}`;
    const { cleanRaw, cleanScores, missingCount } = normalizeRecordObject(b.raw_data ?? b.raw, b.scores, cleanedValues, ctx);
    missingValuesCount += missingCount;
    if (Array.isArray(b.cleaned_notes)) {
      for (const note of b.cleaned_notes) {
        cleanedValues.push({ context: `${ctx} > ${note.field || 'value'}`, kind: note.kind, from: note.from, to: note.to });
      }
    }

    const csat = normalizeCsatColor(b.csat_color || cleanRaw.CSAT, cleanedValues, `${ctx} > csat_color`);
    const recompBeh = recomputePillarFromScores(cleanScores, 'Behavioral');
    const recompFin = recomputePillarFromScores(cleanScores, 'Financial');
    const recompSen = recomputePillarFromScores(cleanScores, 'Sentiment');

    const behavioral = cleanNumber(b.behavioral) ?? recompBeh;
    const financial = cleanNumber(b.financial) ?? recompFin;
    const sentiment = cleanNumber(b.sentiment) ?? recompSen;

    let health = cleanNumber(b.health);
    if (health === null) {
      let num = 0;
      let den = 0;
      if (behavioral !== null) { num += behavioral * 37; den += 37; }
      if (financial !== null) { num += financial * 25; den += 25; }
      if (sentiment !== null) { num += sentiment * 38; den += 38; }
      health = den > 0 ? (num / den) : null;
    }
    const revenue = cleanNumber(b.revenue) ?? 0;

    return {
      customer_name: custName,
      bu_name: buName,
      revenue,
      health,
      behavioral,
      financial,
      sentiment,
      csat_color: csat,
      status: getHealthStatus(health),
      raw: cleanRaw,
      scores: cleanScores
    };
  });

  const busByCustomer = new Map();
  for (const bu of normalizedBUs) {
    const key = bu.customer_name.toLowerCase();
    if (!busByCustomer.has(key)) busByCustomer.set(key, []);
    busByCustomer.get(key).push(bu);
  }

  const pillarMismatches = [];

  const customers = (Array.isArray(customersRaw) ? customersRaw : []).map(c => {
    const custName = String(c.customer_name || '').trim();
    const { cleanRaw, cleanScores, missingCount } = normalizeRecordObject(c.raw_data ?? c.raw, c.scores, cleanedValues, custName);
    missingValuesCount += missingCount;

    const csat = normalizeCsatColor(c.csat_color || cleanRaw.CSAT, cleanedValues, `${custName} > csat_color`);
    const health = cleanNumber(c.health);
    const behavioral = cleanNumber(c.behavioral);
    const financial = cleanNumber(c.financial);
    const sentiment = cleanNumber(c.sentiment);
    const revenue = cleanNumber(c.revenue) ?? 0;
    const buList = busByCustomer.get(custName.toLowerCase()) || [];
    const buCount = cleanNumber(c.bu_name_or_count ?? c.bu_count) ?? buList.length;

    const recompBeh = recomputePillarFromScores(cleanScores, 'Behavioral');
    const recompFin = recomputePillarFromScores(cleanScores, 'Financial');
    const recompSen = recomputePillarFromScores(cleanScores, 'Sentiment');

    const diffBeh = behavioral !== null && recompBeh !== null ? Math.abs(behavioral - recompBeh) : 0;
    const diffFin = financial !== null && recompFin !== null ? Math.abs(financial - recompFin) : 0;
    const diffSen = sentiment !== null && recompSen !== null ? Math.abs(sentiment - recompSen) : 0;

    if (diffBeh > 1 || diffFin > 1 || diffSen > 1) {
      pillarMismatches.push({
        customer_name: custName,
        excel: { behavioral, financial, sentiment },
        recomputed: { behavioral: recompBeh, financial: recompFin, sentiment: recompSen },
        maxDiff: Math.max(diffBeh, diffFin, diffSen)
      });
    }

    const enriched = {
      customer_name: custName,
      group: c.group || c.customer_group || null,
      country: normalizeHealthCountryName(c.country || null) || null,
      buCount,
      buNames: buList.map(b => b.bu_name).filter(Boolean),
      businessUnits: buList,
      revenue,
      health,
      behavioral,
      financial,
      sentiment,
      recomputed: {
        behavioral: recompBeh,
        financial: recompFin,
        sentiment: recompSen
      },
      csat_color: csat,
      status: getHealthStatus(health),
      raw: cleanRaw,
      scores: cleanScores
    };
    enriched.reasons = buildCustomerReasons(enriched);
    return enriched;
  });

  // Attach group & country to BUs for filtering
  const custMeta = new Map(customers.map(c => [c.customer_name.toLowerCase(), { group: c.group, country: c.country }]));
  for (const bu of normalizedBUs) {
    const m = custMeta.get(bu.customer_name.toLowerCase());
    if (m) {
      bu.group = m.group;
      bu.country = m.country;
    }
  }

  return {
    customers,
    businessUnits: normalizedBUs,
    kpiCatalog,
    dataQuality: {
      customerCount: customers.length,
      buRowCount: normalizedBUs.length,
      pillarMismatches,
      missingValuesCount,
      cleanedValuesCount: cleanedValues.length,
      cleanedValues: cleanedValues.slice(0, 100),
      notes: [
        'NPS and Customer Escalations have no data yet (weight 0).',
        'Sentiment is currently 100% CSAT (Red=0, Amber=50, Blue=80, Green=100).',
        'Customer rows with Rank represent canonical top customers; Business Unit rows sit underneath them.',
        'Text-stored numbers and CSAT colour typos ("Ble", "BLue" -> "Blue") are cleaned; #N/A and blanks remain missing (never zero).'
      ]
    }
  };
}

export function formatMoneyM(usd) {
  if (usd === null || usd === undefined || Number.isNaN(usd)) return '—';
  const abs = Math.abs(usd);
  if (abs >= 1e9) return `${usd < 0 ? '-' : ''}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${usd < 0 ? '-' : ''}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${usd < 0 ? '-' : ''}$${(abs / 1e3).toFixed(0)}K`;
  return `${usd < 0 ? '-' : ''}$${abs.toFixed(0)}`;
}

export function computePortfolioSummary(customers, kpiCatalog = HEALTH_KPI_SPECS) {
  const list = Array.isArray(customers) ? customers : [];
  const totalCustomers = list.length;
  const totalRevenue = list.reduce((s, c) => s + (c.revenue || 0), 0);

  let weightedHealth = 0;
  if (totalRevenue > 0) {
    weightedHealth = list.reduce((s, c) => s + (c.health || 0) * (c.revenue || 0), 0) / totalRevenue;
  } else if (totalCustomers > 0) {
    weightedHealth = list.reduce((s, c) => s + (c.health || 0), 0) / totalCustomers;
  }

  const avgOf = (field) => {
    const vals = list.map(c => c[field]).filter(v => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const avgBehavioral = avgOf('behavioral');
  const avgFinancial = avgOf('financial');
  const avgSentiment = avgOf('sentiment');

  const statusCounts = {
    Green: list.filter(c => c.status === 'Green').length,
    Amber: list.filter(c => c.status === 'Amber').length,
    Red: list.filter(c => c.status === 'Red').length
  };

  const atRiskList = list.filter(c => c.status === 'Amber' || c.status === 'Red');
  const revenueAtRisk = atRiskList.reduce((s, c) => s + (c.revenue || 0), 0);
  const revenueAtRiskPct = totalRevenue > 0 ? (revenueAtRisk / totalRevenue) * 100 : 0;

  const lowestScoreCustomer = [...list]
    .filter(c => typeof c.health === 'number')
    .sort((a, b) => a.health - b.health)[0] || null;
  const biggestAtRiskCustomer = [...atRiskList].sort((a, b) => (b.revenue || 0) - (a.revenue || 0))[0] || null;

  // Pareto points lost per KPI: weight * (100 - avg score) / 100
  const kpiPareto = kpiCatalog.map(spec => {
    const scores = list
      .map(c => lookupDictValue(c.scores, spec.scoreKeys))
      .filter(v => typeof v === 'number');
    const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const pointsLost = (spec.weight > 0 && avgScore !== null)
      ? (spec.weight * (100 - avgScore)) / 100
      : 0;
    return {
      ...spec,
      avgScore,
      pointsLost,
      sampleCount: scores.length
    };
  });

  const activePareto = kpiPareto.filter(k => k.weight > 0).sort((a, b) => b.pointsLost - a.pointsLost);
  const totalPointsLost = activePareto.reduce((s, k) => s + k.pointsLost, 0);
  let cum = 0;
  for (const k of activePareto) {
    cum += k.pointsLost;
    k.cumulativePct = totalPointsLost > 0 ? (cum / totalPointsLost) * 100 : 0;
  }

  // Plain-English Key Insights
  const topRisks = [...list]
    .filter(c => typeof c.health === 'number')
    .sort((a, b) => (a.health - b.health) || ((b.revenue || 0) - (a.revenue || 0)))
    .slice(0, 3)
    .map(c => {
      const topReason = c.reasons?.[0]?.sentence || `Health ${c.health.toFixed(1)}`;
      return `${c.customer_name} (${c.health.toFixed(1)}/100, ${formatMoneyM(c.revenue)}): ${topReason}`;
    });

  const topStrengths = [...list]
    .filter(c => typeof c.health === 'number')
    .sort((a, b) => (b.health - a.health) || ((b.revenue || 0) - (a.revenue || 0)))
    .slice(0, 3)
    .map(c => `${c.customer_name} leads at ${c.health.toFixed(1)}/100 (${c.status}, ${formatMoneyM(c.revenue)}, CSAT ${c.csat_color || '—'}).`);

  const topDragKpi = activePareto[0] || null;
  const biggestDragSentence = topDragKpi
    ? `${topDragKpi.label} costs the portfolio ${topDragKpi.pointsLost.toFixed(1)} health points (avg score ${topDragKpi.avgScore?.toFixed(1)}/100, weight ${topDragKpi.weight}), the largest single drag.`
    : 'No KPI score loss detected.';

  const biggestAtRiskSentence = biggestAtRiskCustomer
    ? `Largest revenue at risk: ${biggestAtRiskCustomer.customer_name} (${formatMoneyM(biggestAtRiskCustomer.revenue)}, ${biggestAtRiskCustomer.status} at ${biggestAtRiskCustomer.health?.toFixed(1)}/100). Portfolio revenue at risk totals ${formatMoneyM(revenueAtRisk)} (${revenueAtRiskPct.toFixed(1)}% of ${formatMoneyM(totalRevenue)}).`
    : 'No Amber or Red accounts in current selection.';

  return {
    totalCustomers,
    totalRevenue,
    weightedHealth,
    avgBehavioral,
    avgFinancial,
    avgSentiment,
    avgOfPillars: (avgBehavioral !== null && avgFinancial !== null && avgSentiment !== null)
      ? (avgBehavioral * 0.37 + avgFinancial * 0.25 + avgSentiment * 0.38)
      : null,
    statusCounts,
    revenueAtRisk,
    revenueAtRiskPct,
    lowestScoreCustomer,
    biggestAtRiskCustomer,
    kpiPareto,
    activePareto,
    noDataKpis: kpiPareto.filter(k => k.weight === 0),
    insights: {
      topRisks,
      topStrengths,
      biggestAtRiskSentence,
      biggestDragSentence
    }
  };
}
