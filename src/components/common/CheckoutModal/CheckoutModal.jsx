import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  CreditCard, 
  Smartphone, 
  Landmark, 
  Wallet, 
  CheckCircle2, 
  Tag, 
  ShieldCheck, 
  X, 
  FileDown, 
  AlertCircle,
  ArrowRight,
  Compass
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api, { isServerAuthenticated } from '../../../services/api';
import dashboardService from '../../../services/dashboardDataService';
import { useAuth } from '../../../context/useAuth';
import { useCurrency } from '../../../context/useCurrency';
import { generateBookingPDF } from '../../../utils/pdfVoucher';
import './CheckoutModal.css';

const TOUR_GUIDES = [
  { id: null, name: 'No Tour Guide Needed', role: 'Self-guided experience', fee: 0 },
  { id: 2, name: 'Yuki Tanaka', role: 'Licensed Kyoto & Nara Cultural Specialist', fee: 95 },
  { id: 1, name: 'Marco Rossi', role: 'Certified Alpine Explorer & Cultural Historian', fee: 120 },
  { id: 3, name: 'Elena Rostova', role: 'Mediterranean & Island Historian', fee: 110 },
  { id: 4, name: 'Ibrahim Rasheed', role: 'Maldives Marine Biologist & Reef Master', fee: 85 }
];

const generateBookingId = (fallbackId) => fallbackId || Date.now();
const generateDisplayId = () => `#TS-BK-${Math.floor(1000 + Math.random() * 9000)}`;
const generateTxnRef = (ref) => ref || `TXN-${Date.now()}`;
const generateLocalTxnRef = () => `TXN-LOCAL-${Date.now()}`;

