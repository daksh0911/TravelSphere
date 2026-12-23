import { ChevronDown, Globe } from 'lucide-react';
import { useCurrency } from '../../context/useCurrency';
import './CurrencySwitcher.css';

/**
 * Compact currency selector for dashboard headers, synced with global CurrencyContext.
 */
export default function CurrencySwitcher({ variant = 'light', className = '' }) {
  const { currency, setCurrency, rates } = useCurrency();
  const isDark = variant === 'dark';

  return (
    <div
      className={`ts-currency-switcher ${isDark ? 'ts-currency-dark' : 'ts-currency-light'} ${className}`.trim()}
    >
      <Globe size={14} aria-hidden="true" className="ts-currency-globe" />
      <select
        aria-label="Dashboard Display Currency"
        className="ts-currency-select"
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
      >
        {Object.entries(rates).map(([code, info]) => (
          <option key={code} value={code}>
            {info.label}
          </option>
        ))}
      </select>
      <ChevronDown size={13} aria-hidden="true" className="ts-currency-chevron" />
    </div>
  );
}
