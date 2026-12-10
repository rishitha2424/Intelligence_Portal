export function exportReport(currentCountry, countryData, metadata, selectedOperator = null) {
  if (!currentCountry || !countryData) {
    alert('Please select a country first to export its report.');
    return;
  }
  const v = countryData;
  const date = new Date().toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric'});
  const targetOp = selectedOperator;
  const filteredOperators = targetOp 
    ? v.operators.filter(op => op.operator.toLowerCase().includes(targetOp.toLowerCase()) || targetOp.toLowerCase().includes(op.operator.toLowerCase()))
    : v.operators;
  const opsToRender = (filteredOperators && filteredOperators.length > 0) ? filteredOperators : v.operators;

  const printWin = window.open('', '_blank');
  printWin.document.write(`<!DOCTYPE html><html><head>
    <title>Mobileum Intelligence Report — ${currentCountry}${targetOp ? ' (' + targetOp + ')' : ''}</title>
    <style>
      body{font-family:Arial,sans-serif;margin:30px;color:#111;line-height:1.5}
      h1{color:#1d4ed8;font-size:20px}h2{color:#2563eb;font-size:14px;margin-top:20px;border-bottom:1px solid #ddd;padding-bottom:4px}
      table{width:100%;border-collapse:collapse;margin-top:10px;font-size:12px}
      th{background:#1d4ed8;color:#fff;padding:6px 10px;text-align:left}
      td{padding:6px 10px;border-bottom:1px solid #eee}
      .kpi{display:inline-block;background:#f0f6ff;border:1px solid #ddd;border-radius:6px;padding:8px 12px;margin:4px;min-width:120px}
      .kpi-label{font-size:9px;color:#666;text-transform:uppercase}
      .kpi-value{font-size:18px;font-weight:700;color:#1d4ed8}
      .top-badge{background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:8px 12px;margin-top:10px}
      .footer{margin-top:30px;font-size:10px;color:#999;border-top:1px solid #ddd;padding-top:10px}
      .highlight-row{background:#eff6ff;font-weight:bold}
    </style></head><body>
    <h1>🌐 Mobileum Global Telecom Intelligence Report</h1>
    <p style="color:#666;font-size:12px">Generated: ${date} | Confidential ${targetOp ? ' | Filtered for Operator: ' + targetOp : ''}</p>
    <h2>${getFlagEmoji(v.iso)} ${currentCountry} — ${v.region}${v.sub_region ? ' / ' + v.sub_region : ''}${targetOp ? ' (' + targetOp + ')' : ''}</h2>
    <div>
      <div class="kpi"><div class="kpi-label">Population</div><div class="kpi-value">${v.population_mln !== null && v.population_mln !== undefined ? v.population_mln.toFixed(1) + 'M' : 'n/a'}</div></div>
      <div class="kpi"><div class="kpi-label">Mobile Subscribers</div><div class="kpi-value">${v.mobile_users_mln !== null && v.mobile_users_mln !== undefined ? v.mobile_users_mln.toFixed(1) + 'M' : 'n/a'}</div></div>
      <div class="kpi"><div class="kpi-label">Mobile Penetration</div><div class="kpi-value">${v.mobile_penetration_pct !== null && v.mobile_penetration_pct !== undefined ? v.mobile_penetration_pct.toFixed(1) + '%' : 'n/a'}</div></div>
      <div class="kpi"><div class="kpi-label">GDP Growth</div><div class="kpi-value">${v.gdp_growth_pct !== null && v.gdp_growth_pct !== undefined ? v.gdp_growth_pct.toFixed(1) + '%' : 'n/a'}</div></div>
      <div class="kpi"><div class="kpi-label">5G Avg</div><div class="kpi-value">${v.stats?.avg_5g !== null && v.stats?.avg_5g !== undefined ? v.stats.avg_5g.toFixed(0) + '%' : 'n/a'}</div></div>
      <div class="kpi"><div class="kpi-label">Avg Age</div><div class="kpi-value">${v.avg_age !== null && v.avg_age !== undefined ? v.avg_age.toFixed(1) + ' yrs' : 'n/a'}</div></div>
    </div>
    <h2>Operators (${opsToRender.length}${targetOp ? ' Filtered' : ''})</h2>
    <table><tr><th>Operator</th><th>Subs (M)</th><th>Market Share</th><th>5G %</th><th>Revenue Trend</th><th>Profitability</th></tr>
    ${opsToRender.map(op => {
      const isSel = targetOp && op.operator.toLowerCase().includes(targetOp.toLowerCase());
      return `<tr class="${isSel ? 'highlight-row' : ''}"><td>${op.operator}</td><td>${op.sub_base_mln||'—'}</td><td>${op.market_share_pct||'—'}%</td><td>${op.fiveG_pct||'—'}%</td><td>${op.revenue_growth||'—'}</td><td>${op.profitability||'—'}</td></tr>`;
    }).join('')}
    </table>
    <h2>Top Mobileum Recommendations</h2>
    ${v.product_ranking?.slice(0,5).map((p,i) => `
      <div class="top-badge" style="${i===0?'':'background:#f9fafb;border-color:#ddd;'}">
        <strong>#${i+1} ${p.product}</strong> — Score: ${p.score}/100<br>
        <span style="font-size:11px;color:#555">${p.reason}</span>
      </div>`).join('')}
    <h2>Market Cluster</h2>
    <p><strong>${v.cluster_name}</strong><br>${v.cluster_play || ''}</p>
    ${v.anomaly_text ? `<h2>Statistical Anomaly</h2><p style="background:#fffbeb;padding:8px;border-left:3px solid #f59e0b">${v.anomaly_text}</p>` : ''}
    <div class="footer">
      <strong>Data Sources:</strong> ${metadata.data_sources?.join(' | ') || ''}<br>
      Mobileum Global Telecom Intelligence Platform · ${date}
    </div>
    </body></html>`);
  printWin.document.close();
  printWin.print();
}

