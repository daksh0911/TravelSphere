import { ChevronDown, Sparkles } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

export default function DashboardNav({ className, label, sections, activeTab, onChange }) {
  const picker = useRef(null);
  const current = sections.find(section => section.id === activeTab);
  const CurrentIcon = current.icon;

  useLayoutEffect(() => {
    // Shortcuts inside a long page can also switch sections.
    const header = picker.current.parentElement.previousElementSibling;
    if (picker.current.offsetWidth && header.getBoundingClientRect().bottom < 0) {
      window.scrollBy({ top: header.getBoundingClientRect().bottom, behavior: 'instant' });
    }
  }, [activeTab]);

  return (
    <nav className="dashboard-nav" aria-label={label}>
      <div className={className}>
        {sections.map(({ id, icon: Icon, name, badge, alert }) => (
          <button
            type="button"
            key={id}
            className={`tab-btn ${activeTab === id ? 'active' : ''}`}
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => onChange(id)}
          >
            <Icon size={18} aria-hidden="true" /> {name}
            {badge > 0 && <span className={alert ? 'tab-badge alert' : 'tab-badge'}>{badge}</span>}
          </button>
        ))}
      </div>

      <label className="dashboard-section-picker" ref={picker}>
        <CurrentIcon size={20} aria-hidden="true" />
        <span aria-hidden="true">{current.name}{current.badge > 0 && ` (${current.badge})`}</span>
        <ChevronDown size={20} aria-hidden="true" />
        <select aria-label={label} value={activeTab} onChange={event => onChange(event.target.value)}>
          {sections.map(({ id, name, badge }) => (
            <option key={id} value={id}>{name}{badge > 0 && ` (${badge})`}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="dashboard-chat"
        onClick={() => window.dispatchEvent(new Event('ts:open-travelmate'))}
        aria-label="Open TravelMate AI Assistant"
      >
        <Sparkles size={20} aria-hidden="true" />
      </button>
    </nav>
  );
}
