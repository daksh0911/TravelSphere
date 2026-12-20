import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Calendar,
  Car,
  Compass,
  Plane,
  Search,
  Sparkles,
  Users
} from 'lucide-react';
import { DESTINATIONS } from '../../../data/destinations';

const TABS = [
  { id: 'stays', label: 'Stays', icon: Building2, placeholder: 'City or hotel (e.g. Kyoto, Dubai)...' },
  { id: 'transit', label: 'Flights & Trains', icon: Plane, placeholder: 'Origin, destination, or carrier...' },
  { id: 'vehicles', label: 'Vehicles', icon: Car, placeholder: 'Sedan, SUV, bike, or pickup hub...' },
  { id: 'packages', label: 'Packages', icon: Compass, placeholder: 'Where to? (e.g. Maldives, Bali)...' },
  { id: 'ai', label: 'Ask AI', icon: Sparkles, placeholder: 'e.g. 5 calm days in Kyoto' }
];

function parseAiPrompt(raw) {
  const text = raw.toLowerCase();
  const matchedDest = DESTINATIONS.find(
    (d) =>
      text.includes(d.name.toLowerCase()) ||
      text.includes(d.country.toLowerCase()) ||
      text.includes(d.id.replace('-', ' '))
  );
  const daysMatch = text.match(/\b(\d{1,2})(?:\s*-\s*|\s+(?:[a-z]+\s+){0,2})(?:days?|nights?)\b/);
  const days = daysMatch ? Math.min(14, Math.max(2, Number(daysMatch[1]))) : 5;

  let budget = 'moderate';
  if (/luxury|5[\s-]*star|splurge|indulgent|vip/.test(text)) budget = 'luxury';
  else if (/budget|cheap|under\s*₹?\s*(?:50|60|70|80|90)[,\s]*000|under\s*\$?\s*[5-9]\d{2}|affordable/.test(text)) budget = 'budget';

  let vibe = 'Culture & Heritage';
  if (/calm|slow|wellness|spa|relax|quiet|peace/.test(text)) vibe = 'Wellness & Slow Living';
  else if (/honeymoon|romantic|couple|anniversary/.test(text)) vibe = 'Romance & Couples Retreat';
  else if (/mountain|hike|trek|adventure|ski|nature|alps/.test(text)) vibe = 'Adventure & Scenic Nature';
  else if (/family|kids|beach|island|leisure/.test(text)) vibe = 'Family Discovery & Leisure';

  return {
    destination: matchedDest?.id || 'kyoto',
    days,
    budget,
    vibe
  };
}

export default function HeroSearchBox() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('stays');
  const [query, setQuery] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState(2);
  const todayStr = new Date().toLocaleDateString('en-CA');

  const currentTab = TABS.find((t) => t.id === activeTab) || TABS[0];

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    const params = new URLSearchParams();

    if (activeTab === 'ai') {
      if (trimmed) {
        const parsed = parseAiPrompt(trimmed);
        params.set('destination', parsed.destination);
        params.set('days', String(parsed.days));
        params.set('budget', parsed.budget);
        params.set('vibe', parsed.vibe);
      }
      if (guests > 0) params.set('travelers', String(guests));
      navigate(`/itinerary-planner${params.toString() ? `?${params.toString()}` : ''}`);
      return;
    }

    if (trimmed) params.set('q', trimmed);

    if (activeTab === 'stays') {
      if (checkIn) params.set('checkIn', checkIn);
      if (checkOut) params.set('checkOut', checkOut);
      if (guests > 0) params.set('guests', String(guests));
      navigate(`/hotels${params.toString() ? `?${params.toString()}` : ''}`);
      return;
    }

    if (activeTab === 'transit') {
      navigate(`/transport${params.toString() ? `?${params.toString()}` : ''}`);
      return;
    }

    if (activeTab === 'vehicles') {
      navigate(`/vehicles${params.toString() ? `?${params.toString()}` : ''}`);
      return;
    }

    if (guests > 0) params.set('guests', String(guests));
    navigate(`/packages${params.toString() ? `?${params.toString()}` : ''}`);
  };

  return (
    <div className="hero-search-card">
      <div className="hero-search-tabs" role="tablist" aria-label="Search travel categories">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`hero-search-tab${isSelected ? ' active' : ''}`}
              onClick={() => {
                setActiveTab(tab.id);
                setQuery('');
              }}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <form className="hero-search-form" onSubmit={handleSubmit}>
        <div className="hero-search-main-row">
          <div className="hero-search-input-wrap">
            {activeTab === 'ai'
              ? <Sparkles size={17} className="search-bar-icon" aria-hidden="true" />
              : <Search size={17} className="search-bar-icon" aria-hidden="true" />}
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={currentTab.placeholder}
              aria-label={activeTab === 'ai' ? 'Describe your dream trip' : `Search ${currentTab.label}`}
            />
          </div>

          <button type="submit" className="hero-search-submit">
            <span>{activeTab === 'ai' ? 'Plan with TravelMate' : 'Search'}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>

        {(activeTab === 'stays' || activeTab === 'packages') && (
          <div className="hero-search-meta-row">
            {activeTab === 'stays' && (
              <>
                <label className="hero-meta-field">
                  <span className="hero-meta-label"><Calendar size={12} aria-hidden="true" /> Check-in</span>
                  <input
                    type="date"
                    value={checkIn}
                    min={todayStr}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCheckIn(next);
                      if (checkOut && next && checkOut < next) setCheckOut(next);
                    }}
                    aria-label="Check-in date"
                  />
                </label>
                <label className="hero-meta-field">
                  <span className="hero-meta-label"><Calendar size={12} aria-hidden="true" /> Check-out</span>
                  <input
                    type="date"
                    value={checkOut}
                    min={checkIn || todayStr}
                    onChange={(e) => setCheckOut(e.target.value)}
                    aria-label="Check-out date"
                  />
                </label>
              </>
            )}
            <label className="hero-meta-field hero-meta-travelers">
              <span className="hero-meta-label"><Users size={12} aria-hidden="true" /> Travelers</span>
              <select
                value={guests}
                onChange={(e) => setGuests(Number(e.target.value))}
                aria-label="Number of travelers"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n} {n === 1 ? 'traveler' : 'travelers'}</option>
                ))}
              </select>
            </label>
          </div>
        )}
      </form>

      <p className="hero-search-helper">
        Transparent inclusions · Secure payments (UPI, cards, net banking) · Ticketed &amp; live chat support
      </p>
    </div>
  );
}
