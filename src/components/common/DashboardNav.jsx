import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export default function DashboardNav({ className, label, sections, activeTab, onChange }) {
  const picker = useRef(null);
  const [open, setOpen] = useState(false);
  const current = sections.find(section => section.id === activeTab) || sections[0];
  const CurrentIcon = current.icon;

  useLayoutEffect(() => {
    // Shortcuts inside a long page can also switch sections.
    const header = picker.current?.parentElement?.previousElementSibling;
    if (picker.current?.offsetWidth && header && header.getBoundingClientRect().bottom < 0) {
      window.scrollBy({ top: header.getBoundingClientRect().bottom, behavior: 'instant' });
    }
  }, [activeTab]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (event) => {
      if (picker.current && !picker.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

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

      <div className="dashboard-section-picker" ref={picker}>
        <button
          type="button"
          className={`dashboard-section-trigger ${open ? 'open' : ''}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={label}
          onClick={() => setOpen(prev => !prev)}
        >
          <span className="dashboard-section-trigger-left">
            <span className="dashboard-section-icon-wrap">
              <CurrentIcon size={17} aria-hidden="true" />
            </span>
            <span className="dashboard-section-label">{current.name}</span>
            {current.badge > 0 && (
              <span className={current.alert ? 'dashboard-section-pill alert' : 'dashboard-section-pill'}>
                {current.badge}
              </span>
            )}
          </span>
          <ChevronDown size={18} className="dashboard-section-chevron" aria-hidden="true" />
        </button>

        {open && (
          <div className="dashboard-section-menu" role="listbox" aria-label={label}>
            {sections.map(({ id, icon: Icon, name, badge, alert }) => {
              const isSelected = activeTab === id;
              return (
                <button
                  type="button"
                  key={id}
                  role="option"
                  aria-selected={isSelected}
                  className={`dashboard-section-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                  }}
                >
                  <span className="dashboard-section-option-left">
                    <Icon size={16} aria-hidden="true" />
                    <span>{name}</span>
                    {badge > 0 && (
                      <span className={alert ? 'dashboard-section-pill alert' : 'dashboard-section-pill'}>
                        {badge}
                      </span>
                    )}
                  </span>
                  {isSelected && <Check size={16} className="dashboard-section-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </nav>
  );
}
