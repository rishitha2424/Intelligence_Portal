import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import polylabel from 'polylabel';
import { fetchHealthData } from '../utils/healthApi';

import { getCountryKamInfo, getCountryRegionDisplay, resolveWebsiteCountryKey } from '../data/kamData';
import countriesGeoJson from '../data/countries_geo.json';

export const buildCountryTooltip = (name, countries) => {
  const v = name ? countries[name] : null;
  const label = name || '?';
  const kamInfo = name ? getCountryKamInfo(name) : { kam_text: 'Not verified', kams: [], gm_text: '', mapping_label: '', total_operators: 0 };
  const regionDisplay = (name ? getCountryRegionDisplay(name) : null) || (v ? `${v.region}${v.sub_region ? ' - ' + v.sub_region : ''}` : '');
  const hasKam = kamInfo.kams && kamInfo.kams.length > 0;
  const kamColor = hasKam ? '#2563eb' : '#d97706';

  let tip = `<strong>${label}</strong>`;
  tip += `<br><span style="color:${kamColor};font-weight:600">KAM: ${kamInfo.kam_text}</span>`;
  if (hasKam && kamInfo.gm_text) {
    tip += `<br><span style="color:var(--text-muted, #64748b);font-size:10px">GM: ${kamInfo.gm_text}</span>`;
  }
  if (kamInfo.total_operators > 0) {
    tip += `<br><span style="color:var(--text-muted, #64748b);font-size:10px">${kamInfo.mapping_label}</span>`;
  }
  if (regionDisplay) {
    tip += `<br><span style="color:var(--text-muted, #64748b)">${regionDisplay}</span>`;
  }
  if (v) {
    const opNames = v.operators ? v.operators.map(o => o.operator).join(', ') : '';
    const numOps = v.num_operators !== undefined ? v.num_operators : (v.operators ? v.operators.length : 0);
    tip += `<br>Operators (${numOps}): <strong>${opNames}</strong>`;
    if (v.cluster_name) {
      tip += `<br>Cluster: ${v.cluster_name}`;
    }
    if (v.stats?.avg_5g) {
      tip += `<br>5G: ${v.stats.avg_5g.toFixed(0)}%`;
    }
  }
  return tip;
};

const CLUSTER_COLORS = {
  'Frontier': '#E74C3C',
  'Emerging': '#F39C12',
  'Growth': '#1ABC9C',
  'Mature': '#4A90D9',
  'Advanced': '#9B59B6',
  'Mature & Saturated': '#9B59B6',
  'High Growth Exposed': '#F39C12',
  'Roaming Hub': '#1ABC9C',
  'Emerging Opportunity': '#2ECC71',
  'Regulatory Transition': '#7F8C8D',
  'Unknown': '#7F8C8D'
};

