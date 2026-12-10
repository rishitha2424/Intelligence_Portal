import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import AnalyticsChart from './AnalyticsChart';
import { SHOW_SAMPLE_BADGE } from './HealthAnalytics';
import { fetchHealthAnalytics } from '../utils/healthApi';
import { exportHealthAnalyticsPDF } from '../utils/exportReport';
import { exportHealthAnalyticsPPT } from '../utils/exportPPT';
import healthLinksJson from '../data/health_operator_links.json';
import {
  STATUS_COLORS,
  computeCountryHealthRollup,
  computePortfolioSummary,
  formatMoneyM
} from '../../shared/healthAnalytics';

function StatusBadge({ status }) {
  const icon = status === 'Green' ? '●' : status === 'Amber' ? '▲' : status === 'Red' ? '■' : '○';
  return (
    <span className={`ha-status-pill ha-status-${String(status || 'unknown').toLowerCase()}`}>
      <span aria-hidden="true">{icon}</span> {status}
    </span>
  );
}

function getScoreColor(score) {
  if (score === null || score === undefined || Number.isNaN(score)) return 'var(--text-muted)';
  if (score >= 80) return STATUS_COLORS.Green;
  if (score >= 50) return STATUS_COLORS.Amber;
  return STATUS_COLORS.Red;
}

function lookupVal(dict, keys) {
  if (!dict) return undefined;
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(dict, k)) return dict[k];
    const kLow = k.trim().toLowerCase();
    for (const dk of Object.keys(dict)) {
      if (dk.trim().toLowerCase() === kLow) return dict[dk];
    }
  }
  return undefined;
}

