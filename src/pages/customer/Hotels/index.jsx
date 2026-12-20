import { Suspense, useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, BedDouble, Check, Globe, Heart, LayoutGrid, MapPin, Search, ShieldCheck, Star, X } from 'lucide-react';
import './Hotels.css';
import '../../../styles/showcase-skin.css';
import SmartImage from '../../../components/common/SmartImage';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
const InteractiveWorldMap = lazyWithRetry(() => import('../../../components/common/InteractiveWorldMap'));
import usePageTitle from '../../../hooks/usePageTitle';
import { useCurrency } from '../../../context/useCurrency';
import api from '../../../services/api';
import CheckoutModal from '../../../components/common/CheckoutModal/CheckoutModal';
import { HOTELS } from '../../../data/hotelsCatalog';

const getLocalDateOffset = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

const addDaysToIso = (isoStr, days = 1) => {
  const base = isoStr ? new Date(`${isoStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return getLocalDateOffset(days);
  base.setDate(base.getDate() + days);
  return base.toLocaleDateString('en-CA');
};

const ROOM_TIERS = [
  { id: 'standard', label: 'Standard / Garden Room', surcharge: 0 },
  { id: 'deluxe', label: 'Deluxe View Room', surcharge: 45 },
  { id: 'suite', label: 'Signature Luxury Suite', surcharge: 140 },
];

export default function HotelsPage() {
  usePageTitle('Hotels');
  const { formatPrice, currency } = useCurrency();
  const [searchParams] = useSearchParams();
  const initialGuests = Math.min(8, Math.max(1, Number(searchParams.get('guests')) || 2));
  const [defaultBookingDates] = useState(() => ({
    min: getLocalDateOffset(0),
    checkIn: searchParams.get('checkIn') || getLocalDateOffset(1),
    checkOut: searchParams.get('checkOut') || getLocalDateOffset(2),
  }));
  const [modalCheckIn, setModalCheckIn] = useState(defaultBookingDates.checkIn);
  const [modalCheckOut, setModalCheckOut] = useState(defaultBookingDates.checkOut);
  const [modalGuests, setModalGuests] = useState(initialGuests);
  const [modalRoomTier, setModalRoomTier] = useState('standard');
  const [modalDateError, setModalDateError] = useState('');
  const [sortBy, setSortBy] = useState('recommended');
  const [viewMode, setViewMode] = useState('grid');
  const [query, setQuery] = useState(() => searchParams.get('q') || searchParams.get('search') || '');
  const [maxPrice, setMaxPrice] = useState(5000);
  const [rating, setRating] = useState('Any rating');
  const [selected, setSelected] = useState(null);
  const [hotelList, setHotelList] = useState(HOTELS);
  const [showCheckout, setShowCheckout] = useState(false);
  const [checkoutDetails, setCheckoutDetails] = useState(null);

  // Live hotels sync (Task 14)
  useEffect(() => {
    api.get('/hotels')
      .then(res => {
        if (res.data?.hotels && res.data.hotels.length > 0) {
          const existingIds = new Set(HOTELS.map(h => Number(h.id)));
          const dbNew = res.data.hotels.filter(h => !existingIds.has(Number(h.hotel_id || h.id))).map(h => ({
            id: h.hotel_id || h.id,
            name: h.name,
            city: h.address || 'Curated Stay',
            type: `${h.star_rating || 5}-star hotel`,
            rating: h.star_rating ? Number(h.star_rating) : 4.8,
            reviews: 12,
            price: Number(h.price_per_night) || 250,
            priceLabel: `$${h.price_per_night}`,
            image: h.image_url || '/hotel-images/aman-kyoto.jpg',
            amenities: ['Verified stay', 'High-speed Wi-Fi', 'Breakfast included'],
            badge: 'Live Listing',
            rateStatus: 'Available for immediate booking'
          }));
          if (dbNew.length > 0) {
            setHotelList([...HOTELS, ...dbNew]);
          }
        }
      })
      .catch(() => {});
  }, []);

  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ts_saved_hotels') || '[]');
    } catch {
      return [];
    }
  });
  const [toast, setToast] = useState('');

  const hotels = useMemo(() => {
    const filtered = hotelList.filter(h =>
      `${h.name} ${h.city}`.toLowerCase().includes(query.trim().toLowerCase()) &&
      h.price <= maxPrice &&
      (rating === 'Any rating' || h.rating >= Number(rating))
    );
    return [...filtered].sort((a, b) => sortBy === 'price' ? a.price - b.price : sortBy === 'rating' ? (b.rating || 0) - (a.rating || 0) : 0);
  }, [hotelList, query, maxPrice, rating, sortBy]);

  const toggleSave = id => {
    const targetHotel = hotelList.find(h => h.id === id);
    const wasSaved = saved.includes(id);
    const next = wasSaved ? saved.filter(x => x !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem('ts_saved_hotels', JSON.stringify(next));
    } catch {
      /* ignore */
    }
    if (targetHotel) {
      setToast(wasSaved ? `Removed ${targetHotel.name} from saved stays.` : `Saved ${targetHotel.name}.`);
      setTimeout(() => setToast(''), 3500);
    }
  };

  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const reserve = e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const checkIn = data.checkIn || defaultBookingDates.checkIn;
    const checkOut = data.checkOut || defaultBookingDates.checkOut;
    if (!checkIn || checkIn < defaultBookingDates.min) {
      setModalDateError('Choose a check-in date that is today or later.');
      return;
    }
    if (!checkOut || checkOut <= checkIn) {
      setModalDateError('Check-out date must be at least 1 night after check-in.');
      return;
    }
    setModalDateError('');
    const nights = Math.max(1, Math.round((new Date(`${checkOut}T00:00:00`) - new Date(`${checkIn}T00:00:00`)) / (1000 * 60 * 60 * 24)));
    const guests = Number(data.guests) || 2;
    const tier = ROOM_TIERS.find(t => t.id === modalRoomTier) || ROOM_TIERS[0];
    const subtotal = (selected.price + tier.surcharge) * nights;

    // Launch Checkout Modal (Tasks 1, 2, 3)
    setCheckoutDetails({
      title: `${selected.name} (${tier.label})`,
      type: 'hotel',
      id: selected.id,
      hotelId: selected.id,
      subtotal,
      startDate: checkIn,
      endDate: checkOut,
      guests,
      destination: selected.city,
      image: selected.image
    });

    setSelected(null);
    setShowCheckout(true);
  };

  return (
    <div className="hotel-market">
      <section className="hotel-hero">
        <div className="hotel-hero-inner">
          <div>
            <span className="hotel-eyebrow">STAYS WITH A SENSE OF PLACE</span>
          <h1>Stay somewhere<br /><em>you'll talk about.</em></h1>
          <p>From quiet ryokans to skyline retreats, find the right base for your next chapter.</p>
        </div>
        <div className="hotel-hero-stat">
          <strong>Indicative rates</strong>
          <span>
            General {currency} ranges<br />
            {currency === 'USD' ? 'Indicative USD ranges' : `Live converted to ${currency}`} · {initialGuests} {initialGuests === 1 ? 'adult' : 'adults'}
            {searchParams.get('checkIn') && searchParams.get('checkOut') ? <><br />{searchParams.get('checkIn')} → {searchParams.get('checkOut')}</> : null}
          </span>
        </div>
        </div>
      </section>

      <section className="hotel-search-panel">
        <div className="hotel-search-input">
          <Search size={18} aria-hidden="true" />
          <label htmlFor="hotel-search-input" className="visually-hidden">Search hotels</label>
          <input
            id="hotel-search-input"
            type="search"
            aria-label="Search hotels"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search city, hotel, or experience"
          />
        </div>
        <label htmlFor="hotel-price-range">
          Price / night
          <input
            id="hotel-price-range"
            type="range"
            min="80"
            max="5000"
            aria-label="Maximum price per night"
            value={maxPrice}
            onChange={e => setMaxPrice(Number(e.target.value))}
          />
          <strong>{formatPrice(maxPrice)}</strong>
        </label>
        <label htmlFor="hotel-rating-select">
          Rating
          <select
            id="hotel-rating-select"
            aria-label="Minimum hotel rating"
            value={rating}
            onChange={e => setRating(e.target.value)}
          >
            <option>Any rating</option>
            <option value="4.8">4.8+</option>
            <option value="4.5">4.5+</option>
            <option value="4">4.0+</option>
          </select>
        </label>
        <label htmlFor="hotel-sort-select">
          Sort
          <select
            id="hotel-sort-select"
            aria-label="Sort hotels"
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
          >
            <option value="recommended">Recommended</option>
            <option value="price">Price: low to high</option>
            <option value="rating">Highest rated</option>
          </select>
        </label>
        {(query || rating !== 'Any rating' || maxPrice < 5000) && (
          <button
            type="button"
            onClick={() => { setQuery(''); setRating('Any rating'); setMaxPrice(5000); }}
            style={{ border: '1px solid #d6d3d1', background: '#fff', color: '#a3704c', borderRadius: '999px', padding: '7px 14px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            Clear search
          </button>
        )}
      </section>

      {toast && <div className="hotel-toast"><Check size={18} />{toast}</div>}

      <section className="hotel-results">
        <div className="hotel-results-head">
          <div className="hotel-count-badge">
            <span className="hotel-eyebrow dark">CURATED STAYS</span>
            <strong style={{ display: 'block', fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-text-dark)', marginTop: '2px' }}>
              {hotels.length} {hotels.length === 1 ? 'Luxury Property' : 'Luxury Properties'}
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div className="ts-view-mode-toggle" style={{ gap: '8px' }}>
              <button
                type="button"
                className={`ts-toggle-option ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
              >
                <LayoutGrid size={14} /> Catalog
              </button>
              <button
                type="button"
                className={`ts-toggle-option ${viewMode === 'map' ? 'active' : ''}`}
                onClick={() => setViewMode('map')}
              >
                <Globe size={14} /> World Stays Map
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'map' && (
          <Suspense fallback={<div style={{ height: '580px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', borderRadius: '16px', color: '#64748b', fontWeight: 600 }}>Loading Stays Map...</div>}>
            <InteractiveWorldMap
              items={hotels}
              type="hotels"
              onSelect={(hotel) => setSelected(hotel)}
              height="580px"
            />
          </Suspense>
        )}

        <div className="hotel-grid" style={{ display: viewMode === 'grid' ? 'grid' : 'none' }}>
          {hotels.map(hotel => (
            <article className="hotel-card" key={hotel.id}>
              <div className="hotel-card-image">
                <SmartImage src={hotel.image} alt={hotel.name} sizes="(max-width: 620px) 92vw, (max-width: 900px) 48vw, 31vw" />
                <span>{hotel.badge}</span>
                <button
                  type="button"
                  className={saved.includes(hotel.id) ? 'saved' : ''}
                  onClick={() => toggleSave(hotel.id)}
                  aria-pressed={saved.includes(hotel.id)}
                  aria-label={saved.includes(hotel.id) ? `Remove ${hotel.name} from saved stays` : `Save ${hotel.name}`}
                >
                  <Heart size={17} fill={saved.includes(hotel.id) ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
              </div>
              <div className="hotel-card-body">
                <div className="hotel-card-location"><MapPin size={14} />{hotel.city}</div>
                <h3>{hotel.name}</h3>
                <p className="hotel-type">{hotel.type}</p>
                <div className="hotel-rating">
                  {hotel.rating ? (
                    <>
                      <Star size={14} fill="currentColor" />
                      <strong>{hotel.rating}</strong>
                      <span>{hotel.reviews} reviews</span>
                    </>
                  ) : (
                    <span>Rating not returned for this property</span>
                  )}
                </div>
                <div className="hotel-amenities">
                  {hotel.amenities.map(a => <span key={a}>{a}</span>)}
                </div>
                <div className="hotel-card-footer">
                  <div>
                    <small>Typical / night</small>
                    <strong>{formatPrice(hotel.price)}</strong>
                    <small>{currency} · estimate</small>
                  </div>
                  <div className="hotel-card-actions">
                    <a href={hotel.source} target="_blank" rel="noreferrer">Check current rate</a>
                    <button onClick={() => { setModalRoomTier('standard'); setModalDateError(''); setSelected(hotel); }}>View rooms <ArrowRight size={16} /></button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {selected && createPortal(
        <div className="hotel-backdrop" onClick={() => setSelected(null)}>
          <form
            className="hotel-booking"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hotel-modal-title"
            onClick={e => e.stopPropagation()}
            onSubmit={reserve}
          >
            <button type="button" className="hotel-modal-close" aria-label="Close room details" onClick={() => setSelected(null)}>
              <X size={18} />
            </button>
            <SmartImage src={selected.image} alt={selected.name} sizes="(max-width: 620px) 100vw, 560px" />
            <div className="hotel-booking-body">
              <span className="hotel-eyebrow dark">{selected.type}</span>
              <h2 id="hotel-modal-title">{selected.name}</h2>
              <p><MapPin size={14} /> {selected.city} · <strong>{formatPrice(selected.price)} / night</strong></p>
              <label htmlFor="hotel-modal-checkin">Check-in
                <input
                  id="hotel-modal-checkin"
                  name="checkIn"
                  type="date"
                  required
                  min={defaultBookingDates.min}
                  value={modalCheckIn}
                  onChange={e => {
                    const next = e.target.value;
                    setModalCheckIn(next);
                    setModalDateError('');
                    if (next && modalCheckOut <= next) {
                      setModalCheckOut(addDaysToIso(next, 1));
                    }
                  }}
                />
              </label>
              <label htmlFor="hotel-modal-checkout">Check-out
                <input
                  id="hotel-modal-checkout"
                  name="checkOut"
                  type="date"
                  required
                  min={addDaysToIso(modalCheckIn || defaultBookingDates.min, 1)}
                  value={modalCheckOut}
                  onChange={e => {
                    setModalCheckOut(e.target.value);
                    setModalDateError('');
                  }}
                />
              </label>
              <label htmlFor="hotel-modal-room">Room Type
                <select
                  id="hotel-modal-room"
                  name="roomTier"
                  value={modalRoomTier}
                  onChange={e => setModalRoomTier(e.target.value)}
                >
                  {ROOM_TIERS.map(tier => (
                    <option key={tier.id} value={tier.id}>
                      {tier.label}{tier.surcharge > 0 ? ` (+${formatPrice(tier.surcharge)} / night)` : ' (Included)'}
                    </option>
                  ))}
                </select>
              </label>
              {modalDateError && (
                <div role="alert" style={{ color: '#b91c1c', fontSize: '0.82rem', fontWeight: 600 }}>
                  {modalDateError}
                </div>
              )}
              <label htmlFor="hotel-modal-guests">Guests
                <select
                  id="hotel-modal-guests"
                  name="guests"
                  value={modalGuests}
                  onChange={e => setModalGuests(Number(e.target.value))}
                >
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                  <option value="5">5</option>
                  <option value="6">6</option>
                  <option value="7">7</option>
                  <option value="8">8</option>
                </select>
              </label>
              {(() => {
                const nights = Math.max(1, Math.round((new Date(`${modalCheckOut}T00:00:00`) - new Date(`${modalCheckIn}T00:00:00`)) / (1000 * 60 * 60 * 24)) || 1);
                const tier = ROOM_TIERS.find(t => t.id === modalRoomTier) || ROOM_TIERS[0];
                return (
                  <div className="hotel-booking-note">
                    <BedDouble size={17} />
                    <span>
                      <strong>Estimated stay total: {formatPrice((selected.price + tier.surcharge) * nights)} ({nights} {nights === 1 ? 'night' : 'nights'} · {tier.label})</strong>
                      <small>{selected.amenities.join(' · ')} · Taxes included in demo quote.</small>
                    </span>
                  </div>
                );
              })()}
              <button className="hotel-reserve" type="submit">Proceed to Payment & Confirm <ArrowRight size={16} /></button>
              <small className="hotel-secure">
                <ShieldCheck size={13} /> Protected Demo Checkout · Instant Booking & Voucher.
              </small>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Checkout Modal (Task 1, 2, 3) */}
      <CheckoutModal 
        isOpen={showCheckout} 
        onClose={() => setShowCheckout(false)} 
        bookingDetails={checkoutDetails}
        onSuccess={(confirmed) => {
          setToast(`Hotel booking confirmed! Reference: ${confirmed.display_id}`);
          setTimeout(() => setToast(''), 7000);
        }}
      />
    </div>
  );
}
