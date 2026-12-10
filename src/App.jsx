import React, { useState, useEffect, useMemo, useRef } from 'react';
import MapComponent from './components/MapComponent';
import StaticCountrySidebar from './components/StaticCountrySidebar';
import DynamicCenterDashboard from './components/DynamicCenterDashboard';
import ComparisonModal from './components/ComparisonModal';
import { exportReport, getFlagEmoji } from './utils/exportReport';
import { exportPPT } from './utils/exportPPT';
import CountryFlag from './components/CountryFlag';
import masterData from './data/master_telecom.json';
import sampleOperatorsData from './data/sample_operators.json';
import { getOperatorKamInfo, getCountryKamInfo, getAllKams, getKamDetails, getWebsiteCountriesByKam, getKamsByRegion, getRegionsByKam, resolveWebsiteCountryKey, triggerKamCsvDownload } from './data/kamData';
import { SHOW_SAMPLE_BADGE } from './utils/dataProvenance';
import HealthOverview from './components/HealthOverview';
import HealthDetail from './components/HealthDetail';
import AccountExplorer from './components/AccountExplorer';
import ScoringDocs from './components/ScoringDocs';
import DataSourcesPanel from './components/DataSourcesPanel';
import UserManagementModal from './components/UserManagementModal';
import HealthAnalytics from './components/HealthAnalytics';
import FullScreenHealthOverlay from './components/FullScreenHealthOverlay';
import { fetchDataStatus, fetchWhiteSpace, fetchHealthDetail, fetchHealthAnalytics } from './utils/healthApi';

// Single flag controlling whether the global top-bar "Analytics" button & portfolio page are shown.
export const SHOW_GLOBAL_ANALYTICS = false;
import {
  fetchOperatorPlan,
  fetchPlansForCountry,
  subscribePlanChanges
} from './services/planStore';
import {
  fetchMacroData,
  refreshMacroData,
  resolveMacroForCountry
} from './services/macroStore';
import { generateSamplePlan, computePlanMetrics } from '../shared/planGenerator';
import { makeOperatorKey } from './utils/operatorKey';
import { KamDot } from './components/KamStatusBadge';

function buildInitialCountries() {
  const base = {};
  for (const [cName, cObj] of Object.entries(masterData.countries || {})) {
    const baseOps = (cObj.operators || []).map(op => ({ ...op }));
    const seenLow = new Set(baseOps.map(o => String(o.operator || '').toLowerCase().trim()));
    const extraOps = (sampleOperatorsData?.by_country?.[cName] || []).filter(
      so => !seenLow.has(String(so.operator || '').toLowerCase().trim())
    );
    const mergedOps = [...baseOps, ...extraOps].sort((a, b) => String(a.operator || '').localeCompare(String(b.operator || '')));
    base[cName] = {
      ...cObj,
      on_map: true,
      operators: mergedOps,
      num_operators: mergedOps.length
    };
  }
  for (const [tName, tObj] of Object.entries(sampleOperatorsData?.territories || {})) {
    if (!base[tName]) {
      base[tName] = {
        ...tObj,
        on_map: false,
        num_operators: (tObj.operators || []).length
      };
    }
  }
  return base;
}

// =====================================================================
// ILLUSTRATIVE / SYNTHETIC SAMPLE DATA — NOT REAL.
// The datasets below (support tickets, AMC contracts, account insights,
// 2026 pipeline values, competitor replace-lists) are demo/sample data.
// They are NOT sourced and do NOT represent real commercial figures —
// per-operator AMC values, ticket counts and pipeline numbers are private
// commercial data that is not publicly available. They are kept purely to
// demonstrate how a real CRM/commercial layer would slot into the dashboard.
// Real, sourced financials live in src/data/operator_financials.json and are
// rendered (group-level, labelled) by FinancialReports.jsx.
// Surface this in any sub-tab that renders the data below with:
//     <span className="sample-badge">{SAMPLE_DATA_NOTICE}</span>
// =====================================================================
export const SAMPLE_DATA_NOTICE = 'Illustrative sample data — not real reported figures';

const MOCK_TICKETS = {
  "Saudi Arabia": {
    "total_tickets": 1420,
    "trend_12_months": [
      { "month": "Jun", "count": 110 }, { "month": "Jul", "count": 125 },
      { "month": "Aug", "count": 95 }, { "month": "Sep", "count": 115 },
      { "month": "Oct", "count": 130 }, { "month": "Nov", "count": 140 },
      { "month": "Dec", "count": 150 }, { "month": "Jan", "count": 120 },
      { "month": "Feb", "count": 110 }, { "month": "Mar", "count": 105 },
      { "month": "Apr", "count": 118 }, { "month": "May", "count": 102 }
    ],
    "business_units": [
      { "unit": "Risk", "tickets": 340, "color": "#7c3aed" },
      { "unit": "Fraud", "tickets": 420, "color": "#ef4444" },
      { "unit": "Roaming Management", "tickets": 280, "color": "#10b981" },
      { "unit": "Network Security", "tickets": 180, "color": "#3b82f6" },
      { "unit": "Customer Intelligence", "tickets": 200, "color": "#ea580c" }
    ]
  },
  "UAE": {
    "total_tickets": 980,
    "trend_12_months": [
      { "month": "Jun", "count": 80 }, { "month": "Jul", "count": 85 },
      { "month": "Aug", "count": 70 }, { "month": "Sep", "count": 90 },
      { "month": "Oct", "count": 95 }, { "month": "Nov", "count": 110 },
      { "month": "Dec", "count": 105 }, { "month": "Jan", "count": 85 },
      { "month": "Feb", "count": 75 }, { "month": "Mar", "count": 80 },
      { "month": "Apr", "count": 95 }, { "month": "May", "count": 110 }
    ],
    "business_units": [
      { "unit": "Risk", "tickets": 220, "color": "#7c3aed" },
      { "unit": "Fraud", "tickets": 310, "color": "#ef4444" },
      { "unit": "Roaming Management", "tickets": 210, "color": "#10b981" },
      { "unit": "Network Security", "tickets": 110, "color": "#3b82f6" },
      { "unit": "Customer Intelligence", "tickets": 130, "color": "#ea580c" }
    ]
  }
};

const MOCK_AMC = {
  "Saudi Arabia": [
    { "contract_id": "AMC-2026-001", "business_unit": "Risk (RAID 9)", "client_name": "STC Saudi Arabia", "outstanding_amount": 400000.00, "due_date": "2026-08-31" },
    { "contract_id": "AMC-2026-002", "business_unit": "Roaming Management", "client_name": "Mobily", "outstanding_amount": 200000.00, "due_date": "2026-07-15" },
    { "contract_id": "AMC-2026-003", "business_unit": "Network Security", "client_name": "Zain KSA", "outstanding_amount": 150000.00, "due_date": "2026-09-30" }
  ],
  "UAE": [
    { "contract_id": "AMC-2026-004", "business_unit": "Roaming DNA", "client_name": "e& UAE", "outstanding_amount": 400000.00, "due_date": "2026-08-15" },
    { "contract_id": "AMC-2026-005", "business_unit": "Fraud (RAID 9)", "client_name": "du", "outstanding_amount": 200000.00, "due_date": "2026-07-01" },
    { "contract_id": "AMC-2026-006", "business_unit": "Customer Intelligence", "client_name": "e& UAE", "outstanding_amount": 300000.00, "due_date": "2026-10-10" }
  ]
};

const MOCK_COMPETITORS = [
  { "name": "Competitor A", "category": "Direct Competitor", "key_offerings": "Product Alpha — Data/Financial Clearing, IPX Transport connectivity, and basic Roaming Steering.", "versus_mobileum": "Mobileum dominates in advanced analytics (Active Testing, Roaming DNA), whereas Competitor A is infrastructure-heavy." },
  { "name": "Competitor B", "category": "Direct Competitor", "key_offerings": "Product Beta — Clearing and Settlement, Roaming Steering, and Interconnect Optimization.", "versus_mobileum": "Mobileum features advanced signaling firewall security and eSIM, while Competitor B focuses on wholesale margins." },
  { "name": "Competitor C", "category": "Direct Competitor", "key_offerings": "Product Alpha — Business & Revenue Assurance, IoT security, and telecom Fraud Management.", "versus_mobileum": "Mobileum RAID 9 platform is highly modern with SaaS capabilities, whereas Competitor C has legacy deployments." }
];

// Development-tier clusters (Frontier -> Advanced), gradient red -> purple.
const CLUSTER_COLORS = {
  'Frontier': '#E74C3C',
  'Emerging': '#F39C12',
  'Growth': '#1ABC9C',
  'Mature': '#4A90D9',
  'Advanced': '#9B59B6',
  // legacy names kept so an older master_telecom.json still colours
  'Mature & Saturated': '#9B59B6',
  'High Growth Exposed': '#F39C12',
  'Roaming Hub': '#1ABC9C',
  'Emerging Opportunity': '#2ECC71',
  'Regulatory Transition': '#7F8C8D',
  'Unknown': '#7F8C8D'
};
const TIER_ORDER = { Frontier: 0, Emerging: 1, Growth: 2, Mature: 3, Advanced: 4 };

const DEFAULT_METADATA = {
  total_countries: masterData.metadata?.total_countries || 192,
  total_operators: masterData.metadata?.total_operators || 658,
  regions: ["APAC", "Africa", "Europe", "LATAM", "MENA"],
  global_averages: {
    mobile_penetration: null,
    gdp_growth: null,
    avg_age: null,
    avg_5g: 32.18,
    roaming_intensity: 3.51,
    fraud_score: 2.74
  }
};