const ISO3_TO_ISO2 = {
  AFG: 'af', ALB: 'al', DZA: 'dz', AND: 'ad', AGO: 'ao', ARG: 'ar', ARM: 'am', AUS: 'au', AUT: 'at', AZE: 'az',
  BHS: 'bs', BHR: 'bh', BGD: 'bd', BRB: 'bb', BLR: 'by', BEL: 'be', BLZ: 'bz', BEN: 'bj', BTN: 'bt', BOL: 'bo',
  BIH: 'ba', BWA: 'bw', BRA: 'br', BRN: 'bn', BGR: 'bg', BFA: 'bf', BDI: 'bi', KHM: 'kh', CMR: 'cm', CAN: 'ca',
  CPV: 'cv', CAF: 'cf', TCD: 'td', CHL: 'cl', CHN: 'cn', COL: 'co', COM: 'km', COG: 'cg', COD: 'cd', CRI: 'cr',
  CIV: 'ci', HRV: 'hr', CUB: 'cu', CYP: 'cy', CZE: 'cz', DNK: 'dk', DJI: 'dj', DMA: 'dm', DOM: 'do', ECU: 'ec',
  EGY: 'eg', SLV: 'sv', GNQ: 'gq', ERI: 'er', EST: 'ee', SWZ: 'sz', ETH: 'et', FJI: 'fj', FIN: 'fi', FRA: 'fr',
  GAB: 'ga', GMB: 'gm', GEO: 'ge', DEU: 'de', GHA: 'gh', GRC: 'gr', GRD: 'gd', GTM: 'gt', GIN: 'gn', GNB: 'gw',
  GUY: 'gy', HTI: 'ht', HND: 'hn', HUN: 'hu', ISL: 'is', IND: 'in', IDN: 'id', IRN: 'ir', IRQ: 'iq', IRL: 'ie',
  ISR: 'il', ITA: 'it', JAM: 'jm', JPN: 'jp', JOR: 'jo', KAZ: 'kz', KEN: 'ke', KIR: 'ki', PRK: 'kp', KOR: 'kr',
  KWT: 'kw', KGZ: 'kg', LAO: 'la', LVA: 'lv', LBN: 'lb', LSO: 'ls', LBR: 'lr', LBY: 'ly', LIE: 'li', LTU: 'lt',
  LUX: 'lu', MKD: 'mk', MDG: 'mg', MWI: 'mw', MYS: 'my', MDV: 'mv', MLI: 'ml', MLT: 'mt', MHL: 'mh', MRT: 'mr',
  MUS: 'mu', MEX: 'mx', FSM: 'fm', MDA: 'md', MCO: 'mc', MNG: 'mn', MNE: 'me', MAR: 'ma', MOZ: 'mz', MMR: 'mm',
  NAM: 'na', NRU: 'nr', NPL: 'np', NLD: 'nl', NZL: 'nz', NIC: 'ni', NER: 'ne', NGA: 'ng', NOR: 'no', OMN: 'om',
  PAK: 'pk', PLW: 'pw', PSE: 'ps', PAN: 'pa', PNG: 'pg', PRY: 'py', PER: 'pe', PHL: 'ph', POL: 'pl', PRT: 'pt',
  QAT: 'qa', ROU: 'ro', RUS: 'ru', RWA: 'rw', KNA: 'kn', LCA: 'lc', VCT: 'vc', WSM: 'ws', SMR: 'sm', STP: 'st',
  SAU: 'sa', SEN: 'sn', SRB: 'rs', SYC: 'sc', SLE: 'sl', SGP: 'sg', SVK: 'sk', SVN: 'si', SLB: 'sb', SOM: 'so',
  ZAF: 'za', SSD: 'ss', ESP: 'es', LKA: 'lk', SDN: 'sd', SUR: 'sr', SWE: 'se', CHE: 'ch', SYR: 'sy', TWN: 'tw',
  TJK: 'tj', TZA: 'tz', THA: 'th', TLS: 'tl', TGO: 'tg', TON: 'to', TTO: 'tt', TUN: 'tn', TUR: 'tr', TKM: 'tm',
  TUV: 'tv', UGA: 'ug', UKR: 'ua', ARE: 'ae', GBR: 'gb', USA: 'us', URY: 'uy', UZB: 'uz', VUT: 'vu', VEN: 've',
  VNM: 'vn', YEM: 'ye', ZMB: 'zm', ZWE: 'zw', XKX: 'xk'
};

