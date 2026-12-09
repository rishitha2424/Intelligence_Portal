import React, { useState } from 'react';
import CollapsibleList from './CollapsibleList';
import CountryFlag from './CountryFlag';
import { getCountryKamInfo, getOperatorKamInfo } from '../data/kamData';
import { KamDot, KamLegend } from './KamStatusBadge';
import { SampleDataBadge } from '../utils/dataProvenance';

export default function StaticCountrySidebar({
  selectedCountry,
  countryData,
  onClose,
  getFlagEmoji,
  selectedOperator,
  onSelectOperator,
  activeTab,
  setActiveTab,
  macroFetchedAt,
  isMacroRefreshing,
  onRefreshMacroData,
  onOpenDataSources
}) {
  const [isDemographicsOpen, setIsDemographicsOpen] = useState(false);

  if (!selectedCountry || !countryData) return null;

  // Formatting helpers
  const fmt = (val, unit, decimals = 1) => {
    if (val === null || val === undefined) return 'n/a';
    const n = typeof val === 'number' ? val : parseFloat(val);
    if (isNaN(n)) return 'n/a';
    return n.toFixed(decimals) + unit;
  };

  const fmtUsd = (val) => {
    if (val === null || val === undefined) return 'n/a';
    const n = typeof val === 'number' ? val : parseFloat(val);
    if (isNaN(n)) return 'n/a';
    return '$' + Math.round(n).toLocaleString() + ' USD';
  };

  const fmtMillions = (val) => {
    if (val === null || val === undefined) return 'n/a';
    const n = typeof val === 'number' ? val : parseFloat(val);
    if (isNaN(n)) return 'n/a';
    return n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
  };

  const formatUpdatedTime = (iso) => {
    if (!iso) return 'pending';
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  const macro = countryData.macro || {};

  const renderMacroCaption = (fieldObj) => {
    const hasVal = fieldObj && fieldObj.value !== null && fieldObj.value !== undefined;
    if (!hasVal) {
      return (
        <div style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
          not published
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onOpenDataSources && onOpenDataSources('countryProfile')}
        title="Click to open Data Sources"
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          marginTop: '3px',
          fontSize: '9.5px',
          color: 'var(--text-muted)',
          cursor: 'pointer',
          textAlign: 'left',
          fontFamily: 'inherit',
          textDecoration: 'underline dotted'
        }}
      >
        as of {fieldObj.year} · {fieldObj.source}{fieldObj.cached ? ' · cached' : ''}
      </button>
    );
  };

  const numOps = countryData.num_operators || (countryData.operators ? countryData.operators.length : 0);
  const countryKamInfo = getCountryKamInfo(selectedCountry);

  const sortedOperators = countryData.operators
    ? [...countryData.operators].sort((a, b) => a.operator.localeCompare(b.operator))
    : [];

  return (
    <div className="static-context-sidebar">
      {/* Task #2: Persistent Navigation Bar with Home Button & Step-back Navigation */}
      <div style={{ marginBottom: '12px', display: 'flex', gap: '8px' }}>
        <button
          onClick={() => {
            onSelectOperator(null);
            onClose();
          }}
          style={{
            flex: '0 0 auto',
            padding: '8px 12px',
            borderRadius: '8px',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.15s ease'
          }}
          title="Jump directly to Global Map"
          onMouseOver={(e) => {
            e.currentTarget.style.background = 'var(--bg-card3)';
            e.currentTarget.style.borderColor = 'var(--blue)';
            e.currentTarget.style.color = 'var(--blue)';
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.background = 'var(--bg-card)';
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.color = 'var(--text-primary)';
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 3L2 12h3v8a1 1 0 001 1h5v-5a1 1 0 011-1h0a1 1 0 011 1v5h5a1 1 0 001-1v-8h3L12 3z" />
          </svg>
        </button>

        <button
          className="filter-btn"
          onClick={() => {
            if (selectedOperator) {
              onSelectOperator(null);
            } else {
              onClose();
            }
          }}
          style={{
            flex: '1',
            padding: '9px 12px',
            borderRadius: '8px',
            background: 'var(--blue)',
            color: 'white',
            fontWeight: '600',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'center',
            fontSize: '11px',
            display: 'block',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            transition: 'background 0.2s ease'
          }}
          onMouseOver={(e) => e.currentTarget.style.background = 'var(--blue-light)'}
          onMouseOut={(e) => e.currentTarget.style.background = 'var(--blue)'}
        >
          {selectedOperator ? `← Back to ${selectedCountry}` : '← Back to Map'}
        </button>
      </div>

      {/* Sidebar Header */}
      <div className="sidebar-header" style={{ position: 'relative', marginTop: '5px' }}>
        <div className="sidebar-title" style={{ fontSize: '20px', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CountryFlag iso={countryData.iso} country={selectedCountry} size="medium" />
          <span>{selectedCountry}</span>
        </div>
        <div className="sidebar-subtitle" style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
          {countryKamInfo.region_display || `${countryData.region}${countryData.sub_region ? ' - ' + countryData.sub_region : ''}`}
        </div>
        <div className="sidebar-kam" style={{ fontSize: '12px', fontWeight: '600', color: countryKamInfo.kams.length > 0 ? 'var(--blue)' : '#d97706', marginTop: '4px' }}>
          KAM: {countryKamInfo.kam_text}
        </div>
        {countryKamInfo.gm_text && (
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
            GM: {countryKamInfo.gm_text}
          </div>
        )}
        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px', fontWeight: '600' }}>
          {countryKamInfo.mapping_label}
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '8px 0' }} />

      {/* Static Country Context List */}
      <div className="sidebar-metrics" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>

        <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          Country Context
        </div>

        {/* 1. OPERATORS BLOCK (Task #3: Collapsible List with Top 4 + More pattern) */}
        <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
            <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Operators ({numOps})</div>
            <div style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-secondary)' }}>{countryKamInfo.mapping_label}</div>
          </div>
          <div style={{ marginBottom: '8px' }}>
            <KamLegend confirmedCount={countryKamInfo.mapped_operators} unmappedCount={countryKamInfo.unmapped_operators} compact />
          </div>
          {sortedOperators.length > 0 ? (
            <CollapsibleList
              items={sortedOperators}
              initialCount={4}
              moreLabel="More operators"
              renderItem={(o) => {
                const isSelected = selectedOperator === o.operator;
                const opKam = getOperatorKamInfo(selectedCountry, o.operator);
                return (
                  <button
                    key={o.operator}
                    onClick={() => {
                      onSelectOperator(isSelected ? null : o.operator);
                    }}
                    title={opKam.confirmed ? (opKam.confirm_note || 'Confirmed in KAM master') : 'Not verified'}
                    style={{
                      background: isSelected ? 'var(--blue)' : 'var(--bg-card)',
                      color: isSelected ? '#fff' : 'var(--text-primary)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '8px 10px',
                      fontSize: '11px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      textAlign: 'left',
                      width: '100%'
                    }}
                    onMouseOver={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'var(--bg-card3)';
                    }}
                    onMouseOut={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'var(--bg-card)';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <KamDot confirmed={opKam.confirmed} confirmNote={opKam.confirm_note} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.operator}</span>
                      {(o.is_sample_operator || o.data_type === 'Sample') && (
                        <SampleDataBadge label="Sample data" style={{ marginLeft: 'auto', fontSize: '8.5px', padding: '1px 5px' }} />
                      )}
                    </div>
                    <div style={{
                      fontSize: '9.5px',
                      fontWeight: '500',
                      marginTop: '2px',
                      paddingLeft: '15px',
                      color: isSelected ? 'rgba(255,255,255,0.88)' : (opKam.confirmed ? 'var(--text-muted)' : '#d97706')
                    }}>
                      {opKam.kam_text}
                      {opKam.confirmed && opKam.gm_text ? ` · GM: ${opKam.gm_text}` : ''}
                    </div>
                  </button>
                );
              }}
            />
          ) : '—'}
        </div>

        {/* Single Line GDP Growth Context */}
        <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '700', display: 'block' }}>GDP Growth (Annual)</span>
            {renderMacroCaption(macro.gdp_growth_pct)}
          </div>
          <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)' }}>{fmt(countryData.gdp_growth_pct, '%', 1)}</span>
        </div>

        {/* 2. COUNTRY DEMOGRAPHICS BLOCK (Collapsible, Collapsed by Default) */}
        <div style={{ marginTop: '2px' }}>
          <div style={{
            width: '100%',
            background: 'var(--bg-card2)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '8px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}>
            <button
              onClick={() => setIsDemographicsOpen(!isDemographicsOpen)}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: 0,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                color: 'var(--text-primary)',
                fontSize: '11px',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.5px'
              }}
            >
              <span>Country Demographics</span>
              <span style={{ fontSize: '10px', transform: isDemographicsOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease', color: 'var(--text-muted)' }}>
                ▼
              </span>
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', borderTop: '1px solid var(--border)', paddingTop: '6px' }}>
              <span style={{ fontSize: '9.5px', color: 'var(--text-muted)' }}>
                Data updated {formatUpdatedTime(macroFetchedAt)}
              </span>
              {onRefreshMacroData && (
                <button
                  type="button"
                  disabled={isMacroRefreshing}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRefreshMacroData();
                  }}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: '5px',
                    padding: '2px 8px',
                    fontSize: '9.5px',
                    fontWeight: '700',
                    color: 'var(--blue)',
                    cursor: isMacroRefreshing ? 'not-allowed' : 'pointer',
                    opacity: isMacroRefreshing ? 0.6 : 1
                  }}
                  title="Refresh live IMF, World Bank, and OWID macro data now"
                >
                  {isMacroRefreshing ? 'Refreshing...' : '↻ Refresh data'}
                </button>
              )}
            </div>
          </div>

          {isDemographicsOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Average Age</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmt(countryData.avg_age, ' yrs', 1)}
                </div>
                {renderMacroCaption(macro.avg_age)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>GDP Growth (Annual)</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmt(countryData.gdp_growth_pct, '%', 1)}
                </div>
                {renderMacroCaption(macro.gdp_growth_pct)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>GDP per Capita (USD)</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmtUsd(countryData.gdp_per_capita_usd)}
                </div>
                {renderMacroCaption(macro.gdp_per_capita_usd)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Internet Penetration</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmt(countryData.internet_users_pct, '%', 1)}
                </div>
                {renderMacroCaption(macro.internet_users_pct)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Mobile Penetration</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmt(countryData.mobile_penetration_pct, '%', 1)}
                </div>
                {renderMacroCaption(macro.mobile_penetration_pct)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Mobile Subscribers</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmtMillions(countryData.mobile_users_mln)}
                </div>
                {renderMacroCaption(macro.mobile_users_mln)}
              </div>

              <div className="sidebar-metric-card" style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ fontSize: '9px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Population</div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '2px' }}>
                  {fmtMillions(countryData.population_mln)}
                </div>
                {renderMacroCaption(macro.population_mln)}
              </div>
            </div>
          )}
        </div>

        {/* INTELLIGENCE VIEWS (Placed BELOW Country Demographics) */}
        {setActiveTab && (
          <div style={{ marginTop: '6px', background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Intelligence Views
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {[
                { key: 'operators', label: 'Operator Details' },
                { key: 'overview', label: 'Market Overview' },
                { key: 'account', label: 'Account Section' },
                { key: 'stats', label: 'Stats Profile' },
                { key: 'narrative', label: 'Narrative Report' }
              ].map(tab => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justify: 'space-between',
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: isActive ? '1px solid var(--blue)' : '1px solid var(--border)',
                      background: isActive ? 'var(--blue)' : 'var(--bg-card)',
                      color: isActive ? '#ffffff' : 'var(--text-primary)',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      textAlign: 'left',
                      boxShadow: isActive ? '0 2px 8px rgba(37,99,235,0.25)' : 'none'
                    }}
                    onMouseOver={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'var(--bg-card3)';
                        e.currentTarget.style.borderColor = 'var(--blue-light)';
                      }
                    }}
                    onMouseOut={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.background = 'var(--bg-card)';
                        e.currentTarget.style.borderColor = 'var(--border)';
                      }
                    }}
                  >
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

