import { useState, useMemo } from 'react';
import { MOBILEUM_PRODUCT_CATALOG, generateSuggestedStrategy } from '../config/productStrategies.js';
import { QUARTERS, computePlanMetrics } from '../../shared/planGenerator.js';
import { saveOperatorPlan } from '../services/planStore.js';
import { SHOW_SAMPLE_BADGE } from '../utils/dataProvenance.jsx';

function SampleTag({ show }) {
  if (!SHOW_SAMPLE_BADGE || !show) return null;
  return (
    <span className="p27-field-sample" title="Sample placeholder value — not real reported data">
      sample
    </span>
  );
}

function SectionInfoBtn({ sectionKey, label, onOpenDataSources }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className="p27-info-btn"
      title={`View data sources for ${label}`}
      aria-label={`Data sources for ${label}`}
      onClick={() => onOpenDataSources && onOpenDataSources(sectionKey)}
    >
      i
    </button>
  );
}

function formatSavedTimestamp(iso) {
  if (!iso) return 'Not saved yet';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export default function Plan2027Sheet({
  selectedCountry,
  countryData,
  selectedOperator,
  setSelectedOperator,
  plan,
  isLoading,
  error,
  onReloadPlan,
  onPlanSaved,
  onOpenDataSources
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [conflictState, setConflictState] = useState(null);
  const [newProductChoice, setNewProductChoice] = useState('');
  const [newInstalledText, setNewInstalledText] = useState('');
  const [newCompetitorText, setNewCompetitorText] = useState('');
  const [trackedIdentity, setTrackedIdentity] = useState('');

  // Reset edit state cleanly when operator or loaded plan timestamp changes
  const currentIdentity = `${selectedCountry || ''}::${selectedOperator || ''}::${plan?.updatedAt || 'sample'}`;
  if (trackedIdentity !== currentIdentity) {
    setTrackedIdentity(currentIdentity);
    setIsEditing(false);
    setDraft(plan ? structuredClone(plan) : null);
    setSaveError('');
    setConflictState(null);
  }

  const activePlan = isEditing ? draft : plan;
  const metrics = useMemo(() => computePlanMetrics(activePlan), [activePlan]);

  // Available catalog products not already in plannedProducts
  const availableToAdd = useMemo(() => {
    const plannedSet = new Set((activePlan?.plannedProducts || []).map(p => p.product));
    return MOBILEUM_PRODUCT_CATALOG.filter(p => !plannedSet.has(p));
  }, [activePlan]);

  const resolvedProductChoice = availableToAdd.includes(newProductChoice)
    ? newProductChoice
    : (availableToAdd[0] || MOBILEUM_PRODUCT_CATALOG[0]);

  // No operator selected yet -> quick operator picker
  if (!selectedOperator) {
    const ops = countryData?.operators || [];
    return (
      <div className="p27-empty-operator">
        <div className="p27-empty-title">Select an Operator for the 2027 Plan</div>
        <div className="p27-empty-sub">
          Every operator in {selectedCountry || 'this market'} maintains its own shared 2027 strategic plan.
        </div>
        {ops.length > 0 ? (
          <div className="p27-op-picker-grid">
            {ops.map(op => (
              <button
                key={op.operator}
                type="button"
                className="p27-op-picker-btn"
                onClick={() => setSelectedOperator && setSelectedOperator(op.operator)}
              >
                <span className="p27-op-picker-name">{op.operator}</span>
                <span className="p27-op-picker-meta">
                  {op.market_share_pct ? `${op.market_share_pct}% share` : 'Open 2027 Plan →'}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="p27-empty-sub">No operators available for this selection.</div>
        )}
      </div>
    );
  }

  if (isLoading && !activePlan) {
    return (
      <div className="p27-loading">
        Loading 2027 plan for <strong>{selectedOperator}</strong> ({selectedCountry})...
      </div>
    );
  }

  if (error && !activePlan) {
    return (
      <div className="p27-error-box">
        <div>Failed to load 2027 plan: {error}</div>
        <button type="button" className="p27-btn p27-btn-primary" onClick={onReloadPlan}>
          Retry
        </button>
      </div>
    );
  }

  if (!activePlan) return null;

  const updateDraft = (updater) => {
    setDraft(prev => {
      const base = prev ? structuredClone(prev) : structuredClone(plan);
      return updater(base);
    });
  };

  const handleStartEdit = () => {
    setDraft(structuredClone(plan));
    setSaveError('');
    setConflictState(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(structuredClone(plan));
    setIsEditing(false);
    setSaveError('');
    setConflictState(null);
  };

  const handleSave = async (forceOverwrite = false) => {
    if (!draft) return;
    setIsSaving(true);
    setSaveError('');
    try {
      const result = await saveOperatorPlan(selectedCountry, selectedOperator, draft, {
        expectedUpdatedAt: plan?.updatedAt ?? null,
        forceOverwrite
      });
      if (result.conflict) {
        setConflictState(result);
        setIsSaving(false);
        return;
      }
      setConflictState(null);
      setIsEditing(false);
      if (onPlanSaved) onPlanSaved(result.plan);
    } catch (err) {
      setSaveError(err.message || 'Failed to save plan');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReloadAfterConflict = async () => {
    setConflictState(null);
    setIsEditing(false);
    if (onReloadPlan) await onReloadPlan();
  };

  // Profile field updater
  const updateProfileField = (sectionKey, fieldKey, rawVal, numeric = false) => {
    updateDraft(next => {
      const val = numeric ? (rawVal === '' ? '' : Number(rawVal)) : rawVal;
      next[sectionKey][fieldKey] = {
        value: val,
        isSample: false
      };
      return next;
    });
  };

  // Installed products add/remove
  const handleAddInstalled = () => {
    const val = newInstalledText.trim();
    if (!val) return;
    updateDraft(next => {
      if (!next.installedProducts.includes(val)) {
        next.installedProducts.push(val);
      }
      next.installedProductsIsSample = false;
      // Ensure row exists in rfpsAndTickets if not present
      if (!next.rfpsAndTickets.rows.some(r => r.product === val)) {
        next.rfpsAndTickets.rows.push({
          product: val,
          rfps: 0,
          rfpsIsSample: false,
          tickets: 0,
          ticketsIsSample: false
        });
      }
      return next;
    });
    setNewInstalledText('');
  };

  const handleRemoveInstalled = (idx) => {
    updateDraft(next => {
      next.installedProducts.splice(idx, 1);
      next.installedProductsIsSample = false;
      return next;
    });
  };

  // Planned products CRUD
  const handleAddPlannedProduct = () => {
    const prod = resolvedProductChoice || MOBILEUM_PRODUCT_CATALOG[0];
    updateDraft(next => {
      const id = `pp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const quarter = QUARTERS[next.plannedProducts.length % QUARTERS.length];
      next.plannedProducts.push({
        id,
        product: prod,
        valueM: 1.0,
        winProbability: 50,
        quarter,
        priority: 'Medium',
        kamOwner: 'KAM 1',
        strategyText: generateSuggestedStrategy(selectedOperator, prod, quarter),
        strategyEdited: false,
        rtpStatus: 'Not Requested',
        engagementType: prod === 'Managed Services' ? 'Managed Services' : 'Product'
      });
      if (!next.rfpsAndTickets.rows.some(r => r.product === prod)) {
        next.rfpsAndTickets.rows.push({
          product: prod,
          rfps: 0,
          rfpsIsSample: false,
          tickets: 0,
          ticketsIsSample: false
        });
      }
      next.productGaps = next.plannedProducts.map(p => `${p.product} coverage gap`);
      return next;
    });
  };

  const handleRemovePlannedProduct = (id) => {
    updateDraft(next => {
      next.plannedProducts = next.plannedProducts.filter(p => p.id !== id);
      next.productGaps = next.plannedProducts.map(p => `${p.product} coverage gap`);
      return next;
    });
  };

  const handleUpdatePlannedField = (id, field, value) => {
    updateDraft(next => {
      const item = next.plannedProducts.find(p => p.id === id);
      if (!item) return next;
      const prevProduct = item.product;
      if (field === 'valueM') {
        const num = value === '' ? 0 : Math.max(0, parseFloat(value) || 0);
        item.valueM = num;
      } else if (field === 'winProbability') {
        const num = value === '' ? 0 : Math.min(100, Math.max(0, parseInt(value, 10) || 0));
        item.winProbability = num;
      } else {
        item[field] = value;
      }

      // Auto-update strategy line if user hasn't manually edited it
      if ((field === 'quarter' || field === 'product') && !item.strategyEdited) {
        item.strategyText = generateSuggestedStrategy(selectedOperator, item.product, item.quarter);
      }

      // Sync product rename into RFPs & Tickets row if matched
      if (field === 'product' && prevProduct !== value) {
        const existingRow = next.rfpsAndTickets.rows.find(r => r.product === prevProduct);
        if (existingRow && !next.rfpsAndTickets.rows.some(r => r.product === value)) {
          existingRow.product = value;
        } else if (!next.rfpsAndTickets.rows.some(r => r.product === value)) {
          next.rfpsAndTickets.rows.push({
            product: value,
            rfps: 0,
            rfpsIsSample: false,
            tickets: 0,
            ticketsIsSample: false
          });
        }
        next.productGaps = next.plannedProducts.map(p => `${p.product} coverage gap`);
      }

      return next;
    });
  };

  const handleMoveQuarter = (id, delta) => {
    updateDraft(next => {
      const item = next.plannedProducts.find(p => p.id === id);
      if (!item) return next;
      const curIdx = QUARTERS.indexOf(item.quarter);
      const targetIdx = curIdx + delta;
      if (targetIdx < 0 || targetIdx >= QUARTERS.length) return next;
      item.quarter = QUARTERS[targetIdx];
      if (!item.strategyEdited) {
        item.strategyText = generateSuggestedStrategy(selectedOperator, item.product, item.quarter);
      }
      return next;
    });
  };

  // Competitor placeholders CRUD
  const handleAddCompetitor = () => {
    const val = newCompetitorText.trim();
    if (!val) return;
    updateDraft(next => {
      next.competitorProducts.push(val);
      return next;
    });
    setNewCompetitorText('');
  };

  const handleUpdateCompetitor = (idx, val) => {
    updateDraft(next => {
      next.competitorProducts[idx] = val;
      return next;
    });
  };

  const handleRemoveCompetitor = (idx) => {
    updateDraft(next => {
      next.competitorProducts.splice(idx, 1);
      return next;
    });
  };

  // RFPs and Tickets updaters
  const handleUpdateRfpRow = (idx, field, rawVal) => {
    updateDraft(next => {
      const val = Math.max(0, parseInt(rawVal || '0', 10) || 0);
      next.rfpsAndTickets.rows[idx][field] = val;
      if (field === 'rfps') next.rfpsAndTickets.rows[idx].rfpsIsSample = false;
      if (field === 'tickets') next.rfpsAndTickets.rows[idx].ticketsIsSample = false;
      return next;
    });
  };

  // Strategy line edit / reset
  const handleEditStrategy = (id, text) => {
    updateDraft(next => {
      const item = next.plannedProducts.find(p => p.id === id);
      if (!item) return next;
      item.strategyText = text;
      item.strategyEdited = true;
      return next;
    });
  };

  const handleResetStrategy = (id) => {
    updateDraft(next => {
      const item = next.plannedProducts.find(p => p.id === id);
      if (!item) return next;
      item.strategyText = generateSuggestedStrategy(selectedOperator, item.product, item.quarter);
      item.strategyEdited = false;
      return next;
    });
  };

  // Support plan updaters
  const handleUpdateSupport = (field, value) => {
    updateDraft(next => {
      next.supportPlan[field] = value;
      next.supportPlan.isSample = false;
      return next;
    });
  };

  const cp = activePlan.countryProfile || {};
  const op = activePlan.operatorProfile || {};
  const fp = activePlan.financialProfile || {};
  const rfps = activePlan.rfpsAndTickets || { rows: [], rfpsWonLostLastYear: '', comments: '' };
  const sp = activePlan.supportPlan || {};

  return (
    <div className={`p27-sheet ${isEditing ? 'is-editing' : 'is-readonly'}`}>
      {/* Top Toolbar */}
      <div className="p27-toolbar">
        <div className="p27-toolbar-left">
          <div className="p27-title-row">
            <h2 className="p27-title">Plan for 2027 — {selectedOperator}</h2>
            <span className="p27-country-chip">{selectedCountry}</span>
            {activePlan.isSample ? (
              <span className="p27-badge-sample">Sample data</span>
            ) : (
              <span className="p27-badge-saved">Saved Plan</span>
            )}
          </div>
          <div className="p27-meta-row">
            <span>Last saved: <strong>{formatSavedTimestamp(activePlan.updatedAt)}</strong></span>
            {isEditing && <span className="p27-editing-pill">Editing unlocked — Tab moves cell to cell</span>}
          </div>
        </div>

        <div className="p27-toolbar-actions">
          {!isEditing ? (
            <>
              <button
                type="button"
                className="p27-btn p27-btn-ghost"
                onClick={onReloadPlan}
                disabled={isLoading}
                title="Reload latest plan from server"
              >
                ↻ Reload
              </button>
              <button
                type="button"
                className="p27-btn p27-btn-primary"
                onClick={handleStartEdit}
              >
                ✎ Edit
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="p27-btn p27-btn-ghost"
                onClick={handleCancelEdit}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="p27-btn p27-btn-success"
                onClick={() => handleSave(false)}
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : '✓ Done'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Conflict Alert */}
      {conflictState && (
        <div className="p27-conflict-banner">
          <div className="p27-conflict-text">
            <strong>Save Conflict:</strong> {conflictState.message}
          </div>
          <div className="p27-conflict-actions">
            <button type="button" className="p27-btn p27-btn-ghost" onClick={handleReloadAfterConflict}>
              Reload Latest
            </button>
            <button type="button" className="p27-btn p27-btn-danger" onClick={() => handleSave(true)}>
              Overwrite Server Plan
            </button>
          </div>
        </div>
      )}

      {saveError && <div className="p27-error-inline">{saveError}</div>}

      {/* 0. SUMMARY TILES */}
      <div className="p27-kpi-grid">
        <div className="p27-kpi-card">
          <div className="p27-kpi-label">Total Pipeline (2027)</div>
          <div className="p27-kpi-val p27-val-blue">${metrics.totalPipeline.toFixed(1)}M</div>
        </div>
        <div className="p27-kpi-card">
          <div className="p27-kpi-label">Weighted Pipeline</div>
          <div className="p27-kpi-val p27-val-green">${metrics.weightedPipeline.toFixed(2)}M</div>
        </div>
        <div className="p27-kpi-card">
          <div className="p27-kpi-label">Initiatives</div>
          <div className="p27-kpi-val">{metrics.initiativesCount}</div>
        </div>
        <div className="p27-kpi-card">
          <div className="p27-kpi-label">High Priority</div>
          <div className="p27-kpi-val p27-val-amber">{metrics.highPriorityCount}</div>
        </div>
      </div>

      {/* 1. COUNTRY PROFILE */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>1. Country Profile — {selectedCountry}</span>
          <SectionInfoBtn sectionKey="countryProfile" label="Country Profile" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-excel-grid p27-cols-4">
          <div className="p27-cell">
            <div className="p27-cell-label">Total Population (M) <SampleTag show={cp.populationMln?.isSample} /></div>
            <input
              type="number"
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={cp.populationMln?.value ?? ''}
              onChange={e => updateProfileField('countryProfile', 'populationMln', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Mobile Penetration (%) <SampleTag show={cp.mobilePenetrationPct?.isSample} /></div>
            <input
              type="number"
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={cp.mobilePenetrationPct?.value ?? ''}
              onChange={e => updateProfileField('countryProfile', 'mobilePenetrationPct', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Avg Age of Subscribers <SampleTag show={cp.avgAgeSubscribers?.isSample} /></div>
            <input
              type="number"
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={cp.avgAgeSubscribers?.value ?? ''}
              onChange={e => updateProfileField('countryProfile', 'avgAgeSubscribers', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">5G Penetration (%) <SampleTag show={cp.fiveGPenetrationPct?.isSample} /></div>
            <input
              type="number"
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={cp.fiveGPenetrationPct?.value ?? ''}
              onChange={e => updateProfileField('countryProfile', 'fiveGPenetrationPct', e.target.value, true)}
            />
          </div>
        </div>
      </div>

      {/* 2. OPERATOR PROFILE */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>2. Operator Profile — {selectedOperator}</span>
          <SectionInfoBtn sectionKey="operatorProfile" label="Operator Profile" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-excel-grid p27-cols-6">
          <div className="p27-cell">
            <div className="p27-cell-label">Market Share (%) <SampleTag show={op.marketSharePct?.isSample} /></div>
            <input
              type={!isEditing && op.marketSharePct?.value === '—' ? 'text' : 'number'}
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={isEditing && op.marketSharePct?.value === '—' ? '' : (op.marketSharePct?.value ?? '')}
              onChange={e => updateProfileField('operatorProfile', 'marketSharePct', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Subscribers (M) <SampleTag show={op.subscribersMln?.isSample} /></div>
            <input
              type={!isEditing && op.subscribersMln?.value === '—' ? 'text' : 'number'}
              step="0.1"
              className="p27-input"
              disabled={!isEditing}
              value={isEditing && op.subscribersMln?.value === '—' ? '' : (op.subscribersMln?.value ?? '')}
              onChange={e => updateProfileField('operatorProfile', 'subscribersMln', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Prepaid (%) <SampleTag show={op.prepaidPct?.isSample} /></div>
            <input
              type={!isEditing && op.prepaidPct?.value === '—' ? 'text' : 'number'}
              min="0"
              max="100"
              className="p27-input"
              disabled={!isEditing}
              value={isEditing && op.prepaidPct?.value === '—' ? '' : (op.prepaidPct?.value ?? '')}
              onChange={e => updateProfileField('operatorProfile', 'prepaidPct', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Postpaid (%) <SampleTag show={op.postpaidPct?.isSample} /></div>
            <input
              type={!isEditing && op.postpaidPct?.value === '—' ? 'text' : 'number'}
              min="0"
              max="100"
              className="p27-input"
              disabled={!isEditing}
              value={isEditing && op.postpaidPct?.value === '—' ? '' : (op.postpaidPct?.value ?? '')}
              onChange={e => updateProfileField('operatorProfile', 'postpaidPct', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">5G Share (%) <SampleTag show={op.fiveGPenetrationPct?.isSample} /></div>
            <input
              type={!isEditing && op.fiveGPenetrationPct?.value === '—' ? 'text' : 'number'}
              step="0.1"
              min="0"
              max="100"
              className="p27-input"
              disabled={!isEditing}
              value={isEditing && op.fiveGPenetrationPct?.value === '—' ? '' : (op.fiveGPenetrationPct?.value ?? '')}
              onChange={e => updateProfileField('operatorProfile', 'fiveGPenetrationPct', e.target.value, true)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Handset Mix <SampleTag show={op.handsetMix?.isSample} /></div>
            <input
              type="text"
              className="p27-input"
              disabled={!isEditing}
              value={op.handsetMix?.value ?? ''}
              onChange={e => updateProfileField('operatorProfile', 'handsetMix', e.target.value, false)}
            />
          </div>
        </div>
      </div>

      {/* 3. FINANCIAL PROFILE */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>3. Financial Profile</span>
          <SectionInfoBtn sectionKey="financialProfile" label="Financial Profile" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-excel-grid p27-cols-4">
          <div className="p27-cell">
            <div className="p27-cell-label">Revenue Growth <SampleTag show={fp.revenueGrowth?.isSample} /></div>
            <input
              type="text"
              className="p27-input"
              disabled={!isEditing}
              value={fp.revenueGrowth?.value ?? ''}
              onChange={e => updateProfileField('financialProfile', 'revenueGrowth', e.target.value, false)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Profit Growth <SampleTag show={fp.profitGrowth?.isSample} /></div>
            <input
              type="text"
              className="p27-input"
              disabled={!isEditing}
              value={fp.profitGrowth?.value ?? ''}
              onChange={e => updateProfileField('financialProfile', 'profitGrowth', e.target.value, false)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">ARPU Increase <SampleTag show={fp.arpuIncrease?.isSample} /></div>
            <input
              type="text"
              className="p27-input"
              disabled={!isEditing}
              value={fp.arpuIncrease?.value ?? ''}
              onChange={e => updateProfileField('financialProfile', 'arpuIncrease', e.target.value, false)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">CapEx Investment Plan <SampleTag show={fp.capexPlan?.isSample} /></div>
            <input
              type="text"
              className="p27-input"
              disabled={!isEditing}
              value={fp.capexPlan?.value ?? ''}
              onChange={e => updateProfileField('financialProfile', 'capexPlan', e.target.value, false)}
            />
          </div>
        </div>
      </div>

      {/* 4. PRODUCT LANDSCAPE (3 Columns: Blue / Green / Yellow) */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>4. Product Landscape</span>
          <SectionInfoBtn sectionKey="productLandscape" label="Product Landscape" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-landscape-grid">
          {/* Left, blue: Mobileum products installed */}
          <div className="p27-col-blue">
            <div className="p27-col-title">
              <span>Mobileum Products Installed ({(activePlan.installedProducts || []).length})</span>
              <SampleTag show={activePlan.installedProductsIsSample} />
            </div>
            <div className="p27-chip-list">
              {(activePlan.installedProducts || []).length === 0 ? (
                <div className="p27-muted-note">No installed products recorded.</div>
              ) : (
                (activePlan.installedProducts || []).map((prod, idx) => (
                  <div key={`${prod}-${idx}`} className="p27-chip-blue">
                    <span>{prod}</span>
                    {isEditing && (
                      <button
                        type="button"
                        tabIndex={-1}
                        className="p27-chip-remove"
                        onClick={() => handleRemoveInstalled(idx)}
                        title="Remove installed product"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            {isEditing && (
              <div className="p27-inline-add">
                <input
                  type="text"
                  className="p27-input"
                  placeholder="Add installed product..."
                  value={newInstalledText}
                  onChange={e => setNewInstalledText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddInstalled())}
                />
                <button type="button" tabIndex={-1} className="p27-btn p27-btn-sm p27-btn-primary" onClick={handleAddInstalled}>
                  + Add
                </button>
              </div>
            )}
          </div>

          {/* Middle, green: Planned products for 2027 */}
          <div className="p27-col-green">
            <div className="p27-col-title">
              <span>Planned Products for 2027 ({(activePlan.plannedProducts || []).length})</span>
            </div>
            <div className="p27-planned-table-wrap">
              <table className="p27-excel-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ width: '78px' }}>Value ($M)</th>
                    <th style={{ width: '72px' }}>Win %</th>
                    <th style={{ width: '72px' }}>Quarter</th>
                    <th style={{ width: '88px' }}>Priority</th>
                    <th style={{ width: '88px' }}>KAM Owner</th>
                    {isEditing && <th style={{ width: '32px' }}></th>}
                  </tr>
                </thead>
                <tbody>
                  {(activePlan.plannedProducts || []).map(item => (
                    <tr key={item.id}>
                      <td>
                        <select
                          className="p27-input"
                          disabled={!isEditing}
                          value={item.product}
                          onChange={e => handleUpdatePlannedField(item.id, 'product', e.target.value)}
                        >
                          {!MOBILEUM_PRODUCT_CATALOG.includes(item.product) && (
                            <option value={item.product}>{item.product}</option>
                          )}
                          {MOBILEUM_PRODUCT_CATALOG.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          className="p27-input p27-num"
                          disabled={!isEditing}
                          value={item.valueM}
                          onChange={e => handleUpdatePlannedField(item.id, 'valueM', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="5"
                          min="0"
                          max="100"
                          className="p27-input p27-num"
                          disabled={!isEditing}
                          value={item.winProbability}
                          onChange={e => handleUpdatePlannedField(item.id, 'winProbability', e.target.value)}
                        />
                      </td>
                      <td>
                        <select
                          className="p27-input"
                          disabled={!isEditing}
                          value={item.quarter}
                          onChange={e => handleUpdatePlannedField(item.id, 'quarter', e.target.value)}
                        >
                          {QUARTERS.map(q => (
                            <option key={q} value={q}>{q}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          className="p27-input"
                          disabled={!isEditing}
                          value={item.priority}
                          onChange={e => handleUpdatePlannedField(item.id, 'priority', e.target.value)}
                        >
                          <option value="High">High</option>
                          <option value="Medium">Medium</option>
                          <option value="Low">Low</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="p27-input"
                          disabled={!isEditing}
                          value={item.kamOwner}
                          onChange={e => handleUpdatePlannedField(item.id, 'kamOwner', e.target.value)}
                        />
                      </td>
                      {isEditing && (
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            tabIndex={-1}
                            className="p27-row-remove"
                            onClick={() => handleRemovePlannedProduct(item.id)}
                            title="Remove planned product"
                          >
                            ✕
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {(activePlan.plannedProducts || []).length === 0 && (
                    <tr>
                      <td colSpan={isEditing ? 7 : 6} className="p27-muted-note">
                        No planned products yet. Add from the Mobileum catalog below.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {isEditing && (
              <div className="p27-inline-add">
                <select
                  className="p27-input"
                  value={resolvedProductChoice}
                  onChange={e => setNewProductChoice(e.target.value)}
                >
                  {MOBILEUM_PRODUCT_CATALOG.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <button type="button" tabIndex={-1} className="p27-btn p27-btn-sm p27-btn-success" onClick={handleAddPlannedProduct}>
                  + Add Product
                </button>
              </div>
            )}
          </div>

          {/* Right, yellow: Competitor products */}
          <div className="p27-col-yellow">
            <div className="p27-col-title">
              <span>Competitor Products ({(activePlan.competitorProducts || []).length})</span>
              <SampleTag show={activePlan.competitorProductsIsSample} />
            </div>
            <div className="p27-comp-list">
              {(activePlan.competitorProducts || []).map((comp, idx) => (
                <div key={idx} className="p27-comp-row">
                  <input
                    type="text"
                    className="p27-input"
                    disabled={!isEditing}
                    value={comp}
                    onChange={e => handleUpdateCompetitor(idx, e.target.value)}
                  />
                  {isEditing && (
                    <button
                      type="button"
                      tabIndex={-1}
                      className="p27-row-remove"
                      onClick={() => handleRemoveCompetitor(idx)}
                      title="Remove competitor placeholder"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
            {isEditing && (
              <div className="p27-inline-add">
                <input
                  type="text"
                  className="p27-input"
                  placeholder="e.g. Competitor A — Product Beta"
                  value={newCompetitorText}
                  onChange={e => setNewCompetitorText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddCompetitor())}
                />
                <button type="button" tabIndex={-1} className="p27-btn p27-btn-sm p27-btn-primary" onClick={handleAddCompetitor}>
                  + Add
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. RFPs AND TICKETS */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>5. RFPs and Tickets</span>
          <SectionInfoBtn sectionKey="rfpsAndTickets" label="RFPs and Tickets" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-rfp-layout">
          <div className="p27-rfp-table-wrap">
            <table className="p27-excel-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th style={{ width: '130px' }}>Number of RFPs</th>
                  <th style={{ width: '150px' }}>Customer Tickets</th>
                </tr>
              </thead>
              <tbody>
                {(rfps.rows || []).map((row, idx) => (
                  <tr key={`${row.product}-${idx}`}>
                    <td className="p27-cell-ro">{row.product}</td>
                    <td>
                      <div className="p27-input-with-tag">
                        <input
                          type="number"
                          min="0"
                          className="p27-input p27-num"
                          disabled={!isEditing}
                          value={row.rfps}
                          onChange={e => handleUpdateRfpRow(idx, 'rfps', e.target.value)}
                        />
                        <SampleTag show={row.rfpsIsSample} />
                      </div>
                    </td>
                    <td>
                      <div className="p27-input-with-tag">
                        <input
                          type="number"
                          min="0"
                          className="p27-input p27-num"
                          disabled={!isEditing}
                          value={row.tickets}
                          onChange={e => handleUpdateRfpRow(idx, 'tickets', e.target.value)}
                        />
                        <SampleTag show={row.ticketsIsSample} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p27-rfp-side">
            <div className="p27-cell">
              <div className="p27-cell-label">RFPs Won / Lost Last Year <SampleTag show={rfps.rfpsWonLostIsSample} /></div>
              <input
                type="text"
                className="p27-input"
                disabled={!isEditing}
                value={rfps.rfpsWonLostLastYear || ''}
                onChange={e =>
                  updateDraft(next => {
                    next.rfpsAndTickets.rfpsWonLostLastYear = e.target.value;
                    next.rfpsAndTickets.rfpsWonLostIsSample = false;
                    return next;
                  })
                }
              />
            </div>
            <div className="p27-cell" style={{ flex: 1 }}>
              <div className="p27-cell-label">Comments <SampleTag show={rfps.commentsIsSample} /></div>
              <textarea
                rows={4}
                className="p27-input p27-textarea"
                disabled={!isEditing}
                value={rfps.comments || ''}
                onChange={e =>
                  updateDraft(next => {
                    next.rfpsAndTickets.comments = e.target.value;
                    next.rfpsAndTickets.commentsIsSample = false;
                    return next;
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>

      {/* 6. FINAL STRATEGIES */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>6. Final Strategies (Quarter Order)</span>
          <SectionInfoBtn sectionKey="finalStrategies" label="Final Strategies" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-strategy-list">
          {metrics.orderedStrategies.map(item => (
            <div key={item.id} className="p27-strategy-row">
              <span className="p27-q-pill">{item.quarter}</span>
              <span className="p27-prod-pill">{item.product}</span>
              <input
                type="text"
                className="p27-input p27-strategy-input"
                disabled={!isEditing}
                value={item.strategyText}
                onChange={e => handleEditStrategy(item.id, e.target.value)}
              />
              {item.strategyEdited && <span className="p27-edited-tag">Custom edit</span>}
              {isEditing && (
                <button
                  type="button"
                  tabIndex={-1}
                  className="p27-btn p27-btn-xs p27-btn-ghost"
                  onClick={() => handleResetStrategy(item.id)}
                  title="Reset strategy line to suggested template"
                >
                  Reset to suggested
                </button>
              )}
            </div>
          ))}
          {metrics.orderedStrategies.length === 0 && (
            <div className="p27-muted-note">Add planned products above to auto-generate 2027 strategy lines.</div>
          )}
        </div>
      </div>

      {/* 7. 2027 ROADMAP (Q1 - Q4 columns with arrows) */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>7. 2027 Roadmap (Q1 – Q4)</span>
          <SectionInfoBtn sectionKey="roadmap2027" label="2027 Roadmap" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-roadmap-grid">
          {QUARTERS.map((q, qIdx) => {
            const qItems = (activePlan.plannedProducts || []).filter(p => p.quarter === q);
            const qTotal = qItems.reduce((s, p) => s + (Number(p.valueM) || 0), 0);
            return (
              <div key={q} className="p27-roadmap-col">
                <div className="p27-roadmap-col-head">
                  <span>{q} 2027</span>
                  <span className="p27-roadmap-sum">${qTotal.toFixed(1)}M</span>
                </div>
                <div className="p27-roadmap-cards">
                  {qItems.length === 0 ? (
                    <div className="p27-muted-note">No initiatives in {q}</div>
                  ) : (
                    qItems.map(item => (
                      <div key={item.id} className="p27-roadmap-card">
                        <div className="p27-roadmap-prod">{item.product}</div>
                        <div className="p27-roadmap-meta">
                          <span>${Number(item.valueM || 0).toFixed(1)}M</span>
                          <span>{item.winProbability}% win</span>
                          <span className={`p27-prio p27-prio-${String(item.priority || 'medium').toLowerCase()}`}>
                            {item.priority}
                          </span>
                        </div>
                        <div className="p27-roadmap-owner">{item.kamOwner}</div>
                        {isEditing && (
                          <div className="p27-roadmap-arrows">
                            <button
                              type="button"
                              tabIndex={-1}
                              disabled={qIdx === 0}
                              onClick={() => handleMoveQuarter(item.id, -1)}
                              title={`Move to ${QUARTERS[qIdx - 1] || ''}`}
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              tabIndex={-1}
                              disabled={qIdx === QUARTERS.length - 1}
                              onClick={() => handleMoveQuarter(item.id, 1)}
                              title={`Move to ${QUARTERS[qIdx + 1] || ''}`}
                            >
                              →
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 8. SUPPORT PLAN */}
      <div className="p27-section">
        <div className="p27-section-header">
          <span>8. Support Plan</span>
          <SampleTag show={sp.isSample} />
          <SectionInfoBtn sectionKey="supportPlan" label="Support Plan" onOpenDataSources={onOpenDataSources} />
        </div>
        <div className="p27-support-grid">
          <div className="p27-cell">
            <div className="p27-cell-label">Marketing Support</div>
            <textarea
              rows={2}
              className="p27-input p27-textarea"
              disabled={!isEditing}
              value={sp.marketingSupport || ''}
              onChange={e => handleUpdateSupport('marketingSupport', e.target.value)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Renewals</div>
            <textarea
              rows={2}
              className="p27-input p27-textarea"
              disabled={!isEditing}
              value={sp.renewals || ''}
              onChange={e => handleUpdateSupport('renewals', e.target.value)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Customer Contacts</div>
            <textarea
              rows={2}
              className="p27-input p27-textarea"
              disabled={!isEditing}
              value={sp.customerContacts || ''}
              onChange={e => handleUpdateSupport('customerContacts', e.target.value)}
            />
          </div>
          <div className="p27-cell">
            <div className="p27-cell-label">Solution Health</div>
            <textarea
              rows={2}
              className="p27-input p27-textarea"
              disabled={!isEditing}
              value={sp.solutionHealth || ''}
              onChange={e => handleUpdateSupport('solutionHealth', e.target.value)}
            />
          </div>
          <div className="p27-cell p27-support-full">
            <div className="p27-cell-label">Tickets</div>
            <textarea
              rows={2}
              className="p27-input p27-textarea"
              disabled={!isEditing}
              value={sp.tickets || ''}
              onChange={e => handleUpdateSupport('tickets', e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
