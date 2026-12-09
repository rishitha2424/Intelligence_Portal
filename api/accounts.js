import { fetchSkygeni, fetchKamMaster } from './_lib/data_layer.js';
import { cleanString } from './_lib/resolver.js';
import { requireApiSession } from './_lib/authGuard.js';
import { isAccountInKamScope } from '../src-server/kamScope.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireApiSession(req, res);
  if (!user) return;

  try {
    const [data, kamMaster] = await Promise.all([fetchSkygeni(), fetchKamMaster()]);
    const kamRecords = Array.isArray(kamMaster?.records) ? kamMaster.records : [];

    // Resolve KAMs and GMs exclusively from KAM master data
    const lookupKamOwners = (accountName, countryName) => {
      const aClean = cleanString(accountName);
      const cClean = cleanString(countryName);
      const exact = kamRecords.filter(r => {
        if (cleanString(r.operator) !== aClean) return false;
        if (!cClean) return true;
        return cleanString(r.country) === cClean;
      });
      const matches = exact.length > 0
        ? exact
        : kamRecords.filter(r => cleanString(r.operator) === aClean);
      const owners = Array.from(new Set(matches.map(m => m.kam).filter(Boolean))).sort();
      const gms = Array.from(new Set(
        matches.flatMap(m => String(m.gm || '').split(';').map(s => s.trim()).filter(Boolean))
      )).sort();
      return { owners, gms, kam_confirmed: owners.length > 0 };
    };

    // Grouping product-group coverage by account (without using SkyGeni account_owner)
    const accountsMap = {};
    for (const r of data) {
      if (!accountsMap[r.account_name]) {
        const kamInfo = lookupKamOwners(r.account_name, r.country);
        accountsMap[r.account_name] = {
          account_name: r.account_name,
          region: r.region,
          country: r.country,
          bus: new Set(),
          product_groups: new Set(),
          owners: kamInfo.owners,
          gms: kamInfo.gms,
          kam_confirmed: kamInfo.kam_confirmed
        };
      }
      if (r.bu) accountsMap[r.account_name].bus.add(r.bu);
      if (r.product_group) accountsMap[r.account_name].product_groups.add(r.product_group);
    }

    let result = Object.values(accountsMap).map(a => ({
      ...a,
      bus: Array.from(a.bus),
      product_groups: Array.from(a.product_groups),
      product_group_count: a.product_groups.size
    }));

    if (user.role === 'kam') {
      result = result.filter(a => isAccountInKamScope(user, a.account_name, a.country));
    }

    res.status(200).json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
}
