import { fetchCustomerHealth } from './_lib/data_layer.js';
import { requireApiSession } from './_lib/authGuard.js';
import { isAccountInKamScope } from '../src-server/kamScope.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;
  
  try {
    let data = await fetchCustomerHealth();
    if (user.role === 'kam' && Array.isArray(data)) {
      data = data.filter(c => isAccountInKamScope(user, c.customer_name));
    }
    res.status(200).json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch customer health' });
  }
}
