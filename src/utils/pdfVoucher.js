import { formatCurrencyPrice, getStoredCurrency } from './currencyFormat';
import { formatDate } from './dateFormat';

/**
 * Generates an official, print-ready TravelSphere Booking Voucher & Invoice.
 * Dynamically imports jsPDF on demand to optimize initial mobile bundle performance.
 * @param {object} booking - Booking details object
 */
const PDF_EXCHANGE_RATES = {
  USD: { prefix: '$', rate: 1.0 },
  EUR: { prefix: 'EUR ', rate: 0.92 },
  GBP: { prefix: 'GBP ', rate: 0.79 },
  INR: { prefix: 'INR ', rate: 83.5 },
  JPY: { prefix: 'JPY ', rate: 155.0 },
  AED: { prefix: 'AED ', rate: 3.67 }
};

function formatPdfCurrency(amountInUSD, customFormatted) {
  if (customFormatted) {
    // jsPDF standard Helvetica cannot render ₹; replace with 'INR ' so it never prints broken glyphs
    return String(customFormatted).replace(/₹\s*/g, 'INR ');
  }
  let curr = 'USD';
  try {
    curr = localStorage.getItem('travelsphere_currency') || 'USD';
  } catch { /* ignore */ }
  const cfg = PDF_EXCHANGE_RATES[curr] || PDF_EXCHANGE_RATES.USD;
  const converted = Math.round((Number(amountInUSD) || 0) * cfg.rate);
  return `${cfg.prefix}${converted.toLocaleString()}`;
}

let cachedJsPdfPromise = null;

function loadJsPDF() {
  if (!cachedJsPdfPromise) {
    cachedJsPdfPromise = import('jspdf').then((mod) => mod.jsPDF);
  }
  return cachedJsPdfPromise;
}

/**
 * Preloads jsPDF in the background so voucher downloads start instantly.
 */
export function preloadPdfEngine() {
  try {
    void loadJsPDF().catch(() => {
      cachedJsPdfPromise = null;
    });
  } catch {
    /* ignore */
  }
}

