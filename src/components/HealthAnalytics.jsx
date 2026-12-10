import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import AnalyticsChart from './AnalyticsChart';
import HealthCustomerDrawer from './HealthCustomerDrawer';
import { fetchHealthAnalytics } from '../utils/healthApi';
import { exportHealthAnalyticsPDF } from '../utils/exportReport';
import { exportHealthAnalyticsPPT } from '../utils/exportPPT';
import {
  HEALTH_KPI_SPECS,
  STATUS_COLORS,
  computePortfolioSummary,
  formatMoneyM
} from '../../shared/healthAnalytics';

// Single setting to show/hide the "Sample data" banner at the top of the Analytics tab
export const SHOW_SAMPLE_BADGE = true;

function StatusBadge({ status }) {
  const icon = status === 'Green' ? '●' : status === 'Amber' ? '▲' : status === 'Red' ? '■' : '○';
  const cls = `ha-status-pill ha-status-${String(status || 'unknown').toLowerCase()}`;
  return (
    <span className={cls}>
      <span aria-hidden="true">{icon}</span> {status}
    </span>
  );
}

function getHeatmapCellStyle(score, isDark) {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return {
      background: isDark ? '#1e293b' : '#f1f5f9',
      color: isDark ? '#94a3b8' : '#64748b'
    };
  }
  const s = Math.max(0, Math.min(100, score));
  if (s >= 80) {
    return {
      background: isDark ? 'rgba(5, 150, 105, 0.32)' : 'rgba(16, 185, 129, 0.22)',
      color: isDark ? '#6ee7b7' : '#065f46'
    };
  }
  if (s >= 50) {
    return {
      background: isDark ? 'rgba(217, 119, 6, 0.30)' : 'rgba(245, 158, 11, 0.22)',
      color: isDark ? '#fcd34d' : '#92400e'
    };
  }
  return {
    background: isDark ? 'rgba(220, 38, 38, 0.32)' : 'rgba(239, 68, 68, 0.20)',
    color: isDark ? '#fca5a5' : '#991b1b'
  };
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

function calcYoYPct(nowVal, prevVal) {
  if (typeof nowVal !== 'number' || typeof prevVal !== 'number' || prevVal <= 0) return null;
  return ((nowVal - prevVal) / prevVal) * 100;
}

