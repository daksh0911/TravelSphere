import { ChevronDown, Globe } from 'lucide-react';
import { useCurrency } from '../../context/useCurrency';

/**
 * Compact currency selector for dashboard headers, synced with global CurrencyContext.
 */
export default function CurrencySwitcher({ variant = 'light', className = '' }) {
  const { currency, setCurrency, rates } = useCurrency();
  const isDark = variant === 'dark';

  return (
    <div
      className={`ts-currency-switcher ${isDark ? 'ts-currency-dark' : 'ts-currency-light'} ${className}`.trim()}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        height: '38px',
        padding: '0 0.65rem',
        borderRadius: '10px',
        background: isDark ? 'rgba(255, 255, 255, 0.12)' : '#f8fafc',
        border: isDark ? '1px solid rgba(255, 255, 255, 0.22)' : '1px solid #cbd5e1',
        color: isDark ? '#f8fafc' : '#1e293b',
        flexShrink: 0,
        whiteSpace: 'nowrap',
      }}
    >
      <Globe size={14} aria-hidden="true" style={{ opacity: 0.85, flexShrink: 0, pointerEvents: 'none' }} />
      <select
        aria-label="Dashboard Display Currency"
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        style={{
          appearance: 'none',
          WebkitAppearance: 'none',
          background: 'transparent',
          border: 'none',
          color: 'inherit',
          fontSize: '0.78rem',
          fontWeight: 700,
          cursor: 'pointer',
          outline: 'none',
          paddingRight: '1.15rem',
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
        }}
      >
        {Object.entries(rates).map(([code, info]) => (
          <option key={code} value={code} style={{ color: '#0f172a', background: '#ffffff' }}>
            {info.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={13}
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: '0.55rem',
          opacity: 0.75,
          pointerEvents: 'none',
          flexShrink: 0,
        }}
      />
    </div>
  );
}
