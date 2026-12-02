import { makeOperatorKey } from '../utils/operatorKey.js';

const planCache = new Map();
const listeners = new Set();

function notifyListeners(operatorKey, plan) {
  for (const fn of listeners) {
    try {
      fn(operatorKey, plan);
    } catch (e) {
      console.error('[planStore] Listener error:', e);
    }
  }
}

export function subscribePlanChanges(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getCachedPlan(countryName, operatorName) {
  const key = makeOperatorKey(countryName, operatorName);
  return planCache.get(key) || null;
}

export async function listSavedPlanKeys() {
  const res = await fetch('/api/plans');
  if (!res.ok) {
    throw new Error(`Failed to list saved plans (${res.status})`);
  }
  return res.json();
}

export async function fetchOperatorPlan(countryName, operatorName, { forceRefresh = false } = {}) {
  const operatorKey = makeOperatorKey(countryName, operatorName);
  if (!forceRefresh && planCache.has(operatorKey)) {
    return planCache.get(operatorKey);
  }

  const qs = new URLSearchParams({
    country: countryName || '',
    operator: operatorName || ''
  }).toString();

  const res = await fetch(`/api/plans/${encodeURIComponent(operatorKey)}?${qs}`, {
    cache: 'no-store'
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Failed to load 2027 plan (${res.status})`);
  }

  const plan = await res.json();
  planCache.set(operatorKey, plan);
  notifyListeners(operatorKey, plan);
  return plan;
}

export async function fetchPlansForCountry(countryName, operators = []) {
  if (!countryName || !Array.isArray(operators) || operators.length === 0) return [];
  const results = await Promise.all(
    operators.map(op =>
      fetchOperatorPlan(countryName, op.operator).catch(() => null)
    )
  );
  return results.filter(Boolean);
}

export async function saveOperatorPlan(
  countryName,
  operatorName,
  plan,
  { expectedUpdatedAt = null, forceOverwrite = false } = {}
) {
  const operatorKey = makeOperatorKey(countryName, operatorName);

  const res = await fetch(`/api/plans/${encodeURIComponent(operatorKey)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      plan,
      expectedUpdatedAt,
      forceOverwrite
    })
  });

  if (res.status === 409) {
    const body = await res.json().catch(() => ({}));
    return {
      conflict: true,
      message: body.message || 'This plan was updated by someone else. Reload or overwrite?',
      serverPlan: body.serverPlan || null
    };
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Failed to save 2027 plan (${res.status})`);
  }

  const savedPlan = await res.json();
  planCache.set(operatorKey, savedPlan);
  notifyListeners(operatorKey, savedPlan);
  return { conflict: false, plan: savedPlan };
}