export default function MapComponent({
  countries,
  currentLens,
  activeRegion,
  selectedKam = null,
  kamCountries = [],
  onSelectCountry,
  theme
}) {
  const [globalHealthData, setGlobalHealthData] = useState(null);

  useEffect(() => {
    fetchHealthData().then(data => setGlobalHealthData(data)).catch(err => console.error("Failed to load health data for map:", err));
  }, []);
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const geojsonLayerRef = useRef(null);
  const tileLayerRef = useRef(null);
  const labelsLayerRef = useRef(null);

  // Helper colors
  const scoreToColor = (score, palette) => {
    if (score === null || score === undefined) return '#1e3054';
    const s = Math.max(0, Math.min(100, score));
    if (palette === 'fraud') {
      if (s < 20) return '#1ABC9C';
      if (s < 40) return '#F39C12';
      if (s < 60) return '#E67E22';
      if (s < 80) return '#E74C3C';
      return '#C0392B';
    }
    if (palette === 'heat') {
      if (s < 20) return '#1e3054';
      if (s < 40) return '#1A5276';
      if (s < 60) return '#2471A3';
      if (s < 80) return '#2980B9';
      return '#1ABC9C';
    }
    if (palette === 'arpu') {
      if (s < 25) return '#27AE60';
      if (s < 50) return '#F39C12';
      if (s < 75) return '#E67E22';
      return '#E74C3C';
    }
    return '#4A90D9';
  };

  const getCountryColor = (countryName, lens) => {
    if (lens === 'none') {
      return theme === 'light' ? '#94a3b8' : '#475569';
    }
    const v = countries[countryName];
    if (!v) return theme === 'light' ? '#cbd5e1' : '#1e2d4a';
    
    if (lens === 'health' && globalHealthData) {
      const normC = (c) => {
        if (!c) return '';
        const s = c.trim().toLowerCase();
        if (s === 'uae' || s.includes('united arab emirates')) return 'uae';
        if (s === 'usa' || s === 'united states' || s === 'united states of america') return 'usa';
        if (s === 'uk' || s === 'united kingdom') return 'uk';
        if (s === 'ivory coast' || s === "cote d'ivoire") return "cote d'ivoire";
        if (s === 'congo' || s === 'dr congo') return 'dr congo';
        return s;
      };
      const targetNorm = normC(countryName);

      // Find all operators in this country and average their health
      const countryHealths = globalHealthData.filter(h => h.country && normC(h.country) === targetNorm && h.health != null);
      if (countryHealths.length > 0) {
        const avgHealth = countryHealths.reduce((sum, h) => sum + parseFloat(h.health), 0) / countryHealths.length;
        // Re-use heatmap logic or green-to-red based on score
        if (avgHealth >= 80) return '#059669'; // Green
        if (avgHealth >= 60) return '#D97706'; // Amber
        return '#DC2626'; // Red
      }
      return theme === 'light' ? '#cbd5e1' : '#1e2d4a'; // no health data
    }
    switch (lens) {
      case 'cluster':
        return CLUSTER_COLORS[v.cluster_name] || '#4A90D9';
      case 'fraud': {
        const s = v.stats?.fraud_score || 3;
        const pct = ((s - 1) / 4) * 100;
        return scoreToColor(pct, 'fraud');
      }
      case 'fiveG': {
        const f = v.stats?.avg_5g || 0;
        return scoreToColor(f, 'heat');
      }
      case 'roaming': {
        const r = (((v.stats?.roaming_intensity || 3) - 1) / 4) * 100;
        return scoreToColor(r, 'heat');
      }
      case 'arpu': {
        const ap = v.radar?.arpu_pressure || 3;
        const pct = ((5 - ap) / 4) * 100;
        return scoreToColor(pct, 'arpu');
      }
      default:
        return CLUSTER_COLORS[v.cluster_name] || '#4A90D9';
    }
  };

  // Geojson NAME (often abbreviated) -> the key actually used in our data.
  const NAME_ALIASES = {
    'dem. rep. congo': 'DR Congo', 'democratic republic of the congo': 'DR Congo',
    'congo': 'Congo (Brazzaville)', 'republic of the congo': 'Congo (Brazzaville)',
    "côte d'ivoire": "Cote d'Ivoire", 'ivory coast': "Cote d'Ivoire",
    'central african rep.': 'Central African Republic',
    's. sudan': 'South Sudan', 'eq. guinea': 'Equatorial Guinea',
    'eswatini': 'Eswatini', 'swaziland': 'Eswatini',
    'são tomé and principe': 'Sao Tome and Principe', 'são tomé and príncipe': 'Sao Tome and Principe',
    'russia': 'Russia', 'russian federation': 'Russia',
    'united states of america': 'United States', 'united states': 'United States',
    'czechia': 'Czech Republic', 'czech rep.': 'Czech Republic',
    'bosnia and herz.': 'Bosnia and Herzegovina', 'dominican rep.': 'Dominican Republic',
    'south korea': 'South Korea', 'republic of korea': 'South Korea',
    'north korea': 'North Korea', 'dem. rep. korea': 'North Korea',
    'macedonia': 'North Macedonia', 'lao pdr': 'Laos', 'burma': 'Myanmar',
    'viet nam': 'Vietnam', 'united republic of tanzania': 'Tanzania',
    'w. sahara': 'Western Sahara', 'solomon is.': 'Solomon Islands',
  };

  const resolveKey = (raw) => {
    if (!raw) return null;
    if (countries[raw]) return raw;
    const up = raw.toUpperCase();
    if (countries[up]) return up;
    for (const key of Object.keys(countries)) {
      if (key.toUpperCase() === up) return key;
    }
    const alias = NAME_ALIASES[raw.toLowerCase().trim()];
    if (alias) {
      if (countries[alias]) return alias;
      for (const key of Object.keys(countries)) {
        if (key.toUpperCase() === alias.toUpperCase()) return key;
      }
    }
    return null;
  };

  const findCountryName = (props) => {
    const candidates = [props.NAME, props.ADMIN, props.NAME_LONG, props.SOVEREIGNT, props.NAME_EN, props.BRK_NAME];
    for (const c of candidates) {
      const k = resolveKey(c);
      if (k) return k;
    }
    return null;
  };

  const styleFeature = (feature) => {
    const name = findCountryName(feature.properties);
    const hasData = !!name && !!countries[name];

    // If a KAM is selected, highlight only that KAM's countries
    if (selectedKam) {
      const isKamCountry = !!name && kamCountries && kamCountries.some(c => {
        if (!c) return false;
        const resolved = resolveWebsiteCountryKey(c);
        if (resolved && resolved.toLowerCase() === name.toLowerCase().trim()) return true;
        const cLower = c.toLowerCase().trim();
        const nLower = name.toLowerCase().trim();
        if (cLower === nLower) return true;
        if (NAME_ALIASES[cLower] && NAME_ALIASES[cLower].toLowerCase() === nLower) return true;
        if (NAME_ALIASES[nLower] && NAME_ALIASES[nLower].toLowerCase() === cLower) return true;
        if ((cLower === 'uk' || cLower === 'united kingdom') && (nLower === 'uk' || nLower === 'united kingdom')) return true;
        if ((cLower === 'usa' || cLower === 'united states') && (nLower === 'usa' || nLower === 'united states')) return true;
        if ((cLower === 'ivory coast' || cLower === "cote d'ivoire") && (nLower === 'ivory coast' || nLower === "cote d'ivoire")) return true;
        if ((cLower === 'congo' || cLower === 'congo (brazzaville)') && (nLower === 'congo' || nLower === 'congo (brazzaville)')) return true;
        return false;
      });
      if (isKamCountry) {
        return {
          fillColor: '#2563eb', // Prominent highlight color
          fillOpacity: 0.88,
          color: '#ffffff',
          weight: 1.5,
          opacity: 1
        };
      } else {
        return {
          fillColor: theme === 'light' ? '#e2e8f0' : '#1e293b',
          fillOpacity: 0.12,
          color: theme === 'light' ? '#cbd5e1' : '#334155',
          weight: 0.5,
          opacity: 0.4
        };
      }
    }

    const color = name ? getCountryColor(name, currentLens) : (theme === 'light' ? '#cbd5e1' : '#1e2d4a');

    // Determine region dimming
    let opacity = hasData ? 0.75 : 0.15;
    if (hasData && activeRegion !== 'all') {
      const v = countries[name];
      if (v.region !== activeRegion && !v.region.startsWith(activeRegion)) {
        opacity = 0.1;
      } else {
        opacity = 0.85;
      }
    }

    return {
      fillColor: color,
      fillOpacity: opacity,
      color: hasData ? (theme === 'light' ? '#64748b88' : '#ffffff22') : (theme === 'light' ? '#e2e8f0' : '#1e3054'),
      weight: 0.5,
      opacity: 1
    };
  };

  // 1. Initialize Map
  useEffect(() => {
    if (!mapRef.current) return;
    let isMounted = true;

    const map = L.map(mapRef.current, {
      center: [20, 10],
      zoom: 2.5,
      zoomControl: true,
      attributionControl: false,
      minZoom: 1.5,
      maxZoom: 8,
      preferCanvas: true
    });

    mapInstanceRef.current = map;

    // Use Esri Light Gray Base (clean, no labels, very similar to Carto Positron)
    const tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
    
    const tileLayer = L.tileLayer(tileUrl, {
      maxZoom: 16,
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
    }).addTo(map);

    tileLayerRef.current = tileLayer;

    map.createPane('labels');
    map.getPane('labels').style.zIndex = 450;
    map.getPane('labels').style.pointerEvents = 'none';

    // No raster label layer - all labels are custom HTML from GeoJSON
    const labelsLayer = null;

    labelsLayerRef.current = labelsLayer;

    // Render GeoJSON layer
    const initGeoJsonLayer = (geo) => {
      if (!isMounted) return;

      const ACRONYMS = new Set(['DR', 'UAE', 'USA', 'UK', 'PNG', 'CAR']);
      const LOWER_WORDS = new Set(['and', 'of', 'the', 'in']);
      const toTitleCaseLabel = (raw) => {
        if (!raw) return '';
        if (raw !== raw.toUpperCase()) return raw;
        return raw
          .toLowerCase()
          .split(/\s+/)
          .map((w, idx) => {
            const up = w.toUpperCase();
            if (ACRONYMS.has(up)) return up;
            if (idx > 0 && LOWER_WORDS.has(w)) return w;
            return w.charAt(0).toUpperCase() + w.slice(1);
          })
          .join(' ');
      };

      const MANUAL_OFFSETS = {
        norway: [61.2, 8.5],
        fiji: [-17.8, 178.0],
        croatia: [45.5, 16.2]
      };

      const ringArea = (ring) => {
        if (!ring || ring.length < 3) return 0;
        let a = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
        }
        return Math.abs(a * 0.5);
      };

      const getCountryLabelLatLng = (feature, name, featureLayer) => {
        const override = MANUAL_OFFSETS[name.toLowerCase()];
        if (override) return override;
        const geom = feature.geometry;
        if (geom && (geom.type === 'Polygon' || geom.type === 'MultiPolygon')) {
          const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
          let bestPoly = null;
          let bestArea = -1;
          for (const poly of polys) {
            const area = poly && poly[0] ? ringArea(poly[0]) : 0;
            if (area > bestArea) {
              bestArea = area;
              bestPoly = poly;
            }
          }
          if (bestPoly) {
            const [lng, lat] = polylabel(bestPoly, 0.1);
            if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
          }
        }
        const c = featureLayer.getBounds().getCenter();
        return [c.lat, c.lng];
      };

      // Add static continent labels
      const continents = [
        { name: 'EUROPE', coords: [50.0, 15.0] },
        { name: 'ASIA', coords: [45.0, 80.0] },
        { name: 'AFRICA', coords: [10.0, 20.0] },
        { name: 'NORTH AMERICA', coords: [45.0, -100.0] },
        { name: 'SOUTH AMERICA', coords: [-15.0, -60.0] },
        { name: 'OCEANIA', coords: [-25.0, 135.0] }
      ];

      const labelsGroup = L.layerGroup([], { pane: 'labels' }).addTo(map);
      const countryCandidates = [];
      const seenNames = new Set();

      const layer = L.geoJSON(geo, {
        style: styleFeature,
        onEachFeature: (feature, featureLayer) => {
          const name = findCountryName(feature.properties);
          const v = name ? countries[name] : null;

          featureLayer.on({
            mouseover: (e) => {
              const l = e.target;
              const tip = buildCountryTooltip(name, countries);
              l.bindTooltip(tip, {
                className: 'custom-tooltip',
                sticky: true
              }).openTooltip();
            },
            mouseout: () => { },
            click: () => {
              if (v) onSelectCountry(name);
            }
          });

          if (name && !seenNames.has(name)) {
            seenNames.add(name);
            const displayLabel = toTitleCaseLabel(name);
            const [lat, lng] = getCountryLabelLatLng(feature, name, featureLayer);
            const geom = feature.geometry;
            let maxArea = 0;
            if (geom && (geom.type === 'Polygon' || geom.type === 'MultiPolygon')) {
              const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
              for (const p of polys) {
                if (p && p[0]) maxArea += ringArea(p[0]);
              }
            }
            countryCandidates.push({ displayLabel, lat, lng, area: maxArea });
          }
        }
      }).addTo(map);

      // Sort by area descending so major countries take priority in dense regions
      countryCandidates.sort((a, b) => b.area - a.area);
      geojsonLayerRef.current = layer;

      const updateLabels = () => {
        if (!isMounted || !mapInstanceRef.current) return;
        labelsGroup.clearLayers();
        const placedBoxes = [];
        const pad = 2.5;
        const overlapsPlaced = (box) =>
          placedBoxes.some(b => !(box.r < b.l || box.l > b.r || box.b < b.t || box.t > b.b));
        const makeBox = (cx, cy, bw, bh) => ({
          l: cx - bw / 2 - pad,
          r: cx + bw / 2 + pad,
          t: cy - bh / 2 - pad,
          b: cy + bh / 2 + pad
        });

        // 1. Place continent headings first so country labels never overlap them
        continents.forEach(c => {
          const pt = map.latLngToContainerPoint(c.coords);
          const w = c.name.length * 10.5;
          placedBoxes.push(makeBox(pt.x, pt.y, w, 18));
          L.marker(c.coords, {
            icon: L.divIcon({
              className: 'continent-label',
              html: `<span>${c.name}</span>`,
              iconSize: [150, 24],
              iconAnchor: [75, 12]
            }),
            interactive: false,
            pane: 'labels'
          }).addTo(labelsGroup);
        });

        // 2. Place country labels with nudging; hide lower-priority overlaps until zoomed in
        const nudges = [[0, 0], [0, -9], [0, 9], [-12, 0], [12, 0], [-10, -7], [10, -7], [-10, 7], [10, 7]];
        for (const item of countryCandidates) {
          const pt = map.latLngToContainerPoint([item.lat, item.lng]);
          const w = item.displayLabel.length * 6.5;
          let placed = false;

          for (const [dx, dy] of nudges) {
            const box = makeBox(pt.x + dx, pt.y + dy, w, 13);
            if (!overlapsPlaced(box)) {
              placedBoxes.push(box);
              const pos = dx === 0 && dy === 0 ? [item.lat, item.lng] : map.containerPointToLatLng([pt.x + dx, pt.y + dy]);
              L.marker(pos, {
                icon: L.divIcon({
                  className: 'country-label',
                  html: `<span>${item.displayLabel}</span>`,
                  iconSize: [100, 18],
                  iconAnchor: [50, 9]
                }),
                interactive: false,
                pane: 'labels'
              }).addTo(labelsGroup);
              placed = true;
              break;
            }
          }
          if (!placed) {
            // Try compact 9px size before deferring to deeper zoom
            const cBox = makeBox(pt.x, pt.y, item.displayLabel.length * 5.4, 11);
            if (!overlapsPlaced(cBox)) {
              placedBoxes.push(cBox);
              L.marker([item.lat, item.lng], {
                icon: L.divIcon({
                  className: 'country-label country-label--compact',
                  html: `<span>${item.displayLabel}</span>`,
                  iconSize: [90, 16],
                  iconAnchor: [45, 8]
                }),
                interactive: false,
                pane: 'labels'
              }).addTo(labelsGroup);
            }
          }
        }
      };

      updateLabels();
      map.on('zoomend', updateLabels);
      map.on('moveend', updateLabels);
    };

    const renderFallbackCircles = () => {
      if (!isMounted) return;
      Object.entries(countries).forEach(([name, v]) => {
        if (!v.lat || !v.lng) return;
        const color = getCountryColor(name, currentLens);
        const radius = Math.max(4, Math.min(12, (v.num_operators || 1) * 2));
        const marker = L.circleMarker([v.lat, v.lng], {
          radius,
          fillColor: color,
          fillOpacity: 0.8,
          color: theme === 'light' ? '#64748b44' : '#ffffff22',
          weight: 0.5
        }).addTo(map);

        marker.on('click', () => onSelectCountry(name));
        const tip = buildCountryTooltip(name, countries);
        marker.bindTooltip(tip, {
          className: 'custom-tooltip',
          sticky: true
        });
      });
    };

    // Load GeoJSON locally from bundled JSON or public local path
    if (countriesGeoJson && countriesGeoJson.features) {
      try {
        initGeoJsonLayer(countriesGeoJson);
      } catch (err) {
        console.error('GeoJSON render error, falling back to local fetch:', err);
        fetch('/data/countries.geojson')
          .then(r => r.json())
          .then(geo => initGeoJsonLayer(geo))
          .catch(() => renderFallbackCircles());
      }
    } else {
      fetch('/data/countries.geojson')
        .then(r => r.json())
        .then(geo => initGeoJsonLayer(geo))
        .catch(() => renderFallbackCircles());
    }

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // 2. React to Theme Swapping
  useEffect(() => {
    if (!mapInstanceRef.current || !tileLayerRef.current) return;

    // Remove old base layer
    mapInstanceRef.current.removeLayer(tileLayerRef.current);
    // Remove old labels layer if present
    if (labelsLayerRef.current) {
      mapInstanceRef.current.removeLayer(labelsLayerRef.current);
    }

    // Use Esri Light Gray Base (clean, no labels, very similar to Carto Positron)
    const tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
    
    const tileLayer = L.tileLayer(tileUrl, {
      maxZoom: 16,
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ'
    }).addTo(mapInstanceRef.current);

    tileLayerRef.current = tileLayer;

    // No raster label layer - all labels are custom HTML
    if (labelsLayerRef.current) {
      mapInstanceRef.current.removeLayer(labelsLayerRef.current);
    }
    labelsLayerRef.current = null;

    // Refresh geojson styles
    if (geojsonLayerRef.current) {
      geojsonLayerRef.current.setStyle(styleFeature);
    }
  }, [theme]);

  // 3. React to Lens, Region, and KAM Filter Changes
  useEffect(() => {
    if (geojsonLayerRef.current) {
      geojsonLayerRef.current.setStyle(styleFeature);
    }

    // If KAM is selected, zoom map to KAM's countries
    if (mapInstanceRef.current && selectedKam && kamCountries && kamCountries.length > 0) {
      const bounds = L.latLngBounds();
      let hasBounds = false;

      // Try bounds from GeoJSON features first
      if (geojsonLayerRef.current) {
        geojsonLayerRef.current.eachLayer(layer => {
          if (layer.feature && layer.feature.properties) {
            const name = findCountryName(layer.feature.properties);
            const matchedKamCountry = name && kamCountries.some(c => {
              const r = resolveWebsiteCountryKey(c);
              return (r && r.toLowerCase() === name.toLowerCase()) || String(c).toLowerCase() === name.toLowerCase();
            });
            if (matchedKamCountry && layer.getBounds) {
              bounds.extend(layer.getBounds());
              hasBounds = true;
            }
          }
        });
      }

      // Fallback or complement with countries[name].lat / lng
      if (!hasBounds) {
        kamCountries.forEach(cName => {
          const cData = countries[cName];
          if (cData && cData.lat && cData.lng) {
            bounds.extend([cData.lat, cData.lng]);
            hasBounds = true;
          }
        });
      }

      if (hasBounds && bounds.isValid()) {
        mapInstanceRef.current.fitBounds(bounds, {
          padding: [50, 50],
          maxZoom: 5,
          animate: true,
          duration: 0.8
        });
      }
    } else if (mapInstanceRef.current && !selectedKam) {
      if (activeRegion !== 'all') {
        const regionBounds = {
          'MENA': [[10, -10], [50, 80]],
          'Europe': [[35, -10], [72, 40]],
          'APAC': [[-45, 60], [55, 180]],
          'LATAM': [[-60, -145], [75, -30]],
          'Africa': [[-35, -20], [38, 52]]
        };
        if (regionBounds[activeRegion]) {
          mapInstanceRef.current.fitBounds(regionBounds[activeRegion]);
        }
      } else {
        mapInstanceRef.current.setView([20, 10], 2.5);
      }
    }

    if (mapInstanceRef.current) {
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 250);
    }
  }, [currentLens, activeRegion, selectedKam, kamCountries]);

  return <div id="map" ref={mapRef} style={{ height: '100%', width: '100%' }}></div>;
}
