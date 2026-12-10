import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

/**
 * Reusable Chart.js wrapper with theme-aware defaults and optional canvas snapshot callback
 * for PPT / PDF report exports.
 */
export default function AnalyticsChart({
  chartId,
  type,
  data,
  options = {},
  plugins = [],
  theme = 'light',
  height = 280,
  onRegisterCanvas = null,
  ariaLabel = 'Analytics chart'
}) {
  const canvasRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (onRegisterCanvas && chartId) {
      onRegisterCanvas(chartId, canvas);
    }

    if (instanceRef.current) {
      instanceRef.current.destroy();
      instanceRef.current = null;
    }

    const isDark = theme === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.92)';

    const baseScales = options.scales ? { ...options.scales } : {};
    if (type !== 'doughnut' && type !== 'pie') {
      for (const axisKey of Object.keys(baseScales)) {
        const ax = baseScales[axisKey] || {};
        baseScales[axisKey] = {
          ...ax,
          ticks: {
            color: textColor,
            font: { size: 10.5 },
            ...(ax.ticks || {})
          },
          grid: {
            color: gridColor,
            ...(ax.grid || {})
          },
          title: ax.title
            ? {
                color: textColor,
                font: { size: 11, weight: '600' },
                ...ax.title
              }
            : undefined
        };
      }
    }

    const mergedOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      ...options,
      scales: Object.keys(baseScales).length > 0 ? baseScales : options.scales,
      plugins: {
        legend: {
          labels: {
            color: textColor,
            font: { size: 11 },
            boxWidth: 12,
            ...(options.plugins?.legend?.labels || {})
          },
          ...(options.plugins?.legend || {})
        },
        tooltip: {
          backgroundColor: tooltipBg,
          titleColor: '#f8fafc',
          bodyColor: '#e2e8f0',
          padding: 10,
          cornerRadius: 6,
          ...(options.plugins?.tooltip || {})
        },
        ...(options.plugins || {})
      }
    };

    instanceRef.current = new Chart(canvas, {
      type,
      data,
      options: mergedOptions,
      plugins
    });

    return () => {
      if (instanceRef.current) {
        instanceRef.current.destroy();
        instanceRef.current = null;
      }
    };
  }, [chartId, type, data, options, plugins, theme, onRegisterCanvas]);

  return (
    <div style={{ position: 'relative', width: '100%', height: `${height}px` }}>
      <canvas ref={canvasRef} id={chartId} role="img" aria-label={ariaLabel} />
    </div>
  );
}
