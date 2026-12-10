import { fetchCustomerHealth, fetchCustomerHealthBU, fetchKpiDefs, fetchCustomerMapping } from './_lib/data_layer.js';
import { resolveLogicalCustomer } from './_lib/resolver.js';
import { requireApiSession } from './_lib/authGuard.js';
import { isAccountInKamScope } from '../src-server/kamScope.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;
  
  const { customer, country } = req.query;
  if (!customer) return res.status(400).json({ error: 'Missing customer parameter' });

  if (user.role === 'kam' && !isAccountInKamScope(user, customer, country || '')) {
    return res.status(403).json({ error: 'Forbidden: account is outside your KAM scope' });
  }
  
  try {
    const healthData = await fetchCustomerHealth();
    const mappings = await fetchCustomerMapping();
    
    const canonicalName = resolveLogicalCustomer(customer, country, healthData, mappings);
    const cust = canonicalName ? healthData.find(c => c.customer_name.toLowerCase() === canonicalName.toLowerCase()) : null;
    
    if (!cust) {
      return res.status(404).json({ error: `Customer '${customer}' not found in health dataset` });
    }
    
    const buData = await fetchCustomerHealthBU(cust.customer_name);
    const kpiDefs = await fetchKpiDefs();
    
    // Top 5 reasons computation
    const getReasons = (scores, rawData) => {
        let reasons = [];
        for (const k in scores) {
            const kNorm = String(k || '').trim().toLowerCase();
            const def = kpiDefs.find(d => {
                const dn = String(d.kpi_name || '').trim().toLowerCase();
                const dp = String(d.part || '').trim().toLowerCase();
                if (dn === kNorm || dp === kNorm) return true;
                if (kNorm.includes('csat') && dn.includes('csat')) return true;
                if (kNorm.includes('sla breaches') && dn.includes('sla breaches')) return true;
                if (kNorm.includes('accounts receivable') && dn.includes('accounts receivable')) return true;
                if (kNorm.includes('bookings') && dn.includes('bookings') && dn.includes('compared')) return true;
                return false;
            });
            const weightNum = def ? parseFloat(def.weight) : 0;
            if (def && !isNaN(weightNum) && weightNum > 0) {
                const s = parseFloat(scores[k]);
                if (!isNaN(s)) {
                    const pointsLost = weightNum * (100 - s) / 100;
                    if (pointsLost > 0) {
                        reasons.push({ kpi: k, pointsLost, score: s, raw: rawData[k] });
                    }
                }
            }
        }
        reasons.sort((a, b) => b.pointsLost - a.pointsLost);
        return reasons.slice(0, 5).map(r => `${r.raw ?? '—'} ${r.kpi} (score ${r.score} of 100)`);
    };
    
    res.status(200).json({
        summary: cust,
        business_units: buData,
        reasons: getReasons(cust.scores || {}, cust.raw_data || {})
    });
  } catch (err) {
    console.error("Error in customer-health-detail:", err);
    res.status(500).json({ error: 'Failed to fetch customer detail' });
  }
}