function fmtNum(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '-';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function fmtRaw(v, unit) {
  if (v === null || v === undefined || v === '') return '-';
  if (unit === 'currency' && typeof v === 'number') return formatMoneyM(v);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(1);
  return String(v);
}

function getFocusableElements(container) {
  if (!container) return [];
  const selectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');
  return Array.from(container.querySelectorAll(selectors)).filter(
    el => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

export default function FullScreenHealthOverlay({
  overlayState,
  dataset: externalDataset = null,
  theme = 'light',
  onClose
}) {
  const [internalState, setInternalState] = useState(overlayState);
  const [dataset, setDataset] = useState(externalDataset);
  const [loading, setLoading] = useState(!externalDataset);
  const [error, setError] = useState('');
  const [exportStatus, setExportStatus] = useState('');

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const canvasMapRef = useRef(new Map());
  const isOpenRef = useRef(false);
  const pushedHistoryRef = useRef(false);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setInternalState(overlayState);
    if (overlayState && dialogRef.current) {
      dialogRef.current.scrollTop = 0;
    }
  }, [overlayState]);

  useEffect(() => {
    if (externalDataset) {
      setDataset(externalDataset);
      setLoading(false);
    }
  }, [externalDataset]);

  useEffect(() => {
    if (!overlayState || externalDataset) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchHealthAnalytics()
      .then(d => { if (active) setDataset(d); })
      .catch(e => { if (active) setError(e.message || 'Unable to load analytics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [overlayState, externalDataset]);

  const registerCanvas = useCallback((id, canvas) => {
    if (!id) return;
    if (canvas) canvasMapRef.current.set(id, canvas);
    else canvasMapRef.current.delete(id);
  }, []);

  const requestClose = useCallback(() => {
    if (!isOpenRef.current) return;
    isOpenRef.current = false;
    const shouldPop = pushedHistoryRef.current;
    pushedHistoryRef.current = false;
    onCloseRef.current?.();
    if (shouldPop && typeof window !== 'undefined' && window.history?.state?.__fullHealthOverlay) {
      try {
        window.history.back();
      } catch {
        // ignore history API edge cases
      }
    }
  }, []);

  // Lifecycle when open: scroll lock, focus trap, Esc, browser Back button (popstate)
  useEffect(() => {
    if (!overlayState) {
      isOpenRef.current = false;
      return undefined;
    }
    isOpenRef.current = true;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Push a history state so browser Back closes the overlay cleanly
    if (typeof window !== 'undefined' && window.history?.pushState) {
      try {
        window.history.pushState({ ...(window.history.state || {}), __fullHealthOverlay: true }, '');
        pushedHistoryRef.current = true;
      } catch {
        pushedHistoryRef.current = false;
      }
    }

    // Lock background scroll without changing internal scroll containers' overflow
    // (changing overflow-y: auto -> hidden on .dynamic-center-content resets its scrollTop in Chromium)
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const appRoot = document.getElementById('app');
    const prevInert = appRoot ? appRoot.hasAttribute('inert') : false;
    if (appRoot) appRoot.setAttribute('inert', '');

    const focusTimer = setTimeout(() => {
      if (closeBtnRef.current) {
        closeBtnRef.current.focus({ preventScroll: true });
      } else {
        dialogRef.current?.focus({ preventScroll: true });
      }
    }, 20);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const handlePopState = () => {
      if (isOpenRef.current) {
        isOpenRef.current = false;
        pushedHistoryRef.current = false;
        onCloseRef.current?.();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('popstate', handlePopState);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('popstate', handlePopState);

      document.body.style.overflow = prevBodyOverflow;
      if (appRoot && !prevInert) appRoot.removeAttribute('inert');

      if (pushedHistoryRef.current && typeof window !== 'undefined' && window.history?.state?.__fullHealthOverlay) {
        pushedHistoryRef.current = false;
        try {
          window.history.back();
        } catch {
          // ignore
        }
      }

      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        try {
          previousFocusRef.current.focus({ preventScroll: true });
        } catch {
          // ignore if element unmounted
        }
      }
    };
  }, [overlayState, requestClose]);

  const links = useMemo(() => healthLinksJson?.links || [], []);

  const currentMode = internalState?.mode || 'customer';
  const countryName = internalState?.countryName || '';

  const customer = useMemo(() => {
    if (currentMode !== 'customer' || !dataset?.customers || !internalState?.customerName) return null;
    return dataset.customers.find(
      c => c.customer_name.toLowerCase() === String(internalState.customerName).toLowerCase()
    ) || null;
  }, [currentMode, dataset, internalState]);

  const effectiveCountry = countryName || customer?.country || '';

  const countryRollup = useMemo(() => {
    if (!dataset || !effectiveCountry) return null;
    return computeCountryHealthRollup(dataset, links, effectiveCountry);
  }, [dataset, links, effectiveCountry]);

  const portfolioSummary = useMemo(() => {
    if (!dataset?.customers) return null;
    return computePortfolioSummary(dataset.customers, dataset.kpiCatalog);
  }, [dataset]);

  const scopedCustomers = useMemo(() => {
    if (currentMode === 'country') return countryRollup?.customers || [];
    return customer ? [customer] : [];
  }, [currentMode, countryRollup, customer]);

  const scopedSummary = useMemo(() => {
    if (!dataset?.kpiCatalog || scopedCustomers.length === 0) return null;
    return computePortfolioSummary(scopedCustomers, dataset.kpiCatalog);
  }, [scopedCustomers, dataset]);

  const kpiCatalog = dataset?.kpiCatalog || [];

  // Customer charts data
  const gaugeData = useMemo(() => {
    if (!customer) return null;
    const h = typeof customer.health === 'number' ? Math.max(0, Math.min(100, customer.health)) : 0;
    return {
      labels: ['Health', 'Remaining'],
      datasets: [{
        data: [h, Math.max(0, 100 - h)],
        backgroundColor: [STATUS_COLORS[customer.status] || '#64748b', theme === 'dark' ? '#1e293b' : '#e2e8f0'],
        borderWidth: 0
      }]
    };
  }, [customer, theme]);

  const customerCompareData = useMemo(() => {
    if (!customer || !portfolioSummary) return null;
    const cAvg = countryRollup?.summary;
    return {
      labels: ['Overall Health', 'Behavioral (w=37)', 'Financial (w=25)', 'Sentiment (w=38)'],
      datasets: [
        {
          label: customer.customer_name,
          data: [
            +(customer.health ?? 0).toFixed(1),
            +(customer.behavioral ?? 0).toFixed(1),
            +(customer.financial ?? 0).toFixed(1),
            +(customer.sentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#2563eb',
          borderRadius: 5
        },
        ...(cAvg ? [{
          label: `${effectiveCountry} Avg`,
          data: [
            +(cAvg.weightedHealth ?? 0).toFixed(1),
            +(cAvg.avgBehavioral ?? 0).toFixed(1),
            +(cAvg.avgFinancial ?? 0).toFixed(1),
            +(cAvg.avgSentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#0d9488',
          borderRadius: 5
        }] : []),
        {
          label: 'Portfolio Avg',
          data: [
            +(portfolioSummary.weightedHealth ?? 0).toFixed(1),
            +(portfolioSummary.avgBehavioral ?? 0).toFixed(1),
            +(portfolioSummary.avgFinancial ?? 0).toFixed(1),
            +(portfolioSummary.avgSentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#94a3b8',
          borderRadius: 5
        }
      ]
    };
  }, [customer, countryRollup, portfolioSummary, effectiveCountry]);

  const customerLossChartData = useMemo(() => {
    if (!customer?.reasons?.length) return null;
    const top = customer.reasons.slice(0, 8);
    return {
      labels: top.map(r => r.label.length > 34 ? `${r.label.slice(0, 32)}…` : r.label),
      datasets: [{
        label: 'Health Points Lost',
        data: top.map(r => +r.pointsLost.toFixed(1)),
        backgroundColor: '#ef4444',
        borderRadius: 4
      }]
    };
  }, [customer]);

  const buChartData = useMemo(() => {
    const bus = customer?.businessUnits || [];
    if (bus.length === 0) return null;
    return {
      labels: bus.map(b => b.bu_name),
      datasets: [{
        label: 'BU Health Score',
        data: bus.map(b => +(b.health ?? 0).toFixed(1)),
        backgroundColor: bus.map(b => STATUS_COLORS[b.status] || '#64748b'),
        borderRadius: 5
      }]
    };
  }, [customer]);

  const customerSupportData = useMemo(() => {
    if (!customer?.raw) return null;
    const r = customer.raw;
    const s1 = Number(lookupVal(r, ['S1 Tickets created last 3 months']) ?? 0) || 0;
    const s2 = Number(lookupVal(r, ['S2 Tickets created last 3 months']) ?? 0) || 0;
    const s3 = Number(lookupVal(r, ['S3 Tickets created last 3 months']) ?? 0) || 0;
    const sla = Number(lookupVal(r, ['S1 & S2 SLA Breaches in the last 3 months']) ?? 0) || 0;
    const defects = Number(lookupVal(r, ['Critical + Major Defects Currently Open']) ?? 0) || 0;
    const delayed = Number(lookupVal(r, ['# Projects In Progress delayed more than 3 Quarters']) ?? 0) || 0;
    return {
      labels: ['S1 Tickets', 'S2 Tickets', 'S3 Tickets', 'SLA Breaches', 'Open Defects', 'Delayed >3Q'],
      datasets: [{
        label: customer.customer_name,
        data: [s1, s2, s3, sla, defects, delayed],
        backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#dc2626', '#7c3aed', '#0d9488'],
        borderRadius: 4
      }]
    };
  }, [customer]);

  const customerFinChartData = useMemo(() => {
    if (!customer?.raw) return null;
    const r = customer.raw;
    const toM = v => (typeof v === 'number' && !Number.isNaN(v) ? +(v / 1e6).toFixed(2) : 0);
    const recPrev = toM(lookupVal(r, ['Recurring Revenue Last 12 Months one year ago']));
    const recNow = toM(lookupVal(r, ['Recurring Revenue Last 12 Months']));
    const nonRecPrev = toM(lookupVal(r, ['Non-Recurring Revenue last 12 months one year ago']));
    const nonRecNow = toM(lookupVal(r, ['Non-Recurring Revenue last 12 months']));
    const bookPrev = toM(lookupVal(r, ['Bookings Last 12 Months one year ago']));
    const bookNow = toM(lookupVal(r, ['Bookings Last 12 Months']));
    const pipePrev = toM(lookupVal(r, ['Pipeline 70% and above one year ago']));
    const pipeNow = toM(lookupVal(r, ['Pipeline 70% and above']));
    return {
      labels: ['Recurring Rev', 'Non-Recurring Rev', 'Bookings', 'Pipeline 70%+'],
      datasets: [
        { label: '1 Year Ago ($M)', data: [recPrev, nonRecPrev, bookPrev, pipePrev], backgroundColor: '#94a3b8', borderRadius: 4 },
        { label: 'Current 12M ($M)', data: [recNow, nonRecNow, bookNow, pipeNow], backgroundColor: '#2563eb', borderRadius: 4 }
      ]
    };
  }, [customer]);

  // Country charts data
  const countryPillarData = useMemo(() => {
    if (currentMode !== 'country' || !countryRollup?.summary || !portfolioSummary) return null;
    const s = countryRollup.summary;
    return {
      labels: ['Overall (Wtd)', 'Behavioral (w=37)', 'Financial (w=25)', 'Sentiment (w=38)'],
      datasets: [
        {
          label: `${effectiveCountry} Avg`,
          data: [
            +(s.weightedHealth ?? 0).toFixed(1),
            +(s.avgBehavioral ?? 0).toFixed(1),
            +(s.avgFinancial ?? 0).toFixed(1),
            +(s.avgSentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#2563eb',
          borderRadius: 5
        },
        {
          label: 'Portfolio Avg',
          data: [
            +(portfolioSummary.weightedHealth ?? 0).toFixed(1),
            +(portfolioSummary.avgBehavioral ?? 0).toFixed(1),
            +(portfolioSummary.avgFinancial ?? 0).toFixed(1),
            +(portfolioSummary.avgSentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#94a3b8',
          borderRadius: 5
        }
      ]
    };
  }, [currentMode, countryRollup, portfolioSummary, effectiveCountry]);

  const countryCustomersChartData = useMemo(() => {
    if (currentMode !== 'country' || !countryRollup?.customers?.length) return null;
    const sorted = [...countryRollup.customers].sort((a, b) => (b.health || 0) - (a.health || 0));
    return {
      labels: sorted.map(c => c.customer_name),
      datasets: [{
        label: 'Customer Health Score',
        data: sorted.map(c => +(c.health ?? 0).toFixed(1)),
        backgroundColor: sorted.map(c => STATUS_COLORS[c.status] || '#64748b'),
        borderRadius: 5
      }]
    };
  }, [currentMode, countryRollup]);

  const countryParetoChartData = useMemo(() => {
    const items = (countryRollup?.summary?.activePareto || []).filter(k => k.pointsLost > 0).slice(0, 10);
    if (currentMode !== 'country' || items.length === 0) return null;
    return {
      labels: items.map(k => k.label.length > 30 ? `${k.label.slice(0, 28)}…` : k.label),
      datasets: [{
        label: 'Avg Health Points Lost',
        data: items.map(k => +k.pointsLost.toFixed(1)),
        backgroundColor: '#ef4444',
        borderRadius: 4
      }]
    };
  }, [currentMode, countryRollup]);

  const scopedReportSections = useMemo(() => {
    if (!scopedSummary) return { customer: [], behavior: [], financial: [], sentiment: [] };
    const topRisks = scopedSummary.insights?.topRisks || [];
    const topStrengths = scopedSummary.insights?.topStrengths || [];
    return {
      customer: [
        `Scope covers ${scopedSummary.totalCustomers} customer(s) representing ${formatMoneyM(scopedSummary.totalRevenue)} in 2025 revenue, with revenue-weighted health ${scopedSummary.weightedHealth.toFixed(1)}/100.`,
        `Status mix: ${scopedSummary.statusCounts.Green} Green (>=80), ${scopedSummary.statusCounts.Amber} Amber (50–79), ${scopedSummary.statusCounts.Red} Red (<50).`,
        scopedSummary.insights?.biggestAtRiskSentence,
        ...topRisks.slice(0, 2)
      ].filter(Boolean),
      behavior: [
        `Average Behavioral score: ${scopedSummary.avgBehavioral?.toFixed(1) ?? '—'}/100 (weight 37%).`,
        scopedSummary.insights?.biggestDragSentence,
        ...(customer?.reasons?.slice(0, 2).map(r => r.sentence) || [])
      ].filter(Boolean),
      financial: [
        `Average Financial score: ${scopedSummary.avgFinancial?.toFixed(1) ?? '—'}/100 (weight 25%).`,
        `Revenue at risk: ${formatMoneyM(scopedSummary.revenueAtRisk)} (${scopedSummary.revenueAtRiskPct.toFixed(1)}% of total).`
      ],
      sentiment: [
        `Average Sentiment score: ${scopedSummary.avgSentiment?.toFixed(1) ?? '—'}/100 (weight 38%, 100% CSAT-driven).`,
        ...topStrengths.slice(0, 2)
      ].filter(Boolean)
    };
  }, [scopedSummary, customer]);

  const captureChartImages = () => {
    const imgs = {};
    for (const [k, canvas] of canvasMapRef.current.entries()) {
      if (canvas) {
        try {
          imgs[k] = canvas.toDataURL('image/png');
        } catch {
          // ignore tainted canvas
        }
      }
    }
    return imgs;
  };

  const scopeLabel = currentMode === 'country'
    ? `Country: ${effectiveCountry}`
    : `${customer?.customer_name || internalState?.customerName || 'Operator'} (${effectiveCountry})`;

  const handleExportPdf = () => {
    if (!scopedSummary) return;
    setExportStatus('Preparing PDF...');
    exportHealthAnalyticsPDF({
      summary: scopedSummary,
      customers: scopedCustomers,
      reportSections: scopedReportSections,
      chartImages: captureChartImages(),
      filterSummary: scopeLabel,
      showSampleBadge: SHOW_SAMPLE_BADGE
    });
    setTimeout(() => setExportStatus(''), 2500);
  };

  const handleExportPpt = async () => {
    if (!scopedSummary) return;
    setExportStatus('Generating PPT...');
    try {
      const res = await exportHealthAnalyticsPPT({
        summary: scopedSummary,
        customers: scopedCustomers,
        reportSections: scopedReportSections,
        chartImages: captureChartImages(),
        filterSummary: scopeLabel,
        showSampleBadge: SHOW_SAMPLE_BADGE
      });
      setExportStatus(`Downloaded ${res?.fileName || 'PPTX'}`);
    } catch (e) {
      setExportStatus(`PPT export error: ${e.message}`);
    } finally {
      setTimeout(() => setExportStatus(''), 3500);
    }
  };

  if (!overlayState) return null;

  const returnLabel = internalState?.originLabel || internalState?.operatorName || effectiveCountry || 'back';
  const canStepToCountry = Boolean(currentMode === 'customer' && internalState?.canBackToCountry && effectiveCountry);

  const raw = customer?.raw || {};
  const s1 = lookupVal(raw, ['S1 Tickets created last 3 months']);
  const s2 = lookupVal(raw, ['S2 Tickets created last 3 months']);
  const s3 = lookupVal(raw, ['S3 Tickets created last 3 months']);
  const totalTix = lookupVal(raw, ['Total S1+S2+S3 Tickets created last 3 months']);
  const slaBreaches = lookupVal(raw, ['S1 & S2 SLA Breaches in the last 3 months']);
  const openDefects = lookupVal(raw, ['Critical + Major Defects Currently Open']);
  const openProjects = lookupVal(raw, ['Open Delivery Projects']);
  const delayedProjects = lookupVal(raw, ['# Projects In Progress delayed more than 3 Quarters']);
  const maxAge = lookupVal(raw, ['Maximum Age of Currently Open S1 & S2']);
  const recPrev = lookupVal(raw, ['Recurring Revenue Last 12 Months one year ago']);
  const recNow = lookupVal(raw, ['Recurring Revenue Last 12 Months']);
  const nonRecPrev = lookupVal(raw, ['Non-Recurring Revenue last 12 months one year ago']);
  const nonRecNow = lookupVal(raw, ['Non-Recurring Revenue last 12 months']);
  const bookPrev = lookupVal(raw, ['Bookings Last 12 Months one year ago']);
  const bookNow = lookupVal(raw, ['Bookings Last 12 Months']);
  const pipePrev = lookupVal(raw, ['Pipeline 70% and above one year ago']);
  const pipeNow = lookupVal(raw, ['Pipeline 70% and above']);
  const ar90 = lookupVal(raw, ['Unpaid Bills >90 days past due (Accounts Receivable)']);
  const arPct = typeof recNow === 'number' && recNow > 0 && typeof ar90 === 'number' ? (ar90 / recNow) * 100 : null;
  const businessUnits = customer?.businessUnits || [];
  const reasons = customer?.reasons || [];

  return (
    <div
      ref={dialogRef}
      className="fsha-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fsha-dialog-title"
      tabIndex={-1}
    >
      {/* Sticky Full-Screen Header */}
      <header className="fsha-header">
        <div className="fsha-header-left">
          <div className="fsha-nav-row">
            <button
              type="button"
              className="p27-btn p27-btn-primary"
              onClick={requestClose}
            >
              ← Back to {returnLabel}
            </button>
            {canStepToCountry && (
              <button
                type="button"
                className="p27-btn p27-btn-ghost"
                onClick={() => {
                  setInternalState(prev => ({
                    ...prev,
                    mode: 'country',
                    countryName: effectiveCountry
                  }));
                  if (dialogRef.current) dialogRef.current.scrollTop = 0;
                }}
              >
                ← Back to {effectiveCountry} country view
              </button>
            )}
            {SHOW_SAMPLE_BADGE && (
              <span className="ha-sample-banner">Sample data</span>
            )}
          </div>

          {currentMode === 'customer' && customer ? (
            <div style={{ marginTop: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h2 id="fsha-dialog-title" className="fsha-title">
                  {internalState?.operatorName && internalState.operatorName.toLowerCase() !== customer.customer_name.toLowerCase()
                    ? `${internalState.operatorName} (${customer.customer_name})`
                    : customer.customer_name}
                </h2>
                <StatusBadge status={customer.status} />
                <span className="fsha-score-badge" style={{ color: getScoreColor(customer.health) }}>
                  {fmtNum(customer.health)} / 100
                </span>
              </div>
              <div className="fsha-subtitle">
                Country: <strong>{effectiveCountry}</strong>
                {' · '}Group: <strong>{customer.group || '-'}</strong>
                {' · '}2025 Revenue: <strong>{formatMoneyM(customer.revenue)}</strong>
                {' · '}CSAT: <strong>{customer.csat_color || '-'}</strong>
                {!internalState?.operatorName && !findOperatorLinkInCountry(links, effectiveCountry, customer.customer_name) && (
                  <> {' · '} <span className="ha-nodata-chip">Country only</span></>
                )}
              </div>
            </div>
          ) : currentMode === 'country' && countryRollup?.summary ? (
            <div style={{ marginTop: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h2 id="fsha-dialog-title" className="fsha-title">
                  Customer Health Analytics — {effectiveCountry}
                </h2>
                {(() => {
                  const st = countryRollup.summary.weightedHealth >= 80 ? 'Green' : countryRollup.summary.weightedHealth >= 50 ? 'Amber' : 'Red';
                  return (
                    <>
                      <StatusBadge status={st} />
                      <span className="fsha-score-badge" style={{ color: STATUS_COLORS[st] }}>
                        {countryRollup.summary.weightedHealth.toFixed(1)} / 100
                      </span>
                    </>
                  );
                })()}
              </div>
              <div className="fsha-subtitle">
                Customers: <strong>{countryRollup.summary.totalCustomers}</strong>
                {' · '}Total 2025 Revenue: <strong>{formatMoneyM(countryRollup.summary.totalRevenue)}</strong>
                {' · '}Revenue at Risk: <strong>{formatMoneyM(countryRollup.summary.revenueAtRisk)}</strong> ({countryRollup.summary.revenueAtRiskPct.toFixed(1)}%)
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '6px' }}>
              <h2 id="fsha-dialog-title" className="fsha-title">
                Customer Health Analytics
              </h2>
            </div>
          )}
        </div>

        <div className="fsha-actions">
          {exportStatus && <span className="fsha-export-status">{exportStatus}</span>}
          {scopedSummary && (
            <>
              <button type="button" className="p27-btn p27-btn-ghost fsha-action-btn" onClick={handleExportPdf}>
                ↓ Export PDF
              </button>
              <button type="button" className="p27-btn p27-btn-ghost fsha-action-btn" onClick={handleExportPpt}>
                ↓ Export PPT
              </button>
            </>
          )}
          <button
            ref={closeBtnRef}
            type="button"
            className="fsha-close-btn"
            onClick={requestClose}
            aria-label="Close full-screen analytics"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="fsha-body">
        {loading ? (
          <div className="ha-skeleton-grid">
            <div className="ha-skeleton-bar" style={{ height: '140px' }} />
            <div className="ha-skeleton-bar" style={{ height: '260px' }} />
          </div>
        ) : error ? (
          <div className="ha-card" style={{ borderColor: STATUS_COLORS.Red }}>
            <h3 style={{ margin: '0 0 8px', color: STATUS_COLORS.Red }}>Analytics Access Error</h3>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{error}</div>
          </div>
        ) : currentMode === 'country' ? (
          !countryRollup || countryRollup.customers.length === 0 ? (
            <div className="ha-empty-state">
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
                No analytics data is available for {effectiveCountry} yet.
              </div>
            </div>
          ) : (
            <div className="fsha-stack">
              {/* Country KPI Summary Strip */}
              <div className="cha-kpi-strip">
                {(() => {
                  const s = countryRollup.summary;
                  const st = s.weightedHealth >= 80 ? 'Green' : s.weightedHealth >= 50 ? 'Amber' : 'Red';
                  return (
                    <>
                      <div className="oha-stat-box">
                        <div className="oha-stat-l">Country Health (Rev-Weighted)</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                          <span className="oha-stat-v" style={{ color: STATUS_COLORS[st] }}>{s.weightedHealth.toFixed(1)}</span>
                          <StatusBadge status={st} />
                        </div>
                      </div>
                      <div className="oha-stat-box">
                        <div className="oha-stat-l">Health Customers</div>
                        <div className="oha-stat-v">{s.totalCustomers}</div>
                        <div className="oha-stat-s">G: {s.statusCounts.Green} · A: {s.statusCounts.Amber} · R: {s.statusCounts.Red}</div>
                      </div>
                      <div className="oha-stat-box">
                        <div className="oha-stat-l">Total 2025 Revenue</div>
                        <div className="oha-stat-v">{formatMoneyM(s.totalRevenue)}</div>
                      </div>
                      <div className="oha-stat-box">
                        <div className="oha-stat-l">Revenue at Risk</div>
                        <div className="oha-stat-v" style={{ color: s.revenueAtRisk > 0 ? STATUS_COLORS.Amber : STATUS_COLORS.Green }}>
                          {formatMoneyM(s.revenueAtRisk)}
                        </div>
                        <div className="oha-stat-s">{s.revenueAtRiskPct.toFixed(1)}% of country total</div>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Row 1: Customers Interactive Table + Pillar Comparison */}
              <div className="fsha-grid-2">
                <div className="ha-card">
                  <h4 className="ha-section-h4">Customers in {effectiveCountry} ({countryRollup.customers.length}) — Click for Full Detail</h4>
                  <div className="ha-table-scroll">
                    <table className="ha-table">
                      <thead>
                        <tr>
                          <th>Customer</th>
                          <th>Website Operator</th>
                          <th>Group</th>
                          <th>Revenue</th>
                          <th>Health</th>
                        </tr>
                      </thead>
                      <tbody>
                        {countryRollup.customers.map(c => (
                          <tr
                            key={c.customer_name}
                            className="ha-clickable-row"
                            onClick={() => {
                              setInternalState(prev => ({
                                ...prev,
                                mode: 'customer',
                                customerName: c.customer_name,
                                operatorName: c.websiteOperator || null,
                                canBackToCountry: true
                              }));
                              if (dialogRef.current) dialogRef.current.scrollTop = 0;
                            }}
                          >
                            <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{c.customer_name}</td>
                            <td>
                              {c.websiteOperator ? (
                                <span style={{ fontSize: '11.5px', color: 'var(--blue)', fontWeight: 600 }}>{c.websiteOperator}</span>
                              ) : (
                                <span className="ha-nodata-chip">Country only</span>
                              )}
                            </td>
                            <td>{c.group || '-'}</td>
                            <td>{formatMoneyM(c.revenue)}</td>
                            <td>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <strong style={{ color: STATUS_COLORS[c.status] }}>{c.health?.toFixed(1) ?? '-'}</strong>
                                <StatusBadge status={c.status} />
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="ha-card">
                  <h4 className="ha-section-h4">Pillar Scores vs Portfolio Average</h4>
                  {countryPillarData && (
                    <AnalyticsChart
                      chartId="pillarStack"
                      type="bar"
                      data={countryPillarData}
                      options={{
                        scales: { y: { min: 0, max: 100, title: { display: true, text: 'Score (0–100)' } } },
                        plugins: { legend: { position: 'bottom' } }
                      }}
                      theme={theme}
                      height={270}
                      onRegisterCanvas={registerCanvas}
                    />
                  )}
                </div>
              </div>

              {/* Row 2: Customer Health Bar + Points Lost Pareto */}
              <div className="fsha-grid-2">
                <div className="ha-card">
                  <h4 className="ha-section-h4">Customer Health Ranking in {effectiveCountry}</h4>
                  {countryCustomersChartData && (
                    <AnalyticsChart
                      chartId="statusDonut"
                      type="bar"
                      data={countryCustomersChartData}
                      options={{
                        indexAxis: 'y',
                        scales: { x: { min: 0, max: 100, title: { display: true, text: 'Health Score' } } },
                        plugins: { legend: { display: false } }
                      }}
                      theme={theme}
                      height={Math.max(220, countryRollup.customers.length * 42)}
                      onRegisterCanvas={registerCanvas}
                    />
                  )}
                </div>

                <div className="ha-card">
                  <h4 className="ha-section-h4">Where {effectiveCountry} Loses Points (Ranked)</h4>
                  {countryParetoChartData ? (
                    <AnalyticsChart
                      chartId="pareto"
                      type="bar"
                      data={countryParetoChartData}
                      options={{
                        indexAxis: 'y',
                        scales: { x: { min: 0, title: { display: true, text: 'Avg Health Points Lost' } } },
                        plugins: { legend: { display: false } }
                      }}
                      theme={theme}
                      height={260}
                      onRegisterCanvas={registerCanvas}
                    />
                  ) : (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No score deductions across scored KPIs.</div>
                  )}
                </div>
              </div>

              {/* Row 3: Country Insights */}
              <div className="fsha-grid-2">
                <div className="ha-card">
                  <h4 className="ha-section-h4">Top Risks in {effectiveCountry}</h4>
                  <ul className="ha-insight-list">
                    {(countryRollup.summary.insights?.topRisks || []).map((t, i) => <li key={i}>{t}</li>)}
                  </ul>
                </div>
                <div className="ha-card">
                  <h4 className="ha-section-h4">Key Strengths &amp; Biggest Drag</h4>
                  <ul className="ha-insight-list">
                    {countryRollup.summary.insights?.biggestDragSentence && <li>{countryRollup.summary.insights.biggestDragSentence}</li>}
                    {(countryRollup.summary.insights?.topStrengths || []).map((t, i) => <li key={i}>{t}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )
        ) : !customer ? (
          <div className="ha-empty-state">
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
              No customer health data found for {internalState?.customerName || 'this operator'}.
            </div>
          </div>
        ) : (
          <div className="fsha-stack">
            {/* Row 1: Gauge + Pillars | Compared With */}
            <div className="fsha-grid-top">
              <div className="ha-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div className="ha-card-label">Overall Customer Health</div>
                <div style={{ position: 'relative', height: '140px', width: '210px' }}>
                  {gaugeData && (
                    <AnalyticsChart
                      chartId="statusDonut"
                      type="doughnut"
                      data={gaugeData}
                      options={{ rotation: -90, circumference: 180, cutout: '72%', plugins: { legend: { display: false }, tooltip: { enabled: false } } }}
                      theme={theme}
                      height={140}
                      onRegisterCanvas={registerCanvas}
                    />
                  )}
                  <div className="ha-gauge-center">
                    <div style={{ fontSize: '28px', fontWeight: 800, color: getScoreColor(customer.health) }}>
                      {fmtNum(customer.health)}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>out of 100</div>
                  </div>
                </div>
                <div style={{ width: '100%', marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {[
                    { name: 'Behavioral', w: 37, val: customer.behavioral, color: '#2563eb' },
                    { name: 'Financial', w: 25, val: customer.financial, color: '#0d9488' },
                    { name: 'Sentiment', w: 38, val: customer.sentiment, color: '#7c3aed' }
                  ].map(p => (
                    <div key={p.name}>
                      <div className="ha-pillar-row-head">
                        <span>{p.name} <span className="ha-weight-chip">w={p.w}</span></span>
                        <strong style={{ color: getScoreColor(p.val) }}>{fmtNum(p.val)}</strong>
                      </div>
                      <div className="ha-progress-track">
                        <div className="ha-progress-fill" style={{ width: `${typeof p.val === 'number' ? Math.max(0, Math.min(100, p.val)) : 0}%`, background: p.color }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ha-card">
                <h4 className="ha-section-h4">Compared With: Country &amp; Portfolio Averages</h4>
                {customerCompareData && (
                  <AnalyticsChart
                    chartId="pillarStack"
                    type="bar"
                    data={customerCompareData}
                    options={{
                      scales: { y: { min: 0, max: 100, title: { display: true, text: 'Score (0–100)' } } },
                      plugins: { legend: { position: 'bottom' } }
                    }}
                    theme={theme}
                    height={280}
                    onRegisterCanvas={registerCanvas}
                  />
                )}
              </div>
            </div>

            {/* Row 2: Why score is low + Points Lost Chart */}
            <div className="fsha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">Why is this score {customer.status === 'Green' ? 'not 100' : 'low'}?</h4>
                {reasons.length > 0 ? (
                  <ul className="ha-insight-list" style={{ marginBottom: '12px' }}>
                    {reasons.slice(0, 5).map((r, i) => <li key={i}>{r.sentence}</li>)}
                  </ul>
                ) : (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: '12px' }}>No score deductions on weighted KPIs.</div>
                )}
                {reasons.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                    {reasons.map(r => (
                      <div key={r.kpiId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                        <span><strong>{r.label}</strong> <span className="ha-weight-chip">w={r.weight}</span></span>
                        <span style={{ color: STATUS_COLORS.Red, fontWeight: 700, whiteSpace: 'nowrap' }}>
                          -{r.pointsLost.toFixed(1)} pts (score {r.score.toFixed(0)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="ha-card">
                <h4 className="ha-section-h4">Where We Lose Points (Visual Impact)</h4>
                {customerLossChartData ? (
                  <AnalyticsChart
                    chartId="pareto"
                    type="bar"
                    data={customerLossChartData}
                    options={{
                      indexAxis: 'y',
                      scales: { x: { min: 0, title: { display: true, text: 'Health Points Lost' } } },
                      plugins: { legend: { display: false } }
                    }}
                    theme={theme}
                    height={250}
                    onRegisterCanvas={registerCanvas}
                  />
                ) : (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>0 points lost across weighted KPIs.</div>
                )}
              </div>
            </div>

            {/* Row 3: Support & Delivery | Financial Momentum */}
            <div className="fsha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">Support &amp; Delivery Snapshot</h4>
                <div className="oha-mini-grid" style={{ marginBottom: '12px' }}>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">S1 / S2 / S3 Tickets (3m)</div>
                    <div className="oha-stat-v">{fmtNum(s1)} / {fmtNum(s2)} / {fmtNum(s3)}</div>
                    <div className="oha-stat-s">Total: {fmtNum(totalTix)}</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">S1/S2 Max Age &amp; SLA</div>
                    <div className="oha-stat-v">{fmtNum(maxAge)}d · {fmtNum(slaBreaches)}</div>
                    <div className="oha-stat-s">SLA breaches last 3m</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Open Defects (Crit+Maj)</div>
                    <div className="oha-stat-v" style={{ color: (openDefects || 0) > 0 ? STATUS_COLORS.Amber : 'inherit' }}>{fmtNum(openDefects)}</div>
                    <div className="oha-stat-s">Currently open</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Delayed / Open Projects</div>
                    <div className="oha-stat-v" style={{ color: (delayedProjects || 0) > 0 ? STATUS_COLORS.Red : 'inherit' }}>
                      {fmtNum(delayedProjects)} / {fmtNum(openProjects)}
                    </div>
                    <div className="oha-stat-s">Delayed &gt; 3 quarters</div>
                  </div>
                </div>
                {customerSupportData && (
                  <AnalyticsChart
                    chartId="supportDelivery"
                    type="bar"
                    data={customerSupportData}
                    options={{ plugins: { legend: { display: false } } }}
                    theme={theme}
                    height={210}
                    onRegisterCanvas={registerCanvas}
                  />
                )}
              </div>

              <div className="ha-card">
                <h4 className="ha-section-h4">Financial Momentum &amp; Unpaid Bills</h4>
                <div className="oha-mini-grid" style={{ marginBottom: '12px' }}>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Recurring Revenue (1Y → Now)</div>
                    <div className="oha-stat-v">{formatMoneyM(recNow)}</div>
                    <div className="oha-stat-s">1Y ago: {formatMoneyM(recPrev)}</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Non-Recurring (1Y → Now)</div>
                    <div className="oha-stat-v">{formatMoneyM(nonRecNow)}</div>
                    <div className="oha-stat-s">1Y ago: {formatMoneyM(nonRecPrev)}</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Bookings / Pipeline 70%+</div>
                    <div className="oha-stat-v">{formatMoneyM(bookNow)} / {formatMoneyM(pipeNow)}</div>
                    <div className="oha-stat-s">1Y ago: {formatMoneyM(bookPrev)} / {formatMoneyM(pipePrev)}</div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Unpaid Bills &gt;90 Days (AR)</div>
                    <div className="oha-stat-v" style={{ color: (arPct || 0) >= 25 ? STATUS_COLORS.Red : 'inherit' }}>{formatMoneyM(ar90)}</div>
                    <div className="oha-stat-s">{arPct !== null ? `${arPct.toFixed(1)}% of recurring rev` : '-'}</div>
                  </div>
                </div>
                {customerFinChartData && (
                  <AnalyticsChart
                    chartId="finRevenue"
                    type="bar"
                    data={customerFinChartData}
                    options={{ plugins: { legend: { position: 'bottom' } } }}
                    theme={theme}
                    height={210}
                    onRegisterCanvas={registerCanvas}
                  />
                )}
              </div>
            </div>

            {/* Row 4: Business Unit Chart + Table */}
            <div className="fsha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">Business Unit Health ({businessUnits.length})</h4>
                {buChartData ? (
                  <AnalyticsChart
                    chartId="buMix"
                    type="bar"
                    data={buChartData}
                    options={{
                      scales: { y: { min: 0, max: 100, title: { display: true, text: 'Health Score' } } },
                      plugins: { legend: { display: false } }
                    }}
                    theme={theme}
                    height={230}
                    onRegisterCanvas={registerCanvas}
                  />
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No Business Unit rows available.</div>
                )}
              </div>

              <div className="ha-card">
                <h4 className="ha-section-h4">Business Unit Breakdown Table</h4>
                {businessUnits.length === 0 ? (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No Business Unit rows available.</div>
                ) : (
                  <div className="ha-table-scroll">
                    <table className="ha-table">
                      <thead>
                        <tr>
                          <th>Business Unit</th>
                          <th>Revenue</th>
                          <th>Health</th>
                          <th>Behav</th>
                          <th>Fin</th>
                          <th>Sent</th>
                          <th>CSAT</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {businessUnits.map((bu, idx) => (
                          <tr key={idx}>
                            <td style={{ fontWeight: 700 }}>{bu.bu_name}</td>
                            <td>{formatMoneyM(bu.revenue)}</td>
                            <td style={{ fontWeight: 700, color: getScoreColor(bu.health) }}>{fmtNum(bu.health)}</td>
                            <td>{fmtNum(bu.behavioral)}</td>
                            <td>{fmtNum(bu.financial)}</td>
                            <td>{fmtNum(bu.sentiment)}</td>
                            <td>{bu.csat_color || '-'}</td>
                            <td><StatusBadge status={bu.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Row 5: All 14 KPI Scores (2-column grid on desktop) */}
            <div className="ha-card">
              <h4 className="ha-section-h4">All 14 KPI Scores, Weights &amp; Scoring Rules</h4>
              <div className="fsha-kpi-grid-2">
                {kpiCatalog.map(spec => {
                  const sc = lookupVal(customer.scores, spec.scoreKeys);
                  const rawVal = lookupVal(raw, spec.rawKeys);
                  const scoreNum = typeof sc === 'number' ? sc : null;
                  const barColor = getScoreColor(scoreNum);
                  return (
                    <div key={spec.id} className="ha-kpi-detail-item">
                      <div className="ha-kpi-detail-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '12.5px', color: 'var(--text-primary)' }}>{spec.label}</span>
                          <span className="ha-pillar-tag">{spec.pillar}</span>
                          <span className="ha-weight-chip">Weight {spec.weight}</span>
                          {spec.noDataYet && <span className="ha-nodata-chip">No data yet</span>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Raw: <strong>{fmtRaw(rawVal, spec.rawUnit)}</strong></span>
                          <strong style={{ color: barColor, minWidth: '56px', textAlign: 'right' }}>
                            {scoreNum !== null ? `${scoreNum.toFixed(0)} / 100` : '-'}
                          </strong>
                        </div>
                      </div>
                      <div className="ha-progress-track" style={{ margin: '5px 0' }}>
                        <div
                          className="ha-progress-fill"
                          style={{
                            width: `${scoreNum !== null ? Math.max(0, Math.min(100, scoreNum)) : 0}%`,
                            background: scoreNum !== null ? barColor : '#94a3b8'
                          }}
                        />
                      </div>
                      {spec.rule && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>{spec.rule}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function findOperatorLinkInCountry(links, countryName, customerName) {
  const match = (links || []).find(
    l =>
      String(l.country || '').toLowerCase() === String(countryName || '').toLowerCase() &&
      String(l.customer || '').toLowerCase() === String(customerName || '').toLowerCase()
  );
  return match?.website_operator || null;
}
