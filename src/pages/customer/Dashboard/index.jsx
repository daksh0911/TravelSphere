import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Calendar, 
  Heart, 
  Compass, 
  HelpCircle, 
  Settings, 
  LogOut, 
  User,
  Search, 
  Bell, 
  ChevronDown, 
  CheckCircle, 
  Star, 
  Plus, 
  Edit,
  Check,
  FileDown,
  Trash2,
  MessageSquare,
  AlertCircle,
  ExternalLink,
  X,
  Plane,
  Train,
  Bus,
  Car,
  Phone,
  MapPin,
  Clock,
  Sparkles,
  Award,
  Menu
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useAuth } from '../../../context/useAuth';
import { BUILT_IN_DEMO_ACCOUNTS, changePassword } from '../../../services/authService';
import dashboardService from '../../../services/dashboardDataService';
import api, { isServerAuthenticated } from '../../../services/api';
import './Dashboard.css';
import SmartImage from '../../../components/common/SmartImage';
import { formatDate } from '../../../utils/dateFormat';
import { generateBookingPDF, preloadPdfEngine } from '../../../utils/pdfVoucher';
import toast from '../../../services/toast';
import { COUNTRIES, sanitizeFullName, sanitizePhoneDigits } from '../../../utils/countryPhoneConfig';
import CheckoutModal from '../../../components/common/CheckoutModal/CheckoutModal';
import CurrencySwitcher from '../../../components/common/CurrencySwitcher';

import usePageTitle from '../../../hooks/usePageTitle';
import { useCurrency } from '../../../context/useCurrency';

const nextClientId = () => Date.now();

const resolveUserPhone = (email, preferredPhone = '') => {
  if (preferredPhone) return preferredPhone;
  const emailLower = String(email || '').trim().toLowerCase();
  try {
    const localUsers = JSON.parse(localStorage.getItem('travelsphere_db_users') || '[]');
    const matched = localUsers.find(u => String(u.email || '').toLowerCase() === emailLower);
    if (matched?.phone) return matched.phone;
  } catch { /* ignore */ }
  return (emailLower && BUILT_IN_DEMO_ACCOUNTS[emailLower]?.phone) || '+91 9876543210';
};

// eslint-disable-next-line react-refresh/only-export-components
export const getBookingStatusDisplay = (booking) => {
  let label = 'Confirmed';
  let className = 'status-confirmed';
  if (booking) {
    const rawStatus = String(booking.status || booking.booking_status || '').toLowerCase().trim();
    const endDate = booking.end_date || booking.travel_date || booking.start_date;
    const isPast = endDate && new Date(endDate).getTime() < new Date().setHours(0, 0, 0, 0);

    if (rawStatus === 'completed' || rawStatus === 'finished' || isPast) {
      label = 'Finished';
      className = 'status-finished';
    } else if (rawStatus === 'cancelled') {
      label = 'Cancelled';
      className = 'status-cancelled';
    } else if (rawStatus === 'pending') {
      label = 'Pending';
      className = 'status-pending';
    }
  }
  return {
    label,
    className,
    toString: () => label,
    toLowerCase: () => label.toLowerCase()
  };
};

// eslint-disable-next-line react-refresh/only-export-components
export const getBookingType = (b) => {
  if (!b) return 'package';
  if (b.booking_type) {
    const rawType = b.booking_type.toLowerCase();
    if (['vehicle', 'bike', 'motorcycle', 'suv'].includes(rawType)) return 'car';
    if (rawType.includes('guide')) return 'guide';
    return rawType;
  }
  const title = (b.package_title || b.packageTitle || '').toLowerCase();
  const carrier = (b.carrier || '').toLowerCase();
  const notes = (b.notes || '').toLowerCase();
  if (title.includes('guide') || notes.includes('guide') || b.guide_id || b.guide_name) return 'guide';
  if (carrier.includes('air') || title.includes('flight') || title.includes('jet') || title.includes('seaplane') || notes.includes('flight')) return 'flight';
  if (carrier.includes('rail') || title.includes('train') || title.includes('express') || title.includes('shinkansen') || notes.includes('rail') || notes.includes('train')) return 'train';
  if (carrier.includes('bus') || title.includes('bus') || title.includes('coach') || notes.includes('bus')) return 'bus';
  if (carrier.includes('fleet') || title.includes('car') || title.includes('sedan') || title.includes('suv') || title.includes('bike') || title.includes('motorcycle') || title.includes('mercedes') || notes.includes('car') || notes.includes('bike') || notes.includes('rental')) return 'car';
  return 'package';
};

const getBookingBadgeLabel = (b) => {
  const bookingType = getBookingType(b);
  if (bookingType === 'flight') return '✈ Flight';
  if (bookingType === 'train') return '🚆 Train';
  if (bookingType === 'bus') return '🚌 Bus';
  if (bookingType === 'guide') return '🧭 Tour Guide';
  if (bookingType === 'car') {
    const text = `${b?.package_title || ''} ${b?.notes || ''}`.toLowerCase();
    return (text.includes('bike') || text.includes('motorcycle') || text.includes('touring') || text.includes('cruiser'))
      ? '🏍️ Bike Rental'
      : '🚗 Car Rental';
  }
  return '🎫 Tour Package';
};

// Per-user localStorage key helper — prevents cross-account data bleed
const getUserStorageKey = (email, baseKey) => {
  if (!email) return baseKey;
  // Simple sanitize: lowercase, replace special chars with underscore
  const safe = String(email).trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${baseKey}_${safe}`;
};

// Read the currently-logged-in user's email from auth storage (used in lazy useState initialisers
// that run before the React context is available)
const getActiveEmail = () => {
  try {
    const raw = localStorage.getItem('travelsphere_active_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed?.email || '';
    }
  } catch { /* ignore */ }
  return '';
};

// Canonical catalog packages mapping ID to title, image and price for wishlist and explore persistence
const CANONICAL_PACKAGES = [
  { id: 1, package_id: 1, title: 'Maldives Overwater Luxury Escape', category: 'Beach & Islands', location: 'Maldives', price: 1045, rating: 4.9, days: 5, image_url: '/package-images/1-maldives.webp', destination: 'North Male Atoll, Maldives' },
  { id: 2, package_id: 2, title: 'Santorini Villa & Yacht Week', category: 'Honeymoon Specials', location: 'Santorini, Greece', price: 1242, rating: 4.8, days: 6, image_url: '/package-images/2-santorini.webp', destination: 'Santorini, Greece' },
  { id: 3, package_id: 3, title: 'Bali Wellness & Temple Trails', category: 'Luxury & Wellness', location: 'Bali, Indonesia', price: 636, rating: 4.7, days: 5, image_url: '/package-images/3-bali.webp', destination: 'Bali, Indonesia' },
  { id: 4, package_id: 4, title: 'Swiss Alps Scenic Glacier Express', category: 'Mountain Escapes', location: 'Interlaken, Switzerland', price: 1985, rating: 5.0, days: 8, image_url: '/package-images/4-swiss-alps.webp', destination: 'Interlaken, Switzerland' },
  { id: 5, package_id: 5, title: 'Kyoto Culture & Sakura Blossom Tour', category: 'Culture & Heritage', location: 'Kyoto, Japan', price: 955, rating: 4.9, days: 7, image_url: '/package-images/5-kyoto.webp', destination: 'Kyoto, Japan' },
  { id: 6, package_id: 6, title: 'Dubai Desert & Skyline Escape', category: 'Luxury & Wellness', location: 'Dubai, UAE', price: 450, rating: 4.9, days: 4, image_url: '/package-images/6-dubai.webp', destination: 'Dubai, UAE' },
  { id: 7, package_id: 7, title: 'Paris VIP Art & Seine Gastronomy', category: 'International Getaways', location: 'Paris, France', price: 1650, rating: 4.8, days: 5, image_url: '/package-images/7-paris.webp', destination: 'Paris, France' },
  { id: 8, package_id: 8, title: 'Rajasthan Royal Palaces & Desert Safari', category: 'Culture & Heritage', location: 'Jaipur & Udaipur, India', price: 1280, rating: 4.8, days: 6, image_url: '/package-images/8-rajasthan.webp', destination: 'Jaipur & Udaipur, India' }
];

const parsePhoneWithCountry = (rawPhoneInput) => {
  const raw = String(rawPhoneInput || '').trim();
  const sortedByDialDesc = [...COUNTRIES].sort((a, b) => b.dialCode.length - a.dialCode.length);
  const matched = sortedByDialDesc.find(c => raw.startsWith(c.dialCode)) || COUNTRIES[0];
  let digits = raw.startsWith(matched.dialCode)
    ? raw.slice(matched.dialCode.length).replace(/\D/g, '')
    : raw.replace(/\D/g, '');
  if (!digits) digits = '9876543210';
  return {
    countryCode: matched.code,
    digits: digits.slice(0, matched.digits)
  };
};

const matchesExploreCategory = (pkg, selectedCategory) => {
  if (!selectedCategory || selectedCategory === 'All') return true;
  const target = selectedCategory.toLowerCase();
  const canonical = CANONICAL_PACKAGES.find(c => c.package_id === Number(pkg?.package_id || pkg?.id));
  const rawCat = String(pkg?.category || canonical?.category || '').toLowerCase().trim();
  if (rawCat === target) return true;
  if (target === 'honeymoon specials') return rawCat.includes('honeymoon');
  if (target === 'beach & islands') return rawCat.includes('beach') || rawCat.includes('island');
  if (target === 'mountain escapes') return rawCat.includes('mountain') || rawCat.includes('adventure') || rawCat.includes('alpine');
  if (target === 'culture & heritage') return rawCat.includes('culture') || rawCat.includes('heritage');
  if (target === 'luxury & wellness') return rawCat.includes('luxury') || rawCat.includes('wellness');
  if (target === 'international getaways') return rawCat.includes('international') || rawCat.includes('city');
  return rawCat.includes(target);
};

const resolveWishlistFromStorage = (email) => {
  try {
    const key = getUserStorageKey(email, 'ts_package_wishlist');
    const local = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(local) && local.length > 0) {
      return local.map(item => {
        const numId = Number(typeof item === 'object' ? (item.package_id || item.id) : item);
        const found = CANONICAL_PACKAGES.find(p => p.id === numId);
        if (found) return { ...found, wishlist_id: `wish-${numId}` };
        if (typeof item === 'object' && item.title) return item;
        return {
          id: numId,
          package_id: numId,
          wishlist_id: `wish-${numId}`,
          title: `Saved Adventure #${numId}`,
          price: 1045,
          rating: 4.9,
          image_url: '/package-images/1-maldives.webp',
          destination: 'Global Destination'
        };
      });
    }
  } catch { /* ignore */ }
  return [];
};

// Offline fallback generators defined outside component scope for purity
const createFallbackWishlistItem = (pkg) => ({
  wishlist_id: Date.now(),
  package_id: pkg?.package_id || pkg?.id,
  title: pkg?.title,
  price: pkg?.price,
  image_url: pkg?.image_url || pkg?.imageUrl || '/destination-images/santorini.webp'
});

const createFallbackReview = (pkgTitle, rating, comment) => ({
  review_id: Date.now(),
  package_title: pkgTitle,
  rating,
  comment,
  created_at: new Date().toISOString()
});

const DEFAULT_CHECKLIST = [
  { id: 'passport', text: 'Valid Passport / Government Photo ID Verified' },
  { id: 'voucher', text: 'Download Offline PDF Boarding Voucher' },
  { id: 'adapter', text: 'Universal Power Adapter & Device Chargers' },
  { id: 'apparel', text: 'Destination Climate Outfits & Footwear Packed' },
  { id: 'forex', text: 'Forex Travel Card & Emergency Cash' }
];

const getDaysUntilTrip = (dateStr) => {
  if (!dateStr) return 14;
  const target = new Date(dateStr).getTime();
  if (isNaN(target)) return 14;
  const now = Date.now();
  const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 1;
};

