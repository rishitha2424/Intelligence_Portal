import { useState, useEffect, useMemo } from 'react';
import AnalyticsChart from './AnalyticsChart';
import { SHOW_SAMPLE_BADGE } from './HealthAnalytics';
import { fetchHealthAnalytics } from '../utils/healthApi';
import healthLinksJson from '../data/health_operator_links.json';
import {
  STATUS_COLORS,
  computeCountryHealthRollup,
  computePortfolioSummary,
  findLinkForOperator,
  findLinksForCountry,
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

export default function OperatorHealthAnalytics({
  selectedCountry,
  selectedOperator,
  theme = 'light',
  onSelectOperator,
  onOpenFullAnalytics
}) {
  const [dataset, setDataset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = () => {
    setLoading(true);
    setError('');
    fetchHealthAnalytics()
      .then(d => setDataset(d))
      .catch(e => setError(e.message || 'Failed to load operator analytics.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchHealthAnalytics()
      .then(d => { if (active) setDataset(d); })
      .catch(e => { if (active) setError(e.message || 'Failed to load operator analytics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const links = useMemo(() => healthLinksJson?.links || [], []);

  const matchedLink = useMemo(
    () => findLinkForOperator(links, selectedCountry, selectedOperator),
    [links, selectedCountry, selectedOperator]
  );

  const customer = useMemo(() => {
    if (!matchedLink || !dataset?.customers) return null;
    return dataset.customers.find(
      c => c.customer_name.toLowerCase() === String(matchedLink.customer).toLowerCase()
    ) || null;
  }, [matchedLink, dataset]);

  const otherAvailableInCountry = useMemo(() => {
    const allInCountry = findLinksForCountry(links, selectedCountry);
    return allInCountry.filter(l =>
      l.website_operator &&
      l.website_operator.toLowerCase() !== String(selectedOperator || '').toLowerCase()
    );
  }, [links, selectedCountry, selectedOperator]);

  const countryOnlyInCountry = useMemo(() => {
    return findLinksForCountry(links, selectedCountry).filter(l => !l.website_operator);
  }, [links, selectedCountry]);

  const portfolioSummary = useMemo(() => {
    if (!dataset?.customers) return null;
    return computePortfolioSummary(dataset.customers, dataset.kpiCatalog);
  }, [dataset]);

  const countryRollup = useMemo(() => {
    if (!dataset || !selectedCountry) return null;
    return computeCountryHealthRollup(dataset, links, selectedCountry);
  }, [dataset, links, selectedCountry]);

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

  const compareChartData = useMemo(() => {
    if (!customer || !portfolioSummary) return null;
    const cAvg = countryRollup?.summary;
    const countryAvgHealth = cAvg?.weightedHealth ?? null;
    return {
      labels: ['Overall Health', 'Behavioral', 'Financial', 'Sentiment'],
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
          borderRadius: 4
        },
        ...(cAvg ? [{
          label: `${selectedCountry} Avg`,
          data: [
            +(countryAvgHealth ?? 0).toFixed(1),
            +(cAvg.avgBehavioral ?? 0).toFixed(1),
            +(cAvg.avgFinancial ?? 0).toFixed(1),
            +(cAvg.avgSentiment ?? 0).toFixed(1)
          ],
          backgroundColor: '#0d9488',
          borderRadius: 4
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
          borderRadius: 4
        }
      ]
    };
  }, [customer, countryRollup, portfolioSummary, selectedCountry]);

  if (loading) {
    return (
      <div className="oha-wrap">
        <div className="ha-skeleton-bar" style={{ height: '72px' }} />
        <div className="ha-grid-2">
          <div className="ha-skeleton-bar" style={{ height: '180px' }} />
          <div className="ha-skeleton-bar" style={{ height: '180px' }} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="oha-wrap">
        <div className="ha-card" style={{ borderColor: STATUS_COLORS.Red }}>
          <div style={{ fontWeight: 700, color: STATUS_COLORS.Red, marginBottom: '6px' }}>Unable to load analytics</div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '10px' }}>{error}</div>
          <button type="button" className="p27-btn p27-btn-ghost" onClick={loadData}>Retry</button>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="oha-wrap">
        <div className="ha-empty-state" style={{ marginTop: '8px' }}>
          <div style={{ marginBottom: '10px', color: 'var(--text-muted)' }} aria-hidden="true">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="m19 9-5 5-4-4-3 3" />
            </svg>
          </div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
            No analytics data is available for this operator yet.
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
            {selectedOperator} ({selectedCountry}) is not linked to a customer row in the Customer Health dataset.
          </div>

          {otherAvailableInCountry.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                Health data is available for:
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {otherAvailableInCountry.map(l => (
                  <button
                    key={l.customer}
                    type="button"
                    className="p27-btn p27-btn-ghost"
                    style={{ borderColor: 'var(--blue)', color: 'var(--blue)' }}
                    onClick={() => onSelectOperator && onSelectOperator(l.website_operator)}
                  >
                    {l.website_operator} ({l.customer}) →
                  </button>
                ))}
              </div>
            </div>
          )}

          {countryOnlyInCountry.length > 0 && (
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '12px' }}>
              Country-level accounts ({countryOnlyInCountry.map(c => c.customer).join(', ')}) are visible in the Country Analytics section.
            </div>
          )}
        </div>
      </div>
    );
  }

  const raw = customer.raw || {};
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

  const kpiCatalog = dataset?.kpiCatalog || [];
  const businessUnits = customer.businessUnits || [];
  const reasons = customer.reasons || [];

  return (
    <div className="oha-wrap">
      {/* Top Header */}
      <div className="ha-card oha-top-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
              {customer.customer_name}
            </h3>
            <StatusBadge status={customer.status} />
            {SHOW_SAMPLE_BADGE && (
              <span className="ha-sample-banner">Sample data</span>
            )}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Website Operator: <strong>{selectedOperator}</strong> · Group: <strong>{customer.group || '-'}</strong> · Country: <strong>{customer.country || selectedCountry}</strong> · 2025 Revenue: <strong>{formatMoneyM(customer.revenue)}</strong> · CSAT: <strong>{customer.csat_color || '-'}</strong>
          </div>
        </div>
        {onOpenFullAnalytics && (
          <button
            type="button"
            className="p27-btn p27-btn-primary"
            onClick={() => onOpenFullAnalytics(customer.customer_name, selectedCountry, selectedOperator)}
          >
            Open in full Analytics →
          </button>
        )}
      </div>

      {/* (a) Score Gauge + Pillars + (b) Compared With */}
      <div className="oha-grid-top">
        <div className="ha-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div className="ha-card-label">Customer Health</div>
          <div style={{ position: 'relative', height: '130px', width: '200px' }}>
            {gaugeData && (
              <AnalyticsChart
                chartId={`op-gauge-${customer.customer_name}`}
                type="doughnut"
                data={gaugeData}
                options={{ rotation: -90, circumference: 180, cutout: '72%', plugins: { legend: { display: false }, tooltip: { enabled: false } } }}
                theme={theme}
                height={130}
              />
            )}
            <div className="ha-gauge-center">
              <div style={{ fontSize: '26px', fontWeight: 800, color: getScoreColor(customer.health) }}>
                {fmtNum(customer.health)}
              </div>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>out of 100</div>
            </div>
          </div>
          <div style={{ width: '100%', marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
          {compareChartData && (
            <AnalyticsChart
              chartId={`op-compare-${customer.customer_name}`}
              type="bar"
              data={compareChartData}
              options={{
                scales: {
                  y: { min: 0, max: 100, title: { display: true, text: 'Score (0–100)' } }
                },
                plugins: { legend: { position: 'bottom' } }
              }}
              theme={theme}
              height={235}
            />
          )}
        </div>
      </div>

      {/* (d) Why is the score low? + Where we lose points */}
      <div className="ha-grid-2">
        <div className="ha-card">
          <h4 className="ha-section-h4">Why is this score {customer.status === 'Green' ? 'not 100' : 'low'}?</h4>
          {reasons.length > 0 ? (
            <ul className="ha-insight-list">
              {reasons.slice(0, 5).map((r, i) => <li key={i}>{r.sentence}</li>)}
            </ul>
          ) : (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No score deductions on weighted KPIs.</div>
          )}
        </div>

        <div className="ha-card">
          <h4 className="ha-section-h4">Where We Lose Points (Ranked by Health Impact)</h4>
          {reasons.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {reasons.map(r => (
                <div key={r.kpiId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', borderBottom: '1px solid var(--border)', paddingBottom: '5px' }}>
                  <span>
                    <strong>{r.label}</strong> <span className="ha-weight-chip">w={r.weight}</span>
                  </span>
                  <span style={{ color: STATUS_COLORS.Red, fontWeight: 700, whiteSpace: 'nowrap' }}>
                    -{r.pointsLost.toFixed(1)} pts (score {r.score.toFixed(0)})
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>0 health points lost across scored KPIs.</div>
          )}
        </div>
      </div>

      {/* (f) Support & Delivery + Financial Momentum */}
      <div className="ha-grid-2">
        <div className="ha-card">
          <h4 className="ha-section-h4">Support &amp; Delivery Snapshot</h4>
          <div className="oha-mini-grid">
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
              <div className="oha-stat-v" style={{ color: (openDefects || 0) > 0 ? STATUS_COLORS.Amber : 'inherit' }}>
                {fmtNum(openDefects)}
              </div>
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
        </div>

        <div className="ha-card">
          <h4 className="ha-section-h4">Financial Momentum &amp; Unpaid Bills</h4>
          <div className="oha-mini-grid">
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
              <div className="oha-stat-v" style={{ color: (arPct || 0) >= 25 ? STATUS_COLORS.Red : 'inherit' }}>
                {formatMoneyM(ar90)}
              </div>
              <div className="oha-stat-s">{arPct !== null ? `${arPct.toFixed(1)}% of recurring rev` : '-'}</div>
            </div>
          </div>
        </div>
      </div>

      {/* (e) Business Unit Breakdown Table */}
      <div className="ha-card">
        <h4 className="ha-section-h4">Business Unit Breakdown ({businessUnits.length})</h4>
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
                  <th>Behavioral</th>
                  <th>Financial</th>
                  <th>Sentiment</th>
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

      {/* (c) All 14 KPI Scores + Raw + Weight + How Scored */}
      <div className="ha-card">
        <h4 className="ha-section-h4">All 14 KPI Scores, Weights &amp; Scoring Rules</h4>
        <div className="ha-kpi-detail-list">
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
  );
}