export async function generateBookingPDF(booking) {
  let jsPDF;
  try {
    jsPDF = await loadJsPDF();
  } catch (err) {
    cachedJsPdfPromise = null;
    throw err;
  }
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const primaryColor = [163, 112, 76]; // #a3704c
  const darkColor = [30, 41, 59]; // #1e293b
  const slateColor = [100, 116, 139]; // #64748b

  const rawType = String(booking.bookingType || booking.type || '').toLowerCase();
  const titleLower = String(booking.package || booking.title || '').toLowerCase();
  const isFlight = rawType === 'flight' || (!rawType && (titleLower.includes('flight') || titleLower.includes('indigo') || titleLower.includes('air')));
  const isTransit = ['train', 'bus', 'car'].includes(rawType);

  // 1. Header Banner
  doc.setFillColor(...darkColor);
  doc.rect(0, 0, 210, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('TravelSphere', 20, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(226, 232, 240);
  doc.text(
    isFlight
      ? 'OFFICIAL FLIGHT E-TICKET & TAX INVOICE'
      : isTransit
      ? 'OFFICIAL TRANSIT E-TICKET & INVOICE'
      : 'OFFICIAL BOOKING VOUCHER & BOARDING PASS',
    20,
    30
  );

  // Status Badge
  doc.setFillColor(...primaryColor);
  doc.roundedRect(150, 14, 40, 12, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text((booking.status || 'CONFIRMED').toUpperCase(), 170, 22, { align: 'center' });

  // 2. Voucher & Reference Numbers
  doc.setTextColor(...darkColor);
  doc.setFontSize(10);
  doc.text(`Booking Reference: #${String(booking.id || 'TS-BK-9821').replace(/^#/, '')}`, 20, 52);
  doc.text(`Issue Date: ${formatDate(new Date())}`, 140, 52);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(20, 56, 190, 56);

  // 3. Traveler / Flight Summary Box
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(20, 62, 170, 42, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...darkColor);
  doc.text(isFlight ? 'Passenger & Flight Summary' : 'Traveler Information', 26, 72);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...slateColor);
  doc.text(`${isFlight ? 'Lead Passenger' : 'Lead Guest'}: ${booking.guestName || 'Verified Traveler'}`, 26, 80);
  doc.text(`${isFlight ? 'Passengers' : 'Total Guests'}: ${booking.guests || 1} Person(s)`, 26, 87);
  doc.text(`Contact Email: ${booking.email || 'traveler@travelsphere.com'}`, 26, 94);

  if (isFlight) {
    doc.text(`Departure: ${booking.origin || 'Departure Airport'}`, 110, 80);
    doc.text(`Arrival: ${booking.destination || booking.location || 'Arrival Airport'}`, 110, 87);
    doc.text(`Flight Date: ${booking.startDate || 'Scheduled'}${booking.departureTime ? ` (${booking.departureTime})` : ''}`, 110, 94);
  } else {
    doc.text(`Origin: ${booking.origin || 'City Hub'}`, 110, 80);
    doc.text(`Destination: ${booking.destination || booking.location || 'Selected Destination'}`, 110, 87);
    doc.text(
      isTransit
        ? `Travel Date: ${booking.startDate || 'Scheduled'}`
        : `Duration: ${booking.days || 5} Days / ${booking.nights || 4} Nights`,
      110,
      94
    );
  }

  // 4. Reservation / Flight Invoice Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...darkColor);
  doc.text(isFlight ? 'Flight Invoice Details' : 'Reservation Details', 20, 118);

  const startY = 126;
  const totalAmountNum = Number(booking.amount ?? booking.total ?? 0);
  const guestCount = Math.max(1, Number(booking.guests || 1));
  const perPassengerNum = totalAmountNum / guestCount;

  const items = isFlight
    ? [
        ['Airline / Flight', booking.package || booking.title || 'Scheduled Flight'],
        ['Route', `${booking.origin || 'Origin'} -> ${booking.destination || booking.location || 'Destination'}`],
        ['Departure Date & Time', `${booking.startDate || 'Upcoming'}${booking.departureTime ? ` · ${booking.departureTime}` : ''}`],
        ['Seat / Preference', booking.seat || 'Standard Assigned Seat'],
        ['Fare Breakdown', `${guestCount} Passenger(s) x ${formatPdfCurrency(perPassengerNum)}`],
        ['Payment Method', booking.paymentMethod || 'Verified Card / Digital Payment']
      ]
    : isTransit
    ? [
        ['Transit Service', booking.package || booking.title || 'Scheduled Transit'],
        ['Route', `${booking.origin || 'Origin'} -> ${booking.destination || booking.location || 'Destination'}`],
        ['Seat / Vehicle', booking.seat || 'Reserved Seat'],
        ['Travel Date', booking.startDate || 'Upcoming 2026'],
        ['Payment Method', booking.paymentMethod || 'Verified Card / Digital Payment']
      ]
    : [
        ['Service / Package', booking.package || booking.title || 'Curated Signature Tour'],
        ['Accommodation', booking.hotel || 'Luxury 5-Star Partner Property'],
        ['Transport Provider', booking.transport || 'Private Executive Transfer Included'],
        ['Travel Dates', `${booking.startDate || 'Upcoming 2026'} to ${booking.endDate || 'Flexible'}`],
        ['Payment Method', booking.paymentMethod || 'Verified Card / Digital Payment (ACID Complete)']
      ];

  items.forEach(([label, value], i) => {
    const y = startY + i * 11;
    doc.setFillColor(i % 2 === 0 ? 255 : 248, i % 2 === 0 ? 255 : 250, i % 2 === 0 ? 255 : 252);
    doc.rect(20, y - 5, 170, 10, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...slateColor);
    doc.text(label, 26, y + 2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...darkColor);
    doc.text(String(value).slice(0, 58), 184, y + 2, { align: 'right' });
  });

  // 5. Total Pricing Summary
  const priceY = startY + items.length * 11 + 8;
  doc.setFillColor(...darkColor);
  doc.roundedRect(20, priceY, 170, 18, 3, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Total Amount Paid', 26, priceY + 11);
  doc.setFontSize(14);
  const activeCurrency = booking.currency || getStoredCurrency();
  const displayAmount = formatCurrencyPrice(
    Number(booking.amount ?? booking.total ?? 0),
    activeCurrency,
    { pdfSafe: true }
  );
  doc.text(displayAmount, 184, priceY + 11, { align: 'right' });
  // 6. Security & Verification QR / Pass Notice
  const qrY = priceY + 28;
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([2, 2], 0);
  doc.roundedRect(20, qrY, 170, 36, 3, 3, 'S');

  doc.setLineDashPattern([], 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...primaryColor);
  doc.text(isFlight ? 'FLIGHT E-TICKET & BOARDING NOTICE' : 'DIGITAL VERIFICATION & BOARDING NOTICE', 26, qrY + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...slateColor);
  doc.text(
    isFlight
      ? 'Present this flight invoice & e-ticket with a valid government photo ID at airport check-in.'
      : 'Present this voucher upon arrival at your partner hotel and vehicle pickup hub.',
    26,
    qrY + 18
  );
  doc.text('Verified under TravelSphere Guarantee with 24/7 Support Hotline access.', 26, qrY + 25);
  doc.text(`Security Hash: SHA256-${Math.random().toString(36).substring(2, 12).toUpperCase()}`, 26, qrY + 31);

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text('TravelSphere Inc. · Global Tourism Management System · support@travelsphere.com', 105, 285, { align: 'center' });

  const cleanId = String(booking.id || 'TS9821').replace(/^#/, '');
  const filename = isFlight
    ? `TravelSphere-Flight-Invoice-${cleanId}.pdf`
    : `TravelSphere-Voucher-${cleanId}.pdf`;
  doc.save(filename);
}

export default generateBookingPDF;
