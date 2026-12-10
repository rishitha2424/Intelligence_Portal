import { useMemo } from 'react';
import AnalyticsChart from './AnalyticsChart';
import { STATUS_COLORS, formatMoneyM } from '../../shared/healthAnalytics';

function StatusIcon({ status }) {
  if (status === 'Green') return <span aria-hidden="true">●</span>;
  if (status === 'Amber') return <span aria-hidden="true">▲</span>;
  if (status === 'Red') return <span aria-hidden="true">■</span>;
  return <span aria-hidden="true">○</span>;
}

function getScoreColor(score) {
  if (score === null || score === undefined) return 'var(--text-muted)';
  if (score >= 80) return STATUS_COLORS.Green;
  if (score >= 50) return STATUS_COLORS.Amber;
  return STATUS_COLORS.Red;
}

function formatRawDisplay(val, unit) {
  if (val === null || val === undefined || val === '') return '—';
  if (unit === 'currency' && typeof val === 'number') return formatMoneyM(val);
  if (typeof val === 'number') return Number.isInteger(val) ? String(val) : val.toFixed(1);
  return String(val);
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

export default function HealthCustomerDrawer({ customer, kpiCatalog = [], theme = 'light', onClose }) {
  const gaugeData = useMemo(() => {
    if (!customer) return null;
    const h = typeof customer.health === 'number' ? Math.max(0, Math.min(100, customer.health)) : 0;
    const color = STATUS_COLORS[customer.status] || '#64748b';
    return {
      labels: ['Health', 'Remaining'],
      datasets: [
        {
          data: [h, Math.max(0, 100 - h)],
          backgroundColor: [color, theme === 'dark' ? '#1e293b' : '#e2e8f0'],
          borderWidth: 0
        }
      ]
    };
  }, [customer, theme]);

  const gaugeOptions = useMemo(() => ({
    rotation: -90,
    circumference: 180,
    cutout: '72%',
    plugins: {
      legend: { display: false },
      tooltip: { enabled: false }
    }
  }), []);

  if (!customer) return null;

  const statusColor = STATUS_COLORS[customer.status] || '#64748b';
  const lowReasons = (customer.reasons || []).slice(0, 5);
  const businessUnits = customer.businessUnits || [];

  return (
    <div
      className="ha-drawer-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="ha-drawer" aria-label={`Customer detail for ${customer.customer_name}`}>
        <div className="ha-drawer-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {customer.customer_name}
              </h3>
              <span className={`ha-status-pill ha-status-${(customer.status || 'unknown').toLowerCase()}`}>
                <StatusIcon status={customer.status} /> {customer.status}
              </span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              {customer.country || '—'} · Group: <strong>{customer.group || '—'}</strong> · 2025 Revenue: <strong>{formatMoneyM(customer.revenue)}</strong> · CSAT: <strong>{customer.csat_color || '—'}</strong>
            </div>
          </div>
          <button type="button" className="generic-modal-close-btn" onClick={onClose} aria-label="Close customer detail">
            ✕
          </button>
        </div>

        <div className="ha-drawer-body">
          {/* Top Summary: Gauge + Pillars */}
          <div className="ha-drawer-top-grid">
            <div className="ha-card ha-gauge-card">
              <div className="ha-card-label">Overall Health Score</div>
              <div style={{ position: 'relative', height: '130px', width: '100%' }}>
                {gaugeData && (
                  <AnalyticsChart
                    chartId="ha-customer-gauge"
                    type="doughnut"
                    data={gaugeData}
                    options={gaugeOptions}
                    theme={theme}
                    height={130}
                    ariaLabel={`Health gauge ${customer.health?.toFixed(1)}`}
                  />
                )}
                <div className="ha-gauge-center">
                  <div style={{ fontSize: '26px', fontWeight: 800, color: statusColor }}>
                    {typeof customer.health === 'number' ? customer.health.toFixed(1) : '—'}
                  </div>
                  <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>out of 100</div>
                </div>
              </div>
            </div>

            <div className="ha-card" style={{ flex: 1 }}>
              <div className="ha-card-label">Three Health Pillars (Weights: 37 / 25 / 38)</div>
              <div className="ha-pillar-bars">
                {[
                  { name: 'Behavioral', weight: 37, val: customer.behavioral, color: '#2563eb' },
                  { name: 'Financial', weight: 25, val: customer.financial, color: '#0d9488' },
                  { name: 'Sentiment (100% CSAT)', weight: 38, val: customer.sentiment, color: '#7c3aed' }
                ].map(p => (
                  <div key={p.name} className="ha-pillar-row">
                    <div className="ha-pillar-row-head">
                      <span>{p.name} <span className="ha-weight-chip">w={p.weight}</span></span>
                      <strong style={{ color: getScoreColor(p.val) }}>
                        {typeof p.val === 'number' ? p.val.toFixed(1) : '—'}
                      </strong>
                    </div>
                    <div className="ha-progress-track">
                      <div
                        className="ha-progress-fill"
                        style={{
                          width: `${typeof p.val === 'number' ? Math.max(0, Math.min(100, p.val)) : 0}%`,
                          background: p.color
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Why is the score low? */}
          <div className="ha-card">
            <h4 className="ha-section-h4">Why is this score {customer.status === 'Green' ? 'not 100' : 'low'}?</h4>
            {lowReasons.length > 0 ? (
              <ul className="ha-insight-list">
                {lowReasons.map((r, i) => (
                  <li key={i}>{r.sentence}</li>
                ))}
              </ul>
            ) : (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                All scored KPIs are at 100/100 (or missing data).
              </div>
            )}
          </div>

          {/* Business Units Table */}
          <div className="ha-card">
            <h4 className="ha-section-h4">Business Units ({businessUnits.length})</h4>
            {businessUnits.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No Business Unit rows listed.</div>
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
                        <td style={{ fontWeight: 700, color: getScoreColor(bu.health) }}>
                          {typeof bu.health === 'number' ? bu.health.toFixed(1) : '—'}
                        </td>
                        <td>{typeof bu.behavioral === 'number' ? bu.behavioral.toFixed(1) : '—'}</td>
                        <td>{typeof bu.financial === 'number' ? bu.financial.toFixed(1) : '—'}</td>
                        <td>{typeof bu.sentiment === 'number' ? bu.sentiment.toFixed(1) : '—'}</td>
                        <td>{bu.csat_color || '—'}</td>
                        <td>
                          <span className={`ha-status-pill ha-status-${(bu.status || 'unknown').toLowerCase()}`}>
                            <StatusIcon status={bu.status} /> {bu.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* All KPI Scores + Weight + Scoring Rule */}
          <div className="ha-card">
            <h4 className="ha-section-h4">KPI Breakdown, Weights &amp; Scoring Rules</h4>
            <div className="ha-kpi-detail-list">
              {kpiCatalog.map(spec => {
                const sc = lookupVal(customer.scores, spec.scoreKeys);
                const rawVal = lookupVal(customer.raw, spec.rawKeys);
                const scoreNum = typeof sc === 'number' ? sc : null;
                const barColor = scoreNum === null ? '#94a3b8' : getScoreColor(scoreNum);

                return (
                  <div key={spec.id} className="ha-kpi-detail-item">
                    <div className="ha-kpi-detail-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: '12.5px', color: 'var(--text-primary)' }}>
                          {spec.label}
                        </span>
                        <span className="ha-pillar-tag">{spec.pillar}</span>
                        <span className="ha-weight-chip">Weight {spec.weight}</span>
                        {spec.noDataYet && <span className="ha-nodata-chip">No data yet</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>
                          Raw: <strong>{formatRawDisplay(rawVal, spec.rawUnit)}</strong>
                        </span>
                        <strong style={{ color: barColor, minWidth: '50px', textAlign: 'right' }}>
                          {scoreNum !== null ? `${scoreNum.toFixed(0)} / 100` : '—'}
                        </strong>
                      </div>
                    </div>
                    <div className="ha-progress-track" style={{ margin: '5px 0' }}>
                      <div
                        className="ha-progress-fill"
                        style={{
                          width: `${scoreNum !== null ? Math.max(0, Math.min(100, scoreNum)) : 0}%`,
                          background: barColor
                        }}
                      />
                    </div>
                    {spec.rule && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                        {spec.rule}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