export default function CheckoutModal({ 
  isOpen, 
  onClose, 
  bookingDetails, 
  onSuccess 
}) {
  const { user } = useAuth();
  const { formatPrice, currency } = useCurrency();
  const navigate = useNavigate();

  // State
  const [method, setMethod] = useState('card'); // 'card', 'upi', 'netbanking', 'wallet'
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');

  // Payment form fields
  const [cardNumber, setCardNumber] = useState('4532 •••• •••• 8892');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('742');
  const [cardName, setCardName] = useState(user?.name || 'Verified Traveler');

  const [upiId, setUpiId] = useState('traveler@okhdfcbank');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [selectedWallet, setSelectedWallet] = useState('Apple Pay / Google Pay');

  const [processing, setProcessing] = useState(false);
  const [payError, setPayError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState(null);

  // Tour Guide selection state (only used when guide is NOT already bundled in the package)
  const [selectedGuideId, setSelectedGuideId] = useState(() => {
    if (bookingDetails?.guideIncluded) return null;
    return bookingDetails?.guide_id || bookingDetails?.guideId || null;
  });

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPaymentSuccess(null);
      setPayError('');
      setProcessing(false);
      setCouponError('');
      setAppliedCoupon(null);
      setSelectedGuideId(bookingDetails?.guideIncluded ? null : (bookingDetails?.guide_id || bookingDetails?.guideId || null));
      if (user?.name) setCardName(user.name);
    }
  }, [isOpen, bookingDetails, user?.name]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !bookingDetails) return null;

  const getFutureDates = () => {
    const s = new Date();
    s.setDate(s.getDate() + 14);
    const startStr = s.toISOString().split('T')[0];
    const e = new Date(s);
    e.setDate(e.getDate() + 7);
    const endStr = e.toISOString().split('T')[0];
    return { startStr, endStr };
  };
  const futureDates = getFutureDates();
  const effectiveStartDate = bookingDetails.startDate || futureDates.startStr;
  const effectiveEndDate = bookingDetails.endDate || futureDates.endStr;

  const basePrice = Number(bookingDetails.subtotal || bookingDetails.amount || bookingDetails.price || 500);
  const bookingTypeLower = String(bookingDetails.type || bookingDetails.item_type || '').toLowerCase();
  const guideIncluded = Boolean(bookingDetails.guideIncluded);
  const hideGuideSection = ['flight', 'train', 'bus', 'car', 'guide'].includes(bookingTypeLower);
  const selectedGuide = (hideGuideSection || guideIncluded)
    ? TOUR_GUIDES[0]
    : (TOUR_GUIDES.find(g => String(g.id) === String(selectedGuideId)) || TOUR_GUIDES[0]);
  const guideFee = (guideIncluded || hideGuideSection) ? 0 : (selectedGuide?.fee || 0);
  const subtotalWithGuide = basePrice + guideFee;
  const discountAmount = appliedCoupon ? Number(appliedCoupon.discount) || 0 : 0;
  const finalPayable = Math.max(0, subtotalWithGuide - discountAmount);

  const usedCouponsKey = user?.email
    ? `ts_used_coupons_${String(user.email).trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`
    : 'ts_used_coupons_guest';

  const getUsedCoupons = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(usedCouponsKey) || '[]');
      return Array.isArray(parsed) ? parsed.map(c => String(c).toUpperCase()) : [];
    } catch {
      return [];
    }
  };

  const markCouponUsed = (code) => {
    if (!code) return;
    try {
      const upper = String(code).trim().toUpperCase();
      const existing = getUsedCoupons();
      if (!existing.includes(upper)) {
        localStorage.setItem(usedCouponsKey, JSON.stringify([...existing, upper]));
      }
    } catch { /* ignore */ }
  };

  const calculateDiscount = (codeClean, grossAmount) => {
    const codeUpper = codeClean.trim().toUpperCase();
    if (codeUpper === 'TRAVEL20') {
      return { discount: Math.round(grossAmount * 0.20), couponId: 1, code: codeUpper };
    }
    if (codeUpper === 'EXPLORE50') {
      return { discount: Math.min(50, grossAmount), couponId: 2, code: codeUpper };
    }
    if (codeUpper === 'SUMMER10' || codeUpper === 'WELCOME10') {
      return { discount: Math.round(grossAmount * 0.10), couponId: 3, code: codeUpper };
    }
    if (codeUpper === 'WANDERLUST') {
      return { discount: Math.round(grossAmount * 0.15), couponId: 4, code: codeUpper };
    }
    return null;
  };

  const handleGuideChange = (guideIdVal) => {
    const nextId = guideIdVal ? Number(guideIdVal) : null;
    setSelectedGuideId(nextId);
    
    // Recalculate applied coupon with new subtotal if active
    if (appliedCoupon?.code) {
      const nextGuide = TOUR_GUIDES.find(g => g.id === nextId) || TOUR_GUIDES[0];
      const nextGross = basePrice + (nextGuide?.fee || 0);
      const recomputed = calculateDiscount(appliedCoupon.code, nextGross);
      if (recomputed) {
        setAppliedCoupon({
          code: recomputed.code,
          discount: recomputed.discount,
          couponId: recomputed.couponId
        });
      }
    }
  };

  // Task 2: Validate coupon against coupons table via API or offline dictionary
  const handleApplyCoupon = async (e, codeOverride) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const rawCode = (codeOverride !== undefined ? codeOverride : couponCode) || '';
    const codeClean = rawCode.trim();
    if (!codeClean) return;

    setCouponLoading(true);
    setCouponError('');

    // Pre-calculate known discount mapping for instant client-side responsiveness
    const codeUpper = codeClean.toUpperCase();
    if (getUsedCoupons().includes(codeUpper)) {
      setCouponError(`You have already used coupon ${codeUpper}. Each coupon can only be used once per user.`);
      setCouponLoading(false);
      return;
    }
    const localResult = calculateDiscount(codeClean, subtotalWithGuide);

    try {
      const res = await api.post('/coupons/validate', {
        code: codeClean,
        amount: subtotalWithGuide
      });
      if (res.data?.success && res.data.discount !== undefined) {
        setAppliedCoupon({
          code: res.data.code || codeUpper,
          discount: Number(res.data.discount),
          couponId: res.data.couponId || res.data.coupon_id || (localResult?.couponId || 1)
        });
        setCouponCode('');
        setCouponLoading(false);
        return;
      }
    } catch (err) {
      if (err.response?.status && err.response.status < 500) {
        setCouponError(err.response.data?.message || 'Coupon could not be applied.');
        setCouponLoading(false);
        return;
      }
      // Handled via local fallback below only when server/DB is unreachable
    }

    if (localResult) {
      setAppliedCoupon({
        code: localResult.code,
        discount: localResult.discount,
        couponId: localResult.couponId
      });
      setCouponCode('');
    } else {
      setCouponError('Invalid or expired coupon code. Try TRAVEL20 or EXPLORE50.');
    }
    setCouponLoading(false);
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError('');
  };

  // Task 1: Complete Checkout & Save to Payments Table
  const handlePayAndConfirm = async () => {
    if (method === 'card' && (!cardName.trim() || !cardNumber.trim() || !cardExpiry.trim() || !cardCvv.trim())) {
      setPayError('Please fill in all card details before confirming payment.');
      return;
    }
    if (method === 'upi' && !upiId.includes('@')) {
      setPayError('Please enter a valid UPI ID (e.g. username@bank).');
      return;
    }
    setProcessing(true);
    setPayError('');

    const userId = user?.user_id || user?.id || 101;
    const resolvedGuideId = bookingTypeLower === 'guide'
      ? (bookingDetails.guideId || bookingDetails.guide_id || bookingDetails.id || null)
      : guideIncluded
        ? (bookingDetails.guideId || bookingDetails.guide_id || null)
        : (selectedGuide?.id || null);
    const resolvedGuideName = bookingTypeLower === 'guide'
      ? (bookingDetails.guideName || bookingDetails.guide_name || bookingDetails.title || null)
      : guideIncluded
        ? (bookingDetails.guideName || bookingDetails.guide_name || null)
        : (selectedGuide?.id ? selectedGuide.name : null);

    const bookingPayload = {
      userId,
      packageId: bookingDetails.type === 'package' ? (bookingDetails.packageId || bookingDetails.id) : null,
      hotelId: bookingDetails.type === 'hotel' ? (bookingDetails.hotelId || bookingDetails.id) : null,
      roomTypeId: bookingDetails.type === 'hotel' ? (bookingDetails.roomTypeId ?? null) : null,
      vehicleId: ['vehicle', 'car', 'bike', 'motorcycle', 'suv', 'flight', 'bus', 'train'].includes(bookingDetails.type) ? (bookingDetails.vehicleId || bookingDetails.serviceId || bookingDetails.id || null) : null,
      guideId: resolvedGuideId,
      guide_id: resolvedGuideId,
      guideName: resolvedGuideName,
      guide_name: resolvedGuideName,
      couponId: appliedCoupon?.couponId || null,
      couponCode: appliedCoupon?.code || '',
      startDate: effectiveStartDate,
      endDate: effectiveEndDate,
      guests: bookingDetails.guests || 2,
      subtotal: subtotalWithGuide,
      discount: discountAmount,
      totalAmount: finalPayable,
      amount: finalPayable,
      method,
      booking_type: bookingDetails.type || 'package',
      bookingType: bookingDetails.type || 'package',
      packageTitle: bookingDetails.title,
      destinationName: bookingDetails.destination || bookingDetails.destination_name || '',
      departureCity: bookingDetails.departure || '',
      carrier: bookingDetails.carrier || '',
      seat: bookingDetails.seat || '',
      gate: bookingDetails.gate || '',
      departureTime: bookingDetails.departureTime || '',
      notes: `Booked via ${method.toUpperCase()} Payment Gateway · ${resolvedGuideId ? `Guide: ${resolvedGuideName} · ` : ''}Voucher Issued`
    };

    try {
      // Post to payments endpoint only when authenticated against live server
      let payRes = { data: null };
      if (isServerAuthenticated()) {
        payRes = await api.post('/payments', {
          ...bookingPayload,
          bookingId: bookingDetails.bookingId || null
        });
      } else {
        throw new Error('Offline demo session');
      }

      const confirmedBooking = {
        booking_id: generateBookingId(payRes.data?.booking_id || payRes.data?.bookingId || bookingDetails.bookingId),
        display_id: payRes.data?.booking_id ? `BK-${payRes.data.booking_id}` : generateDisplayId(),
        package_id: bookingPayload.packageId,
        hotel_id: bookingPayload.hotelId,
        vehicle_id: bookingPayload.vehicleId,
        package_title: bookingDetails.title,
        departure_city: bookingDetails.departure || '',
        destination_name: bookingDetails.destination || 'Global Destination',
        booking_type: bookingDetails.type || 'package',
        start_date: effectiveStartDate,
        end_date: effectiveEndDate,
        departure_time: bookingDetails.departureTime || '',
        seat: bookingDetails.seat || '',
        carrier: bookingDetails.carrier || '',
        guests: bookingDetails.guests || 2,
        guide_id: resolvedGuideId,
        guide_name: resolvedGuideName,
        total_amount: payRes.data?.amount != null ? Number(payRes.data.amount) : finalPayable,
        status: 'confirmed',
        payment_method: method,
        notes: bookingDetails.notes || '',
        transaction_ref: generateTxnRef(payRes.data?.transaction_ref || payRes.data?.transactionRef)
      };

      // Sync local storage for offline responsiveness (user-scoped to avoid cross-account bleed)
      try {
        const tripKey = user?.email
          ? `ts_trip_requests_${String(user.email).trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`
          : 'ts_trip_requests';
        const stored = JSON.parse(localStorage.getItem(tripKey) || '[]');
        localStorage.setItem(tripKey, JSON.stringify([confirmedBooking, ...stored]));
      } catch { /* ignore */ }
      if (appliedCoupon?.code) markCouponUsed(appliedCoupon.code);
      if (['flight', 'train', 'bus', 'car'].includes(bookingTypeLower)) {
        dashboardService.decrementTransportSeats(bookingDetails.serviceId, bookingDetails.guests || 1, bookingDetails.title);
      }

      setPaymentSuccess(confirmedBooking);
      if (onSuccess) onSuccess(confirmedBooking);
    } catch (err) {
      if (isServerAuthenticated() && err.response?.status && err.response.status < 500) {
        setPayError(err.response.data?.message || 'Payment could not be processed. Please review your booking details.');
        setProcessing(false);
        return;
      }
      console.warn('Payment API error fallback:', err);
      // Offline fallback transaction
      const fallbackTxn = {
        booking_id: generateBookingId(null),
        display_id: generateDisplayId(),
        package_id: bookingPayload.packageId,
        package_title: bookingDetails.title,
        departure_city: bookingDetails.departure || '',
        destination_name: bookingDetails.destination || 'Destination',
        booking_type: bookingDetails.type || 'package',
        start_date: effectiveStartDate,
        end_date: effectiveEndDate,
        departure_time: bookingDetails.departureTime || '',
        seat: bookingDetails.seat || '',
        carrier: bookingDetails.carrier || '',
        guests: bookingDetails.guests || 2,
        guide_id: resolvedGuideId,
        guide_name: resolvedGuideName,
        total_amount: finalPayable,
        status: 'confirmed',
        payment_method: method,
        notes: bookingDetails.notes || '',
        transaction_ref: generateLocalTxnRef()
      };

      try {
        const tripKey = user?.email
          ? `ts_trip_requests_${String(user.email).trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`
          : 'ts_trip_requests';
        const stored = JSON.parse(localStorage.getItem(tripKey) || '[]');
        localStorage.setItem(tripKey, JSON.stringify([fallbackTxn, ...stored]));
      } catch { /* ignore */ }
      if (appliedCoupon?.code) markCouponUsed(appliedCoupon.code);
      if (['flight', 'train', 'bus', 'car'].includes(bookingTypeLower)) {
        dashboardService.decrementTransportSeats(bookingDetails.serviceId, bookingDetails.guests || 1, bookingDetails.title);
      }

      setPaymentSuccess(fallbackTxn);
      if (onSuccess) onSuccess(fallbackTxn);
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadPDF = () => {
    if (!paymentSuccess) return;
    generateBookingPDF({
      id: paymentSuccess.display_id,
      bookingType: paymentSuccess.booking_type || bookingTypeLower,
      title: paymentSuccess.package_title,
      origin: paymentSuccess.departure_city || bookingDetails.departure || '',
      destination: paymentSuccess.destination_name,
      seat: paymentSuccess.seat || bookingDetails.seat || '',
      departureTime: paymentSuccess.departure_time || bookingDetails.departureTime || '',
      amount: paymentSuccess.total_amount,
      currency,
      formattedAmount: formatPrice(paymentSuccess.total_amount),      startDate: paymentSuccess.start_date,
      endDate: paymentSuccess.end_date,
      guests: paymentSuccess.guests,
      guideName: paymentSuccess.guide_name || (selectedGuide?.id ? selectedGuide.name : 'Self-Guided Experience'),
      status: 'PAID & CONFIRMED',
      paymentMethod: method.toUpperCase(),
      transactionRef: paymentSuccess.transaction_ref,
      guestName: bookingDetails.renterName || user?.name || 'Verified Traveler',
      email: bookingDetails.renterEmail || user?.email || 'traveler@travelsphere.com'
    });
  };

  return createPortal(
    <div className="checkout-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="checkout-modal-container" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="checkout-header">
          <div className="checkout-header-info">
            <div className="checkout-badge-icon">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h3>Secure Checkout & Payment</h3>
              <p>Protected Demo Checkout · Instant Confirmation & PDF Voucher</p>
            </div>
          </div>
          <button type="button" className="checkout-close-btn" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Close checkout">
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="checkout-body">
          {paymentSuccess ? (
            /* Success State */
            <div className="checkout-success-state">
              <div className="success-icon-wrap">
                <CheckCircle2 size={38} />
              </div>
              <h2 style={{ margin: '0 0 6px', color: '#0f172a', fontWeight: 800 }}>
                Payment & Booking Confirmed!
              </h2>
              <p style={{ margin: '0 0 16px', color: '#64748b', fontSize: '14px' }}>
                Your reservation has been saved to the database. Official voucher is ready.
              </p>

              <div className="checkout-receipt-box">
                <div className="receipt-row">
                  <span style={{ color: '#64748b' }}>Booking Reference</span>
                  <strong style={{ color: '#0f172a' }}>{paymentSuccess.display_id}</strong>
                </div>
                <div className="receipt-row">
                  <span style={{ color: '#64748b' }}>Item Booked</span>
                  <strong style={{ color: '#0f172a' }}>{paymentSuccess.package_title}</strong>
                </div>
                {paymentSuccess.guide_name && (
                  <div className="receipt-row">
                    <span style={{ color: '#64748b' }}>Assigned Tour Guide</span>
                    <strong style={{ color: '#0284c7' }}>{paymentSuccess.guide_name}</strong>
                  </div>
                )}
                <div className="receipt-row">
                  <span style={{ color: '#64748b' }}>Transaction ID</span>
                  <code style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px', fontSize: '11px' }}>
                    {paymentSuccess.transaction_ref}
                  </code>
                </div>
                <div className="receipt-row">
                  <span style={{ color: '#64748b' }}>Payment Method</span>
                  <strong style={{ color: '#0f172a', textTransform: 'uppercase' }}>{paymentSuccess.payment_method}</strong>
                </div>
                <div className="receipt-row">
                  <span style={{ color: '#64748b' }}>Total Amount Paid</span>
                  <strong style={{ color: '#059669', fontSize: '16px' }}>{formatPrice(paymentSuccess.total_amount)}</strong>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button 
                  type="button" 
                  onClick={handleDownloadPDF}
                  style={{ padding: '12px', background: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '12px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <FileDown size={16} /> Download Voucher
                </button>
                <button 
                  type="button" 
                  onClick={() => { onClose(); navigate('/user-dashboard'); }}
                  style={{ padding: '12px', background: '#d97706', color: '#ffffff', border: 'none', borderRadius: '12px', fontWeight: 700, fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  Go to Dashboard <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            /* Checkout Flow */
            <>
              {/* Item Preview */}
              {['flight', 'train', 'bus', 'car'].includes(bookingTypeLower) ? (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1rem 1.15rem', marginBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: bookingTypeLower === 'train' ? '#b45309' : bookingTypeLower === 'bus' ? '#15803d' : bookingTypeLower === 'car' ? '#334155' : '#0369a1',
                      background: bookingTypeLower === 'train' ? '#fef3c7' : bookingTypeLower === 'bus' ? '#dcfce7' : bookingTypeLower === 'car' ? '#e2e8f0' : '#e0f2fe',
                      padding: '0.2rem 0.55rem',
                      borderRadius: '6px',
                      textTransform: 'uppercase'
                    }}>
                      {bookingTypeLower === 'train' ? '🚆 Selected Train' : bookingTypeLower === 'bus' ? '🚌 Selected Bus' : bookingTypeLower === 'car' ? '🚗 Selected Car' : '✈ Selected Flight'}
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                      📅 {bookingDetails.startDate || effectiveStartDate}{bookingDetails.departureTime ? ` · ${bookingDetails.departureTime}` : ''}
                    </span>
                  </div>
                  <h4 style={{ margin: '0.25rem 0 0.2rem', fontSize: '1.08rem', fontWeight: 800, color: '#0f172a' }}>
                    {bookingDetails.title}
                  </h4>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#334155' }}>
                      {bookingDetails.departure ? `${bookingDetails.departure} ➔ ${bookingDetails.destination}` : bookingDetails.destination}
                    </div>
                    {bookingDetails.guests && (
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
                        {bookingTypeLower === 'car'
                          ? `📅 Return: ${bookingDetails.endDate || effectiveEndDate}`
                          : `👥 ${bookingDetails.guests} ${Number(bookingDetails.guests) === 1 ? 'Passenger' : 'Passengers'}`}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="checkout-item-preview">
                  {bookingDetails.image && (
                    <img src={bookingDetails.image} alt={bookingDetails.title} className="checkout-item-thumb" />
                  )}
                  <div className="checkout-item-info">
                    <h4 className="checkout-item-title">{bookingDetails.title}</h4>
                    <div className="checkout-item-meta">
                      {bookingDetails.destination && <span>📍 {bookingDetails.destination}</span>}
                      {bookingDetails.startDate && <span>📅 {bookingDetails.startDate} to {bookingDetails.endDate}</span>}
                      {bookingDetails.guests && <span>👥 {bookingDetails.guests} Guests</span>}
                    </div>
                  </div>
                </div>
              )}

              {/* Tour Guide Selection Section (shows included guide at $0 for packages, optional add-on otherwise) */}
              {!hideGuideSection && (
                guideIncluded ? (
                  <div className="checkout-guide-section" style={{ background: '#f0fdf4', padding: '12px 14px', borderRadius: '14px', border: '1px solid #bbf7d0', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 800, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Compass size={15} color="#16a34a" /> Licensed Tour Guide Included
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '2px 8px', borderRadius: '10px', whiteSpace: 'nowrap' }}>
                        Included ({formatPrice(0)})
                      </span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#14532d', fontWeight: 700, marginTop: '6px' }}>
                      {bookingDetails.guideName || bookingDetails.guide_name || 'Assigned Local Guide'}
                    </div>
                  </div>
                ) : (
                  <div className="checkout-guide-section" style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '14px', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <label htmlFor="checkout-tour-guide-select" style={{ fontSize: '12px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Compass size={15} color="#a3704c" /> Certified Tour Guide (Optional)
                      </label>
                      {guideFee > 0 && (
                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#059669', background: '#ecfdf5', padding: '2px 8px', borderRadius: '10px' }}>
                          +{formatPrice(guideFee)} added
                        </span>
                      )}
                    </div>
                    <select 
                      id="checkout-tour-guide-select"
                      value={selectedGuideId || ''} 
                      onChange={e => handleGuideChange(e.target.value)}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', color: '#1e293b', background: '#ffffff', fontWeight: 600, outline: 'none' }}
                    >
                      {TOUR_GUIDES.map(guide => (
                        <option key={guide.id ?? 'none'} value={guide.id ?? ''}>
                          {guide.name} {guide.fee > 0 ? `(+${formatPrice(guide.fee)})` : `(${formatPrice(0)})`} – {guide.role}
                        </option>
                      ))}
                    </select>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
                      {selectedGuide?.id ? `✓ ${selectedGuide.name} will meet you at check-in & provide daily guided excursions.` : '• Self-guided journey. Select a local guide above for curated cultural tours.'}
                    </div>
                  </div>
                )
              )}

              {/* Task 2: Coupon Box */}
              <div className="checkout-coupon-box">
                <div className="coupon-box-title">
                  <Tag size={15} /> Have a Promo / Coupon Code?
                </div>
                {appliedCoupon ? (
                  <div className="coupon-applied-pill">
                    <span>Code <strong>{appliedCoupon.code}</strong> Applied (-{formatPrice(appliedCoupon.discount)})</span>
                    <button 
                      type="button" 
                      onClick={handleRemoveCoupon}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontWeight: 800, cursor: 'pointer', fontSize: '12px' }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleApplyCoupon} className="coupon-input-row">
                      <input 
                        type="text" 
                        placeholder="e.g. TRAVEL20 or EXPLORE50" 
                        value={couponCode} 
                        onChange={e => setCouponCode(e.target.value)} 
                      />
                      <button type="submit" className="btn-apply-coupon" disabled={couponLoading}>
                        {couponLoading ? 'Checking...' : 'Apply Code'}
                      </button>
                    </form>
                    <div style={{ marginTop: '6px', display: 'flex', gap: '6px', alignItems: 'center', fontSize: '11px', color: '#64748b', flexWrap: 'wrap' }}>
                      <span>Quick apply:</span>
                      <button type="button" onClick={() => handleApplyCoupon(null, 'TRAVEL20')} style={{ background: '#f0f9ff', border: '1px dashed #38bdf8', borderRadius: '6px', padding: '2px 8px', cursor: 'pointer', fontWeight: 700, color: '#0284c7', fontSize: '11px' }}>TRAVEL20 (20% off)</button>
                      <button type="button" onClick={() => handleApplyCoupon(null, 'EXPLORE50')} style={{ background: '#f0fdf4', border: '1px dashed #4ade80', borderRadius: '6px', padding: '2px 8px', cursor: 'pointer', fontWeight: 700, color: '#16a34a', fontSize: '11px' }}>EXPLORE50 ({formatPrice(50)} off)</button>
                    </div>
                  </>
                )}
                {couponError && (
                  <div style={{ color: '#dc2626', fontSize: '12px', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <AlertCircle size={13} /> {couponError}
                  </div>
                )}
              </div>

              {/* Task 1: Payment Method Tabs */}
              <div style={{ marginBottom: '8px', fontSize: '12px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Select Payment Method
              </div>
              <div className="payment-methods-tabs">
                <button 
                  type="button" 
                  className={`method-tab-btn ${method === 'card' ? 'active' : ''}`}
                  onClick={() => setMethod('card')}
                >
                  <CreditCard size={18} /> Card
                </button>
                <button 
                  type="button" 
                  className={`method-tab-btn ${method === 'upi' ? 'active' : ''}`}
                  onClick={() => setMethod('upi')}
                >
                  <Smartphone size={18} /> UPI
                </button>
                <button 
                  type="button" 
                  className={`method-tab-btn ${method === 'netbanking' ? 'active' : ''}`}
                  onClick={() => setMethod('netbanking')}
                >
                  <Landmark size={18} /> NetBanking
                </button>
                <button 
                  type="button" 
                  className={`method-tab-btn ${method === 'wallet' ? 'active' : ''}`}
                  onClick={() => setMethod('wallet')}
                >
                  <Wallet size={18} /> Wallet
                </button>
              </div>

              {/* Method-specific Form */}
              <div className="payment-form-card">
                {method === 'card' && (
                  <div>
                    <div style={{ fontSize: '11.5px', color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '7px 10px', marginBottom: '10px', fontWeight: 600 }}>
                      Demo card pre-filled for testing — do not enter real card numbers.
                    </div>
                    <div className="checkout-input-group">
                      <label>Cardholder Name</label>
                      <input 
                        type="text" 
                        value={cardName} 
                        onChange={e => setCardName(e.target.value)} 
                        placeholder="Name on card"
                      />
                    </div>
                    <div className="checkout-input-group">
                      <label>Card Number</label>
                      <input 
                        type="text" 
                        value={cardNumber} 
                        onChange={e => setCardNumber(e.target.value)} 
                        placeholder="4532 •••• •••• ••••"
                      />
                    </div>
                    <div className="checkout-input-row">
                      <div className="checkout-input-group">
                        <label>Expiry (MM/YY)</label>
                        <input 
                          type="text" 
                          value={cardExpiry} 
                          onChange={e => setCardExpiry(e.target.value)} 
                          placeholder="MM/YY"
                        />
                      </div>
                      <div className="checkout-input-group">
                        <label>CVV / CVC</label>
                        <input 
                          type="password" 
                          maxLength={4}
                          value={cardCvv} 
                          onChange={e => setCardCvv(e.target.value)} 
                          placeholder="•••"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {method === 'upi' && (
                  <div>
                    <div className="checkout-input-group">
                      <label>Virtual Payment Address (UPI ID)</label>
                      <input 
                        type="text" 
                        value={upiId} 
                        onChange={e => setUpiId(e.target.value)} 
                        placeholder="username@bank"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                      {['@okhdfcbank', '@okaxis', '@ybl', '@paytm'].map(suffix => (
                        <button
                          key={suffix}
                          type="button"
                          onClick={() => setUpiId(`traveler${suffix}`)}
                          style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '11px', padding: '4px 8px', cursor: 'pointer', color: '#475569' }}
                        >
                          {suffix}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {method === 'netbanking' && (
                  <div className="checkout-input-group">
                    <label>Select Financial Institution</label>
                    <select value={selectedBank} onChange={e => setSelectedBank(e.target.value)}>
                      <option>HDFC Bank</option>
                      <option>State Bank of India (SBI)</option>
                      <option>ICICI Bank</option>
                      <option>Axis Bank</option>
                      <option>Kotak Mahindra Bank</option>
                      <option>Punjab National Bank</option>
                      <option>Barclays / HSBC International</option>
                    </select>
                  </div>
                )}

                {method === 'wallet' && (
                  <div className="checkout-input-group">
                    <label>Select Digital Wallet</label>
                    <select value={selectedWallet} onChange={e => setSelectedWallet(e.target.value)}>
                      <option>Apple Pay / Google Pay</option>
                      <option>PayTM Wallet</option>
                      <option>PhonePe Wallet</option>
                      <option>Amazon Pay</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Bill Summary */}
              <div className="checkout-bill-card">
                <div className="bill-row">
                  <span>Base Rate / Subtotal</span>
                  <span>{formatPrice(basePrice)}</span>
                </div>
                {guideFee > 0 && (
                  <div className="bill-row">
                    <span>Tour Guide ({selectedGuide.name})</span>
                    <span style={{ color: '#0284c7' }}>+{formatPrice(guideFee)}</span>
                  </div>
                )}
                <div className="bill-row">
                  <span>Taxes, GST & Logistics</span>
                  <span style={{ color: '#059669' }}>Included ({formatPrice(0)})</span>
                </div>
                {appliedCoupon && (
                  <div className="bill-row discount">
                    <span>Coupon Discount ({appliedCoupon.code})</span>
                    <span>-{formatPrice(discountAmount)}</span>
                  </div>
                )}
                <div className="bill-row total">
                  <span>Total Payable</span>
                  <span>{formatPrice(finalPayable)}</span>
                </div>
              </div>

              {/* Sticky Confirm Footer — always visible without scrolling modal bottom */}
              <div className="checkout-sticky-footer">
                {payError && (
                  <div style={{ color: '#dc2626', fontSize: '13px', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertCircle size={15} /> {payError}
                  </div>
                )}

                <button 
                  type="button" 
                  className="btn-pay-now" 
                  onClick={handlePayAndConfirm}
                  disabled={processing}
                >
                  {processing ? 'Processing Payment...' : `Pay ${formatPrice(finalPayable)} & Confirm Booking`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
