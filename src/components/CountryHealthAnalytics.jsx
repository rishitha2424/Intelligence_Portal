import { useState, useEffect, useMemo } from 'react';
import AnalyticsChart from './AnalyticsChart';
import HealthCustomerDrawer from './HealthCustomerDrawer';
import { SHOW_SAMPLE_BADGE } from './HealthAnalytics';
import { fetchHealthAnalytics } from '../utils/healthApi';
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

export default function CountryHealthAnalytics({
  selectedCountry,
  theme = 'light',
  onSelectOperatorAnalytics,
  onOpenFullAnalyticsCountry,
  onOpenFullAnalyticsCustomer
}) {
  const [dataset, setDataset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [drawerCustomer, setDrawerCustomer] = useState(null);

  useEffect(() => {
    setDrawerCustomer(null);
  }, [selectedCountry]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchHealthAnalytics()
      .then(d => { if (active) setDataset(d); })
      .catch(e => { if (active) setError(e.message || 'Failed to load country analytics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const links = useMemo(() => healthLinksJson?.links || [], []);

  const rollup = useMemo(() => {
    if (!dataset || !selectedCountry) return null;
    return computeCountryHealthRollup(dataset, links, selectedCountry);
  }, [dataset, links, selectedCountry]);

  const portfolioSummary = useMemo(() => {
    if (!dataset?.customers) return null;
    return computePortfolioSummary(dataset.customers, dataset.kpiCatalog);
  }, [dataset]);

  const pillarChartData = useMemo(() => {
    if (!rollup?.summary || !portfolioSummary) return null;
    const s = rollup.summary;
    return {
      labels: ['Overall (Wtd)', 'Behavioral (w=37)', 'Financial (w=25)', 'Sentiment (w=38)'],
      datasets: [
        {
          label: `${selectedCountry} Avg`,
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
  }, [rollup, portfolioSummary, selectedCountry]);

  if (!selectedCountry) return null;

  return (
    <section id="country-analytics-section" className="section cha-section" aria-label={`Customer Health Analytics for ${selectedCountry}`}>
      <div className="ha-card">
        <div className="cha-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div className="section-title" style={{ marginBottom: 0 }}>
              Customer Health Analytics — {selectedCountry}
            </div>
            {SHOW_SAMPLE_BADGE && rollup?.customers?.length > 0 && (
              <span className="ha-sample-banner">Sample data</span>
            )}
          </div>
          {rollup?.customers?.length > 0 && onOpenFullAnalyticsCountry && (
            <button
              type="button"
              className="p27-btn p27-btn-xs p27-btn-ghost"
              onClick={() => onOpenFullAnalyticsCountry(selectedCountry)}
            >
              Open in full Analytics →
            </button>
          )}
        </div>

        {loading ? (
          <div className="ha-skeleton-bar" style={{ height: '140px', marginTop: '12px' }} />
        ) : error ? (
          <div style={{ fontSize: '12px', color: STATUS_COLORS.Red, marginTop: '10px' }}>{error}</div>
        ) : !rollup || rollup.customers.length === 0 ? (
          <div className="ha-empty-state" style={{ marginTop: '12px', padding: '24px 16px' }}>
            <div style={{ marginBottom: '8px', color: 'var(--text-muted)' }} aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 3v18h18" />
                <path d="m19 9-5 5-4-4-3 3" />
              </svg>
            </div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
              No analytics data is available for this country yet.
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
              None of the 37 Customer Health accounts belong to {selectedCountry}.
            </div>
          </div>
        ) : (
          <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Summary Strip */}
            {(() => {
              const s = rollup.summary;
              const countryStatus = s.weightedHealth >= 80 ? 'Green' : s.weightedHealth >= 50 ? 'Amber' : 'Red';
              return (
                <div className="cha-kpi-strip">
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Country Health (Rev-Weighted)</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <span className="oha-stat-v" style={{ color: STATUS_COLORS[countryStatus] }}>
                        {s.weightedHealth.toFixed(1)}
                      </span>
                      <StatusBadge status={countryStatus} />
                    </div>
                  </div>
                  <div className="oha-stat-box">
                    <div className="oha-stat-l">Health Customers</div>
                    <div className="oha-stat-v">{s.totalCustomers}</div>
                    <div className="oha-stat-s">
                      G: {s.statusCounts.Green} · A: {s.statusCounts.Amber} · R: {s.statusCounts.Red}
                    </div>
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
                </div>
              );
            })()}

            {/* Customers list + Pillar Chart */}
            <div className="ha-grid-2">
              <div className="ha-card" style={{ padding: '12px' }}>
                <h4 className="ha-section-h4">
                  Health Customers in {selectedCountry} ({rollup.customers.length}) — Click to Open
                </h4>
                <div className="ha-table-scroll">
                  <table className="ha-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Website Link</th>
                        <th>Revenue</th>
                        <th>Health</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rollup.customers.map(c => (
                        <tr
                          key={c.customer_name}
                          className="ha-clickable-row"
                          onClick={() => {
                            if (c.websiteOperator && onSelectOperatorAnalytics) {
                              onSelectOperatorAnalytics(c.websiteOperator);
                            } else if (onOpenFullAnalyticsCustomer) {
                              onOpenFullAnalyticsCustomer(c.customer_name, selectedCountry, null, true);
                            } else {
                              setDrawerCustomer(c);
                            }
                          }}
                          title={c.websiteOperator ? `Open ${c.websiteOperator} Health Report tab` : `Open full-screen analytics for ${c.customer_name}`}
                        >
                          <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{c.customer_name}</td>
                          <td>
                            {c.websiteOperator ? (
                              <span style={{ fontSize: '11px', color: 'var(--blue)', fontWeight: 600 }}>
                                {c.websiteOperator}
                              </span>
                            ) : (
                              <span className="ha-nodata-chip">Country only</span>
                            )}
                          </td>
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

              <div className="ha-card" style={{ padding: '12px' }}>
                <h4 className="ha-section-h4">Pillar Scores vs Portfolio Average</h4>
                {pillarChartData && (
                  <AnalyticsChart
                    chartId={`cha-pillars-${selectedCountry}`}
                    type="bar"
                    data={pillarChartData}
                    options={{
                      scales: {
                        y: { min: 0, max: 100, title: { display: true, text: 'Score (0–100)' } }
                      },
                      plugins: { legend: { position: 'bottom' } }
                    }}
                    theme={theme}
                    height={220}
                  />
                )}
              </div>
            </div>

            {/* Top 3 KPIs losing points in this country */}
            <div className="ha-card" style={{ padding: '12px' }}>
              <h4 className="ha-section-h4">Top 3 KPIs Losing Points in {selectedCountry}</h4>
              {rollup.topDragKpis.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No score deductions across scored KPIs in {selectedCountry}.</div>
              ) : (
                <div className="cha-drag-grid">
                  {rollup.topDragKpis.map((k, idx) => (
                    <div key={k.id} className="oha-stat-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <span className="ha-pillar-tag">#{idx + 1} · {k.pillar}</span>
                        <span className="ha-weight-chip">Weight {k.weight}</span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--text-primary)' }}>{k.label}</div>
                      <div style={{ fontSize: '11.5px', color: STATUS_COLORS.Red, fontWeight: 700, marginTop: '4px' }}>
                        -{k.pointsLost.toFixed(1)} health pts lost (avg score {k.avgScore?.toFixed(1)}/100)
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Country-only customer detail drawer */}
      <HealthCustomerDrawer
        customer={drawerCustomer}
        kpiCatalog={dataset?.kpiCatalog || []}
        theme={theme}
        onClose={() => setDrawerCustomer(null)}
      />
    </section>
  );
}