export function getFlagImgUrl(iso) {
  if (!iso || iso === 'UNK') return null;
  const code = (iso.length === 2 ? iso : ISO3_TO_ISO2[iso.toUpperCase()]) || iso.toLowerCase();
  return `https://flagcdn.com/w40/${code.toLowerCase()}.png`;
}

export function getFlagEmoji(iso) {
  if (!iso || iso === 'UNK') return '🌐';
  const iso2 = (iso.length === 2 ? iso : ISO3_TO_ISO2[iso.toUpperCase()]) || null;
  if (iso2 && iso2.length === 2) {
    const codePoints = iso2
      .toUpperCase()
      .split('')
      .map(char => 127397 + char.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  }
  return '🌐';
}

function escapeHtmlSafe(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportHealthAnalyticsPDF({
  summary,
  customers = [],
  reportSections = {},
  chartImages = {},
  filterSummary = 'All Customers',
  showSampleBadge = true
}) {
  const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const renderBullets = (items = []) => (items.length
    ? `<ul>${items.map(t => `<li>${escapeHtmlSafe(t)}</li>`).join('')}</ul>`
    : '<p style="color:#64748b">No notable items in current filter.</p>');

  const imgBlock = (key, caption) => {
    const src = chartImages?.[key];
    if (!src) return '';
    return `<div class="chart-box"><img src="${src}" alt="${escapeHtmlSafe(caption)}" /><div class="chart-cap">${escapeHtmlSafe(caption)}</div></div>`;
  };

  const html = `<!DOCTYPE html><html><head>
    <title>Customer Health Executive Report — ${escapeHtmlSafe(dateStr)}</title>
    <style>
      body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:28px;color:#0f172a;line-height:1.5}
      .hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1d4ed8;padding-bottom:12px;margin-bottom:16px}
      h1{margin:0;color:#1d4ed8;font-size:21px}
      .sub{font-size:12px;color:#475569;margin-top:4px}
      .sample{display:inline-block;background:#fef3c7;border:1px solid #f59e0b;color:#b45309;font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px}
      .kpi-row{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:16px 0}
      .kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px}
      .kpi-l{font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700}
      .kpi-v{font-size:19px;font-weight:800;color:#0f172a;margin-top:2px}
      .sec{margin-top:20px;page-break-inside:avoid;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px}
      .sec h2{margin:0 0 8px;color:#1d4ed8;font-size:15px;border-bottom:1px solid #e2e8f0;padding-bottom:5px}
      ul{margin:6px 0 10px 18px;padding:0;font-size:12.5px}
      li{margin-bottom:4px}
      .charts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px}
      .chart-box{border:1px solid #e2e8f0;border-radius:8px;padding:8px;background:#fff;text-align:center}
      .chart-box img{max-width:100%;max-height:220px;object-fit:contain}
      .chart-cap{font-size:10.5px;color:#64748b;margin-top:4px}
      table{width:100%;border-collapse:collapse;margin-top:10px;font-size:11.5px}
      th{background:#f1f5f9;text-align:left;padding:6px 8px;border-bottom:1px solid #cbd5e1}
      td{padding:6px 8px;border-bottom:1px solid #e2e8f0}
      .footer{margin-top:24px;font-size:10.5px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px}
      @media print { body{margin:16px} }
    </style></head><body>
    <div class="hdr">
      <div>
        <h1>Mobileum Customer Health — Executive Report</h1>
        <div class="sub">Generated: ${escapeHtmlSafe(dateStr)} | Scope: ${escapeHtmlSafe(filterSummary)} (${customers.length} customers)</div>
      </div>
      ${showSampleBadge ? '<span class="sample">Sample data (development dataset)</span>' : ''}
    </div>
    <div class="kpi-row">
      <div class="kpi"><div class="kpi-l">Portfolio Health (Wtd)</div><div class="kpi-v">${summary?.weightedHealth?.toFixed(1) ?? '—'}</div></div>
      <div class="kpi"><div class="kpi-l">Green / Amber / Red</div><div class="kpi-v">${summary?.statusCounts?.Green || 0} / ${summary?.statusCounts?.Amber || 0} / ${summary?.statusCounts?.Red || 0}</div></div>
      <div class="kpi"><div class="kpi-l">Total 2025 Revenue</div><div class="kpi-v">$${((summary?.totalRevenue || 0) / 1e9).toFixed(2)}B</div></div>
      <div class="kpi"><div class="kpi-l">Revenue at Risk</div><div class="kpi-v">$${((summary?.revenueAtRisk || 0) / 1e9).toFixed(2)}B (${summary?.revenueAtRiskPct?.toFixed(1) ?? 0}%)</div></div>
      <div class="kpi"><div class="kpi-l">Lowest Customer</div><div class="kpi-v" style="font-size:14px">${escapeHtmlSafe(summary?.lowestScoreCustomer?.customer_name || '—')} (${summary?.lowestScoreCustomer?.health?.toFixed(1) ?? '—'})</div></div>
    </div>
    <div class="sec">
      <h2>1. Customer Summary</h2>
      ${renderBullets(reportSections.customer || [])}
      <div class="charts">${imgBlock('statusDonut', 'Status Distribution')}${imgBlock('revVsHealth', 'Revenue vs Health Quadrants')}</div>
    </div>
    <div class="sec">
      <h2>2. Behavior &amp; Delivery Summary</h2>
      ${renderBullets(reportSections.behavior || [])}
      <div class="charts">${imgBlock('pareto', 'Where We Lose Points (Pareto)')}${imgBlock('supportDelivery', 'Support & Delivery Pressure')}</div>
    </div>
    <div class="sec">
      <h2>3. Financial Summary</h2>
      ${renderBullets(reportSections.financial || [])}
      <div class="charts">${imgBlock('finRevenue', 'Recurring vs Non-Recurring Revenue')}${imgBlock('finDiverging', 'Bookings & Pipeline YoY Momentum')}</div>
    </div>
    <div class="sec">
      <h2>4. Sentiment &amp; Sales Summary</h2>
      ${renderBullets(reportSections.sentiment || [])}
      <div class="charts">${imgBlock('pillarStack', 'Customer Health by Pillar')}${imgBlock('buMix', 'Health & Revenue by Business Unit')}</div>
    </div>
    <div class="footer">
      Mobileum Intelligence Portal · Customer Health Analytics · ${escapeHtmlSafe(dateStr)}
      ${showSampleBadge ? ' · Sample data banner active (development health.xlsx dataset).' : ''}
    </div>
  </body></html>`;

  const printWin = window.open('', '_blank');
  if (printWin) {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    setTimeout(() => {
      try { printWin.print(); } catch {}
    }, 300);
    return true;
  }
  // Fallback if browser blocks popups: download printable HTML file
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Mobileum_Customer_Health_Report.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