const FastBookingModal = ({ type: modalConfig, onClose, onConfirm, formatPrice, defaultUser }) => {
  const type = typeof modalConfig === 'object' && modalConfig !== null ? modalConfig.type : modalConfig;
  const selectedItem = typeof modalConfig === 'object' && modalConfig !== null ? modalConfig.item : null;
  const prefill = typeof modalConfig === 'object' && modalConfig !== null ? modalConfig.prefill : null;

  const isFlight = type === 'flight';
  const isTrain = type === 'train';
  const isBus = type === 'bus';
  const isCar = type === 'car';
  const isLockedFlight = Boolean((isFlight || isTrain || isBus || isCar) && selectedItem);

  const defaultTitle = selectedItem?.title || (isFlight 
    ? 'Air France AF-104 Transatlantic Jet'
    : isTrain 
    ? 'Kyoto Sakura Express Shinkansen'
    : isBus
    ? 'Alpine Panorama Luxury Coach'
    : 'Mercedes-Benz E-Class Executive Car');

  const defaultCarrier = selectedItem?.carrier || selectedItem?.vehicleName || (isFlight 
    ? 'Air France · SkyTeam'
    : isTrain
    ? 'JR Central Nozomi'
    : isBus
    ? 'Alpine Panorama Shuttle'
    : 'TravelSphere Luxury Fleet');

  const defaultFrom = (isCar && prefill?.from) ? prefill.from : (selectedItem?.origin || selectedItem?.from || (isFlight ? 'New York (JFK)' : isTrain ? 'Tokyo Central Station' : isBus ? 'Geneva Airport Hub' : 'Zurich Airport Hub'));
  const defaultTo = (isCar && prefill?.to) ? prefill.to : (selectedItem?.destination || selectedItem?.to || (isFlight ? 'Paris Charles de Gaulle (CDG)' : isTrain ? 'Kyoto Station' : isBus ? 'Chamonix Mont-Blanc' : 'Drop-off / Return Hub'));
  const unitPrice = Number(selectedItem?.price || (isFlight ? 420 : isTrain ? 148 : isBus ? 68 : 120));
  const defaultSeat = selectedItem?.cabinClass || selectedItem?.vehicleName || (isFlight ? 'Economy' : isTrain ? 'Reserved Car · Standard' : isBus ? 'Panorama Window Seat' : 'Executive Sedan · Automatic');
  const defaultGate = selectedItem?.gate || (isFlight ? 'Gate B22' : isTrain ? 'Platform 14' : isBus ? 'Bay 4' : 'VIP Counter A');
  const defaultImage = selectedItem?.imageUrl || selectedItem?.image || (isFlight ? '/destination-images/paris.webp' : isTrain ? '/destination-images/kyoto.webp' : isBus ? '/destination-images/swiss-alps.webp' : '/vehicle-images/mercedes-e-class.webp');

  const [form, setForm] = useState(() => ({
    title: defaultTitle,
    carrier: defaultCarrier,
    from: defaultFrom,
    to: defaultTo,
    date: prefill?.departureDate || new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
    returnDate: prefill?.returnDate || new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10),
    guests: Number(prefill?.travellers || 1),
    seat: (isFlight && prefill?.cabinClass && prefill.cabinClass !== 'All Classes') ? prefill.cabinClass : defaultSeat,
    seatPreference: isCar ? 'Self-Drive / Chauffeur' : 'Window Seat',
    passengerName: defaultUser?.name || '',
    passengerContact: defaultUser?.email || '',
    specialRequests: '',
    departureTime: prefill?.pickupTime || selectedItem?.departureTime || '',
    gate: defaultGate,
    amount: unitPrice,
    image: defaultImage
  }));

  const rentalDays = useMemo(() => {
    if (!isCar) return 1;
    const start = new Date(form.date).getTime();
    const end = new Date(form.returnDate).getTime();
    if (isNaN(start) || isNaN(end) || end <= start) return 1;
    return Math.max(1, Math.ceil((end - start) / 86400000));
  }, [isCar, form.date, form.returnDate]);

  const computedAmount = isCar ? unitPrice * rentalDays : unitPrice * Number(form.guests || 1);

  const handleSubmit = (e) => {
    e.preventDefault();
    const seatDisplay = `${form.seat}${form.seatPreference ? ` · ${form.seatPreference}` : ''}`;
    onConfirm({
      ...form,
      seat: seatDisplay,
      amount: computedAmount,
      type,
      serviceId: selectedItem?.id || null,
      flightCode: selectedItem?.code || (selectedItem?.id ? `TRN-${selectedItem.id}` : '')
    });
  };

  return createPortal(
    <div className="ts-modal-backdrop" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(6px)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="ts-fast-booking-modal" onClick={e => e.stopPropagation()} style={{ background: '#ffffff', borderRadius: '18px', width: '100%', maxWidth: '540px', padding: '1.75rem', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: 36, height: 36, borderRadius: '10px', background: isFlight ? '#e0f2fe' : isTrain ? '#fef3c7' : isBus ? '#dcfce7' : '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: isFlight ? '#0284c7' : isTrain ? '#d97706' : isBus ? '#16a34a' : '#334155' }}>
              {isFlight && <Plane size={20} />}
              {isTrain && <Train size={20} />}
              {isBus && <Bus size={20} />}
              {isCar && <Car size={20} />}
            </div>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                {isFlight ? 'Book Flight Ticket' : isTrain ? 'Book Train Ticket' : isBus ? 'Book Bus Ticket' : 'Book Car Rental'}
              </h3>
              <small style={{ color: '#64748b' }}>Instant Confirmation · Saved to your Dashboard</small>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {isLockedFlight ? (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1rem 1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 800, color: isTrain ? '#b45309' : isBus ? '#15803d' : isCar ? '#334155' : '#0369a1', background: isTrain ? '#fef3c7' : isBus ? '#dcfce7' : isCar ? '#e2e8f0' : '#e0f2fe', padding: '0.2rem 0.55rem', borderRadius: '6px', textTransform: 'uppercase' }}>
                  {isTrain ? '🚆 Selected Train' : isBus ? '🚌 Selected Bus' : isCar ? '🚗 Selected Car' : '✈ Selected Flight'}
                </span>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                  📅 {form.date}{form.departureTime ? ` · ${form.departureTime}` : ''}
                </span>
              </div>
              <h4 style={{ margin: '0.25rem 0 0.2rem', fontSize: '1.08rem', fontWeight: 800, color: '#0f172a' }}>
                {form.title}
              </h4>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#334155' }}>
                {form.from} ➔ {form.to}
              </div>
              {isCar && (
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.35rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <span>Seats: <strong>{selectedItem?.seatsTotal || 4}</strong></span>
                  <span>AC: <strong>{selectedItem?.airConditioning || 'Yes'}</strong></span>
                  <span>Driver: <strong>{selectedItem?.driverIncluded === 'No' ? 'Self-Drive' : 'Included'}</strong></span>
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  {isFlight ? 'Airline / Flight Name' : isTrain ? 'Train / Express Service' : isBus ? 'Bus Operator' : 'Vehicle Model'}
                </label>
                <input 
                  type="text" 
                  required
                  value={form.title} 
                  onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.9rem', fontWeight: 600, background: '#fff', color: '#0f172a' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Departure / Pickup</label>
                  <input 
                    type="text" 
                    required
                    value={form.from} 
                    onChange={e => setForm(p => ({ ...p, from: e.target.value }))}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff', color: '#0f172a' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Destination / Return</label>
                  <input 
                    type="text" 
                    required
                    value={form.to} 
                    onChange={e => setForm(p => ({ ...p, to: e.target.value }))}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff', color: '#0f172a' }}
                  />
                </div>
              </div>
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {!isLockedFlight && (
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Travel Date</label>
                <input 
                  type="date" 
                  min={new Date().toLocaleDateString('en-CA')}
                  required
                  value={form.date} 
                  onChange={e => setForm(p => ({ ...p, date: e.target.value, returnDate: p.returnDate < e.target.value ? e.target.value : p.returnDate }))}
                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff', color: '#0f172a', cursor: 'pointer' }}
                />
              </div>
            )}
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                {isCar ? 'Return Date' : 'Passengers / Guests'}
              </label>
              {isCar ? (
                <input 
                  type="date" 
                  min={form.date || new Date().toLocaleDateString('en-CA')}
                  required
                  value={form.returnDate} 
                  onChange={e => setForm(p => ({ ...p, returnDate: e.target.value }))}
                  style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                />
              ) : (
                <>
                  <input 
                    type="number" 
                    min="1"
                    max={selectedItem ? Math.max(1, Number(selectedItem.seatsAvailable ?? selectedItem.seatsTotal ?? 1)) : 500}
                    required
                    value={form.guests} 
                    onChange={e => {
                      const raw = Number(e.target.value);
                      const maxLimit = selectedItem ? Math.max(1, Number(selectedItem.seatsAvailable ?? selectedItem.seatsTotal ?? 1)) : 500;
                      const nextVal = isNaN(raw) ? 1 : Math.min(maxLimit, Math.max(1, raw));
                      setForm(p => ({ ...p, guests: nextVal }));
                    }}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                  />
                  {selectedItem && (
                    <small style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>
                      Max {Math.max(1, Number(selectedItem.seatsAvailable ?? selectedItem.seatsTotal ?? 1))} available seat(s)
                    </small>
                  )}
                </>
              )}
            </div>
            {isLockedFlight && (
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Fare / Price</label>
                <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                  {formatPrice(computedAmount)}
                  <small style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 500, marginLeft: '6px' }}>
                    ({form.guests} passenger(s) @ {formatPrice(unitPrice)})
                  </small>
                </div>
              </div>
            )}
          </div>

          {!isLockedFlight && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  {isFlight ? 'Cabin Class' : 'Class / Cabin / Seat'}
                </label>
                {isFlight ? (
                  <select
                    value={form.seat}
                    onChange={e => setForm(p => ({ ...p, seat: e.target.value }))}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff' }}
                  >
                    {selectedItem?.cabinClass && <option value={selectedItem.cabinClass}>{selectedItem.cabinClass}</option>}
                    <option value="Economy">Economy</option>
                    <option value="Premium Economy">Premium Economy</option>
                    <option value="Business Class">Business Class</option>
                    <option value="First Class">First Class</option>
                  </select>
                ) : (
                  <input 
                    type="text" 
                    value={form.seat} 
                    onChange={e => setForm(p => ({ ...p, seat: e.target.value }))}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                  />
                )}
              </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Fare / Price</label>
              <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                {formatPrice(computedAmount)}
                <small style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 500, marginLeft: '6px' }}>
                  ({isCar ? `${rentalDays}-day rental @ ${formatPrice(unitPrice)}/day` : `${form.guests} passenger(s) @ ${formatPrice(unitPrice)}`})
                </small>
              </div>
            </div>
          </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                {isCar ? 'Driver / Primary Name' : 'Primary Passenger Name'}
              </label>
              <input
                type="text"
                required
                placeholder="Full name as on ID"
                value={form.passengerName}
                onChange={e => setForm(p => ({ ...p, passengerName: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                {isCar ? 'Service / Driver Option' : 'Seat Preference'}
              </label>
              <select
                value={form.seatPreference}
                onChange={e => setForm(p => ({ ...p, seatPreference: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff' }}
              >
                {isCar ? (
                  <>
                    <option value="With Private Chauffeur">With Private Chauffeur</option>
                    <option value="Self-Drive">Self-Drive</option>
                    <option value="Airport VIP Pickup">Airport VIP Pickup</option>
                  </>
                ) : (
                  <>
                    <option value="Window Seat">Window Seat</option>
                    <option value="Aisle Seat">Aisle Seat</option>
                    <option value="Extra Legroom">Extra Legroom</option>
                    <option value="Front Row">Front Row</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Contact Email / Phone</label>
              <input
                type="text"
                required
                placeholder="Email or mobile for e-ticket"
                value={form.passengerContact}
                onChange={e => setForm(p => ({ ...p, passengerContact: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Special Requests (Optional)</label>
              <input
                type="text"
                placeholder={isCar ? 'Child seat, GPS, airport meet...' : 'e.g., Vegetarian meal, extra bag'}
                value={form.specialRequests}
                onChange={e => setForm(p => ({ ...p, specialRequests: e.target.value }))}
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
              />
            </div>
          </div>

          <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '10px', fontSize: '0.8rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={15} color="#16a34a" />
            <span>Guaranteed booking confirmation with instant downloadable PDF travel voucher.</span>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button type="submit" className="ts-btn-primary" style={{ flex: 1, justifyContent: 'center', padding: '0.75rem' }}>
              Proceed to Payment & Checkout ➔
            </button>
            <button type="button" onClick={onClose} className="ts-btn-outline" style={{ padding: '0.75rem 1.25rem' }}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

const getDefaultUpcomingDate = (daysAhead) => {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
};

const DEFAULT_CUSTOMER_BOOKINGS = [
  {
    booking_id: 101,
    display_id: '#TS-FL-1049',
    booking_type: 'flight',
    package_title: 'Air France AF-104 Transatlantic Jet',
    carrier: 'Air France · SkyTeam Luxury',
    destination_name: 'Paris Charles de Gaulle (CDG)',
    departure_city: 'New York (JFK)',
    travel_date: getDefaultUpcomingDate(14),
    start_date: getDefaultUpcomingDate(14),
    end_date: getDefaultUpcomingDate(15),
    guests: 2,
    seat: 'Suite 03A, 03B (Business)',
    gate: 'Gate B22',
    total_amount: 840,
    booking_status: 'Confirmed',
    status: 'confirmed',
    package_image: '/destination-images/paris.webp',
    notes: 'Flight Reservation · Business Class Lie-Flat'
  },
  {
    booking_id: 102,
    display_id: '#TS-RN-9204',
    booking_type: 'train',
    package_title: 'Kyoto Sakura Express Shinkansen',
    carrier: 'JR Central · Nozomi High-Speed',
    destination_name: 'Kyoto Station',
    departure_city: 'Tokyo Central Station',
    travel_date: getDefaultUpcomingDate(22),
    start_date: getDefaultUpcomingDate(22),
    end_date: getDefaultUpcomingDate(22),
    guests: 2,
    seat: 'Car 07 · 11E, 11F',
    gate: 'Platform 14',
    total_amount: 296,
    booking_status: 'Confirmed',
    status: 'confirmed',
    package_image: '/destination-images/kyoto.webp',
    notes: 'Bullet Train Ticket · Gran Class VIP'
  },
  {
    booking_id: 103,
    display_id: '#TS-BS-8830',
    booking_type: 'bus',
    package_title: 'Alpine Panorama Luxury Coach',
    carrier: 'TravelSphere Alpine Shuttle',
    destination_name: 'Chamonix Mont-Blanc',
    departure_city: 'Geneva Airport Central',
    travel_date: getDefaultUpcomingDate(28),
    start_date: getDefaultUpcomingDate(28),
    end_date: getDefaultUpcomingDate(28),
    guests: 2,
    seat: 'Seat 02B, 02C',
    gate: 'Bay 4',
    total_amount: 136,
    booking_status: 'Confirmed',
    status: 'confirmed',
    package_image: '/destination-images/swiss-alps.webp',
    notes: 'Panorama Glass Roof Winter Coach'
  },
  {
    booking_id: 104,
    display_id: '#TS-CAR-67129',
    booking_type: 'car',
    package_title: 'Mercedes-Benz E-Class Executive Car',
    carrier: 'TravelSphere Luxury Fleet',
    destination_name: 'Interlaken Chalets Delivery',
    departure_city: 'Zurich Airport Hub',
    travel_date: getDefaultUpcomingDate(32),
    start_date: getDefaultUpcomingDate(32),
    end_date: getDefaultUpcomingDate(36),
    guests: 2,
    seat: 'Self-Drive Sedan',
    gate: 'VIP Counter A',
    total_amount: 480,
    booking_status: 'Confirmed',
    status: 'confirmed',
    package_image: '/vehicle-images/mercedes-e-class.webp',
    notes: 'Car Rental · Automatic · 4-Day Reservation'
  },
  {
    booking_id: 105,
    display_id: '#TS-PKG-772918',
    booking_type: 'package',
    package_id: 4,
    package_title: 'Swiss Alps Scenic Glacier Express',
    carrier: 'TravelSphere Signature Journeys',
    destination_name: 'Interlaken, Switzerland',
    departure_city: 'Zurich Intl',
    travel_date: getDefaultUpcomingDate(40),
    start_date: getDefaultUpcomingDate(40),
    end_date: getDefaultUpcomingDate(47),
    guests: 2,
    seat: 'First Class Tour Pass',
    gate: 'Central Concierge',
    total_amount: 1985,
    booking_status: 'Confirmed',
    status: 'confirmed',
    package_image: '/destination-images/swiss-alps.webp',
    notes: 'Tour Package · Chalet Stay & Glacier Excursions'
  },
  {
    booking_id: 106,
    display_id: '#TS-PKG-551022',
    booking_type: 'package',
    package_id: 2,
    package_title: 'Santorini Villa & Yacht Week',
    carrier: 'Aegean Luxury Escapes',
    destination_name: 'Oia, Santorini, Greece',
    departure_city: 'Athens Intl',
    travel_date: '2026-09-10',
    start_date: '2026-09-10',
    end_date: '2026-09-17',
    guests: 2,
    seat: 'Villa Suite',
    gate: 'Port Gate 1',
    total_amount: 1780,
    booking_status: 'Finished',
    status: 'completed',
    package_image: '/destination-images/santorini.webp',
    notes: 'Completed Vacation · Tour Finished'
  }
];

const CERTIFIED_GUIDES = [
  {
    id: 1,
    name: 'Marco Rossi',
    location: 'Interlaken & Swiss Alps',
    rating: 4.95,
    toursCompleted: 142,
    hourlyRate: 65,
    dailyRate: 380,
    avatarUrl: '/destination-images/swiss-alps.webp',
    bio: 'Certified Alpine Explorer & Cultural Historian with over 9 years of guided mountain treks and historical city walks in Western Europe.',
    languages: ['English', 'Italian', 'French', 'German']
  },
  {
    id: 2,
    name: 'Yuki Tanaka',
    location: 'Kyoto, Japan',
    rating: 4.98,
    toursCompleted: 168,
    hourlyRate: 70,
    dailyRate: 400,
    avatarUrl: '/destination-images/kyoto.webp',
    bio: 'Licensed national guide-interpreter specializing in Kansai ancient temples, Zen meditation gardens, and Gion geisha culture.',
    languages: ['Japanese', 'English', 'Mandarin']
  },
  {
    id: 3,
    name: 'Elena Rostova',
    location: 'Santorini & Aegean Islands',
    rating: 4.92,
    toursCompleted: 115,
    hourlyRate: 60,
    dailyRate: 350,
    avatarUrl: '/destination-images/santorini.webp',
    bio: 'Maritime history scholar and Santorini caldera tour specialist covering volcanic hot springs, Akrotiri excavations, and wine tastings.',
    languages: ['Greek', 'English', 'Spanish']
  },
  {
    id: 4,
    name: 'Ibrahim Rasheed',
    location: 'North Malé Atoll, Maldives',
    rating: 4.95,
    toursCompleted: 130,
    hourlyRate: 55,
    dailyRate: 320,
    avatarUrl: '/destination-images/maldives.webp',
    bio: 'PADI Master Diver and certified marine biologist with 12 years of coral conservation and dolphin tracking leadership in the Maldivian atolls.',
    languages: ['English', 'Dhivehi', 'French']
  }
];

const loadDashboardState = async ({
  user,
  formatPrice,
  isDemoUser,
  setAllPackages,
  setLiveGuides,
  setApiFaqs,
  setDbUser,
  setLiveBookings,
  setLiveWishlist,
  setReviews,
  setNotifications,
  setSavedTripPlans,
  setUserSupportTickets,
  setProfileCountryCode,
  setProfileData
}) => {
  if (!user?.email) {
    return;
  }
  const activeEmail = user.email;
  const activeTripKey = getUserStorageKey(activeEmail, 'ts_trip_requests');
  const activeWishKey = getUserStorageKey(activeEmail, 'ts_package_wishlist');
  const activePlansKey = getUserStorageKey(activeEmail, 'ts_customer_trip_plans');
  const activeReviewsKey = getUserStorageKey(activeEmail, 'ts_user_reviews');
  const activeAvatarKey = getUserStorageKey(activeEmail, 'ts_user_avatar');
  const activeNotifKey = getUserStorageKey(activeEmail, 'ts_user_notifications');

  // Always hydrate public catalogs (packages, guides, faqs) without requiring user auth
  const loadPublicCatalogs = async () => {
    try {
      const [pkgRes, guideRes, faqRes] = await Promise.allSettled([
        api.get('/packages', { timeout: 1500 }),
        api.get('/tour-guides', { timeout: 1500 }),
        api.get('/faqs', { timeout: 1500 })
      ]);
      if (pkgRes.status === 'fulfilled' && Array.isArray(pkgRes.value.data?.packages) && pkgRes.value.data.packages.length > 0) {
        setAllPackages(pkgRes.value.data.packages);
      }
      if (guideRes.status === 'fulfilled' && Array.isArray(guideRes.value.data?.guides) && guideRes.value.data.guides.length > 0) {
        setLiveGuides(guideRes.value.data.guides.map(g => ({
          ...g,
          id: g.guide_id || g.id,
          dailyRate: Number(g.dailyRate || g.price_per_day || 350),
          toursCompleted: g.toursCompleted || g.tours_completed || 120,
          avatarUrl: g.avatarUrl || g.image_url || g.photo_url || '/guide-avatar.svg',
          languages: Array.isArray(g.languages) ? g.languages : (() => { try { return JSON.parse(g.languages || '["English"]'); } catch { return ['English']; } })()
        })));
      }
      if (faqRes.status === 'fulfilled' && Array.isArray(faqRes.value.data?.faqs)) {
        setApiFaqs(faqRes.value.data.faqs);
      }
    } catch { /* ignore public catalog fallback */ }
  };

  try {
    if (!isServerAuthenticated()) {
      await loadPublicCatalogs();
      throw new Error('Offline demo session');
    }

    const [dashRes, guidesRes, faqsRes] = await Promise.allSettled([
      api.get('/user-dashboard-data', { params: { email: user.email }, timeout: 2500 }),
      api.get('/tour-guides', { timeout: 1500 }),
      api.get('/faqs', { timeout: 1500 })
    ]);

    if (guidesRes.status === 'fulfilled' && Array.isArray(guidesRes.value.data?.guides) && guidesRes.value.data.guides.length > 0) {
      setLiveGuides(guidesRes.value.data.guides.map(g => ({
        ...g,
        id: g.guide_id || g.id,
        dailyRate: Number(g.dailyRate || g.price_per_day || 350),
        toursCompleted: g.toursCompleted || g.tours_completed || 120,
        avatarUrl: g.avatarUrl || g.image_url || g.photo_url || '/guide-avatar.svg',
        languages: Array.isArray(g.languages) ? g.languages : (() => { try { return JSON.parse(g.languages || '["English"]'); } catch { return ['English']; } })()
      })));
    }
    if (faqsRes.status === 'fulfilled' && Array.isArray(faqsRes.value.data?.faqs)) {
      setApiFaqs(faqsRes.value.data.faqs);
    }

    if (dashRes.status !== 'fulfilled' || !dashRes.value.data?.success) {
      throw dashRes.reason || new Error('Dashboard fetch failed');
    }

    const { data } = dashRes.value;
    setDbUser(data.user);

    // Authoritative bookings from MySQL
    const serverBookings = Array.isArray(data.bookings) ? data.bookings : [];
    setLiveBookings(serverBookings);
    try { localStorage.setItem(activeTripKey, JSON.stringify(serverBookings)); } catch { /* ignore */ }

    // Authoritative wishlist from MySQL
    const serverWishlist = Array.isArray(data.wishlist) ? data.wishlist.map(w => {
      const numId = Number(w.package_id || w.id || w.target_id);
      const canonical = CANONICAL_PACKAGES.find(p => p.id === numId);
      return {
        ...w,
        id: numId,
        package_id: numId,
        title: w.title || canonical?.title || `Saved Adventure #${numId}`,
        price: w.price || canonical?.price || 1045,
        rating: w.rating || canonical?.rating || 4.9,
        image_url: w.image_url || canonical?.image_url || '/package-images/1-maldives.webp',
        destination: w.destination || canonical?.destination || 'Global Destination'
      };
    }) : [];
    setLiveWishlist(serverWishlist);
    try {
      localStorage.setItem(activeWishKey, JSON.stringify(serverWishlist.map(w => Number(w.package_id || w.id)).filter(Boolean)));
    } catch { /* ignore */ }

    // Authoritative reviews, notifications, trip plans & support tickets from MySQL
    const serverReviews = Array.isArray(data.reviews) ? data.reviews : [];
    setReviews(serverReviews);
    try { localStorage.setItem(activeReviewsKey, JSON.stringify(serverReviews)); } catch { /* ignore */ }

    const serverNotifications = Array.isArray(data.notifications) ? data.notifications : [];
    setNotifications(serverNotifications);
    try { localStorage.setItem(activeNotifKey, JSON.stringify(serverNotifications)); } catch { /* ignore */ }

    setAllPackages(Array.isArray(data.allPackages) ? data.allPackages : []);

    let serverPlans = Array.isArray(data.tripPlans) ? data.tripPlans : null;
    if (!serverPlans) {
      try {
        const plansRes = await api.get(`/trip-plans?userId=${data.user?.id || user?.id || user?.user_id}`, { timeout: 1500 });
        serverPlans = Array.isArray(plansRes.data?.plans) ? plansRes.data.plans : [];
      } catch {
        serverPlans = [];
      }
    }
    const normalizedPlans = serverPlans.map(p => ({
      ...p,
      plan_id: p.plan_id || p.tplan_id || p.id,
      id: p.plan_id || p.tplan_id || p.id,
      startDate: p.startDate || p.start_date,
      endDate: p.endDate || p.end_date,
      quotePrice: Number(p.quotePrice ?? p.quote_price) || 0,
      quoteStatus: p.quoteStatus || p.quote_status || 'Draft',
      quoteMessage: p.quoteMessage || p.quote_message || '',
      destination: p.destination || p.itinerary?.destinationName || '',
      itinerary_data: p.itinerary_data || p.itinerary
    }));
    setSavedTripPlans(normalizedPlans);
    try { localStorage.setItem(activePlansKey, JSON.stringify(normalizedPlans)); } catch { /* ignore */ }

    if (Array.isArray(data.supportTickets)) {
      const localTickets = dashboardService.getCustomerSupportTickets?.(activeEmail) || [];
      const seen = new Set(data.supportTickets.map(t => String(t.id || t.ticket_code || t.ticket_id)));
      const mergedTickets = [...data.supportTickets, ...localTickets.filter(t => !seen.has(String(t.id)))];
      setUserSupportTickets(mergedTickets);
    }

    // Parse country code and phone number accurately using dialCode
    const parsedPhone = parsePhoneWithCountry(resolveUserPhone(user?.email, data.user?.phone || user?.phone));
    setProfileCountryCode(parsedPhone.countryCode);
    setProfileData(prev => ({
      name: data.user?.name || user?.name || 'Alice Walker',
      phone: parsedPhone.digits,
      avatar_url: data.user?.avatar_url || prev.avatar_url || localStorage.getItem(activeAvatarKey) || '/destination-images/swiss-alps.webp'
    }));
  } catch (err) {
    if (isServerAuthenticated()) {
      console.warn('Using cached dashboard session:', err);
    }
    try {
      const storedTripsRaw = localStorage.getItem(activeTripKey);
      const localRequests = storedTripsRaw ? JSON.parse(storedTripsRaw) : [];
      const fallbackBookings = localRequests.length > 0 ? localRequests.map((r, i) => ({
        booking_id: r.id || r.booking_id || (101 + i),
        display_id: r.display_id || (r.id ? ('#' + r.id) : ('#TS-' + (772918 + i))),
        booking_type: r.booking_type || getBookingType(r),
        package_id: r.package_id || null,
        package_title: r.package_title || r.packageTitle || r.destination || 'Swiss Alps Scenic Glacier Express',
        carrier: r.carrier || '',
        destination_name: r.destination_name || r.destination || 'Interlaken, Switzerland',
        departure_city: r.departure_city || 'Zurich Intl',
        travel_date: r.travel_date || r.startDate || getDefaultUpcomingDate(14),
        start_date: r.start_date || r.startDate || getDefaultUpcomingDate(14),
        end_date: r.end_date || r.endDate || getDefaultUpcomingDate(21),
        guests: r.guests || 2,
        seat: r.seat || '',
        gate: r.gate || '',
        total_amount: r.total_amount || r.amount || 1985,
        booking_status: r.booking_status || r.status || 'Confirmed',
        status: r.status || 'confirmed',
        package_image: r.package_image || r.image || '/destination-images/swiss-alps.webp',
        notes: r.notes || ''
      })) : (storedTripsRaw === null && isDemoUser ? DEFAULT_CUSTOMER_BOOKINGS : []);
      setLiveBookings(fallbackBookings);

      const parsedPhone = parsePhoneWithCountry(resolveUserPhone(user?.email, user?.phone));
      setProfileCountryCode(parsedPhone.countryCode);
      setProfileData(prev => ({
        name: user?.name || 'Traveler',
        phone: parsedPhone.digits,
        avatar_url: user?.avatar_url || prev.avatar_url || localStorage.getItem(activeAvatarKey) || '/destination-images/swiss-alps.webp'
      }));

      try {
        const wishRaw = localStorage.getItem(activeWishKey);
        const fromStorage = resolveWishlistFromStorage(activeEmail);
        if (wishRaw !== null) {
          setLiveWishlist(fromStorage);
        } else if (isDemoUser) {
          const defaultCatalog = [
            { id: 1, package_id: 1, title: 'Maldives Overwater Luxury Escape', price: 1045, rating: 4.9, image_url: '/package-images/1-maldives.webp', destination: 'North Male Atoll, Maldives' },
            { id: 2, package_id: 2, title: 'Santorini Villa & Yacht Week', price: 1242, rating: 4.8, image_url: '/package-images/2-santorini.webp', destination: 'Santorini, Greece' }
          ];
          setLiveWishlist(defaultCatalog);
          localStorage.setItem(activeWishKey, JSON.stringify([1, 2]));
        } else {
          setLiveWishlist([]);
        }
      } catch { /* ignore */ }

      try {
        const reviewsRaw = localStorage.getItem(activeReviewsKey);
        if (reviewsRaw !== null) {
          setReviews(JSON.parse(reviewsRaw));
        } else if (isDemoUser) {
          const demoReviews = [
            { id: 1, review_id: 1, package_id: 4, package_title: 'Swiss Alps Scenic Glacier Express', rating: 5, comment: 'Unbelievable alpine panoramas, smooth rail journeys, and warm mountain hospitality.', created_at: '2026-10-24' },
            { id: 2, review_id: 2, package_id: 2, package_title: 'Santorini Villa & Yacht Week', rating: 5, comment: 'The caldera villa views and private sunset cruise exceeded all expectations.', created_at: '2026-09-18' }
          ];
          setReviews(demoReviews);
          localStorage.setItem(activeReviewsKey, JSON.stringify(demoReviews));
        } else {
          setReviews([]);
        }
      } catch { /* ignore */ }

      try {
        const notifRaw = localStorage.getItem(activeNotifKey);
        if (notifRaw !== null) {
          setNotifications(JSON.parse(notifRaw));
        } else if (isDemoUser) {
          const demoNotifs = [
            { id: 1, notification_id: 1, title: '✈️ Boarding Pass Ready', message: 'Your e-ticket & PDF voucher for Air France AF-104 is generated and ready to download.', is_read: 0, created_at: '2026-11-20 09:30' },
            { id: 2, notification_id: 2, title: '🏨 Hotel Check-In Confirmation', message: 'Aman Kyoto confirmed your reservation for Susuki Pavilion.', is_read: 1, created_at: '2026-10-14 14:15' },
            { id: 3, notification_id: 3, title: '💳 Booking Payment Confirmed', message: `Payment for Swiss Alps Glacier Express (${formatPrice(1985)}) successfully processed.`, is_read: 1, created_at: '2026-10-01 11:00' }
          ];
          setNotifications(demoNotifs);
          localStorage.setItem(activeNotifKey, JSON.stringify(demoNotifs));
        } else {
          setNotifications([]);
        }
      } catch { /* ignore */ }

      try {
        const plansRaw = localStorage.getItem(activePlansKey);
        if (plansRaw !== null) {
          setSavedTripPlans(JSON.parse(plansRaw));
        } else if (isDemoUser) {
          const demoPlans = [
            {
              plan_id: 1,
              title: 'Autumn in Kyoto & Hakone Onsen',
              destination: 'Kyoto, Japan',
              startDate: getDefaultUpcomingDate(20),
              endDate: getDefaultUpcomingDate(27),
              budget: 1950,
              status: 'Planning',
              notes: 'Arashiyama bamboo grove, traditional kaiseki dinners, and tea ceremony.'
            },
            {
              plan_id: 2,
              title: 'Swiss Glacier Panorama & Ski Expedition',
              destination: 'Interlaken & Zermatt, Switzerland',
              startDate: getDefaultUpcomingDate(35),
              endDate: getDefaultUpcomingDate(43),
              budget: 2850,
              status: 'Confirmed',
              notes: 'First-class Glacier Express scenic train and luxury alpine chalets.'
            }
          ];
          setSavedTripPlans(demoPlans);
          localStorage.setItem(activePlansKey, JSON.stringify(demoPlans));
        } else {
          setSavedTripPlans([]);
        }
      } catch { /* ignore */ }
    } catch { /* ignore fallback */ }
  }
};

const CustomerDashboard = () => {
  usePageTitle('My Dashboard');
  const { user, logout } = useAuth();
  const isDemoUser = Boolean(user?.email && BUILT_IN_DEMO_ACCOUNTS[String(user.email).trim().toLowerCase()]);
  // User-scoped storage helper — avoids data bleed between accounts
  const userEmail = user?.email || '';
  const tripKey      = getUserStorageKey(userEmail, 'ts_trip_requests');
  const wishKey      = getUserStorageKey(userEmail, 'ts_package_wishlist');
  const plansKey     = getUserStorageKey(userEmail, 'ts_customer_trip_plans');
  const reviewsKey   = getUserStorageKey(userEmail, 'ts_user_reviews');
  const avatarKey    = getUserStorageKey(userEmail, 'ts_user_avatar');
  const notifKey     = getUserStorageKey(userEmail, 'ts_user_notifications');
  const checklistKey = getUserStorageKey(userEmail, 'ts_travel_checklist');
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();

  const location = useLocation();
  const [bookingFilter, setBookingFilter] = useState(() => {
    return location.state?.bookingFilter || location.state?.bookingTab || 'all';
  });
  const [showFastBookingModal, setShowFastBookingModal] = useState(null);
  const [dbUser, setDbUser] = useState(null);

  const userPhone = resolveUserPhone(user?.email, dbUser?.phone || user?.phone);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchRecs, setShowSearchRecs] = useState(false);

  const searchRecommendations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = [
      ...CANONICAL_PACKAGES.map(p => ({ id: `pkg-${p.id}`, title: p.title, subtitle: `${p.destination} • ${p.days || 5} Days`, price: p.price, image: p.image_url, type: 'Package', query: p.destination || p.title })),
      { id: 'dest-kyoto', title: 'Kyoto, Japan', subtitle: 'Cultural Temples & Arashiyama', price: 1250, image: '/destination-images/kyoto.webp', type: 'Destination', query: 'Kyoto' },
      { id: 'dest-swiss', title: 'Swiss Alps, Switzerland', subtitle: 'Glacier Express & Zermatt', price: 1680, image: '/destination-images/swiss-alps.webp', type: 'Destination', query: 'Swiss' },
      { id: 'dest-maldives', title: 'Maldives', subtitle: 'Overwater Luxury Bungalows', price: 1850, image: '/destination-images/maldives.webp', type: 'Destination', query: 'Maldives' },
      { id: 'dest-santorini', title: 'Santorini, Greece', subtitle: 'Caldera Sunsets & Villas', price: 1450, image: '/destination-images/santorini.webp', type: 'Destination', query: 'Santorini' }
    ];
    if (!q) return source.slice(0, 5);
    return source.filter(item =>
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.type.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [searchQuery]);
  const [liveBookings, setLiveBookings] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(getUserStorageKey(getActiveEmail(), 'ts_trip_requests')) || '[]');
      if (Array.isArray(stored) && stored.length > 0) return stored;
    } catch { /* ignore */ }
    return isDemoUser ? DEFAULT_CUSTOMER_BOOKINGS : [];
  });

  // Packages and trips booked by the user (only booked packages shown in reviews)
  const bookedPackages = useMemo(() => {
    if (!liveBookings || liveBookings.length === 0) return [];
    const list = [];
    const seen = new Set();
    liveBookings.forEach((b) => {
      const title = b.package_title || b.title;
      if (!title) return;
      const id = String(b.package_id || b.booking_id || b.id || title);
      const statusInfo = getBookingStatusDisplay(b);
      const isFinished = statusInfo.label === 'Finished';
      const isCancelled = statusInfo.label === 'Cancelled';
      if (!seen.has(title) && !isCancelled) {
        seen.add(title);
        const rawType = getBookingType(b);
        const tLower = title.toLowerCase();
        const type = (tLower.includes('hotel') || tLower.includes('resort') || tLower.includes('villa') || tLower.includes('stay'))
          ? 'hotel'
          : rawType;
        list.push({
          id,
          package_id: id,
          realPackageId: b.package_id || null,
          title,
          type,
          location: b.destination_name || b.destination || b.departure_city || 'Booked Service',
          booking_id: b.booking_id,
          status: statusInfo.label,
          isFinished,
          date: b.end_date || b.travel_date || b.start_date
        });
      }
    });
    return list;
  }, [liveBookings]);
  const [liveWishlist, setLiveWishlist] = useState(() => {
    const fromStorage = resolveWishlistFromStorage(getActiveEmail());
    if (fromStorage.length > 0) return fromStorage;
    if (!isDemoUser) return [];
    return [
      { id: 1, package_id: 1, title: 'Maldives Overwater Luxury Escape', price: 1045, rating: 4.9, image_url: '/package-images/1-maldives.webp', destination: 'North Male Atoll, Maldives' },
      { id: 2, package_id: 2, title: 'Santorini Villa & Yacht Week', price: 1242, rating: 4.8, image_url: '/package-images/2-santorini.webp', destination: 'Santorini, Greece' }
    ];
  });
  const [savedTripPlans, setSavedTripPlans] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(getUserStorageKey(getActiveEmail(), 'ts_customer_trip_plans')) || '[]');
      if (Array.isArray(stored) && stored.length > 0) return stored;
    } catch { /* ignore */ }
    if (!isDemoUser) return [];
    return [
      {
        plan_id: 1,
        title: 'Autumn in Kyoto & Hakone Onsen',
        destination: 'Kyoto, Japan',
        startDate: '2026-10-15',
        endDate: '2026-10-22',
        budget: 1950,
        status: 'Planning',
        notes: 'Arashiyama bamboo grove, traditional kaiseki dinners, and tea ceremony.'
      },
      {
        plan_id: 2,
        title: 'Swiss Glacier Panorama & Ski Expedition',
        destination: 'Interlaken & Zermatt, Switzerland',
        startDate: '2026-11-20',
        endDate: '2026-11-28',
        budget: 2850,
        status: 'Confirmed',
        notes: 'First-class Glacier Express scenic train and luxury alpine chalets.'
      }
    ];
  });

  const [agentInquiries, setAgentInquiries] = useState([]);
  const [availableAgents, setAvailableAgents] = useState([]);
  const [agentInquiryForm, setAgentInquiryForm] = useState({ agentId: '', subject: '', message: '' });
  const [agentInquiryLoading, setAgentInquiryLoading] = useState(false);
  const [agentInquiryMessage, setAgentInquiryMessage] = useState('');
  const [agentInquiryError, setAgentInquiryError] = useState('');
  const [quoteUpdatingPlanId, setQuoteUpdatingPlanId] = useState(null);

  const [showAddPlanModal, setShowAddPlanModal] = useState(false);
  const [planForm, setPlanForm] = useState(() => ({
    title: '',
    destination: 'Kyoto, Japan',
    startDate: '2026-11-22',
    endDate: '2026-11-29',
    budget: 1800,
    status: 'Planning',
    notes: 'Sightseeing, local dining, cultural temples, and comfortable transit.'
  }));

  useEffect(() => {
    if (location.state?.bookingFilter || location.state?.bookingTab) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab('bookings');
      setBookingFilter(location.state.bookingFilter || location.state.bookingTab);
    }
  }, [location.state]);
  
  // Reviews state
  const [reviews, setReviews] = useState([]);
  const [editingReview, setEditingReview] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '', packageId: '' });
  const [reviewStatusMsg, setReviewStatusMsg] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState(null);

  // Preload jsPDF in the background on idle so PDF vouchers download instantly
  useEffect(() => {
    const start = () => preloadPdfEngine();
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(start, 800);
    return () => window.clearTimeout(timer);
  }, []);

  const handleDownloadVoucher = async (key, payload) => {
    setDownloadingPdfId(key);
    try {
      await generateBookingPDF(payload);
    } catch (err) {
      console.error('PDF voucher generation failed:', err);
      toast?.error?.('Could not generate PDF voucher right now. Please try again.');
    } finally {
      setDownloadingPdfId((prev) => (prev === key ? null : prev));
    }
  };

  const syncReviewToAdminCatalog = (rev) => {
    try {
      const existing = JSON.parse(localStorage.getItem('ts_admin_reviews') || '[]');
      const list = Array.isArray(existing) ? existing : [];
      const adminEntry = {
        id: rev.review_id ?? rev.id ?? nextClientId(),
        userName: liveUser?.name || user?.name || 'Verified Traveler',
        rating: rev.rating,
        comment: `${rev.package_title ? `[${rev.package_title}] ` : ''}${rev.comment}`,
        created_at: rev.created_at || new Date().toISOString().slice(0, 10)
      };
      const deduped = list.filter(item => String(item.id) !== String(adminEntry.id));
      localStorage.setItem('ts_admin_reviews', JSON.stringify([adminEntry, ...deduped]));
    } catch { /* ignore storage errors */ }
  };

  // Quick feedback on dashboard overview
  const [overviewRating, setOverviewRating] = useState(5);
  const [overviewComment, setOverviewComment] = useState('');
  const [overviewSubmitted, setOverviewSubmitted] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState([]);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);

  // Profile edit state
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const initialPhoneParsed = parsePhoneWithCountry(userPhone || '+91 9876543210');
  const [profileCountryCode, setProfileCountryCode] = useState(initialPhoneParsed.countryCode);
  const [profileData, setProfileData] = useState(() => ({
    name: user?.name || 'Alice Walker',
    phone: initialPhoneParsed.digits,
    avatar_url: user?.avatar_url || localStorage.getItem(getUserStorageKey(getActiveEmail(), 'ts_user_avatar')) || '/destination-images/swiss-alps.webp'
  }));
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [profileError, setProfileError] = useState('');

  // Password Change state
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [allPackages, setAllPackages] = useState([]);
  const [liveGuides, setLiveGuides] = useState(CERTIFIED_GUIDES);
  const [apiFaqs, setApiFaqs] = useState([]);
  const [liveTransportServices, setLiveTransportServices] = useState(() => {
    try {
      return dashboardService.getTransportDataSync?.().services || [];
    } catch {
      return [];
    }
  });
  const [flightSearch, setFlightSearch] = useState(() => ({
    from: '',
    to: '',
    departureDate: '',
    travellers: 1
  }));
  const [appliedFlightSearch, setAppliedFlightSearch] = useState(null);
  const [flightSearchError, setFlightSearchError] = useState('');
  const [trainSearch, setTrainSearch] = useState(() => ({
    from: '',
    to: '',
    departureDate: ''
  }));
  const [appliedTrainSearch, setAppliedTrainSearch] = useState(null);
  const [trainSearchError, setTrainSearchError] = useState('');
  const [busSearch, setBusSearch] = useState(() => ({
    from: '',
    to: '',
    departureDate: ''
  }));
  const [appliedBusSearch, setAppliedBusSearch] = useState(null);
  const [busSearchError, setBusSearchError] = useState('');
  const [carSearch, setCarSearch] = useState(() => ({
    from: '',
    to: '',
    departureDate: '',
    pickupTime: ''
  }));
  const [appliedCarSearch, setAppliedCarSearch] = useState(null);
  const [carSearchError, setCarSearchError] = useState('');
  const [helpQuery, setHelpQuery] = useState('');
  const [helpCategory, setHelpCategory] = useState('All');
  const [openFaq, setOpenFaq] = useState(0);
  const [helpTicketForm, setHelpTicketForm] = useState({ category: 'booking', subject: '', message: '' });
  const [helpTicketSent, setHelpTicketSent] = useState('');
  const [userSupportTickets, setUserSupportTickets] = useState(() => {
    try {
      return dashboardService.getCustomerSupportTickets?.(getActiveEmail()) || [];
    } catch {
      return [];
    }
  });
  const [bookingMsg, setBookingMsg] = useState('');
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [checkoutDetails, setCheckoutDetails] = useState(null);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);

  // Toggle body class for Customer Dashboard mobile bottom-nav awareness (prevents TravelMate AI overlap)
  useEffect(() => {
    document.body.classList.add('ts-has-bottom-nav');
    return () => document.body.classList.remove('ts-has-bottom-nav');
  }, []);

  // Outside click listener to dismiss notification bell popover and user avatar dropdown
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest('.ts-notif-wrap')) {
        setShowNotifDropdown(false);
      }
      if (!e.target.closest('.ts-user-profile-btn') && !e.target.closest('.ts-profile-dropdown') && !e.target.closest('.ts-user-menu-dropdown')) {
        setShowUserDropdown(false);
      }
      if (!e.target.closest('.ts-drawer-trigger') && !e.target.closest('.ts-mobile-drawer')) {
        setShowMobileDrawer(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  // Synchronize live Transport Provider services (flights, trains, buses, cars)
  useEffect(() => {
    const syncTransport = () => {
      try {
        const latest = dashboardService.getTransportDataSync?.().services || [];
        setLiveTransportServices(latest);
      } catch { /* ignore */ }
    };
    window.addEventListener('ts_transport_services_updated', syncTransport);
    window.addEventListener('storage', syncTransport);
    return () => {
      window.removeEventListener('ts_transport_services_updated', syncTransport);
      window.removeEventListener('storage', syncTransport);
    };
  }, []);

  // Synchronize support ticket history & admin replies
  useEffect(() => {
    const syncTickets = () => {
      try {
        const list = dashboardService.getCustomerSupportTickets?.(userEmail || getActiveEmail()) || [];
        setUserSupportTickets(list);
      } catch { /* ignore */ }
    };
    syncTickets();
    window.addEventListener('ts_support_tickets_updated', syncTickets);
    window.addEventListener('storage', syncTickets);
    return () => {
      window.removeEventListener('ts_support_tickets_updated', syncTickets);
      window.removeEventListener('storage', syncTickets);
    };
  }, [userEmail]);

  // Synchronize wishlist across routes and storage
  useEffect(() => {
    const syncWishlist = () => {
      const stored = resolveWishlistFromStorage(userEmail || getActiveEmail());
      if (stored.length > 0) setLiveWishlist(stored);
    };
    window.addEventListener('ts_wishlist_updated', syncWishlist);
    window.addEventListener('storage', syncWishlist);
    return () => {
      window.removeEventListener('ts_wishlist_updated', syncWishlist);
      window.removeEventListener('storage', syncWishlist);
    };
  }, [userEmail]);

  // MakeMyTrip Package Filter states for Explore tab
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [pkgSearch, setPkgSearch] = useState('');
  const [sortBy, setSortBy] = useState('recommended');

  // Pre-Trip Checklist state (user-scoped)
  const [checklist, setChecklist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(checklistKey) || localStorage.getItem('ts_travel_checklist') || '{"passport":true,"voucher":true}');
    } catch {
      return { passport: true, voucher: true };
    }
  });

  const toggleChecklistItem = (id) => {
    setChecklist(prev => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(checklistKey, JSON.stringify(next)); } catch { /* ignore */ }
      const allChecked = DEFAULT_CHECKLIST.every(item => next[item.id]);
      if (allChecked && !prev[id]) {
        confetti({ particleCount: 65, spread: 55, origin: { y: 0.6 } });
      }
      return next;
    });
  };

  const checklistCount = DEFAULT_CHECKLIST.filter(item => checklist[item.id]).length;

  const activeCountry = COUNTRIES.find(c => c.code === profileCountryCode) || COUNTRIES[0];

  const flightBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'flight'), [liveBookings]);
  const trainBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'train'), [liveBookings]);
  const busBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'bus'), [liveBookings]);
  const carBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'car'), [liveBookings]);
  const packageBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'package'), [liveBookings]);
  const guideBookings = useMemo(() => liveBookings.filter(b => getBookingType(b) === 'guide'), [liveBookings]);

  const displayedBookings = useMemo(() => {
    if (bookingFilter === 'flight') return flightBookings;
    if (bookingFilter === 'train') return trainBookings;
    if (bookingFilter === 'bus') return busBookings;
    if (bookingFilter === 'car') return carBookings;
    if (bookingFilter === 'package') return packageBookings;
    if (bookingFilter === 'guide') return guideBookings;
    return liveBookings;
  }, [bookingFilter, liveBookings, flightBookings, trainBookings, busBookings, carBookings, packageBookings, guideBookings]);

  const handleCreateFastBooking = (bookingData) => {
    setShowFastBookingModal(null);
    const rawType = bookingData.type || 'flight';
    const typeLabel = rawType === 'flight' ? 'Flight' : rawType === 'train' ? 'Train' : rawType === 'bus' ? 'Bus' : 'Car Rental';

    setCheckoutDetails({
      id: bookingData.serviceId || null,
      vehicleId: bookingData.serviceId || null,
      serviceId: bookingData.serviceId || null,
      type: rawType,
      item_type: rawType,
      title: bookingData.title,
      destination: bookingData.to,
      departure: bookingData.from,
      dates: `${bookingData.date} to ${bookingData.returnDate || bookingData.date}`,
      startDate: bookingData.date,
      endDate: bookingData.returnDate || bookingData.date,
      travel_date: bookingData.date,
      guests: Number(bookingData.guests || 2),
      seat: bookingData.seat,
      carrier: bookingData.carrier,
      departureTime: bookingData.departureTime || '',
      gate: bookingData.gate,
      price: Number(bookingData.amount),
      subtotal: Number(bookingData.amount),
      image: bookingData.image || '/destination-images/paris.webp',
      typeLabel,
      notes: [
        bookingData.flightCode ? `Flight: ${bookingData.flightCode}` : '',
        bookingData.passengerName ? `Passenger: ${bookingData.passengerName}` : '',
        bookingData.passengerContact ? `Contact: ${bookingData.passengerContact}` : '',
        bookingData.specialRequests ? `Requests: ${bookingData.specialRequests}` : ''
      ].filter(Boolean).join(' · ')
    });
    setShowCheckoutModal(true);
  };

  const handleCancelBooking = async (bookingId) => {
    const targetBooking = liveBookings.find(b => (
      String(b.booking_id) === String(bookingId) ||
      String(b.id) === String(bookingId) ||
      String(b.display_id) === String(bookingId)
    ));
    if (targetBooking && getBookingStatusDisplay(targetBooking).label === 'Finished') {
      setBookingMsg('Completed or past trips cannot be cancelled.');
      setTimeout(() => setBookingMsg(''), 4000);
      return;
    }
    if (!window.confirm('Are you sure you want to cancel this booking? This will update your reservation status to Cancelled.')) {
      return;
    }

    const cleanNumericId = String(targetBooking?.booking_id || bookingId || '').replace(/\D/g, '');
    if (cleanNumericId && isServerAuthenticated()) {
      try {
        await api.put(`/bookings/${cleanNumericId}/status`, { action: 'cancelled' });
      } catch (err) {
        if (err.response?.status && err.response.status < 500) {
          setBookingMsg(err.response.data?.message || 'Unable to cancel this booking.');
          setTimeout(() => setBookingMsg(''), 4000);
          return;
        }
      }
    }

    if (targetBooking && String(targetBooking.status || '').toLowerCase() !== 'cancelled') {
      const bType = getBookingType(targetBooking);
      if (['flight', 'train', 'bus', 'car'].includes(bType)) {
        dashboardService.restoreTransportSeats(targetBooking.service_id || targetBooking.serviceId, targetBooking.guests || 1, targetBooking.package_title);
      }
    }

    setLiveBookings(prev => {
      const updated = prev.map(b => (
        String(b.booking_id) === String(bookingId) ||
        String(b.id) === String(bookingId) ||
        String(b.display_id) === String(bookingId)
      ) ? { ...b, status: 'Cancelled', booking_status: 'Cancelled' } : b);
      try {
        localStorage.setItem(tripKey, JSON.stringify(updated));
      } catch (_err) {
        void _err;
      }
      return updated;
    });
    setBookingMsg(`Booking ${bookingId} has been cancelled.`);
    setTimeout(() => setBookingMsg(''), 4000);
  };

  const handleBookGuide = (guide) => {
    setBookingMsg('');
    const s = new Date();
    s.setDate(s.getDate() + 7);
    const startStr = s.toISOString().split('T')[0];
    const e = new Date(s);
    e.setDate(e.getDate() + 1);
    const endStr = e.toISOString().split('T')[0];

    setCheckoutDetails({
      id: guide.id || guide.guide_id,
      guideId: guide.guide_id || guide.id,
      guide_id: guide.guide_id || guide.id,
      guideName: guide.name,
      guide_name: guide.name,
      item_id: guide.id || guide.guide_id,
      type: 'guide',
      item_type: 'guide',
      title: `Private Guided Excursion with ${guide.name}`,
      destination: guide.location,
      image: guide.avatarUrl || guide.image_url,
      subtotal: guide.dailyRate || guide.price_per_day || 350,
      price: guide.dailyRate || guide.price_per_day || 350,
      guests: 2,
      startDate: startStr,
      endDate: endStr,
      notes: `Certified Guide: ${guide.name} (${Array.isArray(guide.languages) ? guide.languages.join(', ') : 'English'})`
    });
    setShowCheckoutModal(true);
  };

  const handleSaveTripPlan = async (e) => {
    e.preventDefault();
    const fallbackId = nextClientId();
    const draftPlan = {
      plan_id: fallbackId,
      id: fallbackId,
      title: planForm.title || `${planForm.destination} Custom Tour`,
      destination: planForm.destination,
      startDate: planForm.startDate,
      endDate: planForm.endDate,
      budget: Number(planForm.budget) || 1500,
      status: planForm.status || 'Planning',
      notes: planForm.notes,
      created_at: new Date().toISOString()
    };

    let savedPlan = draftPlan;
    if (isServerAuthenticated()) {
      try {
        const res = await api.post('/trip-plans', {
          userId: liveUser?.user_id || liveUser?.id,
          title: draftPlan.title,
          startDate: draftPlan.startDate,
          endDate: draftPlan.endDate,
          budget: draftPlan.budget,
          status: draftPlan.status,
          itinerary: { destinationName: draftPlan.destination, notes: draftPlan.notes, status: draftPlan.status }
        });
        if (res.data?.plan) {
          const dbId = res.data.plan.tplan_id || res.data.plan.plan_id || res.data.plan.id;
          savedPlan = { ...draftPlan, ...res.data.plan, plan_id: dbId, id: dbId };
        }
      } catch (err) {
        if (err.response?.status && err.response.status < 500) {
          setBookingMsg(err.response.data?.message || 'Unable to save trip plan.');
          setTimeout(() => setBookingMsg(''), 4000);
          return;
        }
      }
    }

    const updated = [savedPlan, ...savedTripPlans];
    setSavedTripPlans(updated);
    try {
      localStorage.setItem(plansKey, JSON.stringify(updated));
    } catch (_err) {
      void _err;
    }
    setShowAddPlanModal(false);
    confetti({ particleCount: 50, spread: 50, origin: { y: 0.6 } });
    setBookingMsg(`🎉 Trip plan "${savedPlan.title}" created successfully!`);
    setTimeout(() => setBookingMsg(''), 4000);
  };

  const handleCreateAgentInquiry = async (event) => {
    event.preventDefault();
    setAgentInquiryLoading(true);
    setAgentInquiryError('');
    setAgentInquiryMessage('');
    try {
      const response = await api.post('/customer/inquiries', agentInquiryForm);
      setAgentInquiries(previous => [response.data.inquiry, ...previous]);
      setAgentInquiryForm(previous => ({ ...previous, subject: '', message: '' }));
      setAgentInquiryMessage('Inquiry delivered to the selected travel agent.');
    } catch (error) {
      setAgentInquiryError(error.response?.data?.message || 'Inquiry was not sent. Check your API connection and retry.');
    } finally {
      setAgentInquiryLoading(false);
    }
  };

  const handleQuoteResponse = async (plan, status) => {
    const planId = plan.plan_id || plan.tplan_id || plan.id;
    const previousPlans = savedTripPlans;
    setQuoteUpdatingPlanId(planId);
    setSavedTripPlans(previous => previous.map(item =>
      String(item.plan_id || item.tplan_id || item.id) === String(planId)
        ? { ...item, quoteStatus: status }
        : item
    ));
    try {
      await api.put(`/trip-plans/${planId}/quote-status`, { status });
      setBookingMsg(`Quote ${status.toLowerCase()}.`);
    } catch (error) {
      setSavedTripPlans(previousPlans);
      setBookingMsg(error.response?.data?.message || 'Your response was not saved. Check the API connection and retry.');
    } finally {
      setQuoteUpdatingPlanId(null);
    }
    setTimeout(() => setBookingMsg(''), 3500);
  };

  const handleDeleteTripPlan = async (planId) => {
    if (planId == null) return;
    if (isServerAuthenticated()) {
      const numericId = Number(planId);
      if (Number.isInteger(numericId) && numericId > 0 && numericId < 1e12) {
        try {
          await api.delete(`/trip-plans/${numericId}`);
        } catch (err) {
          if (err.response?.status && err.response.status !== 404 && err.response.status < 500) {
            setBookingMsg(err.response.data?.message || 'Unable to delete trip plan.');
            setTimeout(() => setBookingMsg(''), 4000);
            return;
          }
        }
      }
    }
    const updated = savedTripPlans.filter(p => {
      const pid = p.plan_id ?? p.id ?? p.tplan_id;
      if (pid == null) return true;
      return String(pid) !== String(planId);
    });
    setSavedTripPlans(updated);
    try {
      localStorage.setItem(plansKey, JSON.stringify(updated));
    } catch (_err) {
      void _err;
    }
    setBookingMsg('Trip plan removed.');
    setTimeout(() => setBookingMsg(''), 3000);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg('');
    setPasswordError('');
    if (passwordForm.newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    try {
      const res = await changePassword({
        email: liveUser?.email,
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword
      });
      setPasswordMsg(`🎉 ${res.message || 'Password updated successfully! You can now log in with your new password.'}`);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordMsg(''), 6000);
    } catch (err) {
      setPasswordError(err.message || 'Failed to update password.');
    }
  };

  // Working Logout handler
  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Fetch live user profile and dashboard data from backend API (or hydrate cleanly in offline demo mode)
  const fetchLiveDashboard = () => loadDashboardState({
    user,
    formatPrice,
    isDemoUser,
    setAllPackages,
    setLiveGuides,
    setApiFaqs,
    setDbUser,
    setLiveBookings,
    setLiveWishlist,
    setReviews,
    setNotifications,
    setSavedTripPlans,
    setUserSupportTickets,
    setProfileCountryCode,
    setProfileData
  });

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    loadDashboardState({
      user,
      formatPrice,
      isDemoUser,
      setAllPackages,
      setLiveGuides,
      setApiFaqs,
      setDbUser,
      setLiveBookings,
      setLiveWishlist,
      setReviews,
      setNotifications,
      setSavedTripPlans,
      setUserSupportTickets,
      setProfileCountryCode,
      setProfileData
    });
  }, [user, navigate, formatPrice, isDemoUser]);

  useEffect(() => {
    if (!user || !isServerAuthenticated()) return undefined;
    let active = true;
    Promise.all([api.get('/customer/inquiries'), api.get('/agents')])
      .then(([inquiryResponse, agentResponse]) => {
        if (!active) return;
        setAgentInquiries(Array.isArray(inquiryResponse.data?.inquiries) ? inquiryResponse.data.inquiries : []);
        setAvailableAgents(Array.isArray(agentResponse.data?.agents) ? agentResponse.data.agents : []);
      })
      .catch(error => {
        if (active) setAgentInquiryError(error.response?.data?.message || 'Agent inbox is unavailable. Check your API connection.');
      });
    return () => { active = false; };
  }, [user]);

  const liveUser = dbUser || user;
  const unreadNotifCount = notifications.filter(n => !n.is_read).length;

  // In-Dashboard Booking Handler -> Opens Secure Checkout & Payment Modal
  const handleBookPackage = (pkg) => {
    setBookingMsg('');
    const pkgId = pkg.package_id || pkg.id || 1;
    const priceNum = Number(pkg.price || 1045);
    const s = new Date();
    s.setDate(s.getDate() + 14);
    const startStr = s.toISOString().split('T')[0];
    const e = new Date(s);
    e.setDate(e.getDate() + (pkg.days || 7));
    const endStr = e.toISOString().split('T')[0];

    setCheckoutDetails({
      id: pkgId,
      packageId: pkgId,
      type: 'package',
      title: pkg.title || 'Tour Package Booking',
      destination: pkg.destination || pkg.location || 'Global Destination',
      image: pkg.image_url || pkg.image || '/package-images/1-maldives.webp',
      subtotal: priceNum * 2,
      price: priceNum,
      guests: 2,
      startDate: startStr,
      endDate: endStr
    });
    setShowCheckoutModal(true);
  };

  const handleCheckoutSuccess = (confirmedBooking) => {
    setShowCheckoutModal(false);
    setLiveBookings(prev => [confirmedBooking, ...prev]);
    confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
    const isGuide = getBookingType(confirmedBooking) === 'guide';
    if (isGuide) {
      setBookingMsg(`🎉 Tour guide booking confirmed for "${confirmedBooking.package_title}"! View your booked guide reservation in the section below.`);
      setActiveTab('guides');
    } else {
      setBookingMsg(`🎉 Booking confirmed for "${confirmedBooking.package_title}"! Download your official voucher.`);
      setActiveTab('bookings');
    }
    setTimeout(() => setBookingMsg(''), 6000);
  };

  // Wishlist Handlers (Add & Remove)
  const handleAddToWishlist = async (pkg) => {
    const pkgId = pkg.package_id || pkg.id;
    const isAlready = liveWishlist.some(w => (w.package_id || w.id) === pkgId);
    if (isAlready) {
      await handleRemoveFromWishlist(pkgId);
      return;
    }

    const newWish = createFallbackWishlistItem(pkg);

    // Keep localStorage synchronized across packages and dashboard
    try {
      const local = JSON.parse(localStorage.getItem(wishKey) || '[]');
      if (!local.includes(pkgId)) local.push(pkgId);
      localStorage.setItem(wishKey, JSON.stringify(local));
    } catch { /* ignore */ }

    if (isServerAuthenticated()) {
      try {
        const { data } = await api.post('/wishlist', {
          userId: liveUser?.user_id || liveUser?.id,
          packageId: pkgId
        });
        if (data.success) {
          setBookingMsg(`❤️ Saved "${pkg.title}" to your wishlist!`);
          await fetchLiveDashboard();
          setTimeout(() => setBookingMsg(''), 4000);
          return;
        }
      } catch {
        /* Fallback to state */
      }
    }

    setLiveWishlist(prev => [newWish, ...prev.filter(w => (w.package_id || w.id) !== pkgId)]);
    setBookingMsg(`❤️ Saved "${pkg.title}" to your wishlist!`);
    setTimeout(() => setBookingMsg(''), 4000);
  };

  const handleRemoveFromWishlist = async (pkgId) => {
    if (isServerAuthenticated()) {
      try {
        await api.delete(`/wishlist/${pkgId}`);
      } catch (err) {
        if (err.response?.status && err.response.status < 500 && err.response.status !== 404) {
          setBookingMsg(err.response.data?.message || 'Unable to remove wishlist item.');
          setTimeout(() => setBookingMsg(''), 3000);
          return;
        }
      }
    }

    try {
      const local = JSON.parse(localStorage.getItem(wishKey) || '[]').filter(x => Number(x) !== Number(pkgId) && x !== pkgId);
      localStorage.setItem(wishKey, JSON.stringify(local));
    } catch { /* ignore */ }

    setLiveWishlist(prev => prev.filter(w => Number(w.package_id || w.id) !== Number(pkgId)));
    setBookingMsg('Package removed from your wishlist.');
    setTimeout(() => setBookingMsg(''), 3000);
  };

  // Notification Handlers
  const handleMarkAllNotificationsRead = async () => {
    if (isServerAuthenticated()) {
      try {
        await api.put('/notifications/read-all');
      } catch { /* ignore */ }
    }
    setNotifications(prev => {
      const next = prev.map(n => ({ ...n, is_read: 1 }));
      try { localStorage.setItem(notifKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleMarkNotificationRead = async (notifId) => {
    if (notifId == null) return;
    if (isServerAuthenticated()) {
      try {
        await api.put(`/notifications/${notifId}/read`);
      } catch { /* ignore */ }
    }
    setNotifications(prev => {
      const next = prev.map(n => (n.notification_id ?? n.id) === notifId ? { ...n, is_read: 1 } : n);
      try { localStorage.setItem(notifKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // Save profile updates with country and name validation
  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSavedMsg('');

    const trimmedName = profileData.name.trim();
    if (!/^[A-Za-z\s]{2,100}$/.test(trimmedName)) {
      setProfileError('Full Name must contain only alphabetic characters and spaces (2-100 characters).');
      return;
    }

    const phoneDigits = profileData.phone.replace(/\D/g, '');
    if (activeCountry.code === 'IN' && phoneDigits.length !== 10) {
      setProfileError('For India (+91), the mobile number must be exactly 10 digits.');
      return;
    }
    if (phoneDigits.length < 7 || phoneDigits.length > activeCountry.digits) {
      setProfileError(`For ${activeCountry.name}, mobile number must be between 7 and ${activeCountry.digits} digits.`);
      return;
    }

    const fullPhoneNumber = `${activeCountry.dialCode} ${phoneDigits}`;
    setIsSavingProfile(true);

    if (isServerAuthenticated()) {
      try {
        const { data } = await api.put('/users/profile', {
          userId: liveUser?.user_id || liveUser?.id,
          name: trimmedName,
          phone: fullPhoneNumber,
          countryCode: activeCountry.dialCode,
          avatar_url: profileData.avatar_url
        });
        if (data.success && data.user) {
          setDbUser(data.user);
          if (profileData.avatar_url) {
            try { localStorage.setItem(avatarKey, profileData.avatar_url); } catch { /* ignore */ }
          }
          setProfileSavedMsg('Profile updated successfully!');
          setIsSavingProfile(false);
          setTimeout(() => setProfileSavedMsg(''), 4000);
          return;
        }
      } catch (err) {
        if (err.response?.status && err.response.status < 500) {
          setProfileError(err.response.data?.message || 'Unable to update profile.');
          setIsSavingProfile(false);
          return;
        }
      }
    }

    const updatedUser = {
      ...(dbUser || user || {}),
      name: trimmedName,
      phone: fullPhoneNumber,
      avatar_url: profileData.avatar_url || liveUser?.avatar_url || '/destination-images/swiss-alps.webp'
    };
    setDbUser(updatedUser);
    try {
      localStorage.setItem('ts_user_profile', JSON.stringify(updatedUser));
      if (profileData.avatar_url) {
        localStorage.setItem(avatarKey, profileData.avatar_url);
      }
    } catch { /* ignore */ }
    setProfileSavedMsg('Profile updated successfully!');
    setIsSavingProfile(false);
    setTimeout(() => setProfileSavedMsg(''), 4000);
  };

  // Review & Feedback Form Handlers
  const handleSaveReview = async (e) => {
    e.preventDefault();
    if (!editingReview && !reviewForm.packageId) {
      setReviewStatusMsg('Please select a completed booking or service to review.');
      return;
    }
    const chosenBooked = bookedPackages.find(p => String(p.package_id) === String(reviewForm.packageId));
    if (chosenBooked && !chosenBooked.isFinished) {
      setReviewStatusMsg(`Reviews can only be submitted after your booking dates have finished (${chosenBooked.date || 'past trip date'}).`);
      return;
    }
    if (!reviewForm.comment.trim()) {
      setReviewStatusMsg('Please write your review feedback before submitting.');
      return;
    }

    setIsSubmittingReview(true);
    setReviewStatusMsg('');

    try {
      if (editingReview) {
        const targetRevId = editingReview.review_id ?? editingReview.id;
        if (isServerAuthenticated()) {
          const { data } = await api.put(`/reviews/${targetRevId}`, {
            userId: liveUser?.user_id || liveUser?.id,
            rating: reviewForm.rating,
            comment: reviewForm.comment.trim()
          });
          if (!data.success) {
            setReviewStatusMsg(data.message || 'Unable to confirm the review update. Please try again.');
            setIsSubmittingReview(false);
            return;
          }
          if (data.success) {
            const updated = reviews.map(r => (r.review_id ?? r.id) === targetRevId ? {
              ...r,
              rating: reviewForm.rating,
              comment: reviewForm.comment.trim(),
              updated_at: new Date().toISOString()
            } : r);
            setReviews(updated);
            try { localStorage.setItem(reviewsKey, JSON.stringify(updated)); } catch { /* ignore */ }
            setEditingReview(null);
            setReviewForm({ rating: 5, comment: '', packageId: '' });
            setReviewStatusMsg('✓ Review updated successfully in your account!');
            setIsSubmittingReview(false);
            setTimeout(() => setReviewStatusMsg(''), 4000);
            return;
          }
        }
      } else {
        const chosenPkg = chosenBooked
          || allPackages.find(p => String(p.package_id || p.id) === String(reviewForm.packageId))
          || { title: 'Tour Package' };
        if (isServerAuthenticated()) {
          const { data } = await api.post('/reviews', {
            userId: liveUser?.user_id || liveUser?.id,
            bookingId: chosenBooked?.booking_id || null,
            packageId: chosenBooked?.realPackageId || (Number(chosenPkg?.package_id || chosenPkg?.id) > 0 && Number(chosenPkg?.package_id || chosenPkg?.id) < 100 ? Number(chosenPkg?.package_id || chosenPkg?.id) : null),
            packageTitle: chosenPkg?.title || 'Tour Experience',
            rating: reviewForm.rating,
            comment: reviewForm.comment.trim()
          });
          if (!data.success) {
            setReviewStatusMsg(data.message || 'Unable to confirm the review submission. Please try again.');
            setIsSubmittingReview(false);
            return;
          }
          if (data.success) {
            const newRev = {
              review_id: data.reviewId || nextClientId(),
              user_id: liveUser?.user_id || liveUser?.id,
              booking_id: data.booking_id || chosenBooked?.booking_id || null,
              package_id: data.package_id || chosenBooked?.realPackageId || null,
              rating: reviewForm.rating,
              comment: reviewForm.comment.trim(),
              package_title: data.package_title || chosenPkg?.title || 'Tour Experience',
              created_at: new Date().toISOString()
            };
            const next = [newRev, ...reviews];
            setReviews(next);
            try { localStorage.setItem(reviewsKey, JSON.stringify(next)); } catch { /* ignore */ }
            syncReviewToAdminCatalog(newRev);
            setReviewForm({ rating: 5, comment: '', packageId: '' });
            setReviewStatusMsg('✓ Thank you! Your review has been submitted and published.');
            setIsSubmittingReview(false);
            setTimeout(() => setReviewStatusMsg(''), 4000);
            return;
          }
        }
      }
    } catch (err) {
      if (isServerAuthenticated()) {
        setReviewStatusMsg(err.response?.data?.message || 'Unable to save your review. Please try again when the service is available.');
        setIsSubmittingReview(false);
        return;
      }
      console.warn('Review save fallback:', err);
    }

    // Local fallback update for offline mode
    if (editingReview) {
      const targetRevId = editingReview.review_id ?? editingReview.id;
      const updated = reviews.map(r => (r.review_id ?? r.id) === targetRevId ? {
        ...r,
        rating: reviewForm.rating,
        comment: reviewForm.comment.trim(),
        updated_at: new Date().toISOString()
      } : r);
      setReviews(updated);
      try { localStorage.setItem(reviewsKey, JSON.stringify(updated)); } catch { /* ignore */ }
      setEditingReview(null);
      setReviewStatusMsg('Review updated on this device only; it will not update Admin Reviews unless the server is available.');
    } else {
      const chosenPkg = chosenBooked
        || allPackages.find(p => String(p.package_id || p.id) === String(reviewForm.packageId))
        || { title: 'Tour Package' };
      const fallbackRev = createFallbackReview(
        chosenPkg?.title || 'Tour Package',
        reviewForm.rating,
        reviewForm.comment.trim()
      );
      const next = [fallbackRev, ...reviews];
      setReviews(next);
      try { localStorage.setItem(reviewsKey, JSON.stringify(next)); } catch { /* ignore */ }
      syncReviewToAdminCatalog(fallbackRev);
      setReviewStatusMsg('✓ Review submitted successfully and published!');
    }
    setReviewForm({ rating: 5, comment: '', packageId: '' });
    setIsSubmittingReview(false);
    setTimeout(() => setReviewStatusMsg(''), 4000);
  };

  const handleDeleteReview = async (rev) => {
    const targetRevId = rev.review_id ?? rev.id;
    if (targetRevId == null) return;
    if (isServerAuthenticated() && Number(targetRevId) < 1e12) {
      try {
        await api.delete(`/reviews/${targetRevId}`);
      } catch (err) {
        if (err.response?.status && err.response.status !== 404 && err.response.status < 500) {
          setReviewStatusMsg(err.response.data?.message || 'Unable to delete review.');
          return;
        }
      }
    }
    const next = reviews.filter(r => String(r.review_id ?? r.id) !== String(targetRevId));
    setReviews(next);
    try { localStorage.setItem(reviewsKey, JSON.stringify(next)); } catch { /* ignore */ }
    setReviewStatusMsg('Review deleted.');
    setTimeout(() => setReviewStatusMsg(''), 3000);
  };

  const handleStartEditReview = (rev) => {
    setEditingReview(rev);
    setReviewForm({
      rating: rev.rating,
      comment: rev.comment,
      packageId: rev.package_id || ''
    });
    setActiveTab('reviews');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEditReview = () => {
    setEditingReview(null);
    setReviewForm({ rating: 5, comment: '', packageId: '' });
  };

  // Submit quick feedback from dashboard overview card
  const handleQuickOverviewReview = async () => {
    if (!overviewComment.trim()) return;
    const completedBooking = liveBookings.find(b => getBookingStatusDisplay(b).label === 'Finished') || liveBookings[0];
    const targetTitle = completedBooking?.package_title || 'TravelSphere Journey';
    let createdReviewId = nextClientId();

    if (isServerAuthenticated()) {
      try {
        const res = await api.post('/reviews', {
          userId: liveUser?.user_id || liveUser?.id,
          bookingId: completedBooking?.booking_id || null,
          packageId: completedBooking?.package_id || 1,
          packageTitle: targetTitle,
          rating: overviewRating,
          comment: overviewComment.trim()
        });
        if (res.data?.reviewId) createdReviewId = res.data.reviewId;
      } catch (err) {
        if (err.response?.status && err.response.status < 500) {
          setBookingMsg(err.response.data?.message || 'Complete a trip first to submit a review.');
          setTimeout(() => setBookingMsg(''), 4000);
          return;
        }
      }
    }

    const quickRev = {
      ...createFallbackReview(targetTitle, overviewRating, overviewComment.trim()),
      review_id: createdReviewId
    };
    const next = [quickRev, ...reviews];
    setReviews(next);
    try { localStorage.setItem(reviewsKey, JSON.stringify(next)); } catch { /* ignore */ }
    setOverviewSubmitted(true);
    setOverviewComment('');
    setTimeout(() => setOverviewSubmitted(false), 4000);
  };

  return (
    <div className="ts-dashboard-page">
      
      {/* 1. TOP HEADER NAVBAR */}
      <header className="ts-top-nav">
        <div className="ts-top-nav-left">
          <Link to="/" className="ts-logo-wrap">
            <div className="ts-logo-icon">✈</div>
            <span>TravelSphere</span>
          </Link>
        </div>

        <nav className="ts-nav-links" aria-label="Primary Dashboard Links">
          <button 
            className={`ts-nav-link ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            Dashboard
          </button>
          <button 
            className={`ts-nav-link ${activeTab === 'bookings' ? 'active' : ''}`}
            onClick={() => setActiveTab('bookings')}
          >
            Bookings
          </button>
          <button 
            className={`ts-nav-link ${activeTab === 'plans' ? 'active' : ''}`}
            onClick={() => setActiveTab('plans')}
          >
            Trip Plans ({savedTripPlans.length})
          </button>
          <button 
            className={`ts-nav-link ${activeTab === 'explore' ? 'active' : ''}`}
            onClick={() => setActiveTab('explore')}
          >
            Explore
          </button>
        </nav>

        <div className="ts-header-right">
          <CurrencySwitcher variant="light" />
          <div className="ts-search-pill" style={{ position: 'relative' }}>
            <Search size={16} color="#94a3b8" />
            <input 
              type="text" 
              placeholder="Search trips, destination..." 
              value={searchQuery}
              onFocus={() => setShowSearchRecs(true)}
              onBlur={() => setTimeout(() => setShowSearchRecs(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPkgSearch(e.target.value);
                setShowSearchRecs(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setShowSearchRecs(false);
                  setActiveTab('explore');
                }
              }}
            />
            {showSearchRecs && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  left: 0,
                  width: '320px',
                  maxWidth: '90vw',
                  background: '#ffffff',
                  borderRadius: '14px',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.2)',
                  zIndex: 1200,
                  padding: '0.5rem',
                  textAlign: 'left'
                }}
              >
                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0.35rem 0.6rem' }}>
                  {searchQuery.trim() ? 'Matching Recommendations' : 'Recommended Destinations & Packages'}
                </div>
                {searchRecommendations.length > 0 ? (
                  searchRecommendations.map(rec => (
                    <button
                      key={rec.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery(rec.query);
                        setPkgSearch(rec.query);
                        setShowSearchRecs(false);
                        setActiveTab('explore');
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        padding: '0.5rem 0.6rem',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <SmartImage src={rec.image} alt={rec.title} style={{ width: 38, height: 38, borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {rec.title}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {rec.type} • {rec.subtitle}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#a3704c' }}>
                        {formatPrice(rec.price)}
                      </span>
                    </button>
                  ))
                ) : (
                  <div style={{ padding: '0.75rem', fontSize: '0.8rem', color: '#64748b', textAlign: 'center' }}>
                    No matching destinations found. Press Enter to search all packages.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* NOTIFICATION BELL WITH DROPDOWN */}
          <div className="ts-notif-wrap">
            <button 
              className="ts-notif-btn" 
              title="Notifications"
              onClick={() => setShowNotifDropdown(prev => !prev)}
              aria-label="View notifications"
            >
              <Bell size={20} />
              {unreadNotifCount > 0 && <span className="ts-notif-badge">{unreadNotifCount}</span>}
            </button>

            {showNotifDropdown && (
              <div className="ts-notif-dropdown">
                <div className="ts-notif-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Bell size={16} color="#2563eb" />
                    <span>Notifications ({notifications.length})</span>
                  </div>
                  {unreadNotifCount > 0 && (
                    <button 
                      type="button" 
                      className="ts-notif-mark-read"
                      onClick={handleMarkAllNotificationsRead}
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="ts-notif-list">
                  {notifications.length > 0 ? (
                    notifications.map((notif, idx) => {
                      const notifId = notif.notification_id ?? notif.id ?? idx;
                      return (
                      <div 
                        key={notifId}
                        className={`ts-notif-item ${notif.is_read ? '' : 'unread'}`}
                        onClick={() => handleMarkNotificationRead(notifId)}
                      >
                        <div className="ts-notif-item-top">
                          <div className="ts-notif-item-title">
                            {!notif.is_read && <span className="ts-unread-dot" />}
                            <span>{notif.title}</span>
                          </div>
                          <span className="ts-notif-time">
                            {notif.created_at ? formatDate(notif.created_at) : 'Recent'}
                          </span>
                        </div>
                        <div className="ts-notif-msg">{notif.message}</div>
                      </div>
                      );
                    })
                  ) : (
                    <div style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.85rem' }}>
                      <CheckCircle size={24} color="#16a34a" style={{ margin: '0 auto 0.5rem auto', display: 'block' }} />
                      You have no new notifications.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="ts-user-profile-wrap" style={{ position: 'relative' }}>
            <div 
              className="ts-user-profile-btn" 
              onClick={() => setShowUserDropdown(prev => !prev)}
              style={{ cursor: 'pointer' }}
            >
              <SmartImage 
                src={liveUser?.avatar_url || "/destination-images/swiss-alps.webp"} 
                alt="User Avatar" 
                className="ts-user-avatar"
              />
              <div className="ts-user-info-text">
                <span className="ts-user-name">{liveUser?.name || 'Traveler'}</span>
                <span className="ts-user-tag">Verified Member</span>
              </div>
              <ChevronDown size={14} color="#64748b" className="ts-user-chevron" style={{ transform: showUserDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
            </div>

            {showUserDropdown && (
              <div 
                className="ts-user-menu-dropdown" 
                style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: '220px', maxWidth: 'calc(100vw - 20px)', background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 20px 40px -15px rgba(0,0,0,0.18)', zIndex: 1000, padding: '8px 0', animation: 'fadeIn 0.15s ease' }}
              >
                <div style={{ padding: '8px 16px', borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>{liveUser?.name || 'Alice Walker'}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{liveUser?.email || 'customer@travelsphere.org'}</div>
                </div>
                <button 
                  type="button" 
                  onClick={() => { setActiveTab('profile'); setShowUserDropdown(false); }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: 'none', border: 'none', fontSize: '0.84rem', fontWeight: 600, color: '#334155', cursor: 'pointer', textAlign: 'left' }}
                >
                  <User size={15} color="#a3704c" /> My Profile
                </button>
                <button 
                  type="button" 
                  onClick={() => { setActiveTab('settings'); setShowUserDropdown(false); }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: 'none', border: 'none', fontSize: '0.84rem', fontWeight: 600, color: '#334155', cursor: 'pointer', textAlign: 'left' }}
                >
                  <Settings size={15} color="#a3704c" /> Account Settings
                </button>
                <div style={{ height: '1px', background: '#f1f5f9', margin: '4px 0' }} />
                <button 
                  type="button" 
                  onClick={() => { setShowUserDropdown(false); handleLogout(); }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: 'none', border: 'none', fontSize: '0.84rem', fontWeight: 700, color: '#dc2626', cursor: 'pointer', textAlign: 'left' }}
                >
                  <LogOut size={15} color="#dc2626" /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE NAVIGATION DRAWER & BACKDROP */}
      {showMobileDrawer && createPortal(
        <div className="ts-mobile-drawer-portal">
          <div className="ts-mobile-drawer-backdrop" onClick={() => setShowMobileDrawer(false)} />
          <aside className="ts-mobile-drawer">
            <div className="ts-drawer-header">
              <div className="ts-drawer-user">
                <SmartImage 
                  src={liveUser?.avatar_url || "/destination-images/swiss-alps.webp"} 
                  alt="Avatar" 
                  className="ts-drawer-avatar"
                />
                <div>
                  <div className="ts-drawer-name">{liveUser?.name || 'Traveler'}</div>
                  <div className="ts-drawer-email">{liveUser?.email || 'customer@travelsphere.org'}</div>
                </div>
              </div>
              <button 
                type="button" 
                className="ts-drawer-close-btn"
                onClick={() => setShowMobileDrawer(false)}
                aria-label="Close navigation menu"
              >
                <X size={20} />
              </button>
            </div>

            <nav className="ts-drawer-nav" aria-label="Secondary and Account Navigation">
              <div className="ts-drawer-section-title">BOOKING CATEGORIES</div>
              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'bookings' && bookingFilter === 'flight' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('flight'); setShowMobileDrawer(false); }}
              >
                <Plane size={18} />
                <span>Flights</span>
                {flightBookings.length > 0 && <span className="ts-drawer-badge">{flightBookings.length}</span>}
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'bookings' && bookingFilter === 'train' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('train'); setShowMobileDrawer(false); }}
              >
                <Train size={18} />
                <span>Trains</span>
                {trainBookings.length > 0 && <span className="ts-drawer-badge">{trainBookings.length}</span>}
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'bookings' && bookingFilter === 'bus' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('bus'); setShowMobileDrawer(false); }}
              >
                <Bus size={18} />
                <span>Buses</span>
                {busBookings.length > 0 && <span className="ts-drawer-badge">{busBookings.length}</span>}
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'bookings' && bookingFilter === 'car' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('car'); setShowMobileDrawer(false); }}
              >
                <Car size={18} />
                <span>Car Rentals</span>
                {carBookings.length > 0 && <span className="ts-drawer-badge">{carBookings.length}</span>}
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'bookings' && bookingFilter === 'guide' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('guide'); setShowMobileDrawer(false); }}
              >
                <Award size={18} />
                <span>Booked Tour Guides</span>
                {guideBookings.length > 0 && <span className="ts-drawer-badge">{guideBookings.length}</span>}
              </button>

              <div className="ts-drawer-section-title">DISCOVER &amp; COMMUNITY</div>
              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'explore' ? 'active' : ''}`}
                onClick={() => { setActiveTab('explore'); setShowMobileDrawer(false); }}
              >
                <Compass size={18} />
                <span>Explore Packages</span>
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'guides' ? 'active' : ''}`}
                onClick={() => { setActiveTab('guides'); setShowMobileDrawer(false); }}
              >
                <Award size={18} />
                <span>Hire Tour Guides</span>
              </button>

              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'reviews' ? 'active' : ''}`}
                onClick={() => { setActiveTab('reviews'); setShowMobileDrawer(false); }}
              >
                <MessageSquare size={18} />
                <span>My Reviews</span>
                {reviews.length > 0 && <span className="ts-drawer-badge">{reviews.length}</span>}
              </button>

              <div className="ts-drawer-section-title">ACCOUNT &amp; SUPPORT</div>
              <button 
                type="button"
                className={`ts-drawer-link ${activeTab === 'profile' || activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => { setActiveTab('profile'); setShowMobileDrawer(false); }}
              >
                <Settings size={18} />
                <span>Account &amp; Profile</span>
              </button>

              <button 
                type="button"
                className="ts-drawer-link"
                onClick={() => { setShowMobileDrawer(false); navigate('/support'); }}
              >
                <HelpCircle size={18} />
                <span>Help &amp; FAQs</span>
              </button>

              <button 
                type="button"
                className="ts-drawer-link"
                onClick={() => { setShowMobileDrawer(false); navigate('/'); }}
              >
                <ExternalLink size={18} />
                <span>TravelSphere Home</span>
              </button>
            </nav>

            <div className="ts-drawer-footer">
              <button 
                type="button" 
                className="ts-drawer-logout-btn"
                onClick={() => { setShowMobileDrawer(false); handleLogout(); }}
              >
                <LogOut size={16} /> Sign Out Account
              </button>
            </div>
          </aside>
        </div>,
        document.body
      )}

      {/* 2. BODY LAYOUT (SIDEBAR + MAIN CONTENT) */}
      <div className="ts-dashboard-body">
        
        {/* LEFT SIDEBAR MENU */}
        <aside className="ts-sidebar">
          <div>
            <div className="ts-sidebar-title">PORTAL MENU</div>
            <nav className="ts-sidebar-menu" aria-label="Portal menu">
              <button 
                className={`ts-sidebar-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                onClick={() => setActiveTab('dashboard')}
              >
                <LayoutDashboard size={18} />
                <span>Dashboard</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'bookings' && bookingFilter === 'all' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('all'); }}
              >
                <Calendar size={18} />
                <span>My Bookings ({liveBookings.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'bookings' && bookingFilter === 'flight' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('flight'); }}
              >
                <Plane size={18} />
                <span>Flights ({flightBookings.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'bookings' && bookingFilter === 'train' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('train'); }}
              >
                <Train size={18} />
                <span>Trains ({trainBookings.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'bookings' && bookingFilter === 'bus' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('bus'); }}
              >
                <Bus size={18} />
                <span>Buses ({busBookings.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'bookings' && bookingFilter === 'car' ? 'active' : ''}`}
                onClick={() => { setActiveTab('bookings'); setBookingFilter('car'); }}
              >
                <Car size={18} />
                <span>Cars ({carBookings.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'wishlist' ? 'active' : ''}`}
                onClick={() => setActiveTab('wishlist')}
              >
                <Heart size={18} />
                <span>Wishlist ({liveWishlist.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'reviews' ? 'active' : ''}`}
                onClick={() => setActiveTab('reviews')}
              >
                <MessageSquare size={18} />
                <span>My Reviews ({reviews.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'plans' ? 'active' : ''}`}
                onClick={() => setActiveTab('plans')}
              >
                <Compass size={18} />
                <span>Trip Plans ({savedTripPlans.length})</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'guides' ? 'active' : ''}`}
                onClick={() => setActiveTab('guides')}
              >
                <Award size={18} />
                <span>Tour Guides</span>
              </button>

              <button 
                className={`ts-sidebar-item ${activeTab === 'explore' ? 'active' : ''}`}
                onClick={() => setActiveTab('explore')}
              >
                <Compass size={18} />
                <span>Explore Packages</span>
              </button>

              <button
                className={`ts-sidebar-item ${activeTab === 'help' ? 'active' : ''}`}
                onClick={() => setActiveTab('help')}
              >
                <HelpCircle size={18} />
                <span>Help & FAQs</span>
              </button>
            </nav>
          </div>

          <div className="ts-sidebar-menu">
            <button 
              className={`ts-sidebar-item ${activeTab === 'profile' ? 'active' : ''}`}
              onClick={() => setActiveTab('profile')}
            >
              <Settings size={18} />
              <span>Settings</span>
            </button>

            <button className="ts-sidebar-item logout-item" onClick={handleLogout} title="Log Out">
              <LogOut size={18} />
              <span>Log Out</span>
            </button>
          </div>
        </aside>

        {/* MAIN DASHBOARD CONTENT */}
        <main className="ts-main-content">

          {bookingMsg && (
            <div style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '0.85rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem', fontWeight: 700, fontSize: '0.9rem' }}>
              {bookingMsg}
            </div>
          )}

          {profileSavedMsg && (
            <div style={{ background: '#dcfce7', color: '#15803d', padding: '0.75rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem', fontWeight: 700, fontSize: '0.9rem' }}>
              ✓ {profileSavedMsg}
            </div>
          )}

          {/* TAB 1: DASHBOARD MAIN OVERVIEW */}
          {activeTab === 'dashboard' && (
            <>
              {/* SECTION 1: HERO HEADER CARD */}
              <div className="ts-hero-card">
                <div className="ts-hero-top-row">
                  <div>
                    <div className="ts-club-badge">
                      <span>● Traveler Club Elite</span>
                    </div>
                    <h1 className="ts-hero-heading">
                      Welcome back, {liveUser?.name ? liveUser.name.split(' ')[0] : 'Traveler'}! 🌍
                    </h1>
                    <p className="ts-hero-sub">
                      {(() => {
                        const upcomingCount = liveBookings.filter(b => {
                          const lbl = getBookingStatusDisplay(b).label;
                          return lbl !== 'Cancelled' && lbl !== 'Finished';
                        }).length;
                        return (
                          <>
                            You have <strong>{upcomingCount} upcoming trip{upcomingCount === 1 ? '' : 's'}</strong>. {upcomingCount === 0 ? 'Ready to pack your bags and explore the world?' : 'Get ready for your journey!'}
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  <div className="ts-hero-actions">
                    <button className="ts-btn-outline" onClick={() => setActiveTab('profile')}>
                      <Edit size={14} /> Edit Profile
                    </button>
                    <Link to="/packages" className="ts-btn-primary">
                      <Plus size={14} /> Plan New Trip
                    </Link>
                  </div>
                </div>

                {/* 4 METRIC STAT CARDS */}
                <div className="ts-metrics-grid">
                  <div className="ts-metric-box">
                    <div className="ts-metric-icon-wrap" style={{ background: '#eff6ff', color: '#2563eb' }}>
                      💼
                    </div>
                    <div>
                      <div className="ts-metric-num">
                        {liveBookings.filter(b => {
                          const lbl = getBookingStatusDisplay(b).label;
                          return lbl === 'Confirmed' || lbl === 'Upcoming';
                        }).length} Active
                      </div>
                      <div className="ts-metric-label">Booked & Confirmed</div>
                    </div>
                  </div>

                  <div className="ts-metric-box">
                    <div className="ts-metric-icon-wrap" style={{ background: '#fff7ed', color: '#ea580c' }}>
                      🧡
                    </div>
                    <div>
                      <div className="ts-metric-num">{liveWishlist.length} Saved</div>
                      <div className="ts-metric-label">Adventures Wishlist</div>
                    </div>
                  </div>

                  <div className="ts-metric-box">
                    <div className="ts-metric-icon-wrap" style={{ background: '#f0fdf4', color: '#16a34a' }}>
                      🪙
                    </div>
                    <div>
                      <div className="ts-metric-num">{liveBookings.length * 500} pts</div>
                      <div className="ts-metric-label">{formatPrice(liveBookings.length * 5)} reward value</div>
                    </div>
                  </div>

                  <div className="ts-metric-box" onClick={() => setActiveTab('reviews')} style={{ cursor: 'pointer' }}>
                    <div className="ts-metric-icon-wrap" style={{ background: '#faf5ff', color: '#9333ea' }}>
                      ⭐
                    </div>
                    <div>
                      <div className="ts-metric-num">{reviews.length} Reviews</div>
                      <div className="ts-metric-label">Community Explorer</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: 2-COLUMN FEATURE GRID */}
              <div className="ts-main-grid-2col">
                
                {/* LEFT HERO TOUR HIGHLIGHT CARD */}
                <div className="ts-tour-highlight-card">
                  {(() => {
                    const upcomingBookings = liveBookings.filter(b => {
                      const lbl = getBookingStatusDisplay(b).label;
                      return lbl !== 'Cancelled' && lbl !== 'Finished';
                    });
                    const highlightBooking = upcomingBookings[0] || liveBookings[0] || null;
                    if (!highlightBooking) {
                      return null;
                    }
                    const highlightStatus = getBookingStatusDisplay(highlightBooking);
                    const daysLeft = getDaysUntilTrip(highlightBooking.start_date);
                    const isCancelled = highlightStatus.label === 'Cancelled';
                    const isFinished = highlightStatus.label === 'Finished';
                    const isPending = highlightStatus.label === 'Pending';

                    return (
                      <>
                        <div 
                          className="ts-tour-banner-img" 
                          style={{ backgroundImage: `url('${highlightBooking.package_image || '/destination-images/swiss-alps.webp'}')` }}
                        >
                          <div className="ts-banner-content-top">
                            <div className="ts-banner-badges">
                              <span className="ts-badge-pill-orange">
                                {isCancelled ? '● Cancelled' : isFinished ? '✓ Trip Completed' : '● Live Booking'}
                              </span>
                              <span className="ts-badge-pill-slate">
                                {isFinished
                                  ? '✓ Completed'
                                  : isCancelled
                                    ? 'Booking Cancelled'
                                    : `⏳ ${daysLeft} Day${daysLeft === 1 ? '' : 's'} to Departure`}
                              </span>
                            </div>
                            <span className="ts-ref-code">Ref: {highlightBooking.display_id || `TS-${highlightBooking.booking_id}`}</span>
                          </div>

                          <div className="ts-banner-content-bottom">
                            <div className="ts-banner-eyebrow">
                              {isFinished ? 'RECENT COMPLETED TRIP' : isCancelled ? 'BOOKING SUMMARY' : 'UPCOMING TOUR HIGHLIGHT'}
                            </div>
                            <h2 className="ts-tour-hero-title">
                              {highlightBooking.package_title || 'Custom Tour Booking'}
                            </h2>
                            <div className="ts-tour-hero-route">
                              <span>📍 {highlightBooking.destination_name || 'Destination'}</span>
                              <span className="ts-route-sep" aria-hidden="true">•</span>
                              <span>👥 {highlightBooking.guests || 1} Traveler(s)</span>
                            </div>
                          </div>
                        </div>

                        <div className="ts-tour-card-body">
                          <div className="ts-stepper-wrap">
                            <div className="ts-step-item done">
                              <CheckCircle size={14} />
                              <span>Booking Placed</span>
                            </div>
                            <div className={`ts-step-item ${!isCancelled && !isPending ? 'done' : ''}`}>
                              <CheckCircle size={14} />
                              <span>{isCancelled ? 'Cancelled' : isPending ? 'Awaiting Confirmation' : 'Confirmed'}</span>
                            </div>
                            <div className={`ts-step-item ${!isCancelled && !isPending ? 'done' : ''}`}>
                              <CheckCircle size={14} />
                              <span>{isCancelled ? 'Voided' : 'Vouchers Ready'}</span>
                            </div>
                          </div>

                          <div className="ts-details-4grid">
                            <div className="ts-detail-box">
                              <div className="ts-detail-label">Dates</div>
                              <div className="ts-detail-val">{highlightBooking.start_date ? formatDate(highlightBooking.start_date) : (highlightBooking.travel_date || '18-11-2026')}</div>
                            </div>
                            <div className="ts-detail-box">
                              <div className="ts-detail-label">Status</div>
                              <div className="ts-detail-val" style={{ color: highlightStatus.color }}>{highlightStatus.label}</div>
                            </div>
                            <div className="ts-detail-box">
                              <div className="ts-detail-label">Total Amount</div>
                              <div className="ts-detail-val">{formatPrice(highlightBooking.total_amount)}</div>
                            </div>
                          </div>

                          {/* INTERACTIVE PRE-TRIP CHECKLIST */}
                          <div className="ts-pre-trip-box">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--color-text-dark)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <CheckCircle size={14} color="#16a34a" /> Pre-Trip Preparation Checklist
                              </span>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#16a34a' }}>
                                {checklistCount} of {DEFAULT_CHECKLIST.length} Ready ({Math.round((checklistCount / DEFAULT_CHECKLIST.length) * 100)}%)
                              </span>
                            </div>

                            <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '0.65rem' }}>
                              <div style={{ width: `${(checklistCount / DEFAULT_CHECKLIST.length) * 100}%`, height: '100%', background: '#16a34a', transition: 'width 0.3s ease' }} />
                            </div>

                            <div className="ts-checklist-grid">
                              {DEFAULT_CHECKLIST.map((item) => (
                                <label key={item.id} className="ts-checklist-item" style={{ color: checklist[item.id] ? '#16a34a' : '#475569' }}>
                                  <input 
                                    type="checkbox" 
                                    checked={Boolean(checklist[item.id])} 
                                    onChange={() => toggleChecklistItem(item.id)}
                                  />
                                  <span style={{ textDecoration: checklist[item.id] ? 'line-through' : 'none' }}>{item.text}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          <div className="ts-hero-tour-actions">
                            <button
                              type="button"
                              className="ts-btn-primary ts-voucher-download-btn"
                              onClick={() => generateBookingPDF({
                                id: highlightBooking.display_id || highlightBooking.booking_id,
                                title: highlightBooking.package_title,
                                amount: highlightBooking.total_amount,
                                status: highlightStatus.label,
                                startDate: highlightBooking.start_date,
                                endDate: highlightBooking.end_date,
                                guests: highlightBooking.guests,
                                guestName: liveUser?.name || 'Verified Traveler',
                                email: liveUser?.email
                              })}
                            >
                              <FileDown size={15} />
                              <span>Download Official Voucher &amp; Boarding Pass (PDF)</span>
                            </button>

                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(`✈️ Great news! Our trip to "${highlightBooking.package_title}" is ${highlightStatus.label.toLowerCase()}! Booking Ref: ${highlightBooking.display_id || highlightBooking.booking_id}. Destination: ${highlightBooking.destination_name || 'Global Destination'}. Travel Date: ${highlightBooking.start_date ? formatDate(highlightBooking.start_date) : '18-11-2026'}. View details on TravelSphere!`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ts-btn-outline ts-whatsapp-share-btn"
                              title="Share booking with family on WhatsApp"
                            >
                              <span>💬 WhatsApp Family</span>
                            </a>
                          </div>
                        </div>
                      </>
                    );
                  })() || (
                    <div style={{ padding: '3rem 2rem', textTransform: 'none', textAlign: 'center' }}>
                      <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🗺️</div>
                      <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--color-text-dark)' }}>
                        No Active Trips Booked Yet
                      </h3>
                      <p style={{ color: '#64748b', fontSize: '0.9rem', maxWidth: '480px', margin: '0 auto 1.5rem auto', lineHeight: 1.5 }}>
                        You currently have <strong>0 live bookings</strong> in your account. Explore our handcrafted tour packages and reserve your next adventure!
                      </p>
                      <Link to="/packages" className="ts-btn-primary" style={{ display: 'inline-flex', padding: '0.75rem 1.5rem', fontSize: '0.9rem' }}>
                        Explore Tour Packages to Book ➔
                      </Link>
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN CARDS */}
                <div className="ts-right-cards-col">
                  
                  {/* TRAVELER PROFILE CARD */}
                  <div className="ts-card-panel">
                    <div className="ts-panel-header">
                      <span className="ts-panel-title">Traveler Profile</span>
                      <span style={{ background: '#eff6ff', color: '#2563eb', fontSize: '0.725rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '0.2rem', whiteSpace: 'nowrap' }}>
                        <CheckCircle size={10} /> Verified Traveler
                      </span>
                    </div>

                    <div className="ts-profile-user-row">
                      <SmartImage 
                        src={liveUser?.avatar_url || "/destination-images/swiss-alps.webp"} 
                        alt="Profile" 
                        style={{ width: 50, height: 50, borderRadius: '50%', objectFit: 'cover' }}
                      />
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{liveUser?.name || 'Traveler'}</div>
                        <div style={{ fontSize: '0.775rem', color: '#64748b' }}>{liveUser?.email || 'email@example.com'}</div>
                        <div style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.25rem' }}>
                          <Phone size={13} /> {userPhone} <span style={{ background: '#dcfce7', color: '#15803d', fontSize: '0.65rem', padding: '0.1rem 0.4rem', borderRadius: '4px' }}>Verified</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                      ACCOUNT DETAILS
                    </div>

                    <div className="ts-card-list">
                      <div className="ts-card-item">
                        <div>
                          <div style={{ fontWeight: 700 }}>Traveler ID</div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>#TS-{liveUser?.user_id || liveUser?.id || 101}</div>
                        </div>
                        <span style={{ color: '#16a34a', fontWeight: 700, fontSize: '0.75rem' }}>Active Member</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b', marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid #f1f5f9' }}>
                      <span>🛡️ Verified Account</span>
                      <button onClick={() => setActiveTab('profile')} style={{ color: '#2563eb', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer' }}>
                        Edit Profile
                      </button>
                    </div>
                  </div>

                  {/* TRIP FEEDBACK CARD */}
                  <div className="ts-card-panel">
                    <div className="ts-panel-header">
                      <span className="ts-panel-title">Trip Feedback</span>
                      <span style={{ background: '#f1f5f9', color: '#64748b', fontSize: '0.725rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: '20px' }}>
                        Community
                      </span>
                    </div>

                    <p style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem', lineHeight: 1.4 }}>
                      Share your recent travel experiences with community travelers.
                    </p>

                    <div className="ts-star-rating-row">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star 
                          key={star} 
                          size={20} 
                          fill={star <= overviewRating ? "#f59e0b" : "none"} 
                          color={star <= overviewRating ? "#f59e0b" : "#cbd5e1"} 
                          onClick={() => setOverviewRating(star)}
                          style={{ cursor: 'pointer' }}
                        />
                      ))}
                    </div>

                    <textarea 
                      className="ts-textarea" 
                      placeholder="Write your review or feedback..."
                      value={overviewComment}
                      onChange={(e) => setOverviewComment(e.target.value)}
                    />

                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <button 
                        type="button"
                        className="ts-btn-primary" 
                        style={{ flex: 1, justifyContent: 'center', padding: '0.5rem', fontSize: '0.775rem' }}
                        onClick={handleQuickOverviewReview}
                      >
                        {overviewSubmitted ? '✓ Submitted!' : 'Submit Review'}
                      </button>
                      <button
                        type="button"
                        className="ts-btn-outline"
                        style={{ padding: '0.5rem 0.75rem', fontSize: '0.775rem' }}
                        onClick={() => setActiveTab('reviews')}
                      >
                        View All
                      </button>
                    </div>
                  </div>

                </div>

              </div>

              {/* SECTION 4: BOOKING HISTORY TABLE */}
              <div className="ts-table-section">
                <div className="ts-panel-header">
                  <div>
                    <div className="ts-section-tag">ACTIVITY LOG</div>
                    <div className="ts-section-title">Booking History & Status ({liveBookings.length})</div>
                  </div>

                  <div className="ts-table-filters">
                    <button
                      type="button"
                      className="ts-filter-chip active"
                      onClick={() => {
                        setBookingFilter('all');
                        setActiveTab('bookings');
                      }}
                    >
                      All Bookings ({liveBookings.length})
                    </button>
                  </div>
                </div>

                <div className="ts-desktop-table-wrap">
                  <table className="ts-custom-table">
                    <thead>
                      <tr>
                        <th>TRIP / ITEM</th>
                        <th>SERVICE TYPE</th>
                        <th>DATES</th>
                        <th>AMOUNT</th>
                        <th>STATUS</th>
                        <th>ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {liveBookings.length > 0 ? (
                        liveBookings.map((b) => (
                          <tr key={b.booking_id}>
                            <td>
                              <div style={{ fontWeight: 800, color: 'var(--color-text-dark)' }}>{b.package_title}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Ref: {b.display_id || `TS-${b.booking_id}`}</div>
                            </td>
                            <td>
                              <span className={`ts-type-badge badge-${getBookingType(b)}`}>
                                {getBookingType(b) === 'flight' ? '✈ Flight' : getBookingType(b) === 'train' ? '🚆 Train' : getBookingType(b) === 'bus' ? '🚌 Bus' : getBookingType(b) === 'car' ? '🚗 Car Rental' : '🎫 Tour Package'}
                              </span>
                            </td>
                            <td style={{ fontSize: '0.825rem', color: '#64748b' }}>{b.start_date ? formatDate(b.start_date) : (b.travel_date || '18-11-2026')}</td>
                            <td style={{ fontWeight: 800 }}>{formatPrice(b.total_amount)}</td>
                            <td>
                              <span className={`ts-status-badge ${getBookingStatusDisplay(b).className}`}>
                                ● {getBookingStatusDisplay(b).label}
                              </span>
                            </td>
                            <td>
                              <div className="ts-table-actions">
                                <button
                                  type="button"
                                  className="ts-btn-primary ts-table-action-btn"
                                  title="Download Official Booking Invoice & Voucher PDF"
                                  onClick={() => generateBookingPDF({
                                    id: b.display_id || b.booking_id,
                                    title: b.package_title,
                                    amount: b.total_amount,
                                    status: getBookingStatusDisplay(b).label,
                                    startDate: b.start_date,
                                    endDate: b.end_date,
                                    guests: b.guests,
                                    guestName: liveUser?.name || 'Verified Traveler',
                                    email: liveUser?.email
                                  })}
                                >
                                  <FileDown size={13} /> <span>Voucher PDF</span>
                                </button>
                                {(() => {
                                  const statusLabel = getBookingStatusDisplay(b).label;
                                  if (statusLabel === 'Cancelled') {
                                    return <span className="ts-cancelled-label">Cancelled</span>;
                                  }
                                  if (statusLabel === 'Finished') {
                                    return <span className="ts-cancelled-label" style={{ color: '#64748b' }}>Finished</span>;
                                  }
                                  return (
                                    <button 
                                      type="button"
                                      className="ts-btn-outline ts-table-action-btn ts-action-cancel" 
                                      onClick={() => handleCancelBooking(b.booking_id || b.id || b.display_id)}
                                    >
                                      Cancel
                                    </button>
                                  );
                                })()}
                                {getBookingStatusDisplay(b).label === 'Finished' && (
                                  <button 
                                    type="button"
                                    className="ts-btn-outline ts-table-action-btn ts-action-review" 
                                    onClick={() => {
                                      const pkgId = String(b.package_id || b.booking_id || b.id || b.package_title);
                                      setReviewForm(prev => ({ ...prev, packageId: pkgId }));
                                      setActiveTab('reviews');
                                      window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                    title="Submit review for completed trip"
                                  >
                                    ⭐ Review Trip
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                            <div style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>📋</div>
                            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--color-text-dark)', marginBottom: '0.2rem' }}>No Bookings Found</div>
                            <div style={{ fontSize: '0.825rem', marginBottom: '1rem' }}>You haven't made any trip bookings yet. Your completed and upcoming bookings will appear here.</div>
                            <button onClick={() => setActiveTab('explore')} className="ts-btn-primary" style={{ display: 'inline-flex', padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
                              Explore Packages To Book
                            </button>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Responsive Booking Cards */}
                <div className="ts-mobile-booking-cards">
                  {liveBookings.length > 0 ? (
                    liveBookings.map((b) => (
                      <div key={b.booking_id || b.display_id} className="ts-mobile-booking-card">
                        <div className="ts-card-top-row">
                          <span className={`ts-type-badge badge-${getBookingType(b)}`}>
                            {getBookingType(b) === 'flight' ? '✈ Flight' : getBookingType(b) === 'train' ? '🚆 Train' : getBookingType(b) === 'bus' ? '🚌 Bus' : getBookingType(b) === 'car' ? '🚗 Car Rental' : '🎫 Tour Package'}
                          </span>
                          <span className={`ts-status-badge ${getBookingStatusDisplay(b).className}`}>
                            ● {getBookingStatusDisplay(b).label}
                          </span>
                        </div>

                        <div>
                          <div className="ts-card-booking-title">{b.package_title}</div>
                          <div className="ts-card-booking-ref">Ref: {b.display_id || `TS-${b.booking_id}`}</div>
                        </div>

                        <div className="ts-card-grid-info">
                          <div className="ts-card-info-item">
                            <span className="ts-card-info-label">Travel Date</span>
                            <span className="ts-card-info-val">
                              {b.start_date ? formatDate(b.start_date) : (b.travel_date || '18-11-2026')}
                            </span>
                          </div>
                          <div className="ts-card-info-item">
                            <span className="ts-card-info-label">Total Amount</span>
                            <span className="ts-card-info-val" style={{ color: 'var(--primary-copper)', fontWeight: 800 }}>
                              {formatPrice(b.total_amount)}
                            </span>
                          </div>
                        </div>

                        <div className="ts-card-actions-row">
                          <button
                            type="button"
                            className="ts-btn-primary"
                            onClick={() => generateBookingPDF({
                              id: b.display_id || b.booking_id,
                              title: b.package_title,
                              amount: b.total_amount,
                              status: getBookingStatusDisplay(b).label,
                              startDate: b.start_date,
                              endDate: b.end_date,
                              guests: b.guests,
                              guestName: liveUser?.name || 'Verified Traveler',
                              email: liveUser?.email
                            })}
                          >
                            <FileDown size={14} /> Voucher PDF
                          </button>
                          {(() => {
                            const statusLabel = getBookingStatusDisplay(b).label;
                            if (statusLabel === 'Cancelled') {
                              return <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', alignSelf: 'center', padding: '0 0.5rem' }}>Cancelled</span>;
                            }
                            if (statusLabel === 'Finished') {
                              return <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, alignSelf: 'center', padding: '0 0.5rem' }}>Finished</span>;
                            }
                            return (
                              <button 
                                type="button"
                                className="ts-btn-outline" 
                                style={{ color: '#dc2626', borderColor: '#fecaca' }}
                                onClick={() => handleCancelBooking(b.booking_id || b.id || b.display_id)}
                              >
                                Cancel
                              </button>
                            );
                          })()}
                          {getBookingStatusDisplay(b).label === 'Finished' && (
                            <button 
                              type="button"
                              className="ts-btn-outline" 
                              style={{ borderColor: '#f59e0b', color: '#b45309', background: '#fffbeb', fontWeight: 700 }}
                              onClick={() => {
                                const pkgId = String(b.package_id || b.booking_id || b.id || b.package_title);
                                setReviewForm(prev => ({ ...prev, packageId: pkgId }));
                                setActiveTab('reviews');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              title="Submit review for completed trip"
                            >
                              ⭐ Review Trip
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                      <p style={{ fontWeight: 700, margin: 0 }}>No bookings recorded yet</p>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 5: DREAM ESCAPES (SAVED WISHLIST) */}
              <div className="ts-wishlist-section">
                <div className="ts-panel-header">
                  <div>
                    <div className="ts-section-tag">DREAM ESCAPES</div>
                    <div className="ts-section-title">Your Saved Adventures ({liveWishlist.length})</div>
                  </div>

                  <button onClick={() => setActiveTab('explore')} style={{ color: '#2563eb', fontWeight: 700, fontSize: '0.875rem', background: 'none', border: 'none', cursor: 'pointer' }}>
                    Explore All Packages ➔
                  </button>
                </div>

                {liveWishlist.length > 0 ? (
                  <div className="ts-wishlist-cards-grid">
                    {liveWishlist.map((w) => {
                      const pkgId = w.package_id || w.id;
                      return (
                        <div className="ts-adventure-card" key={w.wishlist_id || pkgId}>
                          <div className="ts-adventure-img-wrap">
                            <Link to={`/packages/${pkgId}`}>
                              <SmartImage src={w.image_url || "/destination-images/santorini.webp"} alt={w.title} />
                            </Link>
                            <button 
                              className="ts-fav-heart-btn" 
                              title="Remove from Wishlist"
                              onClick={() => handleRemoveFromWishlist(pkgId)}
                            >
                              ❤️
                            </button>
                          </div>
                          <div className="ts-adventure-body">
                            <Link to={`/packages/${pkgId}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                              <h3 className="ts-adventure-title">{w.title}</h3>
                            </Link>
                            <div className="ts-adventure-meta">
                              <div className="ts-price-tag">{formatPrice(w.price)} <span>/person</span></div>
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button 
                                  onClick={() => handleRemoveFromWishlist(pkgId)} 
                                  className="ts-btn-outline" 
                                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem', color: '#dc2626', borderColor: '#fca5a5' }}
                                  title="Remove from Wishlist"
                                >
                                  <Trash2 size={13} />
                                </button>
                                <button onClick={() => handleBookPackage(w)} className="ts-btn-primary" style={{ padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
                                  Book Now
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ background: '#ffffff', border: '1px solid var(--color-border-light)', borderRadius: '16px', padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🧡</div>
                    <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-dark)', marginBottom: '0.2rem' }}>Your Wishlist is Empty</div>
                    <div style={{ fontSize: '0.85rem', marginBottom: '1rem' }}>Save tour packages while exploring to easily find them later!</div>
                    <button onClick={() => setActiveTab('explore')} className="ts-btn-outline" style={{ display: 'inline-flex' }}>
                      Browse Destinations
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 2: MY BOOKINGS TAB */}
          {activeTab === 'bookings' && (
            <div className="ts-table-section">
              <div className="ts-panel-header" style={{ flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <div className="ts-section-tag">RESERVATION DIRECTORY</div>
                  <h2 className="ts-section-title">
                    {bookingFilter === 'flight' ? 'Flight Bookings' : bookingFilter === 'train' ? 'Train Bookings' : bookingFilter === 'bus' ? 'Bus Bookings' : bookingFilter === 'car' ? 'Car Rental Bookings' : bookingFilter === 'guide' ? 'Tour Guide Bookings' : bookingFilter === 'package' ? 'Tour Package Bookings' : 'All Travel Bookings'} ({displayedBookings.length})
                  </h2>
                </div>

                <div className="ts-booking-quick-actions">
                  <button type="button" onClick={() => setShowFastBookingModal('flight')} className="ts-btn-outline" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
                    ✈ + Book Flight
                  </button>
                  <button type="button" onClick={() => setShowFastBookingModal('train')} className="ts-btn-outline" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
                    🚆 + Book Train
                  </button>
                  <button type="button" onClick={() => setShowFastBookingModal('bus')} className="ts-btn-outline" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
                    🚌 + Book Bus
                  </button>
                  <button type="button" onClick={() => setShowFastBookingModal('car')} className="ts-btn-outline" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
                    🚗 + Book Car
                  </button>
                  <button type="button" onClick={() => setActiveTab('explore')} className="ts-btn-primary" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
                    🎫 + Book Tour
                  </button>
                </div>
              </div>

              {/* FILTER PILLS */}
              <div className="ts-booking-filter-bar" style={{ padding: '0 0 1rem 0' }}>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('all')}
                >
                  All Bookings ({liveBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'flight' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('flight')}
                >
                  ✈ Flights ({flightBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'train' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('train')}
                >
                  🚆 Trains ({trainBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'bus' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('bus')}
                >
                  🚌 Buses ({busBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'car' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('car')}
                >
                  🚗 Cars ({carBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'package' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('package')}
                >
                  🎫 Packages ({packageBookings.length})
                </button>
                <button
                  type="button"
                  className={`ts-filter-pill ${bookingFilter === 'guide' ? 'active' : ''}`}
                  onClick={() => setBookingFilter('guide')}
                >
                  🧭 Tour Guides ({guideBookings.length})
                </button>
              </div>

              {/* LIVE TRANSPORT CATALOG (FLIGHTS, TRAINS, BUSES, CARS) SYNCED FROM TRANSPORT PROVIDER */}
              {['flight', 'train', 'bus', 'car'].includes(bookingFilter) && (() => {
                const allModeServices = liveTransportServices.filter((s) => {
                  if (s.is_active === false) return false;
                  const st = String(s.serviceType || '').toLowerCase();
                  if (bookingFilter === 'car') return ['car', 'suv', 'bike', 'vehicle', 'motorcycle'].includes(st);
                  return st === bookingFilter;
                });
                const modeServices = bookingFilter === 'flight'
                  ? (appliedFlightSearch
                      ? allModeServices.filter((s) => {
                          const qFrom = appliedFlightSearch.from.trim().toLowerCase();
                          const qTo = appliedFlightSearch.to.trim().toLowerCase();
                          const originText = String(s.origin || '').toLowerCase();
                          const destText = String(s.destination || '').toLowerCase();
                          const fromMatch = originText.includes(qFrom) || String(s.title || '').toLowerCase().includes(qFrom);
                          const toMatch = destText.includes(qTo) || String(s.title || '').toLowerCase().includes(qTo);
                          const dateMatch = !s.travelDate || s.travelDate === appliedFlightSearch.departureDate;
                          return fromMatch && toMatch && dateMatch;
                        })
                      : [])
                  : bookingFilter === 'train'
                  ? (appliedTrainSearch
                      ? allModeServices.filter((s) => {
                          const qFrom = appliedTrainSearch.from.trim().toLowerCase();
                          const qTo = appliedTrainSearch.to.trim().toLowerCase();
                          const originText = String(s.origin || '').toLowerCase();
                          const destText = String(s.destination || '').toLowerCase();
                          const fromMatch = originText.includes(qFrom) || String(s.title || '').toLowerCase().includes(qFrom);
                          const toMatch = destText.includes(qTo) || String(s.title || '').toLowerCase().includes(qTo);
                          const dateMatch = !s.travelDate || s.travelDate === appliedTrainSearch.departureDate;
                          return fromMatch && toMatch && dateMatch;
                        })
                      : [])
                  : bookingFilter === 'bus'
                  ? (appliedBusSearch
                      ? allModeServices.filter((s) => {
                          const qFrom = appliedBusSearch.from.trim().toLowerCase();
                          const qTo = appliedBusSearch.to.trim().toLowerCase();
                          const originText = String(s.origin || '').toLowerCase();
                          const destText = String(s.destination || '').toLowerCase();
                          const fromMatch = originText.includes(qFrom) || String(s.title || '').toLowerCase().includes(qFrom);
                          const toMatch = destText.includes(qTo) || String(s.title || '').toLowerCase().includes(qTo);
                          const dateMatch = !s.travelDate || s.travelDate === appliedBusSearch.departureDate;
                          return fromMatch && toMatch && dateMatch;
                        })
                      : [])
                  : bookingFilter === 'car'
                  ? (appliedCarSearch
                      ? allModeServices.filter((s) => {
                          const qFrom = appliedCarSearch.from.trim().toLowerCase();
                          const qTo = appliedCarSearch.to.trim().toLowerCase();
                          const originText = String(s.origin || '').toLowerCase();
                          const destText = String(s.destination || '').toLowerCase();
                          const fromMatch = originText.includes(qFrom) || String(s.title || '').toLowerCase().includes(qFrom);
                          const toMatch = !destText || destText.includes(qTo) || String(s.title || '').toLowerCase().includes(qTo);
                          const d = appliedCarSearch.departureDate;
                          const afterStart = !s.travelDate || d >= s.travelDate;
                          const beforeEnd = !s.availableUntil || d <= s.availableUntil;
                          return fromMatch && toMatch && afterStart && beforeEnd;
                        })
                      : [])
                  : allModeServices;
                const uniqueOrigins = [...new Set(allModeServices.map(s => s.origin).filter(Boolean))];
                const uniqueDestinations = [...new Set(allModeServices.map(s => s.destination).filter(Boolean))];
                const modeLabel = bookingFilter === 'flight' ? 'Flights' : bookingFilter === 'train' ? 'Trains' : bookingFilter === 'bus' ? 'Buses' : 'Cars & Vehicles';
                const modeIcon = bookingFilter === 'flight' ? '✈' : bookingFilter === 'train' ? '🚆' : bookingFilter === 'bus' ? '🚌' : '🚗';
                const singularLabel = bookingFilter === 'flight' ? 'Flight' : bookingFilter === 'train' ? 'Train' : bookingFilter === 'bus' ? 'Bus' : 'Vehicle';
                const badgeColors = bookingFilter === 'flight'
                  ? { bg: '#e0f2fe', color: '#0369a1' }
                  : bookingFilter === 'train'
                  ? { bg: '#fef3c7', color: '#b45309' }
                  : bookingFilter === 'bus'
                  ? { bg: '#dcfce7', color: '#15803d' }
                  : { bg: '#f1f5f9', color: '#334155' };

                const formatShortDate = (isoDate) => {
                  if (!isoDate) return null;
                  const d = new Date(`${isoDate}T00:00:00`);
                  if (isNaN(d.getTime())) return null;
                  const day = d.getDate();
                  const month = d.toLocaleString('en-US', { month: 'short' });
                  const year = String(d.getFullYear()).slice(-2);
                  const weekday = d.toLocaleString('en-US', { weekday: 'long' });
                  return { day, monthYear: `${month}'${year}`, weekday };
                };
                const depMeta = formatShortDate(flightSearch.departureDate);
                const trainDepMeta = formatShortDate(trainSearch.departureDate);
                const busDepMeta = formatShortDate(busSearch.departureDate);
                const carDepMeta = formatShortDate(carSearch.departureDate);

                return (
                  <div style={{ marginBottom: '1.75rem', background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '1.25rem', boxShadow: '0 6px 24px rgba(15, 23, 42, 0.04)' }}>
                    {bookingFilter === 'flight' && (
                      <div style={{ marginBottom: appliedFlightSearch ? '1.25rem' : 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', border: '1px solid #e2e8f0', borderRadius: '14px', background: '#fff', overflow: 'visible', position: 'relative' }}>
                          {/* FROM */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0', position: 'relative' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>From</div>
                            <input
                              type="text"
                              list="ts-flight-origins"
                              placeholder="Any Origin (e.g. New York)"
                              value={flightSearch.from}
                              onChange={(e) => setFlightSearch(p => ({ ...p, from: e.target.value }))}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {flightSearch.from ? 'Origin city / airport' : 'All departure airports'}
                            </div>
                            <datalist id="ts-flight-origins">
                              {uniqueOrigins.map((orig) => <option key={orig} value={orig} />)}
                            </datalist>

                            {/* SWAP BUTTON */}
                            <button
                              type="button"
                              title="Swap From & To"
                              onClick={() => setFlightSearch(p => ({ ...p, from: p.to, to: p.from }))}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                width: '30px',
                                height: '30px',
                                borderRadius: '50%',
                                background: '#fff',
                                border: '1px solid #cbd5e1',
                                boxShadow: '0 2px 8px rgba(15,23,42,0.08)',
                                color: '#0284c7',
                                fontWeight: 800,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                zIndex: 2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              ⇄
                            </button>
                          </div>

                          {/* TO */}
                          <div style={{ padding: '0.85rem 1.25rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>To</div>
                            <input
                              type="text"
                              list="ts-flight-destinations"
                              placeholder="Any Destination (e.g. London)"
                              value={flightSearch.to}
                              onChange={(e) => setFlightSearch(p => ({ ...p, to: e.target.value }))}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {flightSearch.to ? 'Destination city / airport' : 'All arrival airports'}
                            </div>
                            <datalist id="ts-flight-destinations">
                              {uniqueDestinations.map((dest) => <option key={dest} value={dest} />)}
                            </datalist>
                          </div>

                          {/* DEPARTURE */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>Departure</div>
                            {depMeta ? (
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{depMeta.day}</span>
                                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{depMeta.monthYear}</span>
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.15rem' }}>Select travel date</div>
                            )}
                            <input
                              type="date"
                              min={new Date().toLocaleDateString('en-CA')}
                              value={flightSearch.departureDate}
                              onChange={(e) => {
                                setFlightSearch(p => ({ ...p, departureDate: e.target.value }));
                                if (flightSearchError) setFlightSearchError('');
                              }}
                              style={{ width: '100%', border: 'none', outline: 'none', fontSize: '0.78rem', color: '#334155', background: 'transparent', padding: 0, cursor: 'pointer' }}
                            />
                          </div>

                          {/* TRAVELLERS */}
                          <div style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>Travellers</div>
                            <input
                              type="number"
                              min="1"
                              value={flightSearch.travellers}
                              onChange={(e) => {
                                const val = e.target.value === '' ? '' : Math.max(1, Number(e.target.value));
                                setFlightSearch(p => ({ ...p, travellers: val }));
                                if (flightSearchError) setFlightSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem' }}>
                              {Number(flightSearch.travellers) === 1 ? '1 Adult' : `${flightSearch.travellers || 1} Adults`}
                            </div>
                          </div>
                        </div>

                        {flightSearchError && (
                          <div style={{ marginTop: '0.6rem', fontSize: '0.8rem', fontWeight: 600, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.75rem' }}>
                            {flightSearchError}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {(flightSearch.from || flightSearch.to || flightSearch.departureDate || flightSearch.travellers > 1 || appliedFlightSearch) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFlightSearch({ from: '', to: '', departureDate: '', travellers: 1 });
                                setAppliedFlightSearch(null);
                                setFlightSearchError('');
                              }}
                              style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reset Search Filters
                            </button>
                          ) : <span />}
                          <button
                            type="button"
                            className="ts-btn-primary"
                            style={{ padding: '0.55rem 1.35rem', fontSize: '0.85rem' }}
                            onClick={() => {
                              if (!flightSearch.from.trim() || !flightSearch.to.trim() || !flightSearch.departureDate || !flightSearch.travellers) {
                                setFlightSearchError('Please fill From, To, Departure Date, and Travellers before clicking Search Flights.');
                                return;
                              }
                              setFlightSearchError('');
                              setAppliedFlightSearch({ ...flightSearch });
                            }}
                          >
                            ✈ Search Flights
                          </button>
                        </div>
                      </div>
                    )}

                    {bookingFilter === 'train' && (
                      <div style={{ marginBottom: appliedTrainSearch ? '1.25rem' : 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', border: '1px solid #e2e8f0', borderRadius: '14px', background: '#fff', overflow: 'visible', position: 'relative' }}>
                          {/* FROM */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0', position: 'relative' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>From</div>
                            <input
                              type="text"
                              list="ts-train-origins"
                              placeholder="Origin station / city"
                              value={trainSearch.from}
                              onChange={(e) => {
                                setTrainSearch(p => ({ ...p, from: e.target.value }));
                                if (trainSearchError) setTrainSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {trainSearch.from ? 'Origin station / city' : 'Enter departure station'}
                            </div>
                            <datalist id="ts-train-origins">
                              {uniqueOrigins.map((orig) => <option key={orig} value={orig} />)}
                            </datalist>

                            {/* SWAP BUTTON */}
                            <button
                              type="button"
                              title="Swap From & To"
                              onClick={() => setTrainSearch(p => ({ ...p, from: p.to, to: p.from }))}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                width: '30px',
                                height: '30px',
                                borderRadius: '50%',
                                background: '#fff',
                                border: '1px solid #cbd5e1',
                                boxShadow: '0 2px 8px rgba(15,23,42,0.08)',
                                color: '#b45309',
                                fontWeight: 800,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                zIndex: 2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              ⇄
                            </button>
                          </div>

                          {/* TO */}
                          <div style={{ padding: '0.85rem 1.25rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>To</div>
                            <input
                              type="text"
                              list="ts-train-destinations"
                              placeholder="Destination station / city"
                              value={trainSearch.to}
                              onChange={(e) => {
                                setTrainSearch(p => ({ ...p, to: e.target.value }));
                                if (trainSearchError) setTrainSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {trainSearch.to ? 'Destination station / city' : 'Enter arrival station'}
                            </div>
                            <datalist id="ts-train-destinations">
                              {uniqueDestinations.map((dest) => <option key={dest} value={dest} />)}
                            </datalist>
                          </div>

                          {/* TRAVEL DATE */}
                          <div style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>Travel Date</div>
                            {trainDepMeta ? (
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{trainDepMeta.day}</span>
                                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{trainDepMeta.monthYear}</span>
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.15rem' }}>Select travel date</div>
                            )}
                            <input
                              type="date"
                              min={new Date().toLocaleDateString('en-CA')}
                              value={trainSearch.departureDate}
                              onChange={(e) => {
                                setTrainSearch(p => ({ ...p, departureDate: e.target.value }));
                                if (trainSearchError) setTrainSearchError('');
                              }}
                              style={{ width: '100%', border: 'none', outline: 'none', fontSize: '0.78rem', color: '#334155', background: 'transparent', padding: 0, cursor: 'pointer' }}
                            />
                          </div>
                        </div>

                        {trainSearchError && (
                          <div style={{ marginTop: '0.6rem', fontSize: '0.8rem', fontWeight: 600, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.75rem' }}>
                            {trainSearchError}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {(trainSearch.from || trainSearch.to || trainSearch.departureDate || appliedTrainSearch) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setTrainSearch({ from: '', to: '', departureDate: '' });
                                setAppliedTrainSearch(null);
                                setTrainSearchError('');
                              }}
                              style={{ background: 'none', border: 'none', color: '#b45309', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reset Search Filters
                            </button>
                          ) : <span />}
                          <button
                            type="button"
                            className="ts-btn-primary"
                            style={{ padding: '0.55rem 1.35rem', fontSize: '0.85rem' }}
                            onClick={() => {
                              if (!trainSearch.from.trim() || !trainSearch.to.trim() || !trainSearch.departureDate) {
                                setTrainSearchError('Please fill From, To, and Travel Date before clicking Search Trains.');
                                return;
                              }
                              setTrainSearchError('');
                              setAppliedTrainSearch({ ...trainSearch });
                            }}
                          >
                            🚆 Search Trains
                          </button>
                        </div>
                      </div>
                    )}

                    {bookingFilter === 'bus' && (
                      <div style={{ marginBottom: appliedBusSearch ? '1.25rem' : 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', border: '1px solid #e2e8f0', borderRadius: '14px', background: '#fff', overflow: 'visible', position: 'relative' }}>
                          {/* FROM */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0', position: 'relative' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>From</div>
                            <input
                              type="text"
                              list="ts-bus-origins"
                              placeholder="Source city"
                              value={busSearch.from}
                              onChange={(e) => {
                                setBusSearch(p => ({ ...p, from: e.target.value }));
                                if (busSearchError) setBusSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {busSearch.from ? 'Source city' : 'Enter boarding city'}
                            </div>
                            <datalist id="ts-bus-origins">
                              {uniqueOrigins.map((orig) => <option key={orig} value={orig} />)}
                            </datalist>

                            {/* SWAP BUTTON */}
                            <button
                              type="button"
                              title="Swap From & To"
                              onClick={() => setBusSearch(p => ({ ...p, from: p.to, to: p.from }))}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                width: '30px',
                                height: '30px',
                                borderRadius: '50%',
                                background: '#fff',
                                border: '1px solid #cbd5e1',
                                boxShadow: '0 2px 8px rgba(15,23,42,0.08)',
                                color: '#15803d',
                                fontWeight: 800,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                zIndex: 2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              ⇄
                            </button>
                          </div>

                          {/* TO */}
                          <div style={{ padding: '0.85rem 1.25rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>To</div>
                            <input
                              type="text"
                              list="ts-bus-destinations"
                              placeholder="Destination city"
                              value={busSearch.to}
                              onChange={(e) => {
                                setBusSearch(p => ({ ...p, to: e.target.value }));
                                if (busSearchError) setBusSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {busSearch.to ? 'Destination city' : 'Enter dropping city'}
                            </div>
                            <datalist id="ts-bus-destinations">
                              {uniqueDestinations.map((dest) => <option key={dest} value={dest} />)}
                            </datalist>
                          </div>

                          {/* TRAVEL DATE */}
                          <div style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>Travel Date</div>
                            {busDepMeta ? (
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{busDepMeta.day}</span>
                                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{busDepMeta.monthYear}</span>
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.15rem' }}>Select travel date</div>
                            )}
                            <input
                              type="date"
                              min={new Date().toLocaleDateString('en-CA')}
                              value={busSearch.departureDate}
                              onChange={(e) => {
                                setBusSearch(p => ({ ...p, departureDate: e.target.value }));
                                if (busSearchError) setBusSearchError('');
                              }}
                              style={{ width: '100%', border: 'none', outline: 'none', fontSize: '0.78rem', color: '#334155', background: 'transparent', padding: 0, cursor: 'pointer' }}
                            />
                          </div>
                        </div>

                        {busSearchError && (
                          <div style={{ marginTop: '0.6rem', fontSize: '0.8rem', fontWeight: 600, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.75rem' }}>
                            {busSearchError}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {(busSearch.from || busSearch.to || busSearch.departureDate || appliedBusSearch) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setBusSearch({ from: '', to: '', departureDate: '' });
                                setAppliedBusSearch(null);
                                setBusSearchError('');
                              }}
                              style={{ background: 'none', border: 'none', color: '#15803d', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reset Search Filters
                            </button>
                          ) : <span />}
                          <button
                            type="button"
                            className="ts-btn-primary"
                            style={{ padding: '0.55rem 1.35rem', fontSize: '0.85rem' }}
                            onClick={() => {
                              if (!busSearch.from.trim() || !busSearch.to.trim() || !busSearch.departureDate) {
                                setBusSearchError('Please fill From, To, and Travel Date before clicking Search Buses.');
                                return;
                              }
                              setBusSearchError('');
                              setAppliedBusSearch({ ...busSearch });
                            }}
                          >
                            🚌 Search Buses
                          </button>
                        </div>
                      </div>
                    )}

                    {bookingFilter === 'car' && (
                      <div style={{ marginBottom: appliedCarSearch ? '1.25rem' : 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', border: '1px solid #e2e8f0', borderRadius: '14px', background: '#fff', overflow: 'visible', position: 'relative' }}>
                          {/* FROM */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0', position: 'relative' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>From</div>
                            <input
                              type="text"
                              list="ts-car-origins"
                              placeholder="Pickup location / city"
                              value={carSearch.from}
                              onChange={(e) => {
                                setCarSearch(p => ({ ...p, from: e.target.value }));
                                if (carSearchError) setCarSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {carSearch.from ? 'Pickup location' : 'Enter pickup hub'}
                            </div>
                            <datalist id="ts-car-origins">
                              {uniqueOrigins.map((orig) => <option key={orig} value={orig} />)}
                            </datalist>

                            {/* SWAP BUTTON */}
                            <button
                              type="button"
                              title="Swap From & To"
                              onClick={() => setCarSearch(p => ({ ...p, from: p.to, to: p.from }))}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                width: '30px',
                                height: '30px',
                                borderRadius: '50%',
                                background: '#fff',
                                border: '1px solid #cbd5e1',
                                boxShadow: '0 2px 8px rgba(15,23,42,0.08)',
                                color: '#334155',
                                fontWeight: 800,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                                zIndex: 2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              ⇄
                            </button>
                          </div>

                          {/* TO */}
                          <div style={{ padding: '0.85rem 1.25rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>To</div>
                            <input
                              type="text"
                              placeholder="Drop-off / destination"
                              value={carSearch.to}
                              onChange={(e) => {
                                setCarSearch(p => ({ ...p, to: e.target.value }));
                                if (carSearchError) setCarSearchError('');
                              }}
                              style={{ width: '100%', paddingRight: '42px', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: '0 42px 0 0' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {carSearch.to ? 'Drop-off / destination' : 'Enter destination'}
                            </div>
                          </div>

                          {/* DATE (AVAILABLE DATE) */}
                          <div style={{ padding: '0.85rem 1rem', borderRight: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>Date (Available Date)</div>
                            {carDepMeta ? (
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{carDepMeta.day}</span>
                                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{carDepMeta.monthYear}</span>
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.15rem' }}>Select pickup date</div>
                            )}
                            <input
                              type="date"
                              min={new Date().toLocaleDateString('en-CA')}
                              value={carSearch.departureDate}
                              onChange={(e) => {
                                setCarSearch(p => ({ ...p, departureDate: e.target.value }));
                                if (carSearchError) setCarSearchError('');
                              }}
                              style={{ width: '100%', border: 'none', outline: 'none', fontSize: '0.78rem', color: '#334155', background: 'transparent', padding: 0, cursor: 'pointer' }}
                            />
                          </div>

                          {/* TIME */}
                          <div style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: '0.2rem' }}>Pickup Time</div>
                            <input
                              type="time"
                              value={carSearch.pickupTime}
                              onChange={(e) => {
                                setCarSearch(p => ({ ...p, pickupTime: e.target.value }));
                                if (carSearchError) setCarSearchError('');
                              }}
                              style={{ width: '100%', border: 'none', outline: 'none', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', background: 'transparent', padding: 0, cursor: 'pointer' }}
                            />
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.15rem' }}>
                              {carSearch.pickupTime ? `Selected: ${carSearch.pickupTime}` : 'Select pickup time'}
                            </div>
                          </div>
                        </div>

                        {carSearchError && (
                          <div style={{ marginTop: '0.6rem', fontSize: '0.8rem', fontWeight: 600, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.75rem' }}>
                            {carSearchError}
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {(carSearch.from || carSearch.to || carSearch.departureDate || carSearch.pickupTime || appliedCarSearch) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCarSearch({ from: '', to: '', departureDate: '', pickupTime: '' });
                                setAppliedCarSearch(null);
                                setCarSearchError('');
                              }}
                              style={{ background: 'none', border: 'none', color: '#334155', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reset Search Filters
                            </button>
                          ) : <span />}
                          <button
                            type="button"
                            className="ts-btn-primary"
                            style={{ padding: '0.55rem 1.35rem', fontSize: '0.85rem' }}
                            onClick={() => {
                              if (!carSearch.from.trim() || !carSearch.to.trim() || !carSearch.departureDate || !carSearch.pickupTime) {
                                setCarSearchError('Please fill From, To, Date, and Pickup Time before clicking Search Cars.');
                                return;
                              }
                              setCarSearchError('');
                              setAppliedCarSearch({ ...carSearch });
                            }}
                          >
                            🚗 Search Cars
                          </button>
                        </div>
                      </div>
                    )}

                    {!['flight', 'train', 'bus', 'car'].includes(bookingFilter) && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: badgeColors.color, background: badgeColors.bg, padding: '0.2rem 0.6rem', borderRadius: '6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            LIVE TRANSPORT PROVIDER {modeLabel.toUpperCase()} ({modeServices.length})
                          </span>
                          <h3 style={{ margin: '0.3rem 0 0', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                            Available {modeLabel} — Select & Book
                          </h3>
                          <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                            Live routes and fleet published by our Transport Provider. Click Book to enter your details.
                          </p>
                        </div>
                      </div>
                    )}

                    {((bookingFilter !== 'flight' && bookingFilter !== 'train' && bookingFilter !== 'bus' && bookingFilter !== 'car') || (bookingFilter === 'flight' && appliedFlightSearch) || (bookingFilter === 'train' && appliedTrainSearch) || (bookingFilter === 'bus' && appliedBusSearch) || (bookingFilter === 'car' && appliedCarSearch)) && (
                      modeServices.length > 0 ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '1rem' }}>
                          {modeServices.map((svc) => {
                            const seatsLeft = Number(svc.seatsAvailable ?? svc.seatsTotal ?? 0);
                            const neededSeats = bookingFilter === 'flight' ? Number(appliedFlightSearch?.travellers || 1) : 1;
                            const isSoldOut = seatsLeft <= 0;
                            const isInsufficient = !isSoldOut && seatsLeft < neededSeats;
                            const isDisabled = isSoldOut || isInsufficient;

                            return (
                              <div key={svc.id} style={{ background: '#f8fafc', borderRadius: '14px', border: `1px solid ${isSoldOut ? '#fecaca' : '#e2e8f0'}`, padding: '1rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.75rem', opacity: isSoldOut ? 0.88 : 1 }}>
                                <div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.4rem' }}>
                                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: badgeColors.color, background: badgeColors.bg, padding: '0.2rem 0.55rem', borderRadius: '6px' }}>
                                      {modeIcon} {svc.serviceType || singularLabel}
                                    </span>
                                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: isSoldOut ? '#dc2626' : (isInsufficient || svc.status === 'Delayed' ? '#d97706' : '#16a34a') }}>
                                      {isSoldOut
                                        ? '● Full (0 seats left)'
                                        : `${seatsLeft} seat${seatsLeft === 1 ? '' : 's'} left · ${svc.status || 'On Schedule'}`}
                                    </span>
                                  </div>
                                  <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a', marginBottom: '0.25rem' }}>
                                    {svc.title}
                                  </div>
                                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#334155', marginBottom: '0.45rem' }}>
                                    {bookingFilter === 'car' ? `Pickup: ${svc.origin}` : `${svc.origin} ➔ ${svc.destination}`}
                                  </div>
                                  <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', flexDirection: 'column', gap: '0.2rem', background: '#fff', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                    {svc.travelDate && (
                                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{bookingFilter === 'car' ? 'Available Window:' : 'Date:'}</span>
                                        <strong style={{ color: '#0f172a' }}>
                                          {bookingFilter === 'car' && svc.availableUntil ? `${svc.travelDate} to ${svc.availableUntil}` : svc.travelDate}
                                        </strong>
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                      <span>{bookingFilter === 'car' ? 'Pickup Time:' : 'Schedule:'}</span>
                                      <strong style={{ color: '#0f172a' }}>
                                        {bookingFilter === 'car' ? (svc.departureTime || 'Flexible') : `${svc.departureTime || 'Flexible'} – ${svc.arrivalTime || 'Flexible'}`}
                                      </strong>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                      <span>Duration:</span>
                                      <strong>{svc.duration || 'Standard'}</strong>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                      <span>Fleet / Model:</span>
                                      <strong>{svc.vehicleName || svc.model || singularLabel}</strong>
                                    </div>
                                  </div>
                                  {isSoldOut && (
                                    <div style={{ marginTop: '0.5rem', fontSize: '0.76rem', fontWeight: 700, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.4rem 0.65rem' }}>
                                      All seats are booked — this {singularLabel.toLowerCase()} is currently full.
                                    </div>
                                  )}
                                  {isInsufficient && (
                                    <div style={{ marginTop: '0.5rem', fontSize: '0.76rem', fontWeight: 700, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '0.4rem 0.65rem' }}>
                                      Only {seatsLeft} seat{seatsLeft === 1 ? '' : 's'} remaining (requested {neededSeats}). Reduce travellers to book.
                                    </div>
                                  )}
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.25rem' }}>
                                  <div>
                                    <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>
                                      {bookingFilter === 'car' ? 'Per Day' : 'Per Passenger'}
                                    </div>
                                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#a3704c' }}>{formatPrice(svc.price)}</div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    className="ts-btn-primary"
                                    style={{
                                      padding: '0.55rem 0.95rem',
                                      fontSize: '0.82rem',
                                      opacity: isDisabled ? 0.55 : 1,
                                      cursor: isDisabled ? 'not-allowed' : 'pointer',
                                      background: isSoldOut ? '#94a3b8' : undefined
                                    }}
                                    onClick={() => !isDisabled && setShowFastBookingModal({
                                      type: bookingFilter,
                                      item: svc,
                                      prefill: bookingFilter === 'flight' ? appliedFlightSearch : bookingFilter === 'train' ? appliedTrainSearch : bookingFilter === 'bus' ? appliedBusSearch : bookingFilter === 'car' ? appliedCarSearch : null
                                    })}
                                  >
                                    {isSoldOut ? 'Sold Out / Full' : isInsufficient ? 'Not Enough Seats' : `${modeIcon} Book This ${singularLabel}`}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '1.75rem', color: '#64748b', fontSize: '0.88rem', background: '#f8fafc', borderRadius: '12px' }}>
                          {bookingFilter === 'flight' && allModeServices.length > 0
                            ? 'No flights match your From, To, Departure Date, and Travellers criteria. Try adjusting your search.'
                            : `No active ${modeLabel.toLowerCase()} currently published by the Transport Provider.`}
                        </div>
                      )
                    )}
                  </div>
                );
              })()}

              {/* Desktop Table View */}
              <div className="ts-desktop-table-wrap">
                <table className="ts-custom-table">
                  <thead>
                    <tr>
                      <th>BOOKING / SERVICE</th>
                      <th>TYPE</th>
                      <th>DETAILS & ROUTE</th>
                      <th>SEAT / VEHICLE</th>
                      <th>DATES</th>
                      <th>AMOUNT</th>
                      <th>STATUS</th>
                      <th>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedBookings.length > 0 ? (
                      displayedBookings.map((b) => (
                        <tr key={b.booking_id || b.display_id}>
                          <td>
                            <div style={{ fontWeight: 800, color: 'var(--color-text-dark)' }}>{b.package_title}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Ref: {b.display_id || `TS-${b.booking_id}`}</div>
                          </td>
                          <td>
                            <span className={`ts-type-badge badge-${getBookingType(b)}`}>
                              {getBookingBadgeLabel(b)}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontSize: '0.825rem', fontWeight: 700, color: '#334155' }}>
                              {b.carrier || (getBookingType(b) === 'car' ? 'TravelSphere Fleet' : 'Scheduled Carrier')}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              {b.departure_city && b.destination_name ? `${b.departure_city} ➔ ${b.destination_name}` : (b.destination_name || 'Standard Route')}
                            </div>
                          </td>
                          <td style={{ fontSize: '0.8rem', color: '#475569' }}>
                            <span style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.2rem 0.5rem', borderRadius: '6px', fontWeight: 600 }}>
                              {b.seat || (getBookingType(b) === 'car' ? 'Executive Sedan' : 'Reserved Seat')}
                            </span>
                          </td>
                          <td style={{ fontSize: '0.825rem', color: '#64748b' }}>
                            {b.start_date ? formatDate(b.start_date) : (b.travel_date || '18-11-2026')}
                          </td>
                          <td style={{ fontWeight: 800 }}>{formatPrice(b.total_amount)}</td>
                          <td>
                            <span className={`ts-status-badge ${getBookingStatusDisplay(b).className}`}>
                              ● {getBookingStatusDisplay(b).label}
                            </span>
                          </td>
                          <td>
                            <div className="ts-table-actions">
                              <button
                                type="button"
                                className="ts-btn-primary ts-table-action-btn"
                                disabled={downloadingPdfId === `tbl-${b.display_id || b.booking_id}`}
                                title="Download Official Booking Invoice & Voucher PDF"
                                onClick={() => handleDownloadVoucher(`tbl-${b.display_id || b.booking_id}`, {
                                  id: b.display_id || b.booking_id,
                                  bookingType: getBookingType(b),
                                  title: b.package_title,
                                  origin: b.departure_city || '',
                                  destination: b.destination_name || '',
                                  seat: b.seat || '',
                                  departureTime: b.departure_time || '',
                                  amount: b.total_amount,
                                  formattedAmount: formatPrice(b.total_amount),
                                  paymentMethod: b.payment_method ? String(b.payment_method).toUpperCase() : undefined,
                                  status: getBookingStatusDisplay(b).label,
                                  startDate: b.start_date,
                                  endDate: b.end_date,
                                  guests: b.guests,
                                  guestName: liveUser?.name || 'Verified Traveler',
                                  email: liveUser?.email
                                })}
                              >
                                <FileDown size={13} /> <span>{downloadingPdfId === `tbl-${b.display_id || b.booking_id}` ? 'Preparing...' : 'Voucher PDF'}</span>
                              </button>
                              {(() => {
                                const statusLabel = getBookingStatusDisplay(b).label;
                                if (statusLabel === 'Cancelled') {
                                  return <span className="ts-cancelled-label">Cancelled</span>;
                                }
                                if (statusLabel === 'Finished') {
                                  return <span className="ts-cancelled-label" style={{ color: '#64748b' }}>Finished</span>;
                                }
                                return (
                                  <button 
                                    type="button"
                                    className="ts-btn-outline ts-table-action-btn ts-action-cancel" 
                                    onClick={() => handleCancelBooking(b.booking_id || b.id || b.display_id)}
                                  >
                                    Cancel
                                  </button>
                                );
                              })()}
                              {getBookingStatusDisplay(b).label === 'Finished' && (
                                <button 
                                  type="button"
                                  className="ts-btn-outline ts-table-action-btn ts-action-review" 
                                  onClick={() => {
                                    const pkgId = String(b.package_id || b.booking_id || b.id || b.package_title);
                                    setReviewForm(prev => ({ ...prev, packageId: pkgId }));
                                    setActiveTab('reviews');
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  title="Submit review for completed trip"
                                >
                                  ⭐ Review Trip
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                          <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
                            {bookingFilter === 'flight' ? '✈️' : bookingFilter === 'train' ? '🚆' : bookingFilter === 'bus' ? '🚌' : bookingFilter === 'car' ? '🚗' : bookingFilter === 'guide' ? '🧭' : '📋'}
                          </div>
                          <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-dark)', marginBottom: '0.2rem' }}>
                            No {bookingFilter === 'flight' ? 'Flight' : bookingFilter === 'train' ? 'Train' : bookingFilter === 'bus' ? 'Bus' : bookingFilter === 'car' ? 'Car Rental' : bookingFilter === 'guide' ? 'Tour Guide' : 'Travel'} Bookings Found
                          </div>
                          <div style={{ fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                            You have no {bookingFilter === 'all' ? 'active or completed' : bookingFilter === 'guide' ? 'tour guide' : bookingFilter} bookings yet. Click below to book instantly!
                          </div>
                          {bookingFilter === 'guide' && (
                            <button onClick={() => setActiveTab('guides')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              🧭 Hire Certified Tour Guide
                            </button>
                          )}
                          {bookingFilter === 'flight' && (
                            <button onClick={() => setShowFastBookingModal('flight')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              ✈ Book Flight Ticket
                            </button>
                          )}
                          {bookingFilter === 'train' && (
                            <button onClick={() => setShowFastBookingModal('train')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              🚆 Book Train Ticket
                            </button>
                          )}
                          {bookingFilter === 'bus' && (
                            <button onClick={() => setShowFastBookingModal('bus')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              🚌 Book Bus Ticket
                            </button>
                          )}
                          {bookingFilter === 'car' && (
                            <button onClick={() => setShowFastBookingModal('car')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              🚗 Book Car Rental
                            </button>
                          )}
                          {(bookingFilter === 'package' || bookingFilter === 'all') && (
                            <button onClick={() => setActiveTab('explore')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                              🎫 Explore Tour Packages
                            </button>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View for Reservation Directory */}
              <div className="ts-mobile-booking-cards">
                {displayedBookings.length > 0 ? (
                  displayedBookings.map((b) => (
                    <div key={b.booking_id || b.display_id} className="ts-mobile-booking-card">
                      <div className="ts-card-top-row">
                        <span className={`ts-type-badge badge-${getBookingType(b)}`}>
                          {getBookingBadgeLabel(b)}
                        </span>
                        <span className={`ts-status-badge ${getBookingStatusDisplay(b).className}`}>
                          ● {getBookingStatusDisplay(b).label}
                        </span>
                      </div>

                      <div>
                        <div className="ts-card-booking-title">{b.package_title}</div>
                        <div className="ts-card-booking-ref">Ref: {b.display_id || `TS-${b.booking_id}`}</div>
                      </div>

                      <div className="ts-card-grid-info">
                        <div className="ts-card-info-item">
                          <span className="ts-card-info-label">Route & Carrier</span>
                          <span className="ts-card-info-val">
                            {b.departure_city && b.destination_name ? `${b.departure_city} ➔ ${b.destination_name}` : (b.destination_name || 'Standard Route')}
                          </span>
                        </div>
                        <div className="ts-card-info-item">
                          <span className="ts-card-info-label">Seat / Vehicle</span>
                          <span className="ts-card-info-val">
                            {b.seat || (getBookingType(b) === 'car' ? 'Executive Sedan' : 'Reserved Seat')}
                          </span>
                        </div>
                        <div className="ts-card-info-item">
                          <span className="ts-card-info-label">Travel Date</span>
                          <span className="ts-card-info-val">
                            {b.start_date ? formatDate(b.start_date) : (b.travel_date || '18-11-2026')}
                          </span>
                        </div>
                        <div className="ts-card-info-item">
                          <span className="ts-card-info-label">Total Amount</span>
                          <span className="ts-card-info-val" style={{ color: 'var(--primary-copper)', fontWeight: 800 }}>
                            {formatPrice(b.total_amount)}
                          </span>
                        </div>
                      </div>

                      <div className="ts-card-actions-row">
                        <button
                          type="button"
                          className="ts-btn-primary"
                          disabled={downloadingPdfId === `card-${b.display_id || b.booking_id}`}
                          onClick={() => handleDownloadVoucher(`card-${b.display_id || b.booking_id}`, {
                            id: b.display_id || b.booking_id,
                            bookingType: getBookingType(b),
                            title: b.package_title,
                            origin: b.departure_city || '',
                            destination: b.destination_name || '',
                            seat: b.seat || '',
                            departureTime: b.departure_time || '',
                            amount: b.total_amount,
                            formattedAmount: formatPrice(b.total_amount),
                            paymentMethod: b.payment_method ? String(b.payment_method).toUpperCase() : undefined,
                            status: getBookingStatusDisplay(b).label,
                            startDate: b.start_date,
                            endDate: b.end_date,
                            guests: b.guests,
                            guestName: liveUser?.name || 'Verified Traveler',
                            email: liveUser?.email
                          })}
                        >
                          <FileDown size={14} /> {downloadingPdfId === `card-${b.display_id || b.booking_id}` ? 'Preparing...' : 'Voucher PDF'}
                        </button>
                        {(() => {
                          const statusLabel = getBookingStatusDisplay(b).label;
                          if (statusLabel === 'Cancelled') {
                            return <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', alignSelf: 'center', padding: '0 0.5rem' }}>Cancelled</span>;
                          }
                          if (statusLabel === 'Finished') {
                            return <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, alignSelf: 'center', padding: '0 0.5rem' }}>Finished</span>;
                          }
                          return (
                            <button 
                              type="button"
                              className="ts-btn-outline" 
                              style={{ color: '#dc2626', borderColor: '#fecaca' }}
                              onClick={() => handleCancelBooking(b.booking_id || b.id || b.display_id)}
                            >
                              Cancel
                            </button>
                          );
                        })()}
                        {getBookingStatusDisplay(b).label === 'Finished' && (
                          <button 
                            type="button"
                            className="ts-btn-outline" 
                            style={{ borderColor: '#f59e0b', color: '#b45309', background: '#fffbeb', fontWeight: 700 }}
                            onClick={() => {
                              const pkgId = String(b.package_id || b.booking_id || b.id || b.package_title);
                              setReviewForm(prev => ({ ...prev, packageId: pkgId }));
                              setActiveTab('reviews');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            title="Submit review for completed trip"
                          >
                            ⭐ Review Trip
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
                      {bookingFilter === 'flight' ? '✈️' : bookingFilter === 'train' ? '🚆' : bookingFilter === 'bus' ? '🚌' : bookingFilter === 'car' ? '🚗' : bookingFilter === 'guide' ? '🧭' : '📋'}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-dark)', marginBottom: '0.2rem' }}>
                      No {bookingFilter === 'flight' ? 'Flight' : bookingFilter === 'train' ? 'Train' : bookingFilter === 'bus' ? 'Bus' : bookingFilter === 'car' ? 'Car Rental' : bookingFilter === 'guide' ? 'Tour Guide' : 'Travel'} Bookings Found
                    </div>
                    <div style={{ fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                      You have no {bookingFilter === 'all' ? 'active or completed' : bookingFilter === 'guide' ? 'tour guide' : bookingFilter} bookings yet. Click below to book instantly!
                    </div>
                    {bookingFilter === 'guide' && (
                      <button onClick={() => setActiveTab('guides')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                        🧭 Hire Certified Tour Guide
                      </button>
                    )}
                    {bookingFilter === 'flight' && (
                      <button onClick={() => setShowFastBookingModal('flight')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                        ✈ Book Flight Ticket
                      </button>
                    )}
                    {bookingFilter === 'train' && (
                      <button onClick={() => setShowFastBookingModal('train')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                        🚆 Book Train Ticket
                      </button>
                    )}
                    {bookingFilter === 'bus' && (
                      <button onClick={() => setShowFastBookingModal('bus')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                        🚌 Book Bus Ticket
                      </button>
                    )}
                    {bookingFilter === 'car' && (
                      <button onClick={() => setShowFastBookingModal('car')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                        🚗 Book Car Rental
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: WISHLIST TAB */}
          {activeTab === 'wishlist' && (
            <div className="ts-wishlist-section">
              <div className="ts-panel-header">
                <div>
                  <div className="ts-section-tag">DREAM ESCAPES</div>
                  <h2 className="ts-section-title">Saved Wishlist ({liveWishlist.length})</h2>
                </div>
                <button onClick={() => setActiveTab('explore')} className="ts-btn-outline">
                  Browse Packages
                </button>
              </div>

              {liveWishlist.length > 0 ? (
                <div className="ts-wishlist-cards-grid">
                  {liveWishlist.map((w) => {
                    const pkgId = w.package_id || w.id;
                    return (
                      <div className="ts-adventure-card" key={w.wishlist_id || pkgId}>
                        <div className="ts-adventure-img-wrap">
                          <Link to={`/packages/${pkgId}`}>
                            <SmartImage src={w.image_url || "/destination-images/santorini.webp"} alt={w.title} />
                          </Link>
                          <button 
                            className="ts-fav-heart-btn" 
                            title="Remove from Wishlist"
                            onClick={() => handleRemoveFromWishlist(pkgId)}
                          >
                            ❤️
                          </button>
                        </div>
                        <div className="ts-adventure-body">
                          <Link to={`/packages/${pkgId}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                            <h3 className="ts-adventure-title">{w.title}</h3>
                          </Link>
                          <div className="ts-adventure-meta">
                            <div className="ts-price-tag">{formatPrice(w.price)} <span>/person</span></div>
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              <button 
                                onClick={() => handleRemoveFromWishlist(pkgId)} 
                                className="ts-btn-outline" 
                                style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem', color: '#dc2626', borderColor: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                              >
                                <Trash2 size={13} /> Remove
                              </button>
                              <button onClick={() => handleBookPackage(w)} className="ts-btn-primary" style={{ padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
                                Book Now
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ background: '#ffffff', border: '1px solid var(--color-border-light)', borderRadius: '16px', padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🧡</div>
                  <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--color-text-dark)', marginBottom: '0.3rem' }}>Your Wishlist is Empty</div>
                  <div style={{ fontSize: '0.875rem', marginBottom: '1.25rem' }}>Save packages while exploring to easily view and book them later!</div>
                  <button onClick={() => setActiveTab('explore')} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                    Explore Tour Packages
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: MY REVIEWS & FEEDBACK MANAGEMENT */}
          {activeTab === 'reviews' && (
            <div>
              <div className="ts-panel-header" style={{ marginBottom: '1.25rem' }}>
                <div>
                  <div className="ts-section-tag">COMMUNITY FEEDBACK</div>
                  <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-text-dark)' }}>
                    My Reviews & Travel Experiences
                  </h1>
                  <p style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.2rem' }}>
                    Submit reviews for your trips, edit previous feedback, and view your complete review history.
                  </p>
                </div>
              </div>

              {reviewStatusMsg && (
                <div style={{ background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0', padding: '0.85rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem', fontWeight: 700, fontSize: '0.9rem' }}>
                  {reviewStatusMsg}
                </div>
              )}

              {/* REVIEW SUBMIT / EDIT FORM */}
              <div className="ts-card-panel" style={{ maxWidth: '750px', marginBottom: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-text-dark)' }}>
                    {editingReview ? `Edit Your Review (#TS-REV-${editingReview.review_id})` : 'Write a Review & Feedback'}
                  </h2>
                  {editingReview && (
                    <button 
                      type="button" 
                      onClick={handleCancelEditReview} 
                      className="ts-btn-outline" 
                      style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <X size={13} /> Cancel Edit
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveReview}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    
                    {/* Booking / Service Selection (for new reviews) */}
                    {!editingReview && (
                      <div>
                        <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                          Select Completed Booking / Service
                        </label>
                        <select 
                          className="ts-input-field" 
                          style={{ width: '100%', marginTop: '0.35rem', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1' }}
                          value={reviewForm.packageId}
                          onChange={(e) => {
                            const val = e.target.value;
                            const found = bookedPackages.find(p => String(p.package_id) === String(val));
                            if (found && !found.isFinished) {
                              setReviewStatusMsg(`ℹ️ Reviews can only be submitted after your booking dates have finished (${found.date || 'past trip date'}).`);
                            } else {
                              setReviewStatusMsg('');
                            }
                            setReviewForm({ ...reviewForm, packageId: val });
                          }}
                          required
                        >
                          <option value="">-- Choose a completed trip, hotel, bus, train or rental to review --</option>
                          {bookedPackages.length > 0 ? (
                            bookedPackages.map(p => {
                              const badge = p.type === 'flight' ? '✈ Flight' : p.type === 'train' ? '🚆 Train' : p.type === 'bus' ? '🚌 Bus' : p.type === 'car' ? '🚗 Rental' : p.type === 'hotel' ? '🏨 Hotel' : '🎫 Tour';
                              return (
                                <option 
                                  key={p.package_id} 
                                  value={p.package_id}
                                  disabled={!p.isFinished}
                                >
                                  [{badge}] {p.title} {p.isFinished ? `(✓ Completed - ${p.location})` : `(Upcoming - Available after ${p.date || 'travel date'})`}
                                </option>
                              );
                            })
                          ) : (
                            <option value="" disabled>No bookings found. Complete a trip, stay or ride to submit a review.</option>
                          )}
                        </select>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.35rem' }}>
                          ℹ️ Only completed bookings (tours, hotels, buses, trains & rentals) that have finished their travel dates are eligible for review.
                        </div>
                      </div>
                    )}

                    {/* Star Rating Selector */}
                    <div>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
                        Your Rating: {reviewForm.rating} of 5 Stars
                      </label>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star 
                            key={star} 
                            size={26} 
                            fill={star <= reviewForm.rating ? "#f59e0b" : "none"} 
                            color={star <= reviewForm.rating ? "#f59e0b" : "#cbd5e1"} 
                            onClick={() => setReviewForm(prev => ({ ...prev, rating: star }))}
                            style={{ cursor: 'pointer', transition: 'transform 0.15s ease' }}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Comment text */}
                    <div>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                        Your Feedback / Comments
                      </label>
                      <textarea 
                        className="ts-textarea" 
                        rows={4}
                        placeholder="Tell fellow travelers what you loved about the tour, guides, hotel amenities, and overall experience..."
                        value={reviewForm.comment}
                        onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                        required
                        style={{ marginTop: '0.35rem', width: '100%' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                      <button 
                        type="submit" 
                        className="ts-btn-primary" 
                        disabled={isSubmittingReview}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1.4rem' }}
                      >
                        {editingReview ? (
                          <>
                            <Check size={16} /> {isSubmittingReview ? 'Saving Changes...' : 'Save & Update Review'}
                          </>
                        ) : (
                          <>
                            <Star size={16} /> {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                          </>
                        )}
                      </button>

                      {editingReview && (
                        <button 
                          type="button" 
                          className="ts-btn-outline" 
                          onClick={handleCancelEditReview}
                        >
                          Cancel
                        </button>
                      )}
                    </div>

                  </div>
                </form>
              </div>

              {/* REVIEW HISTORY LIST */}
              <div className="ts-panel-header" style={{ marginTop: '2rem', marginBottom: '1rem' }}>
                <div>
                  <div className="ts-section-tag">HISTORY</div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-text-dark)' }}>
                    Your Submitted Reviews ({reviews.length})
                  </h2>
                </div>
              </div>

              {reviews.length > 0 ? (
                <div className="ts-reviews-list">
                  {reviews.map((rev, idx) => (
                    <div className="ts-review-card" key={rev.review_id ?? rev.id ?? idx}>
                      <div className="ts-review-card-header">
                        <div>
                          <div className="ts-review-pkg">{rev.package_title || 'Tour Experience'}</div>
                          <div className="ts-review-stars">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star 
                                key={s} 
                                size={15} 
                                fill={s <= rev.rating ? "#f59e0b" : "none"} 
                                color={s <= rev.rating ? "#f59e0b" : "#cbd5e1"} 
                              />
                            ))}
                          </div>
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button 
                            type="button"
                            className="ts-btn-outline" 
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            onClick={() => handleStartEditReview(rev)}
                          >
                            <Edit size={13} /> Edit Review
                          </button>
                          <button 
                            type="button"
                            className="ts-btn-outline" 
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#dc2626', borderColor: '#fecaca' }}
                            onClick={() => handleDeleteReview(rev)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </div>

                      <div className="ts-review-body">
                        "{rev.comment}"
                      </div>

                      <div className="ts-review-card-footer">
                        <span>Submitted: {rev.created_at ? formatDate(rev.created_at) : 'Recent'}</span>
                        {rev.updated_at && (
                          <span style={{ color: '#2563eb', fontWeight: 600 }}>
                            Updated: {formatDate(rev.updated_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ background: '#ffffff', border: '1px solid var(--color-border-light)', borderRadius: '16px', padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>✍️</div>
                  <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--color-text-dark)', marginBottom: '0.3rem' }}>
                    No Reviews Submitted Yet
                  </div>
                  <div style={{ fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                    Share your travel feedback on any of our packages to guide the traveler community!
                  </div>
                </div>
              )}

            </div>
          )}

          {/* TAB 5: EXPLORE PACKAGES TAB (MAKEMYTRIP INSPIRED CATALOG) */}
          {activeTab === 'explore' && (
            <div>
              <div className="ts-panel-header" style={{ marginBottom: '1.25rem' }}>
                <div>
                  <div className="ts-section-tag">EXPLORE PACKAGES</div>
                  <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-text-dark)' }}>Holiday & Tour Packages</h1>
                  <p style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.2rem' }}>
                    Handcrafted vacation packages inspired by MakeMyTrip themes. Filter by category, duration, and inclusions.
                  </p>
                </div>
              </div>

              {/* MAKEMYTRIP CATEGORY FILTER PILLS */}
              <div className="mmt-category-bar">
                {[
                  { id: 'All', name: 'All Packages', icon: '🌍' },
                  { id: 'Honeymoon Specials', name: 'Honeymoon Specials', icon: '💖' },
                  { id: 'Beach & Islands', name: 'Beach & Islands', icon: '🏖️' },
                  { id: 'Mountain Escapes', name: 'Mountain Escapes', icon: '🏔️' },
                  { id: 'Culture & Heritage', name: 'Culture & Heritage', icon: '🏰' },
                  { id: 'Luxury & Wellness', name: 'Luxury & Wellness', icon: '👑' },
                  { id: 'International Getaways', name: 'International Getaways', icon: '✈️' }
                ].map(cat => (
                  <button 
                    key={cat.id}
                    className={`mmt-cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.name}</span>
                  </button>
                ))}
              </div>

              {/* CONTROLS BAR: SEARCH & SORT */}
              <div className="mmt-controls-row">
                <div className="mmt-search-input-wrap">
                  <Search size={16} color="#64748b" />
                  <input 
                    type="text" 
                    placeholder="Search package name, location or destination..." 
                    value={pkgSearch}
                    onChange={(e) => setPkgSearch(e.target.value)}
                  />
                  {pkgSearch && (
                    <button className="mmt-clear-btn" onClick={() => setPkgSearch('')}>✕</button>
                  )}
                </div>

                <div className="mmt-sort-wrap">
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>Sort By:</span>
                  <select 
                    value={sortBy} 
                    onChange={(e) => setSortBy(e.target.value)}
                    className="mmt-sort-select"
                  >
                    <option value="recommended">MakeMyTrip Recommended</option>
                    <option value="price-low">Price: Low to High</option>
                    <option value="price-high">Price: High to Low</option>
                    <option value="rating">Top Rated ⭐</option>
                  </select>
                </div>
              </div>

              {/* PACKAGES GRID */}
              <div className="ts-wishlist-cards-grid">
                {(() => {
                  const fallbackList = [
                    { package_id: 1, title: 'Maldives Overwater Luxury Bungalow', category: 'Honeymoon Specials', location: 'Maldives', days: 5, price: '1850.00', rating: '4.9', image_url: '/destination-images/maldives.webp', description: 'Romantic water villas, private infinity pool, sunset dolphin cruises, and candlelit beach dinners.', inclusions: '✈ Flights • 🏨 5★ Villa • ⛵ Speedboat • 🍽 All Meals' },
                    { package_id: 2, title: 'Santorini Sunset Villa & Yacht Tour', category: 'Honeymoon Specials', location: 'Santorini, Greece', days: 6, price: '1980.00', rating: '4.8', image_url: '/destination-images/santorini.webp', description: 'Luxurious caldera views, wine tasting tours, and Aegean sea sunset catamaran cruises.', inclusions: '✈ Flights • 🏨 Cliff Villa • 🍷 Wine Tasting • ⛵ Yacht Cruise' },
                    { package_id: 3, title: 'Bali Beach Villa & Temple Discovery', category: 'Beach & Islands', location: 'Bali, Indonesia', days: 5, price: '1120.00', rating: '4.7', image_url: '/destination-images/bali.webp', description: 'Tropical beaches, Sacred Monkey Forest, Ubud rice terraces, and spiritual spa wellness.', inclusions: '✈ Flights • 🏨 4★ Resort • 🚗 Transfers • 🎟 Sightseeing' },
                    { package_id: 4, title: 'Swiss Alps Glacier & Scenic Express', category: 'Mountain Escapes', location: 'Interlaken, Switzerland', days: 8, price: '1985.00', rating: '5.0', image_url: '/destination-images/swiss-alps.webp', description: 'Majestic glacier peaks, first class panoramic trains, and Interlaken alpine lakes.', inclusions: '✈ Flights • 🚆 Glacier Express • 🏨 Chalet Stay • 🥐 Daily Meals' },
                    { package_id: 5, title: 'Kyoto Temple & Cherry Blossom Tour', category: 'Culture & Heritage', location: 'Kyoto, Japan', days: 7, price: '1450.00', rating: '4.9', image_url: '/destination-images/kyoto.webp', description: 'Historic UNESCO temples, blooming sakura gardens, tea ceremonies, and bamboo groves.', inclusions: '✈ Flights • 🚆 Bullet Train • 🏨 Traditional Ryokan • 🍵 Tea Ceremony' },
                    { package_id: 6, title: 'Dubai Desert Resort & Luxury Skyscraper', category: 'Luxury & Wellness', location: 'Dubai, UAE', days: 4, price: '2450.00', rating: '4.9', image_url: '/destination-images/dubai.webp', description: 'Burj Al Arab dining, dune bashing safari, private yacht rental, and helicopter city flight.', inclusions: '✈ Flights • 🏨 7★ Resort • 🚁 Helicopter Tour • 🏎 Desert Safari' },
                    { package_id: 7, title: 'Paris VIP Art & Seine Culinary Discovery', category: 'Luxury & Wellness', location: 'Paris, France', days: 5, price: '1650.00', rating: '4.8', image_url: '/destination-images/paris.webp', description: 'Louvre museum VIP entry, Montmartre walks, Eiffel Tower champagne lounge, and Seine dining.', inclusions: '✈ Flights • 🏨 5★ Palace Hotel • 🎟 Louvre VIP • 🍷 Gourmet Cruise' },
                    { package_id: 8, title: 'Rajasthan Royal Forts & Heritage Safari', category: 'Culture & Heritage', location: 'Jaipur & Udaipur, India', days: 6, price: '1280.00', rating: '4.8', image_url: '/destination-images/rajasthan.webp', description: 'Amber Fort VIP tour, Lake Pichola boating, Thar desert camel safari, and palace stays.', inclusions: '🚗 Private Cab • 🏰 Royal Palace • 🐫 Desert Safari • 🍽 All Meals' },
                    { package_id: 9, title: 'Manali & Solang Valley Snow Expedition', category: 'Mountain Escapes', location: 'Himachal Pradesh, India', days: 5, price: '750.00', rating: '4.6', image_url: '/destination-images/manali.webp', description: 'Snow activities in Solang, Rohtang Pass excursions, and scenic pine valley retreats.', inclusions: '🚌 Luxury Bus • 🏨 Mountain Resort • 🎿 Snow Sports • 🍽 Meals' },
                    { package_id: 10, title: 'Phuket & Krabi Island Hopping Quest', category: 'Beach & Islands', location: 'Thailand', days: 6, price: '980.00', rating: '4.8', image_url: '/destination-images/phuket.webp', description: 'Coral island speedboat excursions, Maya Bay snorkeling, and vibrant night markets.', inclusions: '✈ Flights • 🏨 Beachfront Hotel • 🚤 Speedboat • 🍽 Breakfast' },
                    { package_id: 11, title: 'Tokyo Bullet Train & Mt Fuji Quest', category: 'International Getaways', location: 'Tokyo, Japan', days: 6, price: '1350.00', rating: '4.9', image_url: '/destination-images/tokyo.webp', description: 'Shinkansen high-speed rail, Mt Fuji panoramas, Akihabara tech tour, and Michelin dining.', inclusions: '✈ Flights • 🏨 City Center Hotel • 🚄 Bullet Train • 🗼 Skytree Pass' },
                    { package_id: 12, title: 'Amsterdam Canals & Tulip Garden Escape', category: 'International Getaways', location: 'Netherlands', days: 5, price: '1550.00', rating: '4.7', image_url: '/destination-images/amsterdam.webp', description: 'Keukenhof tulip park, historic canal cruise, Van Gogh museum, and windmill countryside.', inclusions: '✈ Flights • 🏨 Canal Hotel • 🚢 Boat Cruise • 🌷 Keukenhof Entry' }
                  ];

                  let list = allPackages.length > 0 ? allPackages : fallbackList;

                  if (selectedCategory !== 'All') {
                    list = list.filter(p => matchesExploreCategory(p, selectedCategory));
                  }

                  if (pkgSearch.trim()) {
                    const q = pkgSearch.toLowerCase();
                    list = list.filter(p => 
                      (p.title || '').toLowerCase().includes(q) || 
                      (p.description || '').toLowerCase().includes(q) ||
                      (p.location || '').toLowerCase().includes(q) ||
                      (p.category || '').toLowerCase().includes(q)
                    );
                  }

                  if (sortBy === 'price-low') {
                    list = [...list].sort((a, b) => parseFloat(a.price) - parseFloat(b.price));
                  } else if (sortBy === 'price-high') {
                    list = [...list].sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
                  } else if (sortBy === 'rating') {
                    list = [...list].sort((a, b) => parseFloat(b.rating || 0) - parseFloat(a.rating || 0));
                  }

                  if (list.length === 0) {
                    return (
                      <div style={{ gridColumn: '1 / -1', background: '#ffffff', border: '1px solid var(--color-border-light)', borderRadius: '16px', padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🔍</div>
                        <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--color-text-dark)', marginBottom: '0.3rem' }}>No Packages Found</div>
                        <div style={{ fontSize: '0.875rem', marginBottom: '1.25rem' }}>No holiday packages matched your search criteria or category filter.</div>
                        <button onClick={() => { setSelectedCategory('All'); setPkgSearch(''); }} className="ts-btn-primary" style={{ display: 'inline-flex' }}>
                          Reset Category Filters
                        </button>
                      </div>
                    );
                  }

                  return list.map((pkg) => {
                    const pkgId = pkg.package_id || pkg.id;
                    const isWish = liveWishlist.some(w => (w.package_id || w.id) === pkgId);
                    return (
                      <div className="ts-adventure-card" key={pkgId}>
                        <div className="ts-adventure-img-wrap">
                          <Link to={`/packages/${pkgId}`}>
                            <SmartImage src={pkg.image_url} alt={pkg.title} />
                          </Link>
                          <button 
                            className="ts-fav-heart-btn" 
                            onClick={() => handleAddToWishlist(pkg)} 
                            title={isWish ? "Remove from Wishlist" : "Save to Wishlist"}
                          >
                            {isWish ? '❤️' : '🤍'}
                          </button>
                          <div className="ts-duration-tag">{pkg.days || 5} Days / {(pkg.days || 5) - 1} Nights</div>
                          {pkg.category && (
                            <div className="mmt-category-badge">{pkg.category}</div>
                          )}
                        </div>

                        <div className="ts-adventure-body">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.35rem' }}>
                            <span style={{ color: '#2563eb', fontWeight: 700 }}>📍 {pkg.location || 'Global Destination'}</span>
                            <span style={{ color: '#d97706', fontWeight: 800 }}>⭐ {pkg.rating || 4.8}</span>
                          </div>

                          <Link to={`/packages/${pkgId}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                            <h3 className="ts-adventure-title">{pkg.title}</h3>
                          </Link>
                          <p style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem', lineHeight: 1.4 }}>
                            {pkg.description || 'Handcrafted tour package with complete itinerary and hotel stays.'}
                          </p>

                          {/* INCLUSIONS TAGS */}
                          {pkg.inclusions && (
                            <div className="mmt-inclusions-pills">
                              {pkg.inclusions.split('•').map((inc, i) => (
                                <span key={i} className="mmt-inc-chip">{inc.trim()}</span>
                              ))}
                            </div>
                          )}

                          <div className="ts-adventure-meta">
                            <div className="ts-price-tag">{formatPrice(pkg.price)} <span>/person</span></div>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <Link 
                                to={`/packages/${pkgId}`} 
                                className="ts-btn-outline" 
                                style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                              >
                                Details <ExternalLink size={11} />
                              </Link>
                              <button 
                                type="button"
                                onClick={() => handleBookPackage(pkg)} 
                                className="ts-btn-primary" 
                                style={{ padding: '0.4rem 0.85rem', fontSize: '0.75rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap', cursor: 'pointer' }}
                              >
                                Book Trip
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* TAB: CUSTOM TRIP PLANS / ITINERARIES (Task 8) */}
          {activeTab === 'plans' && (
            <div className="ts-panel-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h2 className="ts-section-title" style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--color-text-dark)', margin: '0 0 0.25rem' }}>
                    Saved Trip Plans & Itineraries
                  </h2>
                  <p className="ts-section-desc" style={{ color: '#64748b', fontSize: '0.85rem', margin: 0 }}>
                    Create custom trip plans with destination budgets, dates, and track their preparation status.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button className="ts-btn-primary" onClick={() => setShowAddPlanModal(true)} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Plus size={16} /> + Add Trip Plan
                  </button>
                  <button className="ts-btn-outline" onClick={() => navigate('/itinerary-planner')} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Sparkles size={16} /> Launch AI Trip Planner
                  </button>
                </div>
              </div>

              {isServerAuthenticated() && (
                <section style={{ marginBottom: '1.5rem', padding: '1.25rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px' }}>
                  <h3 style={{ margin: '0 0 0.75rem', color: '#0f172a' }}>Ask a Travel Agent</h3>
                  <form onSubmit={handleCreateAgentInquiry} style={{ display: 'grid', gap: '0.65rem', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                    <select
                      aria-label="Travel agent"
                      value={agentInquiryForm.agentId}
                      onChange={event => setAgentInquiryForm(previous => ({ ...previous, agentId: event.target.value }))}
                      required
                      disabled={availableAgents.length === 0 || agentInquiryLoading}
                    >
                      <option value="">Select a travel agent</option>
                      {availableAgents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                    </select>
                    <input
                      aria-label="Inquiry subject"
                      value={agentInquiryForm.subject}
                      onChange={event => setAgentInquiryForm(previous => ({ ...previous, subject: event.target.value }))}
                      placeholder="Subject"
                      minLength={3}
                      maxLength={200}
                      required
                      disabled={agentInquiryLoading}
                    />
                    <input
                      aria-label="Inquiry message"
                      value={agentInquiryForm.message}
                      onChange={event => setAgentInquiryForm(previous => ({ ...previous, message: event.target.value }))}
                      placeholder="How can the agent help?"
                      minLength={5}
                      maxLength={4000}
                      required
                      disabled={agentInquiryLoading}
                    />
                    <button className="ts-btn-primary" type="submit" disabled={agentInquiryLoading || availableAgents.length === 0}>
                      {agentInquiryLoading ? 'Sending…' : 'Send inquiry'}
                    </button>
                  </form>
                  {agentInquiryError && <p role="alert" style={{ color: '#b91c1c' }}>{agentInquiryError}</p>}
                  {agentInquiryMessage && <p role="status" style={{ color: '#047857' }}>{agentInquiryMessage}</p>}
                  {agentInquiries.length > 0 && (
                    <div style={{ display: 'grid', gap: '0.6rem', marginTop: '1rem' }}>
                      {agentInquiries.map(inquiry => (
                        <article key={inquiry.id} style={{ padding: '0.8rem', background: '#f8fafc', borderRadius: '10px' }}>
                          <strong>{inquiry.subject}</strong> · {inquiry.status} · Agent: {inquiry.agentName}
                          <p style={{ margin: '0.35rem 0' }}>{inquiry.message}</p>
                          {inquiry.reply && <p style={{ margin: 0, color: '#047857' }}><strong>Agent reply:</strong> {inquiry.reply}</p>}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {savedTripPlans.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3.5rem 1.5rem', background: '#fff', borderRadius: '16px', border: '1px dashed #cbd5e1' }}>
                  <Compass size={48} color="#94a3b8" style={{ marginBottom: '1rem' }} />
                  <h3 style={{ margin: '0 0 0.5rem', color: '#1e293b' }}>No Saved Trip Plans Yet</h3>
                  <p style={{ color: '#64748b', maxWidth: '420px', margin: '0 auto 1.5rem', fontSize: '0.92rem' }}>
                    Create a structured trip plan with budget, dates, and destinations or use our AI Trip Engine.
                  </p>
                  <button className="ts-btn-primary" onClick={() => setShowAddPlanModal(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Plus size={16} /> + Add Trip Plan
                  </button>
                </div>
              ) : (
                <div className="ts-trip-plans-grid">
                  {savedTripPlans.map((plan, idx) => {
                    const parsedData = typeof plan.itinerary_data === 'string' ? (() => { try { return JSON.parse(plan.itinerary_data); } catch { return {}; } })() : (plan.itinerary_data || plan);
                    const title = plan.title || parsedData.destinationName || `Custom Plan #${idx + 1}`;
                    const budget = plan.budget || parsedData.costs?.total || 1200;
                    const startVal = plan.startDate || plan.start_date;
                    const endVal = plan.endDate || plan.end_date;
                    const duration = parsedData.durationDays || (startVal && endVal ? Math.max(1, Math.round((new Date(endVal) - new Date(startVal)) / 86400000)) : 5);
                    const status = plan.status || 'Planning';
                    const planId = plan.plan_id ?? plan.id ?? plan.tplan_id;

                    return (
                      <div key={planId || idx} style={{ background: '#fff', borderRadius: '16px', padding: '1.5rem', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, background: status === 'Confirmed' ? '#dcfce7' : status === 'In Progress' ? '#e0f2fe' : '#fef3c7', color: status === 'Confirmed' ? '#15803d' : status === 'In Progress' ? '#0369a1' : '#b45309', padding: '0.2rem 0.6rem', borderRadius: '999px', textTransform: 'uppercase' }}>
                              ● {status}
                            </span>
                            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <Clock size={12} /> {duration} Days
                            </span>
                          </div>
                          <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', color: '#0f172a' }}>{title}</h4>
                          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 0.5rem', lineHeight: '1.4', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <MapPin size={13} />
                            {plan.destination || parsedData.destinationName || 'Curated Journey'}
                          </p>
                          {(startVal || endVal) && (
                            <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 1rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <Calendar size={13} /> {startVal ? formatDate(startVal) : 'Upcoming'} → {endVal ? formatDate(endVal) : 'Flexible'}
                            </p>
                          )}
                          <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Budget Estimate</span>
                            <span style={{ fontSize: '1.1rem', fontWeight: 800, color: '#a3704c' }}>{formatPrice(budget)}</span>
                          </div>
                          {Number(plan.quotePrice) > 0 && (
                            <div style={{ marginBottom: '1rem', padding: '0.85rem', border: '1px solid #bbf7d0', background: '#f0fdf4', borderRadius: '10px' }}>
                              <strong>Agent quote: {formatPrice(plan.quotePrice)}</strong>
                              <p style={{ margin: '0.35rem 0', color: '#475569' }}>{plan.quoteMessage || 'Your travel agent sent a custom quote.'}</p>
                              <span>Quote status: {plan.quoteStatus}</span>
                              {plan.quoteStatus === 'Sent to Traveler' && (
                                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem' }}>
                                  <button type="button" className="ts-btn-primary" disabled={quoteUpdatingPlanId === planId} onClick={() => handleQuoteResponse(plan, 'Approved')}>
                                    {quoteUpdatingPlanId === planId ? 'Saving…' : 'Approve quote'}
                                  </button>
                                  <button type="button" className="ts-btn-outline" disabled={quoteUpdatingPlanId === planId} onClick={() => handleQuoteResponse(plan, 'Declined')}>
                                    Decline
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button
                            type="button"
                            className="ts-btn-outline"
                            disabled={downloadingPdfId === `plan-${planId || idx}`}
                            style={{ flex: 1, padding: '0.5rem', fontSize: '0.82rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}
                            onClick={() => handleDownloadVoucher(`plan-${planId || idx}`, {
                              id: planId || `PLAN-${idx + 1}`,
                              title: title,
                              amount: budget,
                              status: status.toUpperCase(),
                              startDate: startVal || '2026-11-10',
                              endDate: endVal || '2026-11-15',
                              guests: parsedData.travelers || 2,
                              destination: plan.destination || parsedData.destinationName || title,
                              hotel: parsedData.hotel?.name || 'Curated 4-Star Stay',
                              transport: 'Executive Transit Pass',
                              guestName: liveUser?.name || user?.name || 'Verified Traveler',
                              email: liveUser?.email || user?.email || 'traveler@travelsphere.com'
                            })}
                          >
                            <FileDown size={14} /> {downloadingPdfId === `plan-${planId || idx}` ? 'Preparing...' : 'PDF Voucher'}
                          </button>
                          <button
                            className="ts-btn-outline"
                            style={{ padding: '0.5rem 0.75rem', fontSize: '0.82rem', color: '#dc2626', borderColor: '#fecaca' }}
                            onClick={() => handleDeleteTripPlan(planId)}
                            title="Delete Trip Plan"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: TOUR GUIDES QUICK-BOOKING */}
          {activeTab === 'guides' && (
            <div className="ts-panel-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h2 className="ts-section-title" style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--color-text-dark)', margin: '0 0 0.25rem' }}>
                    Certified Local Tour Guides & Concierges
                  </h2>
                  <p className="ts-section-desc" style={{ color: '#64748b', fontSize: '0.85rem', margin: 0 }}>
                    Hire certified local historians, mountain explorers, and private cultural escorts for personalized tours.
                  </p>
                </div>
              </div>

              {/* DEDICATED SECTION: YOUR BOOKED TOUR GUIDES */}
              {guideBookings.length > 0 && (
                <div style={{ marginBottom: '2.5rem', background: '#ffffff', borderRadius: '20px', padding: '1.75rem', border: '1px solid #e2e8f0', boxShadow: '0 8px 30px rgba(0,0,0,0.04)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.85rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.725rem', fontWeight: 800, color: '#b45309', background: '#fef3c7', padding: '0.2rem 0.65rem', borderRadius: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          RESERVATIONS SECTION
                        </span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#16a34a' }}>
                          ● Active Hired Guides
                        </span>
                      </div>
                      <h3 style={{ margin: '0.35rem 0 0', fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
                        Your Booked Tour Guides ({guideBookings.length})
                      </h3>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.825rem', color: '#64748b' }}>
                        All your private guide reservations, service dates, and travel vouchers are saved here.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.25rem' }}>
                    {guideBookings.map((b) => (
                      <div key={b.booking_id || b.display_id} style={{ background: '#f8fafc', borderRadius: '16px', border: '1px solid #cbd5e1', padding: '1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                            <div>
                              <span className="ts-type-badge badge-guide" style={{ marginBottom: '0.35rem', display: 'inline-block' }}>
                                🧭 Tour Guide Reservation
                              </span>
                              <h4 style={{ margin: '0.2rem 0', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                                {b.package_title}
                              </h4>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                Booking Ref: {b.display_id || `TS-${b.booking_id}`}
                              </div>
                            </div>
                            <span className={`ts-status-badge ${getBookingStatusDisplay(b).className}`}>
                              ● {getBookingStatusDisplay(b).label}
                            </span>
                          </div>

                          <div style={{ background: '#ffffff', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '0.825rem', color: '#334155', marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Destination / Area:</span>
                              <strong>{b.destination_name || 'Designated Region'}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Service Date:</span>
                              <strong>{b.start_date ? formatDate(b.start_date) : (b.travel_date || 'Upcoming')}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>Travelers:</span>
                              <strong>{b.guests || 2} Persons</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #e2e8f0', paddingTop: '0.4rem', marginTop: '0.2rem' }}>
                              <span style={{ color: '#64748b' }}>Paid Amount:</span>
                              <strong style={{ color: '#a3704c', fontSize: '0.95rem' }}>{formatPrice(b.total_amount)}</strong>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="ts-btn-primary"
                            style={{ flex: 1, padding: '0.45rem 0.75rem', fontSize: '0.78rem', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            onClick={() => generateBookingPDF({
                              id: b.display_id || b.booking_id,
                              title: b.package_title,
                              amount: b.total_amount,
                              status: getBookingStatusDisplay(b).label,
                              startDate: b.start_date,
                              endDate: b.end_date,
                              guests: b.guests,
                              guestName: liveUser?.name || 'Verified Traveler',
                              email: liveUser?.email
                            })}
                          >
                            <FileDown size={14} /> Download Guide Voucher PDF
                          </button>
                          {getBookingStatusDisplay(b).label === 'Finished' && (
                            <button
                              type="button"
                              className="ts-btn-outline"
                              style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem', borderColor: '#f59e0b', color: '#b45309', background: '#fffbeb', fontWeight: 700 }}
                              onClick={() => {
                                const pkgId = String(b.package_id || b.booking_id || b.id || b.package_title);
                                setReviewForm(prev => ({ ...prev, packageId: pkgId }));
                                setActiveTab('reviews');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                            >
                              ⭐ Review Guide
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="ts-guides-grid">
                {liveGuides.map(guide => (
                  <div key={guide.id} style={{ background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '1.5rem', boxShadow: '0 4px 16px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                        <SmartImage src={guide.avatarUrl} alt={guide.name} fallback="/destination-images/swiss-alps.webp" style={{ width: 60, height: 60, borderRadius: '50%', objectFit: 'cover', border: '2px solid #a3704c' }} />
                        <div>
                          <h4 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>{guide.name}</h4>
                          <div style={{ fontSize: '0.82rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                            <MapPin size={13} /> {guide.location}
                          </div>
                          <div style={{ fontSize: '0.82rem', color: '#f59e0b', fontWeight: 700, marginTop: '2px' }}>
                            ★ {guide.rating} ({guide.toursCompleted} Tours Completed)
                          </div>
                        </div>
                      </div>

                      <p style={{ fontSize: '0.85rem', color: '#475569', lineHeight: '1.5', margin: '0 0 1rem' }}>
                        {guide.bio}
                      </p>

                      <div style={{ marginBottom: '1rem' }}>
                        <span style={{ fontSize: '0.725rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>Spoken Languages</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                          {guide.languages.map((l, i) => (
                            <span key={i} style={{ fontSize: '0.75rem', background: '#f1f5f9', color: '#334155', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>{l}</span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: '1rem', marginTop: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Daily Rate</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#a3704c' }}>
                          {formatPrice(guide.dailyRate)} <small style={{ fontSize: '0.75rem', fontWeight: 500, color: '#64748b' }}>/ day</small>
                        </div>
                      </div>
                      <button 
                        className="ts-btn-primary"
                        onClick={() => handleBookGuide(guide)}
                        style={{ fontSize: '0.825rem', padding: '0.5rem 1rem' }}
                      >
                        Hire Guide ➔
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: PROFILE & SETTINGS TAB */}
          {(activeTab === 'profile' || activeTab === 'settings') && (
            <div className="ts-card-panel" style={{ maxWidth: '650px' }}>
              <div style={{ marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-text-dark)' }}>
                  Profile & Account Settings
                </h2>
                <p style={{ fontSize: '0.825rem', color: '#64748b', marginTop: '0.2rem' }}>
                  Manage your personal details, verified phone number, and account preferences.
                </p>
              </div>

              {/* REGISTERED PROFILE SUMMARY BANNER */}
              <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', color: '#ffffff', padding: '1.25rem 1.5rem', borderRadius: '16px', marginBottom: '1.5rem', boxShadow: '0 8px 24px rgba(15,23,42,0.15)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.08em', color: '#38bdf8', textTransform: 'uppercase' }}>REGISTERED ACCOUNT PROFILE</span>
                  <span style={{ background: '#10b981', color: '#ffffff', fontSize: '0.7rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '999px' }}>ACTIVE</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                  <div>
                    <div style={{ fontSize: '0.725rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Full Name</div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#f8fafc', marginTop: '0.15rem' }}>{liveUser?.name || 'Traveler'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.725rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Email Address</div>
                    <div style={{ fontSize: '0.925rem', fontWeight: 700, color: '#f8fafc', marginTop: '0.15rem' }}>{liveUser?.email || 'traveler@travelsphere.com'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.725rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Registered Phone Number</div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#4ade80', marginTop: '0.15rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Phone size={15} /> {userPhone}
                      <span style={{ background: 'rgba(74, 222, 128, 0.2)', color: '#4ade80', fontSize: '0.65rem', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 700 }}>Verified</span>
                    </div>
                  </div>
                </div>
              </div>

              {profileError && (
                <div style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '0.75rem 1rem', borderRadius: '10px', marginBottom: '1.25rem', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <AlertCircle size={16} /> {profileError}
                </div>
              )}

              <form onSubmit={handleProfileSave}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginBottom: '1.5rem' }}>
                  
                  {/* Full Name Field: Letters & Spaces Only */}
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      Full Name
                    </label>
                    <input 
                      type="text" 
                      style={{ width: '100%', padding: '0.7rem 0.9rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.9rem', fontWeight: 600 }}
                      value={profileData.name}
                      onChange={(e) => {
                        const sanitized = sanitizeFullName(e.target.value);
                        setProfileData(prev => ({ ...prev, name: sanitized }));
                        setProfileError('');
                      }}
                      placeholder="e.g. Rahul Sharma"
                      required
                    />
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                      Only alphabetic characters and spaces are allowed. Numbers and symbols are forbidden.
                    </div>
                  </div>

                  {/* Email Field */}
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      Email Address
                    </label>
                    <input 
                      type="email" 
                      style={{ width: '100%', padding: '0.7rem 0.9rem', borderRadius: '10px', border: '1px solid #e2e8f0', marginTop: '0.3rem', fontSize: '0.9rem', background: '#f8fafc', opacity: 0.85 }}
                      value={liveUser?.email || ''}
                      disabled
                    />
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                      Your primary email address linked to your travel reservations.
                    </div>
                  </div>

                  {/* Profile Photo (File Manager Upload or URL) */}
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      Profile Photo
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                      <SmartImage 
                        src={profileData.avatar_url || liveUser?.avatar_url || '/destination-images/swiss-alps.webp'} 
                        alt="Avatar Preview" 
                        fallback="/destination-images/swiss-alps.webp"
                        style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '2px solid #a3704c' }} 
                      />
                      <div style={{ flex: 1, minWidth: '220px' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          <input
                            id="ts-avatar-file-input"
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (file.size > 3 * 1024 * 1024) {
                                setProfileError('Please choose an image smaller than 3 MB.');
                                return;
                              }
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') {
                                  setProfileData(prev => ({ ...prev, avatar_url: reader.result }));
                                  setProfileError('');
                                  try {
                                    localStorage.setItem(avatarKey, reader.result);
                                  } catch { /* ignore */ }
                                }
                              };
                              reader.readAsDataURL(file);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => document.getElementById('ts-avatar-file-input')?.click()}
                            style={{
                              padding: '0.6rem 0.95rem',
                              borderRadius: '10px',
                              border: '1px solid #a3704c',
                              background: '#fdf8f4',
                              color: '#855838',
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            Upload from File Manager
                          </button>
                          <input 
                            type="url" 
                            style={{ flex: 1, minWidth: '160px', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                            value={profileData.avatar_url || ''}
                            onChange={e => setProfileData(prev => ({ ...prev, avatar_url: e.target.value }))}
                            placeholder="Or paste image URL / pick preset"
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.725rem', color: '#64748b' }}>Presets:</span>
                          {[
                            { name: 'Alpine', url: '/destination-images/swiss-alps.webp' },
                            { name: 'Kyoto', url: '/destination-images/kyoto.webp' },
                            { name: 'Santorini', url: '/destination-images/santorini.webp' },
                            { name: 'Maldives', url: '/destination-images/maldives.webp' }
                          ].map(preset => (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() => setProfileData(prev => ({ ...prev, avatar_url: preset.url }))}
                              style={{ fontSize: '0.725rem', padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}
                            >
                              {preset.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mobile Number with Country Code Selector & Digit Restriction */}
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      Mobile Number
                    </label>
                    <div className="ts-phone-input-wrap">
                      <select 
                        className="ts-country-dropdown"
                        value={profileCountryCode}
                        onChange={(e) => {
                          setProfileCountryCode(e.target.value);
                          setProfileError('');
                        }}
                      >
                        {COUNTRIES.map(c => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.name} ({c.dialCode})
                          </option>
                        ))}
                      </select>

                      <input 
                        type="tel" 
                        className="ts-phone-number-field"
                        value={profileData.phone}
                        maxLength={activeCountry.digits}
                        placeholder={activeCountry.placeholder}
                        onChange={(e) => {
                          const digitsOnly = sanitizePhoneDigits(e.target.value).slice(0, activeCountry.digits);
                          setProfileData(prev => ({ ...prev, phone: digitsOnly }));
                          setProfileError('');
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                      {activeCountry.code === 'IN' 
                        ? 'For India (+91), exactly 10 digits required.' 
                        : `Enter up to ${activeCountry.digits} digits for ${activeCountry.name}.`}
                    </div>
                  </div>

                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <button type="submit" className="ts-btn-primary" disabled={isSavingProfile}>
                    <Check size={16} /> {isSavingProfile ? 'Saving...' : 'Save Profile'}
                  </button>

                  <button type="button" className="ts-btn-outline" style={{ color: '#ef4444', borderColor: '#fecaca' }} onClick={handleLogout}>
                    <LogOut size={16} /> Log Out Account
                  </button>
                </div>
              </form>

              {/* CHANGE PASSWORD SECTION */}
              <div style={{ marginTop: '2.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '1.75rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-text-dark)', margin: '0 0 0.4rem' }}>
                  Change Account Password
                </h3>
                <p style={{ color: '#64748b', fontSize: '0.825rem', margin: '0 0 1.25rem' }}>
                  Update your login credentials securely with standard 6+ character validation.
                </p>

                {passwordMsg && (
                  <div style={{ background: '#f0fdf4', border: '1px solid #86efac', color: '#166534', padding: '0.75rem 1rem', borderRadius: '10px', marginBottom: '1rem', fontSize: '0.85rem' }}>
                    {passwordMsg}
                  </div>
                )}
                {passwordError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '0.75rem 1rem', borderRadius: '10px', marginBottom: '1rem', fontSize: '0.85rem' }}>
                    {passwordError}
                  </div>
                )}

                <form onSubmit={handleChangePassword} style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Current Password</label>
                    <input 
                      type="password"
                      required
                      value={passwordForm.currentPassword}
                      onChange={e => setPasswordForm(prev => ({ ...prev, currentPassword: e.target.value }))}
                      style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                      placeholder="••••••••"
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>New Password</label>
                      <input 
                        type="password"
                        required
                        minLength={6}
                        value={passwordForm.newPassword}
                        onChange={e => setPasswordForm(prev => ({ ...prev, newPassword: e.target.value }))}
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                        placeholder="Min 6 characters"
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Confirm New Password</label>
                      <input 
                        type="password"
                        required
                        minLength={6}
                        value={passwordForm.confirmPassword}
                        onChange={e => setPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                        placeholder="Confirm new password"
                      />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="ts-btn-outline" style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)', fontWeight: 700, padding: '0.6rem 1.25rem' }}>
                      Update Password
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB: HELP & FAQS (INLINE INSIDE DASHBOARD) */}
          {activeTab === 'help' && (() => {
            const defaultFaqs = [
              { category: 'Bookings', question: 'Can I change the dates of a trip after booking?', answer: 'Most curated trips can be adjusted before confirmation. Open your booking from My Bookings or send a support ticket below with your booking reference.' },
              { category: 'Bookings', question: 'How do I book a Flight, Train, Bus, or Car?', answer: 'Use the left sidebar (Flights, Trains, Buses, or Cars), fill in your route and travel date, click Search, and select Book on your preferred option.' },
              { category: 'Payments', question: 'How do promo/coupon codes work?', answer: 'Enter a valid promo code (such as TRAVEL20 or EXPLORE50) on the Checkout screen before paying. Each coupon can be redeemed once per account.' },
              { category: 'Payments', question: 'Where can I download my booking invoice / voucher?', answer: 'Open My Bookings and click Invoice / PDF on any confirmed reservation to download your official TravelSphere PDF voucher.' },
              { category: 'During travel', question: 'What happens if my flight or train is delayed?', answer: 'Our 24/7 support team coordinates transfers and notifies local partners. Keep your booking reference ready and submit a ticket below for immediate help.' },
              { category: 'Account', question: 'How do I update my profile photo or password?', answer: 'Open Settings from the left sidebar or your profile menu to upload a new photo from your device or change your account password.' }
            ];
            let adminFaqs = [];
            try {
              const storedFaqs = dashboardService.getAdminDataSync?.().faqs;
              if (Array.isArray(storedFaqs) && storedFaqs.length > 0) {
                adminFaqs = storedFaqs.filter(f => f.is_active !== false).map(f => ({
                  category: f.category || 'General',
                  question: f.question,
                  answer: f.answer
                }));
              }
            } catch { /* ignore */ }
            const allFaqs = [...defaultFaqs];
            [...(Array.isArray(apiFaqs) ? apiFaqs : []), ...adminFaqs].forEach(af => {
              if (!af?.question) return;
              if (!allFaqs.some(df => df.question.toLowerCase() === String(af.question || '').toLowerCase())) {
                allFaqs.push({
                  category: af.category || 'General',
                  question: af.question,
                  answer: af.answer
                });
              }
            });
            const categories = ['All', ...new Set(allFaqs.map(f => f.category))];
            const q = helpQuery.trim().toLowerCase();
            const filteredFaqs = allFaqs.filter(f =>
              (helpCategory === 'All' || f.category === helpCategory) &&
              (!q || `${f.question} ${f.answer} ${f.category}`.toLowerCase().includes(q))
            );

            const handleHelpTicketSubmit = async (e) => {
              e.preventDefault();
              if (!helpTicketForm.message.trim()) return;
              const ticket = `TS-${Date.now().toString().slice(-8)}`;
              const categoryLabels = {
                booking: 'Booking & Itinerary',
                transport: 'Transportation',
                hotel: 'Hotel Stay',
                payment: 'Payment & Refund',
                other: 'General Support'
              };
              const categoryLabel = categoryLabels[helpTicketForm.category] || 'General Support';
              const subjectText = helpTicketForm.subject.trim() || `${categoryLabel} Request`;
              const emailAddr = liveUser?.email || 'customer@travelsphere.org';
              const customerName = liveUser?.name || 'Verified Traveler';

              await dashboardService.submitSupportTicket({
                ticket,
                customerName,
                email: emailAddr,
                category: categoryLabel,
                subject: subjectText,
                message: helpTicketForm.message.trim()
              });

              if (isServerAuthenticated()) {
                try {
                  await api.post('/support/tickets', {
                    name: customerName,
                    email: emailAddr,
                    category: categoryLabel,
                    topic: categoryLabel,
                    subject: subjectText,
                    message: helpTicketForm.message.trim(),
                    ticket
                  });
                } catch { /* offline fallback */ }
              }

              setUserSupportTickets(dashboardService.getCustomerSupportTickets(emailAddr));
              setHelpTicketSent(ticket);
              setHelpTicketForm({ category: 'booking', subject: '', message: '' });
            };

            return (
              <div className="ts-panel-section">
                <div style={{ marginBottom: '1.5rem' }}>
                  <h2 className="ts-section-title" style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--color-text-dark)', margin: '0 0 0.25rem' }}>
                    Help &amp; Frequently Asked Questions
                  </h2>
                  <p className="ts-section-desc" style={{ color: '#64748b', fontSize: '0.85rem', margin: 0 }}>
                    Find quick answers about your bookings, invoices, payments, and account, or send a support ticket directly from your dashboard.
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
                  {/* FAQ LIST */}
                  <div style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.55rem 0.85rem', marginBottom: '0.9rem' }}>
                      <Search size={16} color="#64748b" />
                      <input
                        type="text"
                        placeholder="Search FAQs (bookings, flights, invoices, coupons...)"
                        value={helpQuery}
                        onChange={(e) => setHelpQuery(e.target.value)}
                        style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '0.86rem', color: '#0f172a' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setHelpCategory(cat)}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '999px',
                            border: '1px solid ' + (helpCategory === cat ? '#a3704c' : '#e2e8f0'),
                            background: helpCategory === cat ? '#fdf8f4' : '#ffffff',
                            color: helpCategory === cat ? '#855838' : '#475569',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      {filteredFaqs.length > 0 ? filteredFaqs.map((faq, idx) => {
                        const isOpen = openFaq === idx;
                        return (
                          <div key={faq.question} style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', background: isOpen ? '#f8fafc' : '#ffffff' }}>
                            <button
                              type="button"
                              onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                              style={{ width: '100%', textAlign: 'left', padding: '0.85rem 1rem', background: 'none', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}
                            >
                              <div>
                                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#a3704c', textTransform: 'uppercase', marginBottom: '0.15rem' }}>{faq.category}</div>
                                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{faq.question}</div>
                              </div>
                              <ChevronDown size={16} color="#64748b" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease', flexShrink: 0 }} />
                            </button>
                            {isOpen && (
                              <div style={{ padding: '0 1rem 0.9rem', fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
                                {faq.answer}
                              </div>
                            )}
                          </div>
                        );
                      }) : (
                        <div style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.85rem' }}>
                          No matching FAQ found. Try another keyword or submit a ticket on the right.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* INLINE SUPPORT TICKET FORM */}
                  <div style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                      Still Need Help? Send a Ticket
                    </h3>
                    <p style={{ margin: '0 0 1rem', fontSize: '0.8rem', color: '#64748b' }}>
                      Our travel specialists typically reply within 15 minutes.
                    </p>

                    {helpTicketSent ? (
                      <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '12px', padding: '1rem', color: '#166534' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: '0.25rem' }}>✓ Support Ticket #{helpTicketSent} Created</div>
                        <p style={{ margin: '0 0 0.75rem', fontSize: '0.82rem' }}>
                          Your request has been logged for {liveUser?.email}. Our team will get back to you shortly.
                        </p>
                        <button type="button" className="ts-btn-outline" onClick={() => setHelpTicketSent('')} style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem' }}>
                          Send Another Message
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleHelpTicketSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Topic</label>
                          <select
                            value={helpTicketForm.category}
                            onChange={(e) => setHelpTicketForm(p => ({ ...p, category: e.target.value }))}
                            style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.86rem', background: '#fff' }}
                          >
                            <option value="booking">A booking or itinerary</option>
                            <option value="transport">Flights, Trains, Buses, or Cars</option>
                            <option value="hotel">Hotel stay</option>
                            <option value="payment">Payment, coupon, or refund</option>
                            <option value="other">Something else</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Subject</label>
                          <input
                            type="text"
                            placeholder="Brief summary of your issue"
                            value={helpTicketForm.subject}
                            onChange={(e) => setHelpTicketForm(p => ({ ...p, subject: e.target.value }))}
                            style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.86rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Message</label>
                          <textarea
                            rows={4}
                            required
                            placeholder="Include your booking reference and how we can help..."
                            value={helpTicketForm.message}
                            onChange={(e) => setHelpTicketForm(p => ({ ...p, message: e.target.value }))}
                            style={{ width: '100%', padding: '0.65rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.86rem', resize: 'vertical' }}
                          />
                        </div>
                        <button type="submit" className="ts-btn-primary" style={{ justifyContent: 'center', padding: '0.7rem' }}>
                          Submit Support Ticket
                        </button>
                      </form>
                    )}

                    <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid #f1f5f9', fontSize: '0.78rem', color: '#64748b', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                      <span>📧 Email: <strong>support@travelsphere.com</strong></span>
                      <span>📞 Urgent Travel Line: <strong>+1 800 TRAVEL</strong> (24/7)</span>
                    </div>
                  </div>
                </div>

                {/* SUPPORT TICKET HISTORY WITH ADMIN REPLIES */}
                <div style={{ marginTop: '1.75rem', background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                        Your Support Ticket History ({userSupportTickets.length})
                      </h3>
                      <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                        Track your submitted tickets and view replies from the TravelSphere Admin team.
                      </p>
                    </div>
                  </div>

                  {userSupportTickets.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.75rem', color: '#64748b', fontSize: '0.86rem', background: '#f8fafc', borderRadius: '12px' }}>
                      You have not submitted any support tickets yet. Use the form above if you need assistance.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {userSupportTickets.map((t) => {
                        const isResolved = String(t.status || '').toLowerCase() === 'resolved';
                        return (
                          <div key={t.id} style={{ border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1rem', background: '#f8fafc' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0369a1', background: '#e0f2fe', padding: '0.15rem 0.5rem', borderRadius: '6px' }}>
                                    #{t.id}
                                  </span>
                                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>
                                    {t.category} · {t.createdAt}
                                  </span>
                                </div>
                                <h4 style={{ margin: '0.3rem 0 0', fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                                  {t.subject}
                                </h4>
                              </div>
                              <span style={{
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                padding: '0.2rem 0.65rem',
                                borderRadius: '999px',
                                background: isResolved ? '#dcfce7' : '#fef3c7',
                                color: isResolved ? '#15803d' : '#b45309'
                              }}>
                                {isResolved ? '✓ Resolved' : '● Open'}
                              </span>
                            </div>

                            <div style={{ fontSize: '0.85rem', color: '#334155', background: '#ffffff', padding: '0.75rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                              {t.message}
                            </div>

                            {t.response ? (
                              <div style={{ marginTop: '0.6rem', fontSize: '0.84rem', color: '#166534', background: '#f0fdf4', padding: '0.75rem', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
                                <div style={{ fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                                  Admin Reply {t.respondedAt ? `· ${t.respondedAt}` : ''}
                                </div>
                                {t.response}
                              </div>
                            ) : (
                              <div style={{ marginTop: '0.45rem', fontSize: '0.76rem', color: '#64748b', fontStyle: 'italic' }}>
                                Waiting for Admin response...
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        </main>

        {showAddPlanModal && createPortal(
          <div className="ts-modal-backdrop" onClick={() => setShowAddPlanModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(6px)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <div className="ts-modal-card" onClick={e => e.stopPropagation()} style={{ background: '#ffffff', borderRadius: '18px', width: '100%', maxWidth: '520px', padding: '1.75rem', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#0f172a', fontWeight: 800 }}>Create New Trip Plan</h3>
                <button type="button" onClick={() => setShowAddPlanModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveTripPlan} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Trip Plan Title</label>
                  <input 
                    type="text"
                    required
                    value={planForm.title}
                    onChange={e => setPlanForm(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Kyoto Cherry Blossom & Ryokan Tour"
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Destination / Country</label>
                  <input 
                    type="text"
                    required
                    value={planForm.destination}
                    onChange={e => setPlanForm(prev => ({ ...prev, destination: e.target.value }))}
                    placeholder="e.g. Kyoto, Japan"
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Start Date</label>
                    <input 
                      type="date"
                      min={new Date().toLocaleDateString('en-CA')}
                      required
                      value={planForm.startDate}
                      onChange={e => setPlanForm(prev => ({ ...prev, startDate: e.target.value, endDate: prev.endDate < e.target.value ? e.target.value : prev.endDate }))}
                      style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.85rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>End Date</label>
                    <input 
                      type="date"
                      min={planForm.startDate || new Date().toLocaleDateString('en-CA')}
                      required
                      value={planForm.endDate}
                      onChange={e => setPlanForm(prev => ({ ...prev, endDate: e.target.value }))}
                      style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Target Budget ($)</label>
                    <input 
                      type="number"
                      required
                      min={100}
                      value={planForm.budget}
                      onChange={e => setPlanForm(prev => ({ ...prev, budget: Number(e.target.value) }))}
                      style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Status</label>
                    <select
                      value={planForm.status}
                      onChange={e => setPlanForm(prev => ({ ...prev, status: e.target.value }))}
                      style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.875rem', background: '#fff' }}
                    >
                      <option value="Planning">Planning</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Notes / Activities</label>
                  <textarea 
                    rows={3}
                    value={planForm.notes}
                    onChange={e => setPlanForm(prev => ({ ...prev, notes: e.target.value }))}
                    placeholder="Key attractions, hotel preferences, dietary requirements..."
                    style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', marginTop: '0.3rem', fontSize: '0.85rem', resize: 'vertical' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                  <button type="submit" className="ts-btn-primary" style={{ flex: 1, justifyContent: 'center', padding: '0.75rem' }}>
                    Save Trip Plan ➔
                  </button>
                  <button type="button" onClick={() => setShowAddPlanModal(false)} className="ts-btn-outline" style={{ padding: '0.75rem 1.25rem' }}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

        {showFastBookingModal && (
          <FastBookingModal 
            type={showFastBookingModal} 
            onClose={() => setShowFastBookingModal(null)} 
            onConfirm={handleCreateFastBooking} 
            formatPrice={formatPrice}
            defaultUser={liveUser}
          />
        )}

        {/* Unified Secure Checkout & Payment Modal with Coupons & Tour Guides */}
        <CheckoutModal 
          isOpen={showCheckoutModal} 
          onClose={() => setShowCheckoutModal(false)} 
          bookingDetails={checkoutDetails} 
          onSuccess={handleCheckoutSuccess} 
        />

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {typeof document !== 'undefined' && createPortal(
        <nav className="ts-mobile-bottom-bar" aria-label="Mobile Navigation">
          <button 
            type="button" 
            className={`ts-bottom-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => { setActiveTab('dashboard'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          >
            <LayoutDashboard size={20} />
            <span>Overview</span>
          </button>

          <button 
            type="button" 
            className={`ts-bottom-nav-item ${activeTab === 'bookings' ? 'active' : ''}`}
            onClick={() => { setActiveTab('bookings'); setBookingFilter('all'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          >
            <Calendar size={20} />
            <span>Bookings</span>
            {liveBookings.length > 0 && <span className="ts-bottom-badge">{liveBookings.length}</span>}
          </button>

          <button 
            type="button" 
            className={`ts-bottom-nav-item ${activeTab === 'wishlist' ? 'active' : ''}`}
            onClick={() => { setActiveTab('wishlist'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          >
            <Heart size={20} />
            <span>Wishlist</span>
            {liveWishlist.length > 0 && <span className="ts-bottom-badge">{liveWishlist.length}</span>}
          </button>

          <button 
            type="button" 
            className={`ts-bottom-nav-item ${activeTab === 'plans' ? 'active' : ''}`}
            onClick={() => { setActiveTab('plans'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          >
            <Compass size={20} />
            <span>Trip Plans</span>
          </button>

          <button 
            type="button" 
            className={`ts-bottom-nav-item ts-drawer-trigger ${showMobileDrawer ? 'active' : ''}`}
            onClick={() => setShowMobileDrawer(prev => !prev)}
            aria-expanded={showMobileDrawer}
            aria-label="More options and account menu"
          >
            <Menu size={20} />
            <span>More</span>
          </button>
        </nav>,
        document.body
      )}

    </div>
  );
};

export default CustomerDashboard;