function getUserInitials(name, email) {
  const cleanName = String(name || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const local = String(email || '').split('@')[0] || 'U';
  return local.slice(0, 2).toUpperCase();
}

function MoonIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export default function App({ currentUser = null, authConfig = null, onLogout = null }) {
  const isKamUser = currentUser?.role === 'kam';
  const isAdminOrOwner = currentUser?.role === 'owner' || currentUser?.role === 'admin';
  const canViewAnalytics = Boolean(currentUser && ['owner', 'admin', 'management'].includes(currentUser.role));
  const canEditDataSources = !isKamUser;
  const canEditOverrides = !isKamUser;
  const canRefreshMacro = !isKamUser;

  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);
  const [showHealthAnalytics, setShowHealthAnalytics] = useState(false);
  const [analyticsInitialCustomer, setAnalyticsInitialCustomer] = useState(null);
  const [analyticsInitialCountry, setAnalyticsInitialCountry] = useState(null);
  const [fullAnalyticsState, setFullAnalyticsState] = useState(null);
  const [healthAnalyticsDataset, setHealthAnalyticsDataset] = useState(null);
  const [loadedCountries, setLoadedCountries] = useState(() => buildInitialCountries());
  const [macroData, setMacroData] = useState(null);
  const [isMacroRefreshing, setIsMacroRefreshing] = useState(false);
  const [metadata, setMetadata] = useState(DEFAULT_METADATA);
  const [globalView, setGlobalView] = useState('market'); // 'market', 'health', 'explorer', 'scoring'
  const [healthSelectedCustomer, setHealthSelectedCustomer] = useState(null);
  const [dataStatus, setDataStatus] = useState(null);

  // Fetch Customer Health Analytics dataset once for authorized roles (Admin / Owner / Management)
  useEffect(() => {
    if (!canViewAnalytics) {
      setHealthAnalyticsDataset(null);
      return;
    }
    let active = true;
    fetchHealthAnalytics()
      .then(data => {
        if (active && data) setHealthAnalyticsDataset(data);
      })
      .catch(() => {
        // Handled cleanly inside Analytics tab / sections
      });
    return () => { active = false; };
  }, [canViewAnalytics]);

  // Fetch live Country Demographics (/api/macro) on every page load
  useEffect(() => {
    let active = true;
    fetchMacroData()
      .then(data => {
        if (active && data) setMacroData(data);
      })
      .catch(err => console.error('Failed to load live macro demographics:', err));
    return () => { active = false; };
  }, []);

  const handleRefreshMacroData = async () => {
    setIsMacroRefreshing(true);
    try {
      const fresh = await refreshMacroData();
      if (fresh) setMacroData(fresh);
    } catch (err) {
      console.error('Failed to refresh macro demographics:', err);
    } finally {
      setIsMacroRefreshing(false);
    }
  };

  const countries = useMemo(() => {
    const result = {};
    const seenLower = new Set();
    const kamAllowedCountries = isKamUser && currentUser?.scopes?.countries
      ? new Set(currentUser.scopes.countries.map(cn => String(cn).toLowerCase().trim()))
      : null;
    const kamOpsByCountry = isKamUser && currentUser?.scopes?.operatorsByCountry
      ? currentUser.scopes.operatorsByCountry
      : null;
    const kamOpKeys = isKamUser && currentUser?.scopes?.operatorKeys
      ? new Set(currentUser.scopes.operatorKeys)
      : null;

    Object.entries(loadedCountries).forEach(([name, c]) => {
      const lower = name.toLowerCase().trim();
      if (seenLower.has(lower)) return;
      seenLower.add(lower);

      const resolvedName = resolveWebsiteCountryKey(name) || name;
      if (kamAllowedCountries) {
        const inCountries =
          kamAllowedCountries.has(lower) ||
          kamAllowedCountries.has(resolvedName.toLowerCase().trim());
        if (!inCountries) return;
      }

      let filteredOperators = c.operators || [];
      if (isKamUser && currentUser?.kamName) {
        // Unified rule: KAM sees ONLY operators assigned to that KAM in kam_master.json (no "Not verified")
        filteredOperators = filteredOperators.filter(op => {
          const opKam = getOperatorKamInfo(resolvedName, op.operator);
          if (opKam.confirmed && opKam.kams.includes(currentUser.kamName)) return true;
          const opKey = makeOperatorKey(resolvedName, op.operator);
          return Boolean(kamOpKeys && kamOpKeys.has(opKey));
        });
        if (filteredOperators.length === 0) return;
      }

      let reg = c.region;
      if (reg === 'MECA' || reg === 'MECA/EU Overlap') reg = 'MENA';
      else if (reg) reg = reg.replace(/MECA/g, 'MENA');

      let subReg = c.sub_region;
      if (subReg === 'MECA' || subReg === 'MECA/EU Overlap') subReg = 'MENA';
      else if (subReg) subReg = subReg.replace(/MECA/g, 'MENA');

      let cluster = c.cluster_name;
      if (cluster) cluster = cluster.replace(/MECA/g, 'MENA');

      const macroRec = resolveMacroForCountry(macroData, name, c);
      const pop = macroRec?.population_mln?.value ?? null;
      const mobUsers = macroRec?.mobile_users_mln?.value ?? null;
      const mobPen = macroRec?.mobile_penetration_pct?.value ?? null;
      const gdpGr = macroRec?.gdp_growth_pct?.value ?? null;
      const avgAge = macroRec?.avg_age?.value ?? null;
      const netPct = macroRec?.internet_users_pct?.value ?? null;
      const gdpPc = macroRec?.gdp_per_capita_usd?.value ?? null;

      result[name] = {
        ...c,
        operators: filteredOperators,
        num_operators: filteredOperators.length,
        region: reg,
        sub_region: subReg,
        cluster_name: cluster,
        population_mln: pop,
        mobile_users_mln: mobUsers,
        mobile_penetration_pct: mobPen,
        gdp_growth_pct: gdpGr,
        avg_age: avgAge,
        internet_users_pct: netPct,
        gdp_per_capita_usd: gdpPc,
        macro: macroRec || null,
        stats: {
          ...(c.stats || {}),
          population: pop,
          mobile_users: mobUsers,
          mobile_penetration: mobPen,
          gdp_growth: gdpGr,
          avg_age: avgAge,
          internet_users: netPct,
          gdp_per_capita: gdpPc
        }
      };
    });
        return new Proxy(result, {
      get(target, prop) {
        if (typeof prop === 'string') {
          if (prop in target) return target[prop];
          const lower = prop.toLowerCase().trim();
          const aliasMap = {
            'uk': 'United Kingdom',
            'united kingdom': 'United Kingdom',
            'usa': 'United States',
            'united states': 'United States',
            'ivory coast': "Cote d'Ivoire",
            "cote d'ivoire": "Cote d'Ivoire",
            'congo': 'Congo (Brazzaville)',
            'dr congo': 'DR Congo',
            'czech republic': 'Czech Republic'
          };
          const targetKey = aliasMap[lower] || lower;
          for (const [k, v] of Object.entries(target)) {
            if (k.toLowerCase() === lower || k.toLowerCase() === targetKey.toLowerCase()) {
              return v;
            }
          }
        }
        return target[prop];
      }
    });
  }, [loadedCountries, macroData, isKamUser, currentUser]);

  const totalCountriesCount = useMemo(() => {
    return Object.values(countries).filter(c => c.on_map !== false).length;
  }, [countries]);

  const totalOperatorsCount = useMemo(() => {
    return Object.values(countries).reduce((acc, c) => acc + (c.operators?.length || c.num_operators || 0), 0);
  }, [countries]);

  const totalRegionsCount = useMemo(() => {
    return new Set(Object.values(countries).filter(c => c.on_map !== false).map(c => c.region).filter(Boolean)).size;
  }, [countries]);

  // Fetch initial metadata and status
  useEffect(() => {
    fetchDataStatus().then(setDataStatus).catch(() => {});
    fetch('/api/get-operator-data?meta=true')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          setMetadata(prev => ({
            ...prev,
            total_countries: data.total_countries || prev.total_countries,
            total_operators: data.total_operators || prev.total_operators || totalOperatorsCount || 658,
            regions: data.regions ? data.regions.map(r => (r === 'MECA' || r === 'MECA/EU Overlap') ? 'MENA' : r) : prev.regions
          }));
        }
      })
      .catch(err => console.error("Metadata fetch error:", err));
  }, [totalOperatorsCount]);

  const buildOperatorInsight = (countryName, op, planOverride = null) => {
    if (!op) return null;

    const cData = countries[countryName] || { country: countryName };
    const plan2027 = planOverride || generateSamplePlan({
      countryName,
      countryData: cData,
      operatorData: op
    });

    const metrics = computePlanMetrics(plan2027);
    const focusProducts = (plan2027.plannedProducts || []).map(p => p.product).filter(Boolean);
    const mobileumProducts = Array.from(new Set(plan2027.installedProducts || [])).filter(Boolean);
    const competitionProducts = Array.isArray(plan2027.competitorProducts) && plan2027.competitorProducts.length > 0
      ? plan2027.competitorProducts
      : ['Competitor A — Product Alpha', 'Competitor B — Product Beta'];

    const productGaps = Array.isArray(plan2027.productGaps) && plan2027.productGaps.length > 0
      ? plan2027.productGaps
      : focusProducts.map(p => `${p} coverage gap`);

    const msNeed = op.ia_need_ms_financial?.toLowerCase() || '';
    const managedServicesPossibility = msNeed.includes('high') || msNeed.includes('medium') ||
      metrics.orderedStrategies.some(s => (s.strategyText || '').toLowerCase().includes('managed'))
      ? ['Managed Services Transformation', 'SaaS Licensing Migration']
      : ['Full Operations Support', 'Managed Analytics Services'];

    const replaceableCompetitors = [...competitionProducts];

    const panicServicesProb = msNeed.includes('high') || productGaps.some(g => g.toLowerCase().includes('fraud') || g.toLowerCase().includes('bypass'))
      ? 'High Panic Services Risk — Urgent Bypass / Revenue Leakage Exposure'
      : 'Moderate Opportunity — SaaS & Managed Services Expansion';

    const salesAngle = {
      narrative: `Position Mobileum solutions (${focusProducts.slice(0, 2).join(', ') || 'Core Portfolio'}) to address key gaps (${productGaps.slice(0, 2).join(', ')}) and replace legacy competitor deployments.`,
      panicRisk: panicServicesProb,
      targetReplacements: replaceableCompetitors,
      gapCoverage: productGaps
    };

    const finalStrategies = metrics.orderedStrategies.map(s => ({
      text: s.strategyText,
      quarter: s.quarter,
      product: s.product,
      rtpStatus: s.rtpStatus || 'Not Requested',
      engagementType: s.engagementType || 'Product'
    }));

    const revPot = metrics.totalPipeline;
    const capexVal = Math.max(0.2, parseFloat(((op.sub_base_mln || 1.0) * 0.08 + (op.market_share_pct || 20.0) * 0.02).toFixed(1)));

    let note = "";
    if (op.financial_comments && op.financial_comments !== 'nan') {
      note = op.financial_comments;
    } else {
      note = `Financial metrics indicate ${op.profitability || 'stable'} profitability with a ${op.revenue_growth || 'stable'} revenue trend in ${countryName}.`;
    }

    const amcList = [];
    const amcBase = Math.max(40, Math.round((op.sub_base_mln || 1.0) * 30 + (op.market_share_pct || 20.0) * 1.5));
    mobileumProducts.slice(0, 2).forEach((prod, i) => {
      const val = i === 0 ? amcBase : Math.round(amcBase * 0.6);
      amcList.push({
        name: `${prod} AMC Support`,
        value: `$${val}K`,
        status: i === 0 ? 'Renewal due Q4 2027' : 'Active Contract'
      });
    });

    const managedServicesRenewal = [];
    const msBase = Math.max(50, Math.round((op.sub_base_mln || 1.0) * 20 + (op.market_share_pct || 20.0) * 1.0));
    managedServicesRenewal.push({
      name: `${op.operator} - Managed Support`,
      value: `$${msBase}K`,
      status: msNeed.includes('high') ? 'Renewal Pending' : 'Active Support'
    });

    return {
      productSection: {
        mobileumProducts,
        productFocusAreas: focusProducts,
        competitionProducts,
        productGaps,
        managedServicesPossibility,
        replaceableCompetitors,
        finalStrategies,
        salesAngle
      },
      financialSection: {
        profit: `$${revPot.toFixed(1)}M 2027 Pipeline`,
        capexInvestment: `$${capexVal.toFixed(1)}M Capex Enabled`,
        note
      },
      renewalSection: {
        amcRenewal: amcList,
        managedServicesRenewal
      },
      healthSection: {
        installedProductWiseSupportTicket: [],
        usageOfInstalledProducts: []
      },
      plan2027
    };
  };

  const buildCountryInsight = (countryName, countryData, operatorPlansMap = null) => {
    if (!countryData || !countryData.operators || countryData.operators.length === 0) return null;

    const ops = countryData.operators;
    let totalRevPot = 0;
    let totalCapex = 0;
    const allProducts = new Set();
    const allFocusAreas = new Set();
    const allCompetitors = new Set();
    const allGaps = new Set();
    const allStrategies = [];
    const amcRenewal = [];
    const managedServicesRenewal = [];
    const installedTicketsMap = {};
    const usageMap = {};

    ops.forEach((op) => {
      const opPlan = operatorPlansMap ? operatorPlansMap[makeOperatorKey(countryName, op.operator)] : null;
      const opInsight = buildOperatorInsight(countryName, op, opPlan);
      if (!opInsight) return;

      const rMatch = opInsight.financialSection.profit.match(/\$?([0-9.]+)/);
      if (rMatch) totalRevPot += parseFloat(rMatch[1]);

      const cMatch = opInsight.financialSection.capexInvestment.match(/\$?([0-9.]+)/);
      if (cMatch) totalCapex += parseFloat(cMatch[1]);

      opInsight.productSection.mobileumProducts.forEach(p => allProducts.add(p));
      (opInsight.productSection.productFocusAreas || []).forEach(p => allFocusAreas.add(p));
      opInsight.productSection.competitionProducts.forEach(p => allCompetitors.add(p));
      opInsight.productSection.productGaps.forEach(p => allGaps.add(p));
      opInsight.productSection.finalStrategies.forEach(s => {
        if (typeof s === 'object') {
          allStrategies.push(s);
        } else {
          allStrategies.push({ text: `${op.operator}: ${s}`, rtpStatus: 'Not Requested', engagementType: 'Product' });
        }
      });

      opInsight.renewalSection.amcRenewal.forEach(amc => {
        amcRenewal.push({
          name: `${op.operator} - ${amc.name}`,
          value: amc.value,
          status: amc.status
        });
      });
      opInsight.renewalSection.managedServicesRenewal.forEach(ms => {
        managedServicesRenewal.push({
          name: ms.name,
          value: ms.value,
          status: ms.status
        });
      });

      opInsight.healthSection.installedProductWiseSupportTicket.forEach(t => {
        if (!installedTicketsMap[t.product]) {
          installedTicketsMap[t.product] = { tickets: 0, trend: t.trend };
        }
        installedTicketsMap[t.product].tickets += t.tickets;
      });
      opInsight.healthSection.usageOfInstalledProducts.forEach(u => {
        usageMap[u.product] = (usageMap[u.product] || '') + `; ${op.operator}: ${u.usage}`;
      });
    });

    return {
      productSection: {
        mobileumProducts: Array.from(allProducts),
        productFocusAreas: Array.from(allFocusAreas),
        competitionProducts: Array.from(allCompetitors),
        productGaps: Array.from(allGaps),
        managedServicesPossibility: ['Managed Services Transformation', 'SaaS Licensing Migration'],
        replaceableCompetitors: Array.from(allCompetitors),
        finalStrategies: allStrategies.slice(0, 6)
      },
      financialSection: {
        profit: `$${totalRevPot.toFixed(1)}M Projected Potential`,
        capexInvestment: `$${totalCapex.toFixed(1)}M Capex Enabled`,
        note: `Country-level 2027 strategic insights representing ${ops.length} active operators in ${countryName}.`
      },
      renewalSection: {
        amcRenewal: amcRenewal.slice(0, 4),
        managedServicesRenewal: managedServicesRenewal.slice(0, 2)
      },
      healthSection: {
        installedProductWiseSupportTicket: Object.entries(installedTicketsMap).map(([prod, info]) => ({
          product: prod,
          tickets: info.tickets,
          trend: info.trend
        })),
        usageOfInstalledProducts: Object.entries(usageMap).map(([prod, txt]) => ({
          product: prod,
          usage: txt.startsWith(';') ? txt.substring(2) : txt
        }))
      },
      plan2027Summary: {
        productsFocusedOn: Array.from(allFocusAreas),
        totalPipelineM: Number(totalRevPot.toFixed(1))
      }
    };
  };

  const getDynamicCountryTickets = (cName, cData) => {
    if (!cData || !cData.operators || cData.operators.length === 0) {
      return {
        total_tickets: 0,
        trend_12_months: [],
        business_units: []
      };
    }

    let total = 0;
    const buTickets = {
      "Risk": 0, "Fraud": 0, "Roaming Management": 0, "Network Security": 0, "Customer Intelligence": 0
    };
    const buColors = {
      "Risk": "#7c3aed", "Fraud": "#ef4444", "Roaming Management": "#10b981", "Network Security": "#3b82f6", "Customer Intelligence": "#ea580c"
    };

    cData.operators.forEach(op => {
      const sub = op.sub_base_mln || 1.0;
      const mkt = op.market_share_pct || 20.0;
      const opTickets = Math.max(5, Math.round(sub * 3 + mkt * 0.5 + 15));
      total += opTickets;

      const gaps = op.ia_bu_gaps?.toLowerCase() || '';
      let riskW = 0.2, fraudW = 0.2, roamW = 0.3, netW = 0.15, custW = 0.15;
      if (gaps.includes('fraud')) fraudW += 0.15;
      if (gaps.includes('revenue') || gaps.includes('assurance')) riskW += 0.15;
      if (gaps.includes('managed')) roamW += 0.1;
      if (gaps.includes('testing')) netW += 0.1;

      const sum = riskW + fraudW + roamW + netW + custW;
      buTickets["Risk"] += Math.round(opTickets * (riskW / sum));
      buTickets["Fraud"] += Math.round(opTickets * (fraudW / sum));
      buTickets["Roaming Management"] += Math.round(opTickets * (roamW / sum));
      buTickets["Network Security"] += Math.round(opTickets * (netW / sum));
      buTickets["Customer Intelligence"] += Math.round(opTickets * (custW / sum));
    });

    const months = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May"];
    const trend_12_months = months.map((m, idx) => {
      const avg = total / 12;
      const factor = 1 + Math.sin(idx / 1.5) * 0.15 + (Math.random() * 0.1 - 0.05);
      return { month: m, count: Math.max(1, Math.round(avg * factor)) };
    });

    const business_units = Object.entries(buTickets).map(([unit, tickets]) => ({
      unit,
      tickets: tickets || 1,
      color: buColors[unit]
    }));

    return {
      total_tickets: total,
      trend_12_months,
      business_units
    };
  };

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('portal_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [selectedCountry, setSelectedCountry] = useState(null);

  // Fetch single country data dynamically from API route
  useEffect(() => {
    if (!selectedCountry) return;
    const cName = typeof selectedCountry === 'object' ? (selectedCountry.country_name || selectedCountry.country) : selectedCountry;
    if (!cName) return;

    if (loadedCountries[cName] && loadedCountries[cName].isDbFetched) return;

    fetch(`/api/get-operator-data?country=${encodeURIComponent(cName)}`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && data.country) {
          const apiOps = (data.operators || []).map(op => {
            if (typeof op.impact_analysis === 'object' && op.impact_analysis) {
              return { ...op.impact_analysis, ...op, operator: op.operator_name || op.operator };
            }
            return { ...op, operator: op.operator_name || op.operator };
          });
          const countryObj = {
            ...(loadedCountries[cName] || {}),
            ...data.country,
            isDbFetched: true,
            sampleBundle: {
              tickets_by_operator: data.tickets_by_operator || {},
              amc_by_operator: data.amc_by_operator || {},
              competitors_by_operator: data.competitors_by_operator || {}
            },
            operators: apiOps.length > 0 ? apiOps : (isKamUser ? [] : (loadedCountries[cName]?.operators || []))
          };
          setLoadedCountries(prev => ({
            ...prev,
            [cName]: countryObj
          }));
        }
      })
      .catch(err => console.error(`Error fetching country data for ${cName}:`, err));
  }, [selectedCountry, loadedCountries, isKamUser]);

  const [currentLens, setCurrentLens] = useState('cluster');
  const [activeRegion, setActiveRegion] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [compareList, setCompareList] = useState([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [showGlobalOverview, setShowGlobalOverview] = useState(false);

  // KAM Filter States & Dropdowns
  const LENS_OPTIONS = [
    { key: 'none', label: 'No Lens' },
    { key: 'cluster', label: 'Market Cluster' },
    { key: 'fraud', label: 'Fraud Risk' },
    { key: 'fiveG', label: '5G Readiness' },
    { key: 'roaming', label: 'Roaming Intensity' },
    { key: 'arpu', label: 'ARPU Pressure' }
  ];
  const totalKamsCount = useMemo(() => {
    if (isKamUser) return currentUser?.kamName ? 1 : 0;
    return getAllKams().length;
  }, [isKamUser, currentUser]);
  const [selectedKam, setSelectedKam] = useState(isKamUser ? (currentUser?.kamName || null) : null);
  const [openDropdown, setOpenDropdown] = useState(null); // 'lens' | 'kam' | null
  const [kamSearchQuery, setKamSearchQuery] = useState('');
  const lensDropdownRef = useRef(null);
  const kamDropdownRef = useRef(null);
  const searchRef = useRef(null);
  const userMenuRef = useRef(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Outside click listener: only one list is open at a time, clicking outside closes it
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        openDropdown &&
        lensDropdownRef.current && !lensDropdownRef.current.contains(e.target) &&
        kamDropdownRef.current && !kamDropdownRef.current.contains(e.target)
      ) {
        setOpenDropdown(null);
      }
      if (searchResults.length > 0 && searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchResults([]);
      }
      if (isUserMenuOpen && userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setIsUserMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setIsUserMenuOpen(false);
        setSearchResults([]);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openDropdown, searchResults.length, isUserMenuOpen]);

  // When activeRegion is selected, get KAMs who handle countries in that region
  const availableKams = useMemo(() => {
    if (isKamUser) return currentUser?.kamName ? [currentUser.kamName] : [];
    return getKamsByRegion(activeRegion, countries);
  }, [activeRegion, countries, isKamUser, currentUser]);

  const filteredKams = useMemo(() => {
    if (!kamSearchQuery.trim()) return availableKams;
    const q = kamSearchQuery.toLowerCase().trim();
    return availableKams.filter(k => k.toLowerCase().includes(q));
  }, [availableKams, kamSearchQuery]);

  const kamCountriesList = useMemo(() => {
    return selectedKam ? getWebsiteCountriesByKam(selectedKam) : [];
  }, [selectedKam]);

  const kamDetails = useMemo(() => {
    return selectedKam ? getKamDetails(selectedKam) : null;
  }, [selectedKam]);

  const kamRegionsList = useMemo(() => {
    return selectedKam ? getRegionsByKam(selectedKam) : [];
  }, [selectedKam]);

  const [ticketData, setTicketData] = useState(null);
  const [amcData, setAmcData] = useState([]);
  const [competitorData, setCompetitorData] = useState([]);
  const [accountData, setAccountData] = useState(null);
  const [accountDataOverrides, setAccountDataOverrides] = useState({});
  const [submissions, setSubmissions] = useState([]);

  const handleAddSubmission = (formData) => {
    setSubmissions(prev => [
      ...prev,
      {
        ...formData,
        id: Date.now(),
        country: selectedCountry || 'Global',
        operator: selectedOperator || 'Global',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('operators');
  const [selectedOperator, setSelectedOperator] = useState(null);
  const [operatorPlan2027, setOperatorPlan2027] = useState(null);
  const [isPlanLoading, setIsPlanLoading] = useState(false);
  const [planLoadError, setPlanLoadError] = useState('');
  const [isDataSourcesOpen, setIsDataSourcesOpen] = useState(false);
  const [dataSourcesFilter, setDataSourcesFilter] = useState('all');

  const handleOpenDataSources = (sectionKey = 'all') => {
    setDataSourcesFilter(sectionKey || 'all');
    setIsDataSourcesOpen(true);
  };

  const handleUpdateAccountData = (country, newData) => {
    setAccountDataOverrides(prev => ({
      ...prev,
      [country]: newData
    }));
  };

  const aggregateRegionData = (regionName) => {
    const activeCountriesList = Object.entries(countries).filter(([name, c]) => {
      if (regionName === 'all') return true;
      return c.region === regionName;
    });

    if (activeCountriesList.length === 0) return null;

    const num_operators = activeCountriesList.reduce((sum, [_, c]) => sum + (c.num_operators || 0), 0);

    const statsKeys = ['mobile_penetration', 'gdp_growth', 'avg_age', 'avg_5g', 'avg_sub_growth', 'avg_market_health', 'fraud_score', 'roaming_intensity', 'internet_users', 'gdp_per_capita', 'population', 'mobile_users'];
    const stats = {};
    statsKeys.forEach(k => {
      const vals = activeCountriesList.map(([_, c]) => c.stats?.[k]).filter(v => v !== undefined && v !== null && !isNaN(v));
      stats[k] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    });

    const radarKeys = ['roaming_opportunity', 'fraud_risk', 'fiveG_upsell', 'arpu_pressure', 'subscriber_growth', 'regulatory_risk'];
    const radar = {};
    radarKeys.forEach(k => {
      const vals = activeCountriesList.map(([_, c]) => c.radar?.[k]).filter(v => v !== undefined && v !== null && !isNaN(v));
      radar[k] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 3.0;
    });

    const waterfallKeys = ['base', 'ott_substitution', 'arpu_compression', 'churn_pressure', 'roaming_upside', 'fiveG_upside', 'net'];
    const waterfall = {};
    waterfallKeys.forEach(k => {
      const vals = activeCountriesList.map(([_, c]) => c.waterfall?.[k]).filter(v => v !== undefined && v !== null && !isNaN(v));
      waterfall[k] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0.0;
    });

    const seasonal_roaming = {};
    for (let m = 1; m <= 12; m++) {
      const vals = activeCountriesList.map(([_, c]) => c.seasonal_roaming?.[m]).filter(v => v !== undefined && v !== null);
      seasonal_roaming[m] = vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 1;
    }

    const productScores = {};
    activeCountriesList.forEach(([_, c]) => {
      if (c.product_ranking) {
        c.product_ranking.forEach(pr => {
          if (!productScores[pr.product]) {
            productScores[pr.product] = { scores: [], reasons: [] };
          }
          productScores[pr.product].scores.push(pr.score);
          productScores[pr.product].reasons.push(pr.reason);
        });
      }
    });

    const product_ranking = Object.entries(productScores).map(([prod, data]) => {
      const score = Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length);
      return {
        product: prod,
        score: score,
        reason: `Aggregated fit for ${regionName === 'all' ? 'global' : regionName} region: average match score is ${score}%.`
      };
    }).sort((a, b) => b.score - a.score);

    const top_product = product_ranking.length > 0 ? product_ranking[0] : null;

    const operators = activeCountriesList.flatMap(([name, c]) =>
      (c.operators || []).map(op => ({ ...op, countryName: name }))
    );

    return {
      country: regionName === 'all' ? 'Global Overview' : `${regionName} Region`,
      region: regionName === 'all' ? 'Global' : regionName,
      sub_region: 'Aggregated Region Analysis',
      iso: 'WLD',
      num_operators,
      operators,
      stats,
      percentiles: stats,
      regional_averages: stats,
      radar,
      waterfall,
      seasonal_roaming,
      product_ranking,
      cluster_name: regionName === 'all' ? 'Global Markets' : `${regionName} Markets`,
      anomaly_text: null,
      top_product,
      anomaly_z_score: 0
    };
  };

  const getAggregatedTickets = (regionName) => {
    let total = 0;
    const buTickets = {};
    const monthlyTrend = Array.from({ length: 12 }, (_, i) => {
      const months = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May"];
      return { month: months[i], count: 0 };
    });

    Object.entries(MOCK_TICKETS).forEach(([country, data]) => {
      const cv = countries[country];
      if (cv && (regionName === 'all' || cv.region === regionName)) {
        total += data.total_tickets;
        data.trend_12_months.forEach((t, idx) => {
          monthlyTrend[idx].count += t.count;
        });
        data.business_units.forEach(bu => {
          if (!buTickets[bu.unit]) {
            buTickets[bu.unit] = { tickets: 0, color: bu.color };
          }
          buTickets[bu.unit].tickets += bu.tickets;
        });
      }
    });

    if (total === 0) {
      return {
        total_tickets: 4200,
        trend_12_months: monthlyTrend.map(m => ({ ...m, count: Math.floor(Math.random() * 200) + 150 })),
        business_units: [
          { unit: "Risk", tickets: 1200, color: "#7c3aed" },
          { unit: "Fraud", tickets: 1500, color: "#ef4444" },
          { unit: "Roaming Management", tickets: 800, color: "#10b981" },
          { unit: "Network Security", tickets: 400, color: "#3b82f6" },
          { unit: "Customer Intelligence", tickets: 300, color: "#ea580c" }
        ]
      };
    }

    return {
      total_tickets: total,
      trend_12_months: monthlyTrend,
      business_units: Object.entries(buTickets).map(([unit, info]) => ({
        unit,
        tickets: info.tickets,
        color: info.color
      }))
    };
  };

  const getAggregatedAMC = (regionName) => {
    const list = [];
    Object.entries(countries).forEach(([cName, cData]) => {
      if (regionName === 'all' || cData.region === regionName) {
        cData.operators?.forEach((op, opIdx) => {
          const opInsight = buildOperatorInsight(cName, op);
          if (opInsight) {
            opInsight.renewalSection.amcRenewal.forEach((amc, idx) => {
              const val = parseFloat(amc.value.replace(/[^0-9.]/g, '')) * 1000;
              list.push({
                contract_id: `AMC-2026-${op.operator.substring(0, 3).toUpperCase()}-${opIdx}-${idx}`,
                business_unit: amc.name.replace(' AMC Support', ''),
                client_name: `${op.operator} (${cName})`,
                outstanding_amount: val,
                due_date: `2026-11-${15 + idx * 5}`
              });
            });
          }
        });
      }
    });
    return list;
  };

  const getAggregatedAccountData = (regionName) => {
    const activeCountriesList = Object.entries(countries).filter(([name, c]) => {
      return regionName === 'all' || c.region === regionName;
    });

    if (activeCountriesList.length === 0) {
      return {
        productSection: { mobileumProducts: [], productFocusAreas: [], competitionProducts: [], productGaps: [], managedServicesPossibility: [], replaceableCompetitors: [], finalStrategies: [] },
        financialSection: { profit: '$0.0M Projected Potential', capexInvestment: '$0.0M Capex Enabled', note: 'No data' },
        renewalSection: { amcRenewal: [], managedServicesRenewal: [] },
        healthSection: { installedProductWiseSupportTicket: [], usageOfInstalledProducts: [] },
        plan2027Summary: { productsFocusedOn: [], totalPipelineM: 0 }
      };
    }

    let totalRevPot = 0;
    let totalCapex = 0;
    const allProducts = new Set();
    const allFocusAreas = new Set();
    const allCompetitors = new Set();
    const allGaps = new Set();
    const allStrategies = [];
    const amcRenewal = [];
    const managedServicesRenewal = [];
    const installedTicketsMap = {};
    const usageMap = {};

    activeCountriesList.forEach(([cName, cData]) => {
      const countryInsight = buildCountryInsight(cName, cData);
      if (!countryInsight) return;

      const rMatch = countryInsight.financialSection.profit.match(/\$?([0-9.]+)/);
      if (rMatch) totalRevPot += parseFloat(rMatch[1]);

      const cMatch = countryInsight.financialSection.capexInvestment.match(/\$?([0-9.]+)/);
      if (cMatch) totalCapex += parseFloat(cMatch[1]);

      countryInsight.productSection.mobileumProducts.forEach(p => allProducts.add(p));
      (countryInsight.productSection.productFocusAreas || []).forEach(p => allFocusAreas.add(p));
      countryInsight.productSection.competitionProducts.forEach(p => allCompetitors.add(p));
      countryInsight.productSection.productGaps.forEach(p => allGaps.add(p));
      countryInsight.productSection.finalStrategies.forEach(s => allStrategies.push(s));

      countryInsight.renewalSection.amcRenewal.forEach(amc => {
        amcRenewal.push(amc);
      });
      countryInsight.renewalSection.managedServicesRenewal.forEach(ms => {
        managedServicesRenewal.push(ms);
      });

      countryInsight.healthSection.installedProductWiseSupportTicket.forEach(t => {
        if (!installedTicketsMap[t.product]) {
          installedTicketsMap[t.product] = { tickets: 0, trend: t.trend };
        }
        installedTicketsMap[t.product].tickets += t.tickets;
      });
      countryInsight.healthSection.usageOfInstalledProducts.forEach(u => {
        usageMap[u.product] = (usageMap[u.product] || '') + `; ${u.product}: ${u.usage}`;
      });
    });

    return {
      productSection: {
        mobileumProducts: Array.from(allProducts).slice(0, 6),
        productFocusAreas: Array.from(allFocusAreas).slice(0, 6),
        competitionProducts: Array.from(allCompetitors).slice(0, 4),
        productGaps: Array.from(allGaps).slice(0, 4),
        managedServicesPossibility: ['Managed Services Transformation', 'SaaS Licensing Migration'],
        replaceableCompetitors: Array.from(allCompetitors).slice(0, 4),
        finalStrategies: allStrategies.slice(0, 5)
      },
      financialSection: {
        profit: `$${totalRevPot.toFixed(1)}M Projected Potential`,
        capexInvestment: `$${totalCapex.toFixed(1)}M Capex Enabled`,
        note: `Aggregated regional financial plan for the ${regionName === 'all' ? 'global' : regionName} markets.`
      },
      renewalSection: {
        amcRenewal: amcRenewal.slice(0, 5),
        managedServicesRenewal: managedServicesRenewal.slice(0, 3)
      },
      healthSection: {
        installedProductWiseSupportTicket: Object.entries(installedTicketsMap).slice(0, 5).map(([prod, info]) => ({
          product: prod,
          tickets: info.tickets,
          trend: info.trend
        })),
        usageOfInstalledProducts: Object.entries(usageMap).slice(0, 5).map(([prod, txt]) => ({
          product: prod,
          usage: 'Aggregated regional solution usage'
        }))
      },
      plan2027Summary: {
        productsFocusedOn: Array.from(allFocusAreas).slice(0, 4),
        totalPipelineM: Number(totalRevPot.toFixed(1))
      }
    };
  };

  // Sync Account Profile immediately whenever the active operator's 2027 plan changes
  useEffect(() => {
    const unsub = subscribePlanChanges((changedKey, updatedPlan) => {
      if (!selectedCountry || !selectedOperator) return;
      if (makeOperatorKey(selectedCountry, selectedOperator) === changedKey) {
        setOperatorPlan2027(updatedPlan);
        const cData = countries[selectedCountry];
        const opData = (cData?.operators || []).find(o => o.operator === selectedOperator);
        if (opData) {
          const rebuilt = buildOperatorInsight(selectedCountry, opData, updatedPlan);
          setAccountData(prev => {
            if (!prev) return rebuilt;
            return {
              ...prev,
              ...rebuilt,
              healthSection: prev.healthSection || rebuilt.healthSection
            };
          });
        }
      }
    });
    return unsub;
  }, [selectedCountry, selectedOperator, countries]);

  const reloadCurrentPlan2027 = async () => {
    if (!selectedCountry || !selectedOperator) return;
    setIsPlanLoading(true);
    setPlanLoadError('');
    try {
      const freshPlan = await fetchOperatorPlan(selectedCountry, selectedOperator, { forceRefresh: true });
      setOperatorPlan2027(freshPlan);
    } catch (err) {
      setPlanLoadError(err.message || 'Failed to load 2027 plan');
    } finally {
      setIsPlanLoading(false);
    }
  };

  useEffect(() => {
    setIsDataLoading(true);
    let isMounted = true;

    const loadData = async () => {
      if (!selectedCountry) {
        const tickets = getAggregatedTickets(activeRegion);
        const amcs = getAggregatedAMC(activeRegion);
        const accountInsight = getAggregatedAccountData(activeRegion);

        if (!isMounted) return;
        setOperatorPlan2027(null);
        setTicketData(tickets);
        setAmcData(amcs);
        setCompetitorData(MOCK_COMPETITORS);
        setAccountData(accountInsight);
        setIsDataLoading(false);
        return;
      }

      const cData = countries[selectedCountry];
      let tickets = getDynamicCountryTickets(selectedCountry, cData);

      let ops = cData?.operators || [];
      const amcs = [];
      ops.forEach((op, opIdx) => {
        const opInsight = buildOperatorInsight(selectedCountry, op);
        if (opInsight) {
          opInsight.renewalSection.amcRenewal.forEach((amc, idx) => {
            const parsedVal = parseFloat(String(amc.value || '').replace(/[^0-9.]/g, '')) * 1000;
            const val = Number.isFinite(parsedVal) && parsedVal > 0 ? parsedVal : 120000;
            amcs.push({
              contract_id: `AMC-2027-OP${opIdx}-${idx}`,
              business_unit: amc.name.replace(' AMC Support', ''),
              client_name: op.operator,
              outstanding_amount: val,
              due_date: `2027-11-${15 + idx * 5}`
            });
          });
        }
      });

      let opInsight = buildCountryInsight(selectedCountry, cData);
      let opSpecificCompetitors = MOCK_COMPETITORS;
      if (selectedOperator) {
        setIsPlanLoading(true);
        setPlanLoadError('');
        const opData = ops.find(o => o.operator === selectedOperator) || { operator: selectedOperator };
        const opKey = makeOperatorKey(selectedCountry, selectedOperator);

        const sampleTicketsRec = cData?.sampleBundle?.tickets_by_operator?.[opKey] || sampleOperatorsData?.tickets_by_operator?.[opKey];
        if (sampleTicketsRec) {
          const months = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May'];
          const tot = Math.max(12, sampleTicketsRec.total_tickets || 24);
          tickets = {
            total_tickets: tot,
            trend_12_months: months.map((m, idx) => ({
              month: m,
              count: Math.max(1, Math.round((tot / 12) * (0.85 + ((idx % 4) * 0.1))))
            })),
            business_units: [
              { unit: 'Risk', tickets: sampleTicketsRec.bu_risk || 1, color: '#7c3aed' },
              { unit: 'Fraud', tickets: sampleTicketsRec.bu_fraud || 1, color: '#ef4444' },
              { unit: 'Roaming Management', tickets: sampleTicketsRec.bu_roaming || 1, color: '#10b981' },
              { unit: 'Network Security', tickets: sampleTicketsRec.bu_network_security || 1, color: '#3b82f6' },
              { unit: 'Customer Intelligence', tickets: sampleTicketsRec.bu_customer_intelligence || 1, color: '#ea580c' }
            ]
          };
        }

        const sampleAmcList = cData?.sampleBundle?.amc_by_operator?.[opKey] || sampleOperatorsData?.amc_by_operator?.[opKey];
        if (Array.isArray(sampleAmcList) && sampleAmcList.length > 0) {
          amcs.length = 0;
          amcs.push(...sampleAmcList);
        }

        const sampleCompList = cData?.sampleBundle?.competitors_by_operator?.[opKey] || sampleOperatorsData?.competitors_by_operator?.[opKey];
        if (Array.isArray(sampleCompList) && sampleCompList.length > 0) {
          opSpecificCompetitors = sampleCompList;
        }

        try {
          const [loadedPlan, wsData, healthData] = await Promise.all([
            fetchOperatorPlan(selectedCountry, selectedOperator, { forceRefresh: true }).catch(err => {
              if (isMounted) setPlanLoadError(err.message || 'Failed to load 2027 plan');
              return null;
            }),
            fetchWhiteSpace(selectedOperator, selectedCountry),
            fetchHealthDetail(selectedOperator, selectedCountry)
          ]);

          if (isMounted) {
            setOperatorPlan2027(loadedPlan);
            setIsPlanLoading(false);
          }

          opInsight = buildOperatorInsight(selectedCountry, opData, loadedPlan);

          if (wsData && wsData.business_units && wsData.business_units.length > 0) {
            const newAmcs = [];
            let contractCounter = 1;
            wsData.business_units.filter(bu => bu.covered).forEach(bu => {
              newAmcs.push({
                contract_id: `AMC-SKYGENI-${contractCounter++}`,
                business_unit: bu.bu,
                client_name: selectedOperator,
                outstanding_amount: Math.round(Math.random() * 300000 + 100000),
                due_date: '2027-12-31'
              });
            });
            amcs.length = 0;
            amcs.push(...newAmcs);
          }

          if (healthData && healthData.summary) {
            opInsight.healthSection.customerHealth = healthData;
            if (healthData.business_units && healthData.business_units.length > 0) {
              const realTickets = healthData.business_units.map(bu => {
                const t = (bu.raw_data && bu.raw_data["Total S1+S2+S3 Tickets created last 3 months"]) || 0;
                const csat = (bu.raw_data && bu.raw_data["CSAT"]) || "Green";
                return {
                  product: bu.bu_name_or_count,
                  tickets: t,
                  trend: csat === "Green" ? "Stable" : "Needs Attention"
                };
              });
              realTickets.sort((a, b) => b.tickets - a.tickets);
              opInsight.healthSection.installedProductWiseSupportTicket = realTickets;
              opInsight.healthSection.usageOfInstalledProducts = realTickets.map(bu => ({
                product: bu.product,
                usage: `Active deployment for ${bu.product} BU. Monitoring performance and SLA metrics.`
              }));
            }
          }
        } catch (e) {
          console.error("Failed to fetch operator 2027 plan / health data", e);
          if (isMounted) setIsPlanLoading(false);
          opInsight = buildOperatorInsight(selectedCountry, opData);
        }
      } else {
        // Country-level view: fetch 2027 plans for operators so Account Profile reflects saved plans
        if (isMounted) setOperatorPlan2027(null);
        try {
          const countryPlans = await fetchPlansForCountry(selectedCountry, ops);
          const plansMap = {};
          countryPlans.forEach(p => {
            if (p?.operatorKey) plansMap[p.operatorKey] = p;
          });
          opInsight = buildCountryInsight(selectedCountry, cData, plansMap);
        } catch (e) {
          console.warn("Could not fetch country operator plans", e);
        }
      }

      // Fetch overrides from backend
      let backendOverrides = {};
      try {
        const res = await fetch(`/api/get-overrides?countryId=${encodeURIComponent(selectedCountry)}&operatorId=${encodeURIComponent(selectedOperator || 'Global')}`);
        if (res.ok) {
          backendOverrides = await res.json();
        }
      } catch (err) {
        console.warn("Could not fetch overrides from backend; falling back to local state.", err);
      }

      if (!isMounted) return;

      setTicketData(tickets);
      setAmcData(amcs);
      setCompetitorData(opSpecificCompetitors);

      // Merge backend overrides onto opInsight (2027 plan remains source of truth for strategies, focus areas & gaps)
      let mergedInsight = { ...opInsight };
      if (backendOverrides && Object.keys(backendOverrides).length > 0) {
        for (const section in backendOverrides) {
          if (section === 'plan2026') continue;
          if (!mergedInsight[section]) mergedInsight[section] = {};
          mergedInsight[section]._editedFields = mergedInsight[section]._editedFields || {};
          for (const fieldName in backendOverrides[section]) {
            if (section === 'productSection' && ['finalStrategies', 'productFocusAreas', 'productGaps'].includes(fieldName)) {
              continue;
            }
            mergedInsight[section][fieldName] = backendOverrides[section][fieldName];
            mergedInsight[section]._editedFields[fieldName] = true;
          }
        }
      }

      // Then merge local unsaved overrides (if any, e.g., from immediate saves)
      if (accountDataOverrides[selectedCountry]) {
        for (const section in accountDataOverrides[selectedCountry]) {
          if (!mergedInsight[section]) mergedInsight[section] = {};
          mergedInsight[section] = { ...mergedInsight[section], ...accountDataOverrides[selectedCountry][section] };
        }
      }

      setAccountData(mergedInsight);
      setIsDataLoading(false);

      // Merge complete
    };

    // Add a slight artificial delay for UI smoothness if desired, or just call immediately
    const timer = setTimeout(() => {
      loadData();
    }, 250);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [selectedCountry, selectedOperator, activeRegion, accountDataOverrides]);

  // Reset tab and operator on country change
  useEffect(() => {
    setActiveTab('operators');
    setSelectedOperator(null);
  }, [selectedCountry]);

  // Reset operator selection on tab change if moving away from operator/account context
  useEffect(() => {
    if (activeTab !== 'account' && activeTab !== 'operators') {
      setSelectedOperator(null);
    }
  }, [activeTab]);

  // Sync theme state with DOM element class & localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark-theme');
    } else {
      root.classList.remove('dark-theme');
    }
    try {
      localStorage.setItem('portal_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Handle search typing
  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    const queryLower = q.toLowerCase().trim();
    const matches = Object.keys(countries)
      .filter(c => c.toLowerCase().includes(queryLower))
      .sort((a, b) => {
        const aStarts = a.toLowerCase().startsWith(queryLower);
        const bStarts = b.toLowerCase().startsWith(queryLower);
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return a.localeCompare(b);
      })
      .slice(0, 10);
    setSearchResults(matches);
  };

  const handleSelectSearchItem = (name) => {
    setSelectedCountry(name);
    setSearchQuery('');
    setSearchResults([]);
  };

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const openCompareModal = () => {
    if (selectedCountry && compareList.length < 3 && !compareList.includes(selectedCountry)) {
      setCompareList(prev => [...prev, selectedCountry]);
    }
    setIsCompareOpen(true);
  };

  const removeCompare = (name) => {
    setCompareList(prev => prev.filter(c => c !== name));
  };

  const renderKamDropdownMenu = () => (
    <div
      className="filter-dropdown-menu"
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        left: 0,
        width: '310px',
        maxHeight: '420px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
        padding: '8px',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        gap: '6px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px', borderBottom: '1px solid var(--border)', paddingBottom: '6px', gap: '6px' }}>
        <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-primary)' }}>
          {activeRegion !== 'all' ? `${activeRegion} KAMs` : 'Key Account Managers'} ({availableKams.length})
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="kam-csv-btn"
            style={{ padding: '2px 7px', fontSize: '9.5px' }}
            onClick={(e) => {
              e.stopPropagation();
              triggerKamCsvDownload(isKamUser ? { kamName: currentUser.kamName } : {});
            }}
            title="Download KAM Master CSV"
          >
            ↓ KAM CSV
          </button>
          {selectedKam && !isKamUser && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedKam(null);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                fontSize: '11px',
                color: 'var(--blue)',
                cursor: 'pointer',
                fontWeight: '600',
                padding: '2px 4px'
              }}
            >
              Clear (✕)
            </button>
          )}
        </div>
      </div>

      <input
        type="text"
        placeholder={`Search ${activeRegion !== 'all' ? activeRegion : ''} KAM...`}
        value={kamSearchQuery}
        onChange={e => setKamSearchQuery(e.target.value)}
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          padding: '6px 8px',
          fontSize: '11px',
          background: 'var(--bg-card2)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          color: 'var(--text-primary)',
          outline: 'none',
          boxSizing: 'border-box'
        }}
      />

      <div style={{ overflowY: 'auto', maxHeight: '250px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {filteredKams.length === 0 ? (
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', padding: '16px', textAlign: 'center' }}>
            No KAMs found in {activeRegion !== 'all' ? activeRegion : 'portal'}
          </div>
        ) : (
          filteredKams.map(kam => {
            const isSelected = selectedKam === kam;
            const d = getKamDetails(kam);
            const regs = getRegionsByKam(kam);
            return (
              <button
                key={kam}
                onClick={() => {
                  setSelectedKam(kam);
                  setOpenDropdown(null);
                  setSelectedCountry(null);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 10px',
                  fontSize: '12px',
                  fontWeight: isSelected ? '700' : '500',
                  color: isSelected ? '#ffffff' : 'var(--text-primary)',
                  background: isSelected ? 'var(--blue)' : 'transparent',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  transition: 'background 0.15s ease'
                }}
                onMouseOver={e => {
                  if (!isSelected) e.currentTarget.style.background = 'var(--bg-card2)';
                }}
                onMouseOut={e => {
                  if (!isSelected) e.currentTarget.style.background = 'transparent';
                }}
              >
                <div>
                  <div style={{ fontSize: '12px' }}>{kam}</div>
                  <div style={{ fontSize: '10px', opacity: isSelected ? 0.9 : 0.6, fontWeight: '400', marginTop: '1px' }}>
                    {d?.operator_count || 0} ops · {d?.country_count || 0} {(d?.country_count || 0) === 1 ? 'country' : 'countries'} · {regs.join(', ')}
                  </div>
                </div>
                {isSelected && <span style={{ fontSize: '12px' }}>✓</span>}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* TOP BAR */}
      <div id="topbar">
        <div className="logo">
          <div className="logo-dot"></div>
          <span>MOBILEUM</span>
          <span className="subtitle">GLOBAL TELECOM INTELLIGENCE PLATFORM</span>
        </div>
        <div className="spacer"></div>
        <div className="stats-bar">
          <div className="stat-pill">Countries <span>{totalCountriesCount || metadata.total_countries || 192}</span></div>
          <div className="stat-pill">Operators <span>{totalOperatorsCount || metadata.total_operators || 658}</span></div>
          <div className="stat-pill">Regions <span>{totalRegionsCount || metadata.regions?.length || 5}</span></div>
          <div className="stat-pill">KAMs <span>{totalKamsCount}</span></div>
        </div>

        <div className="topbar-actions">
          <div className="topbar-search-wrap" ref={searchRef}>
            <input
              type="text"
              id="search-box"
              placeholder="Search country..."
              value={searchQuery}
              onChange={handleSearchChange}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchResults([]);
              }}
              autoComplete="off"
            />
            {searchResults.length > 0 && (
              <div id="search-results">
                {searchResults.map(c => (
                  <div
                    key={c}
                    className="search-item"
                    onClick={() => handleSelectSearchItem(c)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <CountryFlag iso={countries[c]?.iso} country={c} size="small" />
                      <span>{c}</span>
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>
                      {countries[c].region}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="topbar-desktop-controls">
            <button
              type="button"
              className="topbar-icon-btn"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <MoonIcon /> : <SunIcon />}
            </button>

            {currentUser && isAdminOrOwner && (
              <button
                type="button"
                className="topbar-icon-btn"
                onClick={() => setIsUserManagementOpen(true)}
                title="Users"
                aria-label="Users"
              >
                <UsersIcon />
              </button>
            )}

            {currentUser && (
              <div
                className="topbar-user-chip"
                title={
                  currentUser.role === 'kam' && currentUser.kamName
                    ? `${currentUser.name || currentUser.email} (${currentUser.email}) · KAM: ${currentUser.kamName}`
                    : `${currentUser.name || currentUser.email} (${currentUser.email})`
                }
              >
                <span className="topbar-avatar" aria-hidden="true">
                  {getUserInitials(currentUser.name, currentUser.email)}
                </span>
                <span className="topbar-user-name">
                  {currentUser.name || currentUser.email}
                </span>
                <span className={`topbar-role-badge topbar-role-${currentUser.role === 'owner' ? 'admin' : currentUser.role}`}>
                  {currentUser.displayRole || (currentUser.role === 'kam' ? 'KAM' : currentUser.role === 'management' ? 'Management' : 'Admin')}
                </span>
              </div>
            )}

            {currentUser && onLogout && (
              <button
                type="button"
                className="topbar-icon-btn topbar-signout-btn"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
              >
                <SignOutIcon />
              </button>
            )}
          </div>

          {/* Narrow screens: collapse user chip, users, dark mode, and sign out into one avatar menu */}
          <div className="topbar-mobile-menu-wrap" ref={userMenuRef}>
            <button
              type="button"
              className="topbar-avatar-menu-btn"
              onClick={() => setIsUserMenuOpen(prev => !prev)}
              aria-haspopup="menu"
              aria-expanded={isUserMenuOpen}
              aria-label="Account and display menu"
              title={currentUser ? `${currentUser.name || currentUser.email} (${currentUser.displayRole})` : 'Menu'}
            >
              <span className="topbar-avatar">
                {currentUser ? getUserInitials(currentUser.name, currentUser.email) : 'U'}
              </span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {isUserMenuOpen && (
              <div className="topbar-mobile-dropdown" role="menu">
                {currentUser && (
                  <div className="topbar-mobile-user-header">
                    <span className="topbar-avatar topbar-avatar-lg" aria-hidden="true">
                      {getUserInitials(currentUser.name, currentUser.email)}
                    </span>
                    <div className="topbar-mobile-user-meta">
                      <div className="topbar-mobile-user-name">{currentUser.name || currentUser.email}</div>
                      <div className="topbar-mobile-user-email">{currentUser.email}</div>
                      <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className={`topbar-role-badge topbar-role-${currentUser.role === 'owner' ? 'admin' : currentUser.role}`}>
                          {currentUser.displayRole || 'User'}
                        </span>
                        {currentUser.role === 'kam' && currentUser.kamName && (
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {currentUser.kamName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="topbar-mobile-divider" />

                <button
                  type="button"
                  role="menuitem"
                  className="topbar-mobile-item"
                  onClick={() => {
                    toggleTheme();
                    setIsUserMenuOpen(false);
                  }}
                >
                  {theme === 'light' ? <MoonIcon /> : <SunIcon />}
                  <span>{theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}</span>
                </button>

                {currentUser && isAdminOrOwner && (
                  <button
                    type="button"
                    role="menuitem"
                    className="topbar-mobile-item"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setIsUserManagementOpen(true);
                    }}
                  >
                    <UsersIcon />
                    <span>Users</span>
                  </button>
                )}

                {currentUser && onLogout && (
                  <button
                    type="button"
                    role="menuitem"
                    className="topbar-mobile-item topbar-mobile-item-danger"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <SignOutIcon />
                    <span>Sign out</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
          {/* FILTER BAR */}
          {/* FILTER BAR */}
          <div id="filterbar">
            {/* 1. Top filter bar: show only two buttons, "Map Lens" and "KAM" */}
            <div className="filter-dropdown-wrapper" ref={lensDropdownRef} style={{ position: 'relative' }}>
              <button
                id="btn-map-lens"
                className={`filter-btn ${openDropdown === 'lens' ? 'active' : ''}`}
                onClick={() => setOpenDropdown(prev => prev === 'lens' ? null : 'lens')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <span>Map Lens</span>
                <span style={{ fontSize: '8px', opacity: 0.8 }}>▼</span>
              </button>
              {openDropdown === 'lens' && (
                <div
                  className="filter-dropdown-menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    minWidth: '190px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
                    padding: '6px',
                    zIndex: 10000,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px'
                  }}
                >
                  <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', padding: '4px 8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Map Lens
                  </div>
                  {LENS_OPTIONS.map(lens => {
                    const isSelected = currentLens === lens.key;
                    return (
                      <button
                        key={lens.key}
                        onClick={() => {
                          setCurrentLens(lens.key);
                          setOpenDropdown(null);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '7px 10px',
                          fontSize: '12px',
                          fontWeight: isSelected ? '700' : '500',
                          color: isSelected ? '#ffffff' : 'var(--text-primary)',
                          background: isSelected ? 'var(--blue)' : 'transparent',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseOver={e => {
                          if (!isSelected) e.currentTarget.style.background = 'var(--bg-card2)';
                        }}
                        onMouseOut={e => {
                          if (!isSelected) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span>{lens.label}</span>
                        {isSelected && <span style={{ fontSize: '12px' }}>✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="filter-dropdown-wrapper" ref={kamDropdownRef} style={{ position: 'relative' }}>
              <button
                id="btn-kam"
                className={`filter-btn ${openDropdown === 'kam' || selectedKam ? 'active' : ''}`}
                onClick={() => setOpenDropdown(prev => prev === 'kam' ? null : 'kam')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <span>{selectedKam ? `KAM: ${selectedKam}` : 'KAM'}</span>
                <span style={{ fontSize: '8px', opacity: 0.8 }}>▼</span>
              </button>
              {openDropdown === 'kam' && renderKamDropdownMenu()}
            </div>

            <div className="filter-sep"></div>

            {/* Region row */}
            <span className="lens-label">REGION:</span>
            {['all', 'MENA', 'Europe', 'APAC', 'LATAM', 'Africa'].map(region => (
              <button
                key={region}
                className={`filter-btn ${!showHealthAnalytics && activeRegion === region ? 'active' : ''}`}
                onClick={() => {
                  setShowHealthAnalytics(false);
                  setActiveRegion(region);
                  setSelectedCountry(null);
                  if (!isKamUser && selectedKam && region !== 'all') {
                    const kamsInNewRegion = getKamsByRegion(region, countries);
                    if (!kamsInNewRegion.includes(selectedKam)) {
                      setSelectedKam(null);
                    }
                  }
                }}
              >
                {region === 'all' ? 'All Regions' : region}
              </button>
            ))}

            <div className="filter-sep"></div>

            <button
              className={`filter-btn ${!showHealthAnalytics && showGlobalOverview && !selectedCountry ? 'active' : ''}`}
              onClick={() => {
                setShowHealthAnalytics(false);
                setSelectedCountry(null);
                setShowGlobalOverview(prev => !prev);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              Global Overview
            </button>

            <div className="filter-sep"></div>

            <button className="filter-btn" onClick={openCompareModal}>
              Compare Countries
            </button>

            <div className="filter-sep"></div>

            <button
              id="btn-data-sources"
              className={`filter-btn ${isDataSourcesOpen ? 'active' : ''}`}
              onClick={() => handleOpenDataSources('all')}
            >
              Data Sources
            </button>

            {SHOW_GLOBAL_ANALYTICS && canViewAnalytics && (
              <>
                <div className="filter-sep"></div>
                <button
                  id="btn-analytics"
                  className={`filter-btn ${showHealthAnalytics ? 'active' : ''}`}
                  onClick={() => {
                    setShowHealthAnalytics(prev => {
                      const next = !prev;
                      if (next) {
                        setAnalyticsInitialCustomer(null);
                        setAnalyticsInitialCountry(null);
                        setSelectedCountry(null);
                        setSelectedOperator(null);
                        setShowGlobalOverview(false);
                      }
                      return next;
                    });
                  }}
                >
                  Analytics
                </button>
              </>
            )}
          </div>

      {/* MAIN APP CONTAINER */}
      <div id="app">
        <div className="app-main-layout">

          {SHOW_GLOBAL_ANALYTICS && showHealthAnalytics && canViewAnalytics ? (
            <HealthAnalytics
              theme={theme}
              initialCustomer={analyticsInitialCustomer}
              initialCountry={analyticsInitialCountry}
              onClose={() => {
                setShowHealthAnalytics(false);
                setAnalyticsInitialCustomer(null);
                setAnalyticsInitialCountry(null);
              }}
            />
          ) : selectedCountry ? (
            // SIDE-BY-SIDE VIEW: Country Context Sidebar & Dynamic Operator Details (No Map)
            <>
              {/* Left Panel: Static Country Sidebar */}
              <StaticCountrySidebar
                selectedCountry={selectedCountry}
                countryData={countries[selectedCountry]}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                onClose={() => {
                  setSelectedCountry(null);
                  setSelectedOperator(null);
                }}
                getFlagEmoji={getFlagEmoji}
                selectedOperator={selectedOperator}
                onSelectOperator={(opName) => {
                  setSelectedOperator(opName);
                  if (opName) {
                    setActiveTab('account');
                  } else {
                    setActiveTab('operators');
                  }
                }}
                macroFetchedAt={macroData?.fetchedAt}
                isMacroRefreshing={isMacroRefreshing}
                onRefreshMacroData={canRefreshMacro ? handleRefreshMacroData : null}
                onOpenDataSources={handleOpenDataSources}
              />

              {/* Right Panel: Dynamic Operator Details Dashboard */}
              <div className="dashboard-wrapper">
                <DynamicCenterDashboard
                  selectedCountry={selectedCountry}
                  countryData={countries[selectedCountry]}
                  allCountries={countries}
                  metadata={metadata}
                  getFlagEmoji={getFlagEmoji}
                  theme={theme}
                  ticketData={ticketData}
                  amcData={amcData}
                  competitorData={competitorData}
                  accountData={accountData}
                  isDataLoading={isDataLoading}
                  activeTab={activeTab}
                  setActiveTab={setActiveTab}
                  selectedOperator={selectedOperator}
                  setSelectedOperator={setSelectedOperator}
                  setSelectedCountry={setSelectedCountry}
                  submissions={submissions}
                  onAddSubmission={handleAddSubmission}
                  onUpdateAccountData={handleUpdateAccountData}
                  operatorPlan2027={operatorPlan2027}
                  isPlanLoading={isPlanLoading}
                  planLoadError={planLoadError}
                  onReloadPlan={reloadCurrentPlan2027}
                  onPlanSaved={(savedPlan) => setOperatorPlan2027(savedPlan)}
                  onOpenDataSources={handleOpenDataSources}
                  canEditOverrides={canEditOverrides}
                  currentUser={currentUser}
                  healthAnalyticsDataset={canViewAnalytics ? healthAnalyticsDataset : null}
                  onOpenFullAnalyticsCustomer={(custName, countryName, operatorName, openedFromCountry = false) => {
                    if (!canViewAnalytics) return;
                    setFullAnalyticsState({
                      mode: 'customer',
                      customerName: custName,
                      countryName: countryName || selectedCountry,
                      operatorName: operatorName || null,
                      originLabel: openedFromCountry
                        ? (countryName || selectedCountry || custName)
                        : (operatorName || selectedOperator || custName),
                      canBackToCountry: Boolean(openedFromCountry)
                    });
                  }}
                  onOpenFullAnalyticsCountry={(countryName) => {
                    if (!canViewAnalytics) return;
                    setFullAnalyticsState({
                      mode: 'country',
                      countryName: countryName || selectedCountry,
                      originLabel: countryName || selectedCountry,
                      canBackToCountry: true
                    });
                  }}
                  activeRegion={activeRegion}
                  setActiveRegion={setActiveRegion}
                  onCloseOverview={() => { }}
                  onExportReport={() => exportReport(selectedCountry, countries[selectedCountry], metadata, selectedOperator, {
                    accountInsights: { [selectedCountry]: accountData },
                    amcData: amcData,
                    ticketData: MOCK_TICKETS[selectedCountry],
                    competitors: MOCK_COMPETITORS
                  })}
                  onExportPPT={() => exportPPT(selectedCountry, countries[selectedCountry], metadata, selectedOperator, {
                    accountInsights: { [selectedCountry]: accountData },
                    amcData: amcData,
                    ticketData: MOCK_TICKETS[selectedCountry],
                    competitors: MOCK_COMPETITORS
                  })}
                />
              </div>
            </>
          ) : (
            // MAP VIEW: Show map when no country is selected
            <>
              {/* Left panel: Map */}
              <div style={{ display: showGlobalOverview ? 'none' : 'flex' }} className="map-view-wrapper">
                <div className="map-view-container">
                  {selectedKam && kamDetails ? (
                    <div className="kam-sidebar" style={{
                      width: '340px',
                      background: 'var(--bg-card)',
                      borderRight: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                      overflow: 'hidden',
                      zIndex: 10
                    }}>
                      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <div>
                            <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              Key Account Manager
                            </div>
                            <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {selectedKam}
                            </div>
                          </div>
                        {!isKamUser && (
                          <button
                            onClick={() => setSelectedKam(null)}
                            title="Clear KAM filter"
                            style={{
                              background: 'transparent',
                              border: '1px solid var(--border)',
                              borderRadius: '6px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              cursor: 'pointer',
                              color: 'var(--text-muted)'
                            }}
                          >
                            ✕
                          </button>
                        )}
                        </div>

                        {/* Regions handled */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '8px' }}>
                          {kamRegionsList.map(reg => (
                            <span key={reg} style={{
                              fontSize: '10px',
                              fontWeight: '600',
                              padding: '2px 8px',
                              borderRadius: '12px',
                              background: 'var(--bg-card2)',
                              border: '1px solid var(--border)',
                              color: 'var(--text-secondary)'
                            }}>
                              {reg}
                            </span>
                          ))}
                        </div>

                        {kamDetails.gms && kamDetails.gms.length > 0 && (
                          <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', marginTop: '7px' }}>
                            <strong>GM:</strong> {kamDetails.gms.join('; ')}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                            {kamDetails.operator_count} {kamDetails.operator_count === 1 ? 'operator' : 'operators'} · {kamDetails.country_count} {kamDetails.country_count === 1 ? 'country' : 'countries'}
                            {kamDetails.row_count > kamDetails.operator_count ? ` (${kamDetails.row_count} rows)` : ''}
                          </div>
                          <button
                            type="button"
                            className="kam-csv-btn"
                            onClick={() => triggerKamCsvDownload({ kamName: selectedKam })}
                            title={`Download KAM CSV for ${selectedKam}`}
                          >
                            ↓ Download KAM CSV
                          </button>
                        </div>
                      </div>

                      <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {(() => {
                          const byCountry = new Map();
                          for (const opEntry of (kamDetails.operators || [])) {
                            if (!byCountry.has(opEntry.country)) byCountry.set(opEntry.country, []);
                            byCountry.get(opEntry.country).push(opEntry);
                          }
                          return Array.from(byCountry.entries()).map(([kamCountry, opItems]) => {
                            const webCountryKey = resolveWebsiteCountryKey(kamCountry) ||
                              (opItems.find(x => x.website_matches && x.website_matches.length > 0)?.website_matches[0]?.country) ||
                              (countries[kamCountry] ? kamCountry : null);
                            const c = webCountryKey ? countries[webCountryKey] : null;
                            const cKam = webCountryKey ? getCountryKamInfo(webCountryKey) : null;
                            const clr = c ? (CLUSTER_COLORS[c.cluster_name] || '#3b82f6') : '#64748b';
                            return (
                              <div
                                key={kamCountry}
                                className="region-country-card"
                                style={{
                                  background: 'var(--bg-card2)',
                                  border: '1px solid var(--border)',
                                  borderRadius: '8px',
                                  padding: '10px 12px',
                                  transition: 'all 0.2s ease'
                                }}
                              >
                                <div
                                  onClick={() => {
                                    if (webCountryKey && countries[webCountryKey]) {
                                      setSelectedCountry(webCountryKey);
                                      setSelectedOperator(null);
                                    }
                                  }}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    cursor: webCountryKey ? 'pointer' : 'default',
                                    marginBottom: '6px'
                                  }}
                                >
                                  <span style={{ fontSize: '12.5px', fontWeight: '700', color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    {c && <CountryFlag iso={c.iso} country={webCountryKey} size="small" />}
                                    <span>{kamCountry}</span>
                                  </span>
                                  <span style={{
                                    fontSize: '9px',
                                    background: `${clr}15`,
                                    color: clr,
                                    border: `1px solid ${clr}33`,
                                    padding: '2px 6px',
                                    borderRadius: '10px',
                                    fontWeight: '600'
                                  }}>
                                    {opItems.length} {opItems.length === 1 ? 'Op' : 'Ops'}
                                  </span>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  {opItems.map((opItem, oIdx) => {
                                    const firstWebMatch = (opItem.website_matches && opItem.website_matches[0]) || null;
                                    const hasWebMatch = Boolean(firstWebMatch);
                                    const targetCountry = (firstWebMatch && firstWebMatch.country) || webCountryKey;
                                    const targetOp = (firstWebMatch && firstWebMatch.operator) || opItem.operator;
                                    const isSampleOp = Boolean(!hasWebMatch);
                                    return (
                                      <div
                                        key={`${opItem.row_num}-${oIdx}`}
                                        onClick={() => {
                                          if (targetCountry && countries[targetCountry]) {
                                            setSelectedCountry(targetCountry);
                                            setSelectedOperator(targetOp);
                                            setActiveTab('account');
                                          }
                                        }}
                                        title={hasWebMatch ? `Confirmed in KAM data — ${firstWebMatch.operator} (${firstWebMatch.country})` : 'Confirmed in KAM data (Sample operator profile)'}
                                        style={{
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: '2px',
                                          padding: '6px 8px',
                                          borderRadius: '6px',
                                          background: 'var(--bg-card)',
                                          border: '1px solid var(--border)',
                                          cursor: (targetCountry && countries[targetCountry]) ? 'pointer' : 'default'
                                        }}
                                      >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '600', color: 'var(--text-primary)' }}>
                                          <KamDot confirmed={true} />
                                          <span>{opItem.operator}</span>
                                          {SHOW_SAMPLE_BADGE && isSampleOp && (
                                            <span style={{ fontSize: '8.5px', fontWeight: '700', color: '#d97706', background: '#fef3c7', border: '1px solid #f59e0b', padding: '0 4px', borderRadius: '4px', marginLeft: 'auto' }}>
                                              Sample data
                                            </span>
                                          )}
                                        </div>
                                        <div style={{ fontSize: '9.5px', color: 'var(--text-muted)', paddingLeft: '14px' }}>
                                          {opItem.region_display || opItem.region}{opItem.gm ? ` · GM: ${opItem.gm}` : ''}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                {cKam && (
                                  <div style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '6px' }}>
                                    Website: {cKam.mapping_label}
                                  </div>
                                )}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  ) : activeRegion !== 'all' ? (
                    <div className="region-sidebar" style={{
                      width: '320px',
                      background: 'var(--bg-card)',
                      borderRight: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                      overflow: 'hidden'
                    }}>
                      <div style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>
                        <div style={{ fontSize: '18px', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)' }}>
                          {activeRegion} Countries
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {Object.values(countries).filter(c => c.region === activeRegion).length} markets available
                        </div>
                      </div>
                      <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {Object.entries(countries)
                          .filter(([_, c]) => c.region === activeRegion)
                          .sort((a, b) => a[0].localeCompare(b[0]))
                          .map(([name, c]) => {
                            const clr = CLUSTER_COLORS[c.cluster_name] || '#3b82f6';
                            return (
                              <div
                                key={name}
                                className="region-country-card"
                                onClick={() => setSelectedCountry(name)}
                                style={{
                                  background: 'var(--bg-card2)',
                                  border: '1px solid var(--border)',
                                  borderRadius: '8px',
                                  padding: '12px',
                                  cursor: 'pointer',
                                  transition: 'all 0.2s ease',
                                }}
                                onMouseOver={(e) => {
                                  e.currentTarget.style.borderColor = 'var(--blue)';
                                  e.currentTarget.style.transform = 'translateY(-1px)';
                                  e.currentTarget.style.boxShadow = '0 4px 6px rgba(0,0,0,0.05)';
                                }}
                                onMouseOut={(e) => {
                                  e.currentTarget.style.borderColor = 'var(--border)';
                                  e.currentTarget.style.transform = 'none';
                                  e.currentTarget.style.boxShadow = 'none';
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <CountryFlag iso={c.iso} country={name} size="small" />
                                    <span>{name}</span>
                                  </span>
                                  <span style={{
                                    fontSize: '9px',
                                    background: `${clr}15`,
                                    color: clr,
                                    border: `1px solid ${clr}33`,
                                    padding: '2px 6px',
                                    borderRadius: '10px',
                                    fontWeight: '600'
                                  }}>
                                    {c.num_operators} Ops
                                  </span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '10px', color: 'var(--text-muted)' }}>
                                  <span>{c.sub_region || '—'}</span>
                                  <span style={{ color: 'var(--text-secondary)' }}>{c.cluster_name}</span>
                                </div>
                              </div>
                            );
                          })
                        }
                      </div>
                    </div>
                  ) : null}

                  <div id="map-container">
                    <MapComponent
                      countries={countries}
                      currentLens={currentLens}
                      activeRegion={activeRegion}
                      selectedKam={selectedKam}
                      kamCountries={kamCountriesList}
                      onSelectCountry={setSelectedCountry}
                      theme={theme}
                    />
                    <div id="map-hover-box">Click any country to open detailed analysis</div>

                    {/* Map Legend */}
                    {currentLens !== 'none' && (
                      <div id="legend">
                        <h4 id="legend-title">
                          {
                            {
                              none: 'No Lens',
                              cluster: 'Market Cluster',
                              fraud: 'Fraud Risk',
                              fiveG: '5G Readiness',
                              roaming: 'Roaming Intensity',
                              arpu: 'ARPU Pressure'
                            }[currentLens]
                          }
                        </h4>
                        <div id="legend-items">
                          {currentLens === 'cluster' ? (
                            [...new Set(Object.values(countries).map(c => c.cluster_name))]
                              .filter(name => CLUSTER_COLORS[name])
                              .sort((a, b) => (TIER_ORDER[a] ?? 99) - (TIER_ORDER[b] ?? 99))
                              .map(name => (
                                <div className="legend-row" key={name}>
                                  <div className="legend-dot" style={{ background: CLUSTER_COLORS[name] }}></div>
                                  {name}
                                </div>
                              ))
                          ) : currentLens === 'fraud' ? (
                            [
                              { label: 'Very Low', color: '#1ABC9C' },
                              { label: 'Low', color: '#F39C12' },
                              { label: 'Medium', color: '#E67E22' },
                              { label: 'High', color: '#E74C3C' },
                              { label: 'Critical', color: '#C0392B' }
                            ].map(item => (
                              <div className="legend-row" key={item.label}>
                                <div className="legend-dot" style={{ background: item.color }}></div>
                                {item.label}
                              </div>
                            ))
                          ) : currentLens === 'fiveG' ? (
                            [
                              { label: '<20%', color: '#1e3054' },
                              { label: '20-40%', color: '#1A5276' },
                              { label: '40-60%', color: '#2471A3' },
                              { label: '60-80%', color: '#2980B9' },
                              { label: '>80%', color: '#1ABC9C' }
                            ].map(item => (
                              <div className="legend-row" key={item.label}>
                                <div className="legend-dot" style={{ background: item.color }}></div>
                                {item.label}
                              </div>
                            ))
                          ) : currentLens === 'roaming' ? (
                            [
                              { label: 'Minimal', color: '#1e3054' },
                              { label: 'Low', color: '#1A5276' },
                              { label: 'Moderate', color: '#2471A3' },
                              { label: 'High', color: '#2980B9' },
                              { label: 'Very High', color: '#1ABC9C' }
                            ].map(item => (
                              <div className="legend-row" key={item.label}>
                                <div className="legend-dot" style={{ background: item.color }}></div>
                                {item.label}
                              </div>
                            ))
                          ) : (
                            [
                              { label: 'Growing', color: '#27AE60' },
                              { label: 'Stable', color: '#F39C12' },
                              { label: 'Pressure', color: '#E67E22' },
                              { label: 'Critical', color: '#E74C3C' }
                            ].map(item => (
                              <div className="legend-row" key={item.label}>
                                <div className="legend-dot" style={{ background: item.color }}></div>
                                {item.label}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right panel: Dynamic Dashboard (Global / Regional Overview) */}
              {!selectedCountry && showGlobalOverview && (
                <div className="dashboard-wrapper">
                  <DynamicCenterDashboard
                    selectedCountry={null}
                    countryData={aggregateRegionData(activeRegion)}
                    allCountries={countries}
                    metadata={metadata}
                    getFlagEmoji={getFlagEmoji}
                    theme={theme}
                    ticketData={ticketData}
                    amcData={amcData}
                    competitorData={competitorData}
                    accountData={accountData}
                    isDataLoading={isDataLoading}
                    activeTab={activeTab}
                    setActiveTab={setActiveTab}
                    selectedOperator={selectedOperator}
                    setSelectedOperator={setSelectedOperator}
                    setSelectedCountry={setSelectedCountry}
                    submissions={submissions}
                    onAddSubmission={handleAddSubmission}
                    onUpdateAccountData={handleUpdateAccountData}
                    operatorPlan2027={operatorPlan2027}
                    isPlanLoading={isPlanLoading}
                    planLoadError={planLoadError}
                    onReloadPlan={reloadCurrentPlan2027}
                    onPlanSaved={(savedPlan) => setOperatorPlan2027(savedPlan)}
                    onOpenDataSources={handleOpenDataSources}
                    canEditOverrides={canEditOverrides}
                    currentUser={currentUser}
                    healthAnalyticsDataset={canViewAnalytics ? healthAnalyticsDataset : null}
                    onOpenFullAnalyticsCustomer={(custName, countryName, operatorName, openedFromCountry = false) => {
                      if (!canViewAnalytics) return;
                      setFullAnalyticsState({
                        mode: 'customer',
                        customerName: custName,
                        countryName: countryName || selectedCountry,
                        operatorName: operatorName || null,
                        originLabel: openedFromCountry
                          ? (countryName || selectedCountry || custName)
                          : (operatorName || selectedOperator || custName),
                        canBackToCountry: Boolean(openedFromCountry)
                      });
                    }}
                    onOpenFullAnalyticsCountry={(countryName) => {
                      if (!canViewAnalytics) return;
                      setFullAnalyticsState({
                        mode: 'country',
                        countryName: countryName || selectedCountry,
                        originLabel: countryName || selectedCountry,
                        canBackToCountry: true
                      });
                    }}
                    activeRegion={activeRegion}
                    setActiveRegion={setActiveRegion}
                    onCloseOverview={() => setShowGlobalOverview(false)}
                  />
                </div>
              )}
            </>
          )}

        </div>
      </div>

      {/* COMPARISON SLIDE-UP PILLS BAR */}
      {compareList.length > 0 && (
        <div id="compare-bar" className="visible">
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
            COMPARING:
          </span>
          <div id="compare-pills" style={{ display: 'flex', gap: '8px' }}>
            {compareList.map(c => (
              <div className="compare-pill" key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <CountryFlag iso={countries[c]?.iso} country={c} size="small" />
                <span>{c}</span>
                <span className="compare-remove" onClick={() => removeCompare(c)}>✕</span>
              </div>
            ))}
          </div>
          <button id="compare-go" onClick={() => setIsCompareOpen(true)}>
            Compare Now →
          </button>
          <button
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '14px' }}
            onClick={() => setCompareList([])}
          >
            ✕
          </button>
        </div>
      )}


      {/* SIDE-BY-SIDE COMPARISON MODAL */}
      <ComparisonModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        compareList={compareList}
        setCompareList={setCompareList}
        countries={countries}
        getFlagEmoji={getFlagEmoji}
      />

      {/* SHARED DATA SOURCES PANEL */}
      <DataSourcesPanel
        isOpen={isDataSourcesOpen}
        sectionFilter={dataSourcesFilter}
        onChangeFilter={setDataSourcesFilter}
        onClose={() => setIsDataSourcesOpen(false)}
        canEdit={canEditDataSources}
      />

      {/* ADMIN USER MANAGEMENT MODAL */}
      {isAdminOrOwner && (
        <UserManagementModal
          isOpen={isUserManagementOpen}
          onClose={() => setIsUserManagementOpen(false)}
          currentUser={currentUser}
          authConfig={authConfig}
        />
      )}

      {/* FULL-SCREEN HEALTH ANALYTICS OVERLAY (Operator or Country) */}
      {canViewAnalytics && (
        <FullScreenHealthOverlay
          overlayState={fullAnalyticsState}
          dataset={healthAnalyticsDataset}
          theme={theme}
          onClose={() => setFullAnalyticsState(null)}
        />
      )}
    </>
  );
}
