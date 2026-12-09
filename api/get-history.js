import { query } from './_lib/db.js';
import { requireApiSession } from './_lib/authGuard.js';
import { isCountryInKamScope, isOperatorInKamScope } from '../src-server/kamScope.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;

  const { countryId, operatorId } = req.query;

  if (!countryId) {
    return res.status(400).json({ error: 'Missing countryId' });
  }

  if (user.role === 'kam') {
    if (!isCountryInKamScope(user, countryId)) {
      return res.status(403).json({ error: 'Forbidden: country is outside your KAM scope' });
    }
    if (operatorId && operatorId !== 'Global' && !isOperatorInKamScope(user, countryId, operatorId)) {
      return res.status(403).json({ error: 'Forbidden: operator is outside your KAM scope' });
    }
  }

  if (process.env.DATA_SOURCE !== 'postgres') {
    return res.status(200).json([]);
  }

  try {
    console.log("Fetching history for:", { countryId, operatorId });
    
    const result = await query(
      `SELECT * FROM change_history 
       WHERE country_id = $1 AND operator_id = $2 
       ORDER BY created_at DESC`,
      [countryId, operatorId || 'Global']
    );

    console.log("PostgreSQL history fetch result length:", result.rows.length);

    return res.status(200).json(result.rows || []);
  } catch (err) {
    console.warn('Unexpected error in get-history:', err.message);
    return res.status(200).json([]);
  }
}
