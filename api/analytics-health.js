import {
  fetchCustomerHealth,
  fetchAllCustomerHealthBU,
  fetchKpiDefs
} from './_lib/data_layer.js';
import { requireApiSession } from './_lib/authGuard.js';
import { buildHealthAnalyticsDataset } from '../shared/healthAnalytics.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;

  if (!['owner', 'admin', 'management'].includes(user.role)) {
    return res.status(403).json({ error: 'Forbidden: insufficient role permissions for Analytics' });
  }

  try {
    const [customersRaw, businessUnitsRaw, kpiDefsRaw] = await Promise.all([
      fetchCustomerHealth(),
      fetchAllCustomerHealthBU(),
      fetchKpiDefs()
    ]);
    const payload = buildHealthAnalyticsDataset({ customersRaw, businessUnitsRaw, kpiDefsRaw });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(payload);
  } catch (err) {
    console.error('[GET /api/analytics-health] Error:', err);
    return res.status(500).json({ error: 'Failed to build Customer Health analytics' });
  }
}
