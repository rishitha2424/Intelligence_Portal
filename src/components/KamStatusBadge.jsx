import React from 'react';
import { UNMAPPED_TOOLTIP_TEXT } from '../data/kamData';

/**
 * Small round status dot for operator KAM confirmation:
 * - Blue: Confirmed in KAM data
 * - Amber: Not verified (never red)
 */
export function KamDot({ confirmed, confirmNote = '', size = 8 }) {
  const title = confirmed
    ? (confirmNote ? `Confirmed in KAM master — ${confirmNote}` : 'Confirmed in KAM master')
    : UNMAPPED_TOOLTIP_TEXT;

  return (
    <span
      className={`kam-dot ${confirmed ? 'kam-dot-confirmed' : 'kam-dot-unmapped'}`}
      style={size !== 8 ? { width: `${size}px`, height: `${size}px`, minWidth: `${size}px` } : undefined}
      title={title}
      aria-label={title}
    />
  );
}

/**
 * Reusable legend showing Confirmed vs Not verified counts.
 */
export function KamLegend({ confirmedCount, unmappedCount, compact = false }) {
  return (
    <div className="kam-legend" style={compact ? { gap: '8px', fontSize: '9.5px' } : undefined}>
      <span className="kam-legend-item" title="Operator matched in KAM data">
        <span className="kam-dot kam-dot-confirmed" />
        <span>
          Confirmed in KAM data{typeof confirmedCount === 'number' ? ` (${confirmedCount})` : ''}
        </span>
      </span>
      <span className="kam-legend-item" title={UNMAPPED_TOOLTIP_TEXT}>
        <span className="kam-dot kam-dot-unmapped" />
        <span>
          Not verified{typeof unmappedCount === 'number' ? ` (${unmappedCount})` : ''}
        </span>
      </span>
    </div>
  );
}