export default function HealthAnalytics({
  theme = 'light',
  initialCustomer = null,
  initialCountry = null,
  onClose
}) {
  const isDark = theme === 'dark';
  const [dataset, setDataset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Sticky Filters (A)
  const [filterBu, setFilterBu] = useState('All');
  const [filterGroup, setFilterGroup] = useState('All');
  const [filterCountry, setFilterCountry] = useState(initialCountry || 'All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [searchText, setSearchText] = useState('');

  // Interactive UI State
  const [selectedCustomerName, setSelectedCustomerName] = useState(initialCustomer || null);
  const [heatmapSort, setHeatmapSort] = useState({ key: 'health', asc: true });
  const [qualityOpen, setQualityOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  useEffect(() => {
    if (initialCustomer) setSelectedCustomerName(initialCustomer);
  }, [initialCustomer]);

  useEffect(() => {
    if (!initialCountry || !dataset?.customers) return;
    const norm = String(initialCountry).trim().toLowerCase();
    const match = dataset.customers
      .map(c => c.country)
      .filter(Boolean)
      .find(cn => cn.toLowerCase() === norm);
    if (match) setFilterCountry(match);
  }, [initialCountry, dataset]);

  // Registered Chart.js canvas map for PDF/PPT chart snapshot exports
  const canvasMapRef = useRef(new Map());
  const registerCanvas = useCallback((id, canvas) => {
    if (id && canvas) canvasMapRef.current.set(id, canvas);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchHealthAnalytics()
      .then(data => {
        if (!active) return;
        setDataset(data);
      })
      .catch(err => {
        if (!active) return;
        setError(err.message || 'Unable to load Customer Health Analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const allCustomers = useMemo(() => dataset?.customers || [], [dataset]);
  const allBUs = useMemo(() => dataset?.businessUnits || [], [dataset]);
  const kpiCatalog = useMemo(() => dataset?.kpiCatalog || HEALTH_KPI_SPECS, [dataset]);
  const dataQuality = useMemo(() => dataset?.dataQuality || null, [dataset]);

  const filterOptions = useMemo(() => {
    const buSet = new Set();
    const grpSet = new Set();
    const ctrySet = new Set();
    allBUs.forEach(b => { if (b.bu_name) buSet.add(b.bu_name); });
    allCustomers.forEach(c => {
      if (c.group) grpSet.add(c.group);
      if (c.country) ctrySet.add(c.country);
    });
    return {
      bus: Array.from(buSet).sort(),
      groups: Array.from(grpSet).sort(),
      countries: Array.from(ctrySet).sort()
    };
  }, [allCustomers, allBUs]);

  // Apply sticky filters cleanly
  const filteredCustomers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allCustomers.filter(c => {
      if (filterBu !== 'All' && !(c.buNames || []).includes(filterBu)) return false;
      if (filterGroup !== 'All' && c.group !== filterGroup) return false;
      if (filterCountry !== 'All' && c.country !== filterCountry) return false;
      if (filterStatus !== 'All' && c.status !== filterStatus) return false;
      if (q && !c.customer_name.toLowerCase().includes(q) && !(c.group || '').toLowerCase().includes(q) && !(c.country || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allCustomers, filterBu, filterGroup, filterCountry, filterStatus, searchText]);

  const filteredCustomerNames = useMemo(
    () => new Set(filteredCustomers.map(c => c.customer_name.toLowerCase())),
    [filteredCustomers]
  );

  const filteredBUs = useMemo(() => {
    return allBUs.filter(b => {
      if (!filteredCustomerNames.has(b.customer_name.toLowerCase())) return false;
      if (filterBu !== 'All' && b.bu_name !== filterBu) return false;
      return true;
    });
  }, [allBUs, filteredCustomerNames, filterBu]);

  const summary = useMemo(
    () => computePortfolioSummary(filteredCustomers, kpiCatalog),
    [filteredCustomers, kpiCatalog]
  );

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerName) return null;
    return allCustomers.find(c => c.customer_name === selectedCustomerName) || null;
  }, [allCustomers, selectedCustomerName]);

  const handleResetFilters = () => {
    setFilterBu('All');
    setFilterGroup('All');
    setFilterCountry('All');
    setFilterStatus('All');
    setSearchText('');
  };

  const filterSummaryText = useMemo(() => {
    const parts = [];
    if (filterBu !== 'All') parts.push(`BU: ${filterBu}`);
    if (filterGroup !== 'All') parts.push(`Group: ${filterGroup}`);
    if (filterCountry !== 'All') parts.push(`Country: ${filterCountry}`);
    if (filterStatus !== 'All') parts.push(`Status: ${filterStatus}`);
    if (searchText.trim()) parts.push(`Search: "${searchText.trim()}"`);
    return parts.length ? parts.join(' · ') : 'All Customers';
  }, [filterBu, filterGroup, filterCountry, filterStatus, searchText]);

  // D. Health Distribution charts
  const statusDonutData = useMemo(() => ({
    labels: [
      `Green >=80 (${summary.statusCounts.Green})`,
      `Amber 50-79 (${summary.statusCounts.Amber})`,
      `Red <50 (${summary.statusCounts.Red})`
    ],
    datasets: [{
      data: [summary.statusCounts.Green, summary.statusCounts.Amber, summary.statusCounts.Red],
      backgroundColor: [STATUS_COLORS.Green, STATUS_COLORS.Amber, STATUS_COLORS.Red],
      borderWidth: 2,
      borderColor: isDark ? '#0f172a' : '#ffffff'
    }]
  }), [summary.statusCounts, isDark]);

  const histogramData = useMemo(() => {
    const buckets = [
      { label: '0–29', min: 0, max: 30, color: STATUS_COLORS.Red },
      { label: '30–49', min: 30, max: 50, color: STATUS_COLORS.Red },
      { label: '50–64', min: 50, max: 65, color: STATUS_COLORS.Amber },
      { label: '65–79', min: 65, max: 80, color: STATUS_COLORS.Amber },
      { label: '80–89', min: 80, max: 90, color: STATUS_COLORS.Green },
      { label: '90–100', min: 90, max: 101, color: STATUS_COLORS.Green }
    ];
    const counts = buckets.map(b =>
      filteredCustomers.filter(c => typeof c.health === 'number' && c.health >= b.min && c.health < b.max).length
    );
    return {
      labels: buckets.map(b => b.label),
      datasets: [{
        label: 'Customers',
        data: counts,
        backgroundColor: buckets.map(b => b.color),
        borderRadius: 6
      }]
    };
  }, [filteredCustomers]);

  const rankedCustomerBarData = useMemo(() => {
    const sorted = [...filteredCustomers].sort((a, b) => (b.health || 0) - (a.health || 0));
    return {
      labels: sorted.map(c => c.customer_name),
      datasets: [{
        label: 'Customer Health',
        data: sorted.map(c => +(c.health || 0).toFixed(1)),
        backgroundColor: sorted.map(c => STATUS_COLORS[c.status] || '#64748b'),
        borderRadius: 4
      }]
    };
  }, [filteredCustomers]);

  const rankedBarOptions = useMemo(() => ({
    indexAxis: 'y',
    onClick: (_evt, elements) => {
      if (!elements?.length) return;
      const idx = elements[0].index;
      const sorted = [...filteredCustomers].sort((a, b) => (b.health || 0) - (a.health || 0));
      if (sorted[idx]) setSelectedCustomerName(sorted[idx].customer_name);
    },
    scales: {
      x: { min: 0, max: 100, title: { display: true, text: 'Health Score (0–100)' } },
      y: { ticks: { font: { size: 10 } } }
    },
    plugins: { legend: { display: false } }
  }), [filteredCustomers]);

  // E. Revenue vs Health Bubble Chart with 4 quadrants
  const medianRevM = useMemo(() => {
    const revs = filteredCustomers.map(c => (c.revenue || 0) / 1e6).sort((a, b) => a - b);
    if (!revs.length) return 100;
    const mid = Math.floor(revs.length / 2);
    return revs.length % 2 ? revs[mid] : (revs[mid - 1] + revs[mid]) / 2;
  }, [filteredCustomers]);

  const bubbleData = useMemo(() => {
    const byStatus = { Green: [], Amber: [], Red: [] };
    filteredCustomers.forEach(c => {
      const target = byStatus[c.status] || byStatus.Amber;
      target.push({
        x: +((c.revenue || 0) / 1e6).toFixed(2),
        y: +(c.health || 0).toFixed(1),
        r: Math.max(6, Math.min(18, 4 + (c.buCount || 1) * 2.5)),
        customerName: c.customer_name,
        buCount: c.buCount || 0,
        status: c.status
      });
    });
    return {
      datasets: ['Green', 'Amber', 'Red'].map(st => ({
        label: `${st} Accounts`,
        data: byStatus[st],
        backgroundColor: `${STATUS_COLORS[st]}bb`,
        borderColor: STATUS_COLORS[st],
        borderWidth: 1.5
      }))
    };
  }, [filteredCustomers]);

  const quadrantPlugin = useMemo(() => ({
    id: 'haQuadrants',
    beforeDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales?.x || !scales?.y) return;
      const xSplit = scales.x.getPixelForValue(medianRevM);
      const ySplit = scales.y.getPixelForValue(75);
      const { left, right, top, bottom } = chartArea;

      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.35)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;

      if (xSplit >= left && xSplit <= right) {
        ctx.beginPath();
        ctx.moveTo(xSplit, top);
        ctx.lineTo(xSplit, bottom);
        ctx.stroke();
      }
      if (ySplit >= top && ySplit <= bottom) {
        ctx.beginPath();
        ctx.moveTo(left, ySplit);
        ctx.lineTo(right, ySplit);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.font = 'bold 11px Inter, Arial, sans-serif';
      ctx.fillStyle = isDark ? 'rgba(226,232,240,0.55)' : 'rgba(15,23,42,0.45)';
      ctx.fillText('GROW / NURTURE', left + 8, top + 16);
      ctx.fillText('MAINTAIN (High Rev, High Health)', Math.max(left + 8, Math.min(right - 195, xSplit + 8)), top + 16);
      ctx.fillText('REMEDIATE', left + 8, bottom - 8);
      ctx.fillText('PROTECT (High Rev, Low Health)', Math.max(left + 8, Math.min(right - 195, xSplit + 8)), bottom - 8);
      ctx.restore();
    }
  }), [medianRevM, isDark]);

  const bubbleOptions = useMemo(() => ({
    onClick: (_evt, elements, chart) => {
      if (!elements?.length) return;
      const el = elements[0];
      const rawPoint = chart?.data?.datasets?.[el.datasetIndex]?.data?.[el.index];
      if (rawPoint?.customerName) setSelectedCustomerName(rawPoint.customerName);
    },
    scales: {
      x: { title: { display: true, text: '2025 Revenue ($M)' } },
      y: { min: 0, max: 105, title: { display: true, text: 'Customer Health (0–100)' } }
    },
    plugins: {
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const p = ctx.raw;
            return `${p.customerName}: Health ${p.y}/100 | Rev $${p.x}M | ${p.buCount} BUs (${p.status})`;
          }
        }
      }
    }
  }), []);

  // F. Pillar Stacked View
  const pillarStackedData = useMemo(() => {
    const sorted = [...filteredCustomers].sort((a, b) => (b.health || 0) - (a.health || 0));
    return {
      labels: sorted.map(c => c.customer_name),
      datasets: [
        {
          label: 'Behavioral (w=37)',
          data: sorted.map(c => +(((c.behavioral || 0) * 37) / 100).toFixed(1)),
          backgroundColor: '#2563eb'
        },
        {
          label: 'Financial (w=25)',
          data: sorted.map(c => +(((c.financial || 0) * 25) / 100).toFixed(1)),
          backgroundColor: '#0d9488'
        },
        {
          label: 'Sentiment (w=38)',
          data: sorted.map(c => +(((c.sentiment || 0) * 38) / 100).toFixed(1)),
          backgroundColor: '#7c3aed'
        }
      ]
    };
  }, [filteredCustomers]);

  const pillarStackedOptions = useMemo(() => ({
    indexAxis: 'y',
    scales: {
      x: { stacked: true, min: 0, max: 100, title: { display: true, text: 'Health Points Contributed (Sum = Overall Health)' } },
      y: { stacked: true, ticks: { font: { size: 10 } } }
    },
    plugins: { legend: { position: 'top' } }
  }), []);

  // G. Pareto Chart
  const paretoData = useMemo(() => ({
    labels: summary.activePareto.map(k => k.shortLabel),
    datasets: [
      {
        type: 'bar',
        label: 'Health Points Lost',
        data: summary.activePareto.map(k => +k.pointsLost.toFixed(2)),
        backgroundColor: '#dc2626cc',
        borderRadius: 4,
        yAxisID: 'y'
      },
      {
        type: 'line',
        label: 'Cumulative % of Loss',
        data: summary.activePareto.map(k => +k.cumulativePct.toFixed(1)),
        borderColor: '#2563eb',
        backgroundColor: '#2563eb',
        tension: 0.25,
        yAxisID: 'y1'
      }
    ]
  }), [summary.activePareto]);

  const paretoOptions = useMemo(() => ({
    scales: {
      y: { beginAtZero: true, title: { display: true, text: 'Points Lost' } },
      y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: 'Cumulative %' } }
    }
  }), []);

  // H. Sorted Heatmap rows
  const sortedHeatmapCustomers = useMemo(() => {
    const arr = [...filteredCustomers];
    const { key, asc } = heatmapSort;
    arr.sort((a, b) => {
      let va, vb;
      if (key === 'customer_name') {
        va = a.customer_name.toLowerCase();
        vb = b.customer_name.toLowerCase();
        return asc ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      if (key === 'health') {
        va = a.health ?? -1;
        vb = b.health ?? -1;
      } else {
        const spec = kpiCatalog.find(s => s.id === key);
        va = spec ? (lookupVal(a.scores, spec.scoreKeys) ?? -1) : -1;
        vb = spec ? (lookupVal(b.scores, spec.scoreKeys) ?? -1) : -1;
      }
      return asc ? va - vb : vb - va;
    });
    return arr;
  }, [filteredCustomers, heatmapSort, kpiCatalog]);

  const toggleSort = (key) => {
    setHeatmapSort(prev => (prev.key === key ? { key, asc: !prev.asc } : { key, asc: false }));
  };

  // I. Support and Delivery
  const supportRows = useMemo(() => {
    return filteredCustomers.map(c => {
      const r = c.raw || {};
      const s1 = lookupVal(r, ['S1 Tickets created last 3 months']) ?? 0;
      const s2 = lookupVal(r, ['S2 Tickets created last 3 months']) ?? 0;
      const s3 = lookupVal(r, ['S3 Tickets created last 3 months']) ?? 0;
      const sla = lookupVal(r, ['S1 & S2 SLA Breaches in the last 3 months']) ?? 0;
      const defects = lookupVal(r, ['Critical + Major Defects Currently Open']) ?? 0;
      const openProj = lookupVal(r, ['Open Delivery Projects']) ?? 0;
      const delayedProj = lookupVal(r, ['# Projects In Progress delayed more than 3 Quarters']) ?? 0;
      return {
        customer_name: c.customer_name,
        status: c.status,
        s1, s2, s3,
        totalTickets: s1 + s2 + s3,
        sla,
        defects,
        openProj,
        delayedProj
      };
    }).sort((a, b) => (b.delayedProj - a.delayedProj) || (b.defects - a.defects) || (b.totalTickets - a.totalTickets));
  }, [filteredCustomers]);

  const supportChartData = useMemo(() => {
    const top12 = supportRows.slice(0, 12);
    return {
      labels: top12.map(r => r.customer_name),
      datasets: [
        { label: 'S1+S2 Tickets', data: top12.map(r => r.s1 + r.s2), backgroundColor: '#dc2626' },
        { label: 'Open Defects', data: top12.map(r => r.defects), backgroundColor: '#d97706' },
        { label: 'Delayed Projects (>3Q)', data: top12.map(r => r.delayedProj), backgroundColor: '#2563eb' }
      ]
    };
  }, [supportRows]);

  // J. Financial Momentum
  const financialRows = useMemo(() => {
    return filteredCustomers.map(c => {
      const r = c.raw || {};
      const nonRecPrev = lookupVal(r, ['Non-Recurring Revenue last 12 months one year ago']) ?? 0;
      const nonRecNow = lookupVal(r, ['Non-Recurring Revenue last 12 months']) ?? 0;
      const recPrev = lookupVal(r, ['Recurring Revenue Last 12 Months one year ago']) ?? 0;
      const recNow = lookupVal(r, ['Recurring Revenue Last 12 Months']) ?? 0;
      const ar90 = lookupVal(r, ['Unpaid Bills >90 days past due (Accounts Receivable)']) ?? 0;
      const bookPrev = lookupVal(r, ['Bookings Last 12 Months one year ago']) ?? 0;
      const bookNow = lookupVal(r, ['Bookings Last 12 Months']) ?? 0;
      const pipePrev = lookupVal(r, ['Pipeline 70% and above one year ago']) ?? 0;
      const pipeNow = lookupVal(r, ['Pipeline 70% and above']) ?? 0;

      const bookYoY = calcYoYPct(bookNow, bookPrev);
      const pipeYoY = calcYoYPct(pipeNow, pipePrev);
      const arPct = recNow > 0 ? (ar90 / recNow) * 100 : null;
      return {
        customer_name: c.customer_name,
        nonRecPrev, nonRecNow, recPrev, recNow,
        bookPrev, bookNow, bookYoY,
        pipePrev, pipeNow, pipeYoY,
        ar90, arPct
      };
    });
  }, [filteredCustomers]);

  const finRevenueChartData = useMemo(() => {
    const totals = financialRows.reduce((acc, r) => {
      acc.recPrev += r.recPrev;
      acc.recNow += r.recNow;
      acc.nonRecPrev += r.nonRecPrev;
      acc.nonRecNow += r.nonRecNow;
      acc.bookPrev += r.bookPrev;
      acc.bookNow += r.bookNow;
      acc.pipePrev += r.pipePrev;
      acc.pipeNow += r.pipeNow;
      return acc;
    }, { recPrev: 0, recNow: 0, nonRecPrev: 0, nonRecNow: 0, bookPrev: 0, bookNow: 0, pipePrev: 0, pipeNow: 0 });

    return {
      labels: ['Recurring Revenue', 'Non-Recurring Revenue', 'Bookings (12m)', 'Pipeline 70%+'],
      datasets: [
        {
          label: 'One Year Ago ($M)',
          data: [
            +(totals.recPrev / 1e6).toFixed(1),
            +(totals.nonRecPrev / 1e6).toFixed(1),
            +(totals.bookPrev / 1e6).toFixed(1),
            +(totals.pipePrev / 1e6).toFixed(1)
          ],
          backgroundColor: '#94a3b8'
        },
        {
          label: 'Current 12m ($M)',
          data: [
            +(totals.recNow / 1e6).toFixed(1),
            +(totals.nonRecNow / 1e6).toFixed(1),
            +(totals.bookNow / 1e6).toFixed(1),
            +(totals.pipeNow / 1e6).toFixed(1)
          ],
          backgroundColor: '#2563eb'
        }
      ]
    };
  }, [financialRows]);

  const finDivergingData = useMemo(() => {
    const subset = financialRows.slice(0, 14);
    // Clamp bars visually to [-100, 200] while preserving actual YoY % in raw lookup for tooltips
    const clamp = (v) => (v === null ? 0 : Math.max(-100, Math.min(200, v)));
    return {
      labels: subset.map(r => r.customer_name),
      rawBookYoY: subset.map(r => r.bookYoY),
      rawPipeYoY: subset.map(r => r.pipeYoY),
      datasets: [
        {
          label: 'Bookings YoY %',
          data: subset.map(r => +clamp(r.bookYoY).toFixed(1)),
          backgroundColor: subset.map(r => (r.bookYoY ?? 0) >= 0 ? STATUS_COLORS.Green : STATUS_COLORS.Red)
        },
        {
          label: 'Pipeline 70%+ YoY %',
          data: subset.map(r => +clamp(r.pipeYoY).toFixed(1)),
          backgroundColor: subset.map(r => (r.pipeYoY ?? 0) >= 0 ? '#0ea5e9' : '#f97316')
        }
      ]
    };
  }, [financialRows]);

  const finArData = useMemo(() => {
    const arList = financialRows
      .filter(r => typeof r.arPct === 'number')
      .sort((a, b) => b.arPct - a.arPct)
      .slice(0, 15);
    return {
      labels: arList.map(r => r.customer_name),
      datasets: [{
        label: 'AR >90 Days (% of Recurring Revenue)',
        data: arList.map(r => +r.arPct.toFixed(1)),
        backgroundColor: arList.map(r => r.arPct >= 25 ? STATUS_COLORS.Red : r.arPct > 5 ? STATUS_COLORS.Amber : STATUS_COLORS.Green),
        borderRadius: 4
      }]
    };
  }, [financialRows]);

  // K. Products and BU Mix
  const buAggregates = useMemo(() => {
    const map = new Map();
    for (const b of filteredBUs) {
      if (!b.bu_name) continue;
      if (!map.has(b.bu_name)) {
        map.set(b.bu_name, { bu: b.bu_name, count: 0, revSum: 0, healthSum: 0, hCount: 0, behSum: 0, finSum: 0, senSum: 0 });
      }
      const rec = map.get(b.bu_name);
      rec.count += 1;
      rec.revSum += b.revenue || 0;
      if (typeof b.health === 'number') {
        rec.healthSum += b.health;
        rec.hCount += 1;
      }
      rec.behSum += b.behavioral || 0;
      rec.finSum += b.financial || 0;
      rec.senSum += b.sentiment || 0;
    }
    return Array.from(map.values())
      .map(r => ({
        ...r,
        avgHealth: r.hCount ? r.healthSum / r.hCount : 0,
        avgBeh: r.count ? r.behSum / r.count : 0,
        avgFin: r.count ? r.finSum / r.count : 0,
        avgSen: r.count ? r.senSum / r.count : 0
      }))
      .sort((a, b) => b.avgHealth - a.avgHealth);
  }, [filteredBUs]);

  const buChartData = useMemo(() => ({
    labels: buAggregates.map(b => b.bu),
    datasets: [
      {
        label: 'Avg Health Score',
        data: buAggregates.map(b => +b.avgHealth.toFixed(1)),
        backgroundColor: buAggregates.map(b => STATUS_COLORS[b.avgHealth >= 80 ? 'Green' : b.avgHealth >= 50 ? 'Amber' : 'Red']),
        yAxisID: 'y',
        borderRadius: 5
      },
      {
        type: 'line',
        label: 'Total BU Revenue ($M)',
        data: buAggregates.map(b => +(b.revSum / 1e6).toFixed(0)),
        borderColor: '#2563eb',
        backgroundColor: '#2563eb',
        yAxisID: 'y1'
      }
    ]
  }), [buAggregates]);

  const productDeltaSummary = useMemo(() => {
    const changes = filteredCustomers.map(c => {
      const r = c.raw || {};
      const prev = lookupVal(r, ['# Normalized Product Name_Latest Last 3 Months One Year Ago']) ?? 0;
      const now = lookupVal(r, ['# Normalized Product Name_Latest Last 3 Months']) ?? 0;
      const delta = lookupVal(r, ['# Products last 3 months compared to the same one year ago']) ?? (now - prev);
      return { name: c.customer_name, prev, now, delta };
    });
    const gained = changes.filter(x => x.delta > 0).length;
    const flat = changes.filter(x => x.delta === 0).length;
    const lost = changes.filter(x => x.delta < 0).length;
    const netDelta = changes.reduce((s, x) => s + x.delta, 0);
    return { gained, flat, lost, netDelta, sorted: [...changes].sort((a, b) => a.delta - b.delta) };
  }, [filteredCustomers]);

  // L. Group & Country aggregates
  const { groupRanking, countryRanking } = useMemo(() => {
    const buildAgg = (keyField, fallback) => {
      const map = new Map();
      for (const c of filteredCustomers) {
        const k = c[keyField] || fallback;
        if (!map.has(k)) map.set(k, { name: k, count: 0, rev: 0, healthRev: 0, healthSum: 0 });
        const item = map.get(k);
        item.count += 1;
        item.rev += c.revenue || 0;
        item.healthRev += (c.health || 0) * (c.revenue || 0);
        item.healthSum += (c.health || 0);
      }
      return Array.from(map.values())
        .map(item => ({
          ...item,
          wHealth: item.rev > 0 ? item.healthRev / item.rev : (item.count ? item.healthSum / item.count : 0)
        }))
        .sort((a, b) => b.wHealth - a.wHealth);
    };
    return {
      groupRanking: buildAgg('group', 'Independent'),
      countryRanking: buildAgg('country', 'Unknown')
    };
  }, [filteredCustomers]);

  // N. Executive Report 4 reading sections
  const reportSections = useMemo(() => {
    const worstDelivery = supportRows[0];
    const totalTickets = supportRows.reduce((s, r) => s + r.totalTickets, 0);
    const totalDelayed = supportRows.reduce((s, r) => s + r.delayedProj, 0);
    const totalOpenProj = supportRows.reduce((s, r) => s + r.openProj, 0);
    const totalDefects = supportRows.reduce((s, r) => s + r.defects, 0);
    const totalAr90 = financialRows.reduce((s, r) => s + r.ar90, 0);
    const totalRecNow = financialRows.reduce((s, r) => s + r.recNow, 0);
    const highArCount = financialRows.filter(r => (r.arPct || 0) >= 25).length;

    const csatCounts = { Green: 0, Blue: 0, Amber: 0, Red: 0 };
    filteredCustomers.forEach(c => {
      if (c.csat_color && csatCounts[c.csat_color] !== undefined) csatCounts[c.csat_color]++;
    });

    return {
      customer: [
        `Portfolio covers ${summary.totalCustomers} customers representing ${formatMoneyM(summary.totalRevenue)} in 2025 revenue, with a revenue-weighted health score of ${summary.weightedHealth.toFixed(1)}/100.`,
        `Status breakdown: ${summary.statusCounts.Green} Green (>=80), ${summary.statusCounts.Amber} Amber (50–79), and ${summary.statusCounts.Red} Red (<50).`,
        summary.insights.biggestAtRiskSentence,
        ...(summary.insights.topRisks.slice(0, 2))
      ],
      behavior: [
        `Average Behavioral score is ${summary.avgBehavioral?.toFixed(1) ?? '—'}/100 (pillar weight 37%).`,
        summary.insights.biggestDragSentence,
        `Across the filtered portfolio, ${totalDelayed} of ${totalOpenProj} open delivery projects are delayed >3 quarters, alongside ${totalDefects} open Critical/Major defects and ${totalTickets.toLocaleString()} tickets created in the last 3 months.`,
        worstDelivery
          ? `Highest delivery/defect load: ${worstDelivery.customer_name} (${worstDelivery.delayedProj} delayed projects, ${worstDelivery.defects} open defects, ${worstDelivery.totalTickets} tickets).`
          : 'No delivery delays recorded.'
      ],
      financial: [
        `Average Financial score is ${summary.avgFinancial?.toFixed(1) ?? '—'}/100 (pillar weight 25%).`,
        `Recurring revenue totals ${formatMoneyM(totalRecNow)}; accounts receivable >90 days overdue totals ${formatMoneyM(totalAr90)} (${totalRecNow > 0 ? ((totalAr90 / totalRecNow) * 100).toFixed(1) : '0.0'}% of recurring revenue).`,
        `${highArCount} customers have >90d unpaid bills at or above the 25% zero-score threshold.`,
        `Product adoption YoY: ${productDeltaSummary.gained} customers expanded footprint, ${productDeltaSummary.flat} stayed flat, and ${productDeltaSummary.lost} contracted (net ${productDeltaSummary.netDelta >= 0 ? '+' : ''}${productDeltaSummary.netDelta} products).`
      ],
      sentiment: [
        `Average Sentiment score is ${summary.avgSentiment?.toFixed(1) ?? '—'}/100 (pillar weight 38%), currently driven 100% by CSAT while NPS and Customer Escalations carry weight 0 (no data yet).`,
        `CSAT mix across customers: ${csatCounts.Green} Green (100), ${csatCounts.Blue} Blue (80), ${csatCounts.Amber} Amber (50), and ${csatCounts.Red} Red (0).`,
        buAggregates.length > 0
          ? `Strongest Business Unit: ${buAggregates[0].bu} (avg ${buAggregates[0].avgHealth.toFixed(1)}); lowest Business Unit: ${buAggregates[buAggregates.length - 1].bu} (avg ${buAggregates[buAggregates.length - 1].avgHealth.toFixed(1)}).`
          : 'No Business Unit rows in filter.',
        ...(summary.insights.topStrengths.slice(0, 1))
      ]
    };
  }, [summary, supportRows, financialRows, filteredCustomers, productDeltaSummary, buAggregates]);

  const captureChartImages = () => {
    const keys = ['statusDonut', 'revVsHealth', 'pareto', 'supportDelivery', 'finRevenue', 'finDiverging', 'pillarStack', 'buMix'];
    const imgs = {};
    for (const k of keys) {
      const canvas = canvasMapRef.current.get(k);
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

  const handleExportPdf = () => {
    setExportStatus('Preparing PDF print report...');
    exportHealthAnalyticsPDF({
      summary,
      customers: filteredCustomers,
      reportSections,
      chartImages: captureChartImages(),
      filterSummary: filterSummaryText,
      showSampleBadge: SHOW_SAMPLE_BADGE
    });
    setTimeout(() => setExportStatus(''), 2500);
  };

  const handleExportPpt = async () => {
    setExportStatus('Generating PowerPoint deck...');
    try {
      const res = await exportHealthAnalyticsPPT({
        summary,
        customers: filteredCustomers,
        reportSections,
        chartImages: captureChartImages(),
        filterSummary: filterSummaryText,
        showSampleBadge: SHOW_SAMPLE_BADGE
      });
      setExportStatus(`Downloaded ${res?.fileName || 'PPTX'}`);
    } catch (e) {
      setExportStatus(`PPT export error: ${e.message}`);
    } finally {
      setTimeout(() => setExportStatus(''), 3500);
    }
  };

  if (loading) {
    return (
      <div className="ha-root">
        <div className="ha-skeleton-grid">
          <div className="ha-skeleton-bar" style={{ height: '48px' }} />
          <div className="ha-kpi-cards">
            {[1, 2, 3, 4, 5].map(i => <div key={i} className="ha-skeleton-bar" style={{ height: '92px' }} />)}
          </div>
          <div className="ha-grid-2">
            <div className="ha-skeleton-bar" style={{ height: '260px' }} />
            <div className="ha-skeleton-bar" style={{ height: '260px' }} />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ha-root">
        <div className="ha-card" style={{ borderColor: STATUS_COLORS.Red }}>
          <h3 style={{ margin: '0 0 8px', color: STATUS_COLORS.Red }}>Customer Health Analytics Unavailable</h3>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ha-root">
      {/* Header + Sample data banner */}
      <div className="ha-header-bar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="ha-title">Customer Health Analytics</h1>
            {SHOW_SAMPLE_BADGE && (
              <span className="ha-sample-banner" title="data-source/health.xlsx contains development sample data">
                Sample data
              </span>
            )}
          </div>
          <div className="ha-subtitle">
            Portfolio telemetry across Top Customers &amp; Business Units · Weighted model: Behavioral 37% · Financial 25% · Sentiment 38%
          </div>
        </div>
        <div className="ha-header-actions">
          <a href="#ha-executive-report" className="p27-btn p27-btn-ghost" style={{ textDecoration: 'none' }}>
            Jump to Executive Report
          </a>
          <button type="button" className="p27-btn p27-btn-ghost" onClick={handleExportPdf}>
            Export PDF
          </button>
          <button type="button" className="p27-btn p27-btn-primary" onClick={handleExportPpt}>
            Export PPT
          </button>
          {onClose && (
            <button type="button" className="p27-btn p27-btn-ghost" onClick={onClose}>
              Back to Map
            </button>
          )}
        </div>
      </div>

      {exportStatus && (
        <div className="auth-alert auth-alert-success" style={{ marginBottom: '12px' }} role="status">
          {exportStatus}
        </div>
      )}

      {/* A. Sticky Filter Bar */}
      <div className="ha-filter-bar" role="region" aria-label="Analytics filters">
        <div className="ha-filter-group">
          <label htmlFor="ha-f-bu">Business Unit</label>
          <select id="ha-f-bu" value={filterBu} onChange={e => setFilterBu(e.target.value)}>
            <option value="All">All BUs ({filterOptions.bus.length})</option>
            {filterOptions.bus.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>

        <div className="ha-filter-group">
          <label htmlFor="ha-f-group">Group</label>
          <select id="ha-f-group" value={filterGroup} onChange={e => setFilterGroup(e.target.value)}>
            <option value="All">All Groups ({filterOptions.groups.length})</option>
            {filterOptions.groups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        <div className="ha-filter-group">
          <label htmlFor="ha-f-country">Country</label>
          <select id="ha-f-country" value={filterCountry} onChange={e => setFilterCountry(e.target.value)}>
            <option value="All">All Countries ({filterOptions.countries.length})</option>
            {filterOptions.countries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div className="ha-filter-group">
          <label htmlFor="ha-f-status">Status</label>
          <select id="ha-f-status" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="All">All Statuses</option>
            <option value="Green">Green (&gt;=80)</option>
            <option value="Amber">Amber (50–79)</option>
            <option value="Red">Red (&lt;50)</option>
          </select>
        </div>

        <div className="ha-filter-group ha-filter-search">
          <label htmlFor="ha-f-search">Search Customer</label>
          <input
            id="ha-f-search"
            type="text"
            placeholder="Name, group, country..."
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
          />
        </div>

        <button type="button" className="p27-btn p27-btn-ghost ha-reset-btn" onClick={handleResetFilters}>
          Reset
        </button>
      </div>

      {filteredCustomers.length === 0 ? (
        <div className="ha-empty-state">
          <h3>No customers match these filters</h3>
          <p>Try clearing one or more filters or click Reset to view all {allCustomers.length} customers.</p>
          <button type="button" className="p27-btn p27-btn-primary" onClick={handleResetFilters}>Reset Filters</button>
        </div>
      ) : (
        <>
          {/* B. Executive Summary Cards */}
          <section className="ha-kpi-cards" aria-label="Executive summary cards">
            <div className="ha-kpi-card">
              <div className="ha-card-label">Portfolio Health (Rev-Weighted)</div>
              <div className="ha-kpi-value" style={{ color: STATUS_COLORS[summary.weightedHealth >= 80 ? 'Green' : summary.weightedHealth >= 50 ? 'Amber' : 'Red'] }}>
                {summary.weightedHealth.toFixed(1)} <span className="ha-kpi-unit">/ 100</span>
              </div>
              <div className="ha-kpi-sub">
                Pillar avg: Beh {summary.avgBehavioral?.toFixed(1) ?? '—'} · Fin {summary.avgFinancial?.toFixed(1) ?? '—'} · Sen {summary.avgSentiment?.toFixed(1) ?? '—'}
              </div>
            </div>

            <div className="ha-kpi-card">
              <div className="ha-card-label">Customers by Status ({summary.totalCustomers})</div>
              <div className="ha-status-row">
                <span className="ha-status-pill ha-status-green">● Green {summary.statusCounts.Green}</span>
                <span className="ha-status-pill ha-status-amber">▲ Amber {summary.statusCounts.Amber}</span>
                <span className="ha-status-pill ha-status-red">■ Red {summary.statusCounts.Red}</span>
              </div>
              <div className="ha-kpi-sub">
                {((summary.statusCounts.Green / Math.max(1, summary.totalCustomers)) * 100).toFixed(0)}% healthy (&gt;=80)
              </div>
            </div>

            <div className="ha-kpi-card">
              <div className="ha-card-label">Revenue at Risk (Amber + Red)</div>
              <div className="ha-kpi-value" style={{ color: STATUS_COLORS.Amber }}>
                {formatMoneyM(summary.revenueAtRisk)}
              </div>
              <div className="ha-kpi-sub">
                {summary.revenueAtRiskPct.toFixed(1)}% of total portfolio revenue
              </div>
            </div>

            <div className="ha-kpi-card">
              <div className="ha-card-label">Total 2025 Revenue Covered</div>
              <div className="ha-kpi-value">
                {formatMoneyM(summary.totalRevenue)}
              </div>
              <div className="ha-kpi-sub">
                Across {summary.totalCustomers} customers · {filteredBUs.length} BU rows
              </div>
            </div>

            <div
              className="ha-kpi-card ha-kpi-card-clickable"
              onClick={() => summary.lowestScoreCustomer && setSelectedCustomerName(summary.lowestScoreCustomer.customer_name)}
              title="Click to inspect lowest health customer"
            >
              <div className="ha-card-label">Lowest Score Account</div>
              <div className="ha-kpi-value" style={{ fontSize: '18px', color: STATUS_COLORS.Red }}>
                {summary.lowestScoreCustomer?.customer_name || '—'}
              </div>
              <div className="ha-kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <StatusBadge status={summary.lowestScoreCustomer?.status} />
                <span>{summary.lowestScoreCustomer?.health?.toFixed(1) ?? '—'}/100 · {formatMoneyM(summary.lowestScoreCustomer?.revenue)}</span>
              </div>
            </div>
          </section>

          {/* C. Key Insights */}
          <section className="ha-card ha-insights-card" aria-label="Key insights">
            <h2 className="ha-section-h2">C. Key Executive Insights</h2>
            <div className="ha-insights-grid">
              <div>
                <h4 className="ha-insight-h4 ha-text-red">Top 3 Risks</h4>
                <ul className="ha-insight-list">
                  {summary.insights.topRisks.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
              <div>
                <h4 className="ha-insight-h4 ha-text-green">Top 3 Strengths</h4>
                <ul className="ha-insight-list">
                  {summary.insights.topStrengths.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
              <div>
                <h4 className="ha-insight-h4 ha-text-blue">Revenue &amp; KPI Concentration</h4>
                <ul className="ha-insight-list">
                  <li>{summary.insights.biggestAtRiskSentence}</li>
                  <li>{summary.insights.biggestDragSentence}</li>
                </ul>
              </div>
            </div>
          </section>

          {/* D. Health Distribution */}
          <section className="ha-section" aria-label="Health distribution">
            <h2 className="ha-section-h2">D. Health Distribution</h2>
            <div className="ha-grid-3">
              <div className="ha-card">
                <h4 className="ha-section-h4">Status Mix (Donut)</h4>
                <AnalyticsChart
                  chartId="statusDonut"
                  type="doughnut"
                  data={statusDonutData}
                  options={{ plugins: { legend: { position: 'bottom' } } }}
                  theme={theme}
                  height={250}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Score Histogram</h4>
                <AnalyticsChart
                  chartId="scoreHistogram"
                  type="bar"
                  data={histogramData}
                  options={{
                    scales: {
                      x: { title: { display: true, text: 'Health Score Bucket' } },
                      y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Customers' } }
                    },
                    plugins: { legend: { display: false } }
                  }}
                  theme={theme}
                  height={250}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">All Customers Ranked (Click Bar for Detail)</h4>
                <div style={{ maxHeight: '260px', overflowY: 'auto' }}>
                  <AnalyticsChart
                    chartId="rankedCustomers"
                    type="bar"
                    data={rankedCustomerBarData}
                    options={rankedBarOptions}
                    theme={theme}
                    height={Math.max(240, filteredCustomers.length * 19)}
                    onRegisterCanvas={registerCanvas}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* E. Revenue vs Health Bubble Chart */}
          <section className="ha-section" aria-label="Revenue versus health">
            <h2 className="ha-section-h2">E. 2025 Revenue vs Health Quadrants (Bubble Size = Business Units · Click to Open)</h2>
            <div className="ha-card">
              <AnalyticsChart
                chartId="revVsHealth"
                type="bubble"
                data={bubbleData}
                options={bubbleOptions}
                plugins={[quadrantPlugin]}
                theme={theme}
                height={330}
                onRegisterCanvas={registerCanvas}
              />
            </div>
          </section>

          {/* F. Pillar View */}
          <section className="ha-section" aria-label="Pillar breakdown">
            <h2 className="ha-section-h2">F. Pillar View — Behavioral (37%) · Financial (25%) · Sentiment (38%)</h2>
            <div className="ha-grid-12">
              <div className="ha-card">
                <h4 className="ha-section-h4">Portfolio Pillar Averages</h4>
                {[
                  { name: 'Behavioral Health', weight: 37, avg: summary.avgBehavioral, color: '#2563eb' },
                  { name: 'Financial Health', weight: 25, avg: summary.avgFinancial, color: '#0d9488' },
                  { name: 'Sentiment (100% CSAT)', weight: 38, avg: summary.avgSentiment, color: '#7c3aed' }
                ].map(p => (
                  <div key={p.name} className="ha-pillar-row" style={{ marginBottom: '14px' }}>
                    <div className="ha-pillar-row-head">
                      <span>{p.name} <span className="ha-weight-chip">w={p.weight}</span></span>
                      <strong>{p.avg !== null ? `${p.avg.toFixed(1)} / 100` : '—'}</strong>
                    </div>
                    <div className="ha-progress-track">
                      <div className="ha-progress-fill" style={{ width: `${p.avg || 0}%`, background: p.color }} />
                    </div>
                  </div>
                ))}
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '12px' }}>
                  Stacked bars on the right show exact points contributed toward the 0–100 score (`Score × Weight / 100`).
                </div>
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Points Contributed by Customer</h4>
                <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                  <AnalyticsChart
                    chartId="pillarStack"
                    type="bar"
                    data={pillarStackedData}
                    options={pillarStackedOptions}
                    theme={theme}
                    height={Math.max(260, filteredCustomers.length * 20)}
                    onRegisterCanvas={registerCanvas}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* G. Where are we losing points? Pareto */}
          <section className="ha-section" aria-label="Pareto points lost">
            <h2 className="ha-section-h2">G. Where Are We Losing Points? (Pareto by KPI)</h2>
            <div className="ha-card">
              <AnalyticsChart
                chartId="pareto"
                type="bar"
                data={paretoData}
                options={paretoOptions}
                theme={theme}
                height={300}
                onRegisterCanvas={registerCanvas}
              />
              {summary.noDataKpis.length > 0 && (
                <div className="ha-nodata-row">
                  <span>Zero-weight KPIs excluded from loss ranking:</span>
                  {summary.noDataKpis.map(k => (
                    <span key={k.id} className="ha-nodata-chip">{k.label}: no data yet (weight 0)</span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* H. KPI Heatmap */}
          <section className="ha-section" aria-label="KPI heatmap">
            <h2 className="ha-section-h2">H. Customer × KPI Score Heatmap (0–100 · Click Column to Sort · Click Row for Detail)</h2>
            <div className="ha-card" style={{ padding: 0 }}>
              <div className="ha-heatmap-scroll">
                <table className="ha-heatmap-table">
                  <thead>
                    <tr>
                      <th className="ha-sticky-col" onClick={() => toggleSort('customer_name')}>
                        Customer {heatmapSort.key === 'customer_name' ? (heatmapSort.asc ? '▲' : '▼') : ''}
                      </th>
                      <th onClick={() => toggleSort('health')}>
                        Health {heatmapSort.key === 'health' ? (heatmapSort.asc ? '▲' : '▼') : ''}
                      </th>
                      {kpiCatalog.map(spec => (
                        <th
                          key={spec.id}
                          onClick={() => toggleSort(spec.id)}
                          title={`${spec.label} (Weight: ${spec.weight})`}
                        >
                          <div>{spec.shortLabel} {heatmapSort.key === spec.id ? (heatmapSort.asc ? '▲' : '▼') : ''}</div>
                          <div style={{ fontSize: '9px', opacity: 0.7, fontWeight: 500 }}>w={spec.weight}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedHeatmapCustomers.map(c => (
                      <tr
                        key={c.customer_name}
                        className="ha-clickable-row"
                        onClick={() => setSelectedCustomerName(c.customer_name)}
                      >
                        <td className="ha-sticky-col">
                          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{c.customer_name}</div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {c.country || '—'} · {formatMoneyM(c.revenue)}
                          </div>
                        </td>
                        <td style={{ fontWeight: 800, color: STATUS_COLORS[c.status] }}>
                          {typeof c.health === 'number' ? c.health.toFixed(1) : '—'}
                        </td>
                        {kpiCatalog.map(spec => {
                          const sc = lookupVal(c.scores, spec.scoreKeys);
                          const raw = lookupVal(c.raw, spec.rawKeys);
                          const scoreNum = typeof sc === 'number' ? sc : null;
                          const cellStyle = getHeatmapCellStyle(scoreNum, isDark);
                          const rawTxt = raw === null || raw === undefined
                            ? '—'
                            : (spec.rawUnit === 'currency' && typeof raw === 'number' ? formatMoneyM(raw) : String(raw));
                          return (
                            <td
                              key={spec.id}
                              style={{ ...cellStyle, fontWeight: 700, textAlign: 'center' }}
                              title={`${c.customer_name} · ${spec.label}\nRaw: ${rawTxt} | Score: ${scoreNum !== null ? scoreNum.toFixed(1) : 'missing (no data)'} | Weight: ${spec.weight}\nRule: ${spec.rule || 'n/a'}`}
                            >
                              {scoreNum !== null ? scoreNum.toFixed(0) : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* I. Support and Delivery */}
          <section className="ha-section" aria-label="Support and delivery">
            <h2 className="ha-section-h2">I. Support &amp; Delivery Pressure</h2>
            <div className="ha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">Top 12 Accounts — S1/S2 Tickets, Open Defects &amp; Delayed Projects</h4>
                <AnalyticsChart
                  chartId="supportDelivery"
                  type="bar"
                  data={supportChartData}
                  options={{
                    scales: {
                      x: { ticks: { maxRotation: 40, font: { size: 9.5 } } },
                      y: { beginAtZero: true, title: { display: true, text: 'Count' } }
                    }
                  }}
                  theme={theme}
                  height={290}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Support &amp; Delivery Leaderboard</h4>
                <div className="ha-table-scroll" style={{ maxHeight: '290px' }}>
                  <table className="ha-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>S1 / S2 / S3</th>
                        <th>SLA Breaches</th>
                        <th>Defects</th>
                        <th>Delayed / Open</th>
                      </tr>
                    </thead>
                    <tbody>
                      {supportRows.slice(0, 15).map(r => (
                        <tr
                          key={r.customer_name}
                          className="ha-clickable-row"
                          onClick={() => setSelectedCustomerName(r.customer_name)}
                        >
                          <td style={{ fontWeight: 700 }}>{r.customer_name}</td>
                          <td>{r.s1} / {r.s2} / {r.s3}</td>
                          <td style={{ color: r.sla > 0 ? STATUS_COLORS.Red : 'inherit', fontWeight: r.sla > 0 ? 700 : 400 }}>{r.sla}</td>
                          <td style={{ color: r.defects > 5 ? STATUS_COLORS.Amber : 'inherit', fontWeight: r.defects > 0 ? 600 : 400 }}>{r.defects}</td>
                          <td style={{ color: r.delayedProj > 0 ? STATUS_COLORS.Red : 'inherit', fontWeight: r.delayedProj > 0 ? 700 : 400 }}>
                            {r.delayedProj} / {r.openProj}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* J. Financial Momentum */}
          <section className="ha-section" aria-label="Financial momentum">
            <h2 className="ha-section-h2">J. Financial Momentum &amp; Accounts Receivable (&gt;90 Days)</h2>
            <div className="ha-grid-3">
              <div className="ha-card">
                <h4 className="ha-section-h4">Portfolio Revenue &amp; Bookings (Year Ago vs Now)</h4>
                <AnalyticsChart
                  chartId="finRevenue"
                  type="bar"
                  data={finRevenueChartData}
                  options={{ scales: { y: { beginAtZero: true, title: { display: true, text: 'USD ($M)' } } } }}
                  theme={theme}
                  height={270}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Bookings &amp; Pipeline YoY Change (% · Clamped ±200%)</h4>
                <AnalyticsChart
                  chartId="finDiverging"
                  type="bar"
                  data={finDivergingData}
                  options={{
                    scales: {
                      x: { ticks: { maxRotation: 40, font: { size: 9 } } },
                      y: { title: { display: true, text: 'YoY %' } }
                    },
                    plugins: {
                      tooltip: {
                        callbacks: {
                          label: (ctx) => {
                            const rawArr = ctx.datasetIndex === 0 ? finDivergingData.rawBookYoY : finDivergingData.rawPipeYoY;
                            const actual = rawArr?.[ctx.dataIndex];
                            return `${ctx.dataset.label}: ${actual !== null && actual !== undefined ? `${actual.toFixed(1)}%` : 'n/a'}`;
                          }
                        }
                      }
                    }
                  }}
                  theme={theme}
                  height={270}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Unpaid Bills &gt;90d (% of Recurring Revenue)</h4>
                <AnalyticsChart
                  chartId="finAr"
                  type="bar"
                  data={finArData}
                  options={{
                    indexAxis: 'y',
                    scales: {
                      x: { beginAtZero: true, title: { display: true, text: 'AR / Recurring Rev (%)' } },
                      y: { ticks: { font: { size: 9.5 } } }
                    },
                    plugins: { legend: { display: false } }
                  }}
                  theme={theme}
                  height={270}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
            </div>
          </section>

          {/* K. Products and BU Mix */}
          <section className="ha-section" aria-label="Products and business unit mix">
            <h2 className="ha-section-h2">K. Products &amp; Business Unit Mix</h2>
            <div className="ha-grid-12">
              <div className="ha-card">
                <h4 className="ha-section-h4">YoY Product Footprint Change</h4>
                <div className="ha-status-row" style={{ marginBottom: '10px' }}>
                  <span className="ha-status-pill ha-status-green">Gained: {productDeltaSummary.gained}</span>
                  <span className="ha-status-pill ha-status-amber">Flat: {productDeltaSummary.flat}</span>
                  <span className="ha-status-pill ha-status-red">Declined: {productDeltaSummary.lost}</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '10px' }}>
                  Net change across filtered customers: <strong>{productDeltaSummary.netDelta >= 0 ? '+' : ''}{productDeltaSummary.netDelta} products</strong>
                </div>
                <div className="ha-table-scroll" style={{ maxHeight: '210px' }}>
                  <table className="ha-table">
                    <thead>
                      <tr><th>Customer</th><th>1Y Ago</th><th>Now</th><th>Delta</th></tr>
                    </thead>
                    <tbody>
                      {productDeltaSummary.sorted.slice(0, 12).map(p => (
                        <tr key={p.name} className="ha-clickable-row" onClick={() => setSelectedCustomerName(p.name)}>
                          <td style={{ fontWeight: 600 }}>{p.name}</td>
                          <td>{p.prev}</td>
                          <td>{p.now}</td>
                          <td style={{ fontWeight: 700, color: p.delta > 0 ? STATUS_COLORS.Green : p.delta < 0 ? STATUS_COLORS.Red : 'var(--text-muted)' }}>
                            {p.delta > 0 ? `+${p.delta}` : p.delta}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">Health &amp; Revenue by Business Unit</h4>
                <AnalyticsChart
                  chartId="buMix"
                  type="bar"
                  data={buChartData}
                  options={{
                    scales: {
                      y: { min: 0, max: 100, title: { display: true, text: 'Avg Health (0–100)' } },
                      y1: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'BU Revenue ($M)' } }
                    }
                  }}
                  theme={theme}
                  height={280}
                  onRegisterCanvas={registerCanvas}
                />
              </div>
            </div>
          </section>

          {/* L. Group, Country & Customer Ranking */}
          <section className="ha-section" aria-label="Group and country ranking">
            <h2 className="ha-section-h2">L. Group, Country &amp; Customer Ranking</h2>
            <div className="ha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">Weighted Health by Group ({groupRanking.length})</h4>
                <div className="ha-table-scroll" style={{ maxHeight: '260px' }}>
                  <table className="ha-table">
                    <thead>
                      <tr><th>Group</th><th>Customers</th><th>Revenue</th><th>Weighted Health</th></tr>
                    </thead>
                    <tbody>
                      {groupRanking.map(g => (
                        <tr key={g.name}>
                          <td style={{ fontWeight: 700 }}>{g.name}</td>
                          <td>{g.count}</td>
                          <td>{formatMoneyM(g.rev)}</td>
                          <td><StatusBadge status={g.wHealth >= 80 ? 'Green' : g.wHealth >= 50 ? 'Amber' : 'Red'} /> <strong>{g.wHealth.toFixed(1)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ha-card">
                <h4 className="ha-section-h4">Weighted Health by Country ({countryRanking.length})</h4>
                <div className="ha-table-scroll" style={{ maxHeight: '260px' }}>
                  <table className="ha-table">
                    <thead>
                      <tr><th>Country</th><th>Customers</th><th>Revenue</th><th>Weighted Health</th></tr>
                    </thead>
                    <tbody>
                      {countryRanking.map(c => (
                        <tr key={c.name}>
                          <td style={{ fontWeight: 700 }}>{c.name}</td>
                          <td>{c.count}</td>
                          <td>{formatMoneyM(c.rev)}</td>
                          <td><StatusBadge status={c.wHealth >= 80 ? 'Green' : c.wHealth >= 50 ? 'Amber' : 'Red'} /> <strong>{c.wHealth.toFixed(1)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* N. Executive Report Section */}
          <section id="ha-executive-report" className="ha-section ha-report-section" aria-label="Executive report">
            <div className="ha-report-header">
              <div>
                <h2 className="ha-section-h2" style={{ marginBottom: '2px' }}>N. Executive Report</h2>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Narrative summary for General Managers · Scope: {filterSummaryText}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="p27-btn p27-btn-ghost" onClick={handleExportPdf}>Export PDF</button>
                <button type="button" className="p27-btn p27-btn-primary" onClick={handleExportPpt}>Export PPT</button>
              </div>
            </div>

            <div className="ha-grid-2">
              <div className="ha-card">
                <h4 className="ha-section-h4">1. Customer Summary</h4>
                <ul className="ha-insight-list">
                  {reportSections.customer.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">2. Behavior &amp; Delivery Summary</h4>
                <ul className="ha-insight-list">
                  {reportSections.behavior.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">3. Financial Summary</h4>
                <ul className="ha-insight-list">
                  {reportSections.financial.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              </div>
              <div className="ha-card">
                <h4 className="ha-section-h4">4. Sentiment &amp; Sales Summary</h4>
                <ul className="ha-insight-list">
                  {reportSections.sentiment.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              </div>
            </div>
          </section>
        </>
      )}

      {/* O. Data Quality & Notes Box (collapsed by default) */}
      <section className="ha-section" aria-label="Data quality and notes">
        <div className="ha-card">
          <button
            type="button"
            className="ha-quality-toggle"
            onClick={() => setQualityOpen(prev => !prev)}
            aria-expanded={qualityOpen}
          >
            <span>
              <strong>O. Data Quality &amp; Methodology Notes</strong>
              <span style={{ marginLeft: '10px', fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 500 }}>
                ({dataQuality?.pillarMismatches?.length || 0} pillar diffs &gt;1 pt · {dataQuality?.missingValuesCount || 0} missing values · {dataQuality?.cleanedValuesCount || 0} cleaned)
              </span>
            </span>
            <span>{qualityOpen ? '▲ Hide' : '▼ Show'}</span>
          </button>

          {qualityOpen && dataQuality && (
            <div className="ha-quality-body">
              <div style={{ marginBottom: '10px' }}>
                <strong>Pillar Recompute Check (AN–BA scores × KPI weights vs Excel columns H, I, J):</strong>{' '}
                {dataQuality.pillarMismatches.length === 0 ? (
                  <span style={{ color: STATUS_COLORS.Green, fontWeight: 700 }}>
                    0 customers differ by more than 1 point (all {dataQuality.customerCount} customers match within ±1.0).
                  </span>
                ) : (
                  <ul>
                    {dataQuality.pillarMismatches.map((m, i) => (
                      <li key={i}>
                        {m.customer_name} (max diff {m.maxDiff.toFixed(2)}): Excel H/I/J = {m.excel.behavioral?.toFixed(1)}/{m.excel.financial?.toFixed(1)}/{m.excel.sentiment?.toFixed(1)} vs Recomputed = {m.recomputed.behavioral?.toFixed(1)}/{m.recomputed.financial?.toFixed(1)}/{m.recomputed.sentiment?.toFixed(1)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ marginBottom: '10px' }}>
                <strong>Dataset Notes:</strong>
                <ul className="ha-insight-list">
                  {dataQuality.notes.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              </div>

              <div>
                <strong>Cleaned Values ({dataQuality.cleanedValuesCount}):</strong>
                {dataQuality.cleanedValues.length === 0 ? (
                  <span style={{ marginLeft: '6px', color: 'var(--text-muted)' }}>None needed.</span>
                ) : (
                  <ul className="ha-insight-list" style={{ marginTop: '4px' }}>
                    {dataQuality.cleanedValues.map((c, i) => (
                      <li key={i}>
                        <code>{c.context}</code>: {c.kind === 'csat_typo' ? `Fixed typo "${c.from}" → "${c.to}"` : `Converted "${c.from}" → ${c.to}`}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* M. Customer Detail Drawer */}
      <HealthCustomerDrawer
        customer={selectedCustomer}
        kpiCatalog={kpiCatalog}
        theme={theme}
        onClose={() => setSelectedCustomerName(null)}
      />
    </div>
  );
}
