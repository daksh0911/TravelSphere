import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { 
  Package, 
  Plus, 
  Calendar, 
  Users, 
  MessageSquare, 
  Tag, 
  MapPin, 
  Clock, 
  CheckCircle, 
  Edit, 
  Trash2, 
  LogOut,
  Send,
  Compass,
  CreditCard,
  Building2,
  DollarSign,
  Save,
  TrendingUp,
  Bell,
  Search,
  FileDown,
  UserCheck,
  Check,
  ArrowRight,
  Lock,
  Building
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useCurrency } from '../../context/useCurrency';
import { formatDate } from '../../utils/dateFormat';
import { removeRecordById } from '../../utils/recordOperations';
import dashboardService from '../../services/dashboardDataService';
import { generateBookingPDF } from '../../utils/pdfVoucher';
import SmartImage from '../../components/common/SmartImage';
import CurrencySwitcher from '../../components/common/CurrencySwitcher';
import './AgentDashboard.css';

const AgentDashboard = () => {
  const { user, logout } = useAuth();
  const { formatPrice, currency } = useCurrency();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const initialAgentData = useMemo(() => {
    return dashboardService.getAgentDataSync ? dashboardService.getAgentDataSync() : { packages: [], inquiries: [], bookings: [], tripPlans: [] };
  }, []);
  const [packages, setPackages] = useState(initialAgentData.packages || []);
  const [inquiries, setInquiries] = useState(initialAgentData.inquiries || []);
  const [bookings, setBookings] = useState(initialAgentData.bookings || []);
  const [tripPlans, setTripPlans] = useState(initialAgentData.tripPlans || []);
  const [showTripPlanModal, setShowTripPlanModal] = useState(false);
  const [editingTripPlan, setEditingTripPlan] = useState(null);
  const [expandedTripPlanId, setExpandedTripPlanId] = useState(null);
  const [tripPlanForm, setTripPlanForm] = useState({
    customerName: '',
    title: '',
    destination: '',
    startDate: '',
    endDate: '',
    days: '5',
    groupSize: '2',
    budget: '',
    accommodation: '',
    transport: '',
    activities: '',
    quotePrice: '',
    status: 'Draft'
  });
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [replyingInquiryId, setReplyingInquiryId] = useState(null);
  const [sendingQuoteId, setSendingQuoteId] = useState(null);
  const [selectedBranch, setSelectedBranch] = useState('New York Global Flagship');

  // Notifications State
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // Search & Filter States
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('all');

  const [inquirySearch, setInquirySearch] = useState('');
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState('all');

  const [pkgSearch, setPkgSearch] = useState('');
  const [pkgCategoryFilter, setPkgCategoryFilter] = useState('all');

  // Package Form modal state
  const [showPkgModal, setShowPkgModal] = useState(false);
  const [editingPkg, setEditingPkg] = useState(null);
  const [pkgPriceError, setPkgPriceError] = useState('');
  const [pkgFormData, setPkgFormData] = useState({
    title: '',
    category: 'Culture & Heritage',
    location: '',
    days: '5',
    nights: '4',
    price: '1200',
    availability: 'Available',
    maxCapacity: 15,
    promo: 'Early Bird 10% OFF',
    discountType: 'percentage',
    discountValue: '10',
    imageUrl: '',
    description: '',
    is_active: true
  });

  // Custom Trip Plan Builder modal state
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planForm, setPlanForm] = useState({
    title: '',
    customerName: '',
    destination: '',
    travelDates: '',
    days: '5',
    nights: '4',
    guests: '2',
    budget: '2500',
    status: 'Draft',
    notes: '',
    highlights: ''
  });
  const [planError, setPlanError] = useState('');

  // Agency Profile State (PDF Compliance)
  const [agencyProfile, setAgencyProfile] = useState(() => {
    try {
      const stored = localStorage.getItem('ts_agency_profile');
      if (stored) return JSON.parse(stored);
    } catch { /* ignore */ }
    return {
      agency_name: 'Horizon Escapes & Global Expeditions Ltd.',
      license_number: 'AGT-8829-NY-2026',
      commission_rate: 12.5,
      experience_years: 14,
      destinations_covered: 'Japan, Greece, Switzerland, Maldives, UAE, France',
      contact_email: user?.email || 'agent@travelsphere.org',
      contact_phone: '+1 (212) 555-0199',
      office_address: '123 Horizon Blvd, Suite 800, New York, NY 10001',
      accreditation: 'IATA & ASTA Certified Premier Agency'
    };
  });

  // Agent Personal Profile State
  const [agentProfile, setAgentProfile] = useState(() => {
    try {
      const stored = localStorage.getItem('ts_agent_personal_profile');
      if (stored) return JSON.parse(stored);
    } catch { /* ignore */ }
    return {
      fullName: user?.name || 'Sarah Jenkins',
      staffId: 'AGT-STAFF-4402',
      title: 'Senior Tour Operations Specialist',
      email: user?.email || 'agent@travelsphere.org',
      phone: user?.phone || '+1 (212) 555-0199',
      avatarUrl: user?.avatar_url || '/guide-avatar.svg',
      branchAssigned: 'New York Global Flagship',
      lastLogin: user?.last_login || ''
    };
  });
  const [passwordData, setPasswordData] = useState({ newPassword: '', confirmPassword: '' });

  // Held payments and commission payout tracking
  const [payoutRequested, setPayoutRequested] = useState(false);
  const handleSaveAgencyProfile = (e) => {
    e.preventDefault();
    if (passwordData.newPassword) {
      if (passwordData.newPassword !== passwordData.confirmPassword) {
        setActionMsg('New passwords do not match. Please verify.');
        setTimeout(() => setActionMsg(''), 4000);
        return;
      }
    }
    try {
      localStorage.setItem('ts_agency_profile', JSON.stringify(agencyProfile));
      localStorage.setItem('ts_agent_personal_profile', JSON.stringify(agentProfile));
    } catch { /* ignore */ }
    setPasswordData({ newPassword: '', confirmPassword: '' });
    setActionMsg('Agency and personal profile details updated successfully!');
    setTimeout(() => setActionMsg(''), 4000);
  };

  const handleRequestPayout = () => {
    setPayoutRequested(true);
    setActionMsg('Commission payout request submitted. Expected bank deposit: 24–48 hours.');
    setTimeout(() => setActionMsg(''), 5000);
  };

  // Reply inquiry modal state
  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [replyText, setReplyText] = useState('');

  const loadAgentData = async () => {
    try {
      const res = await dashboardService.getAgentData();
      setPackages(res.packages || []);
      setInquiries(res.inquiries || []);
      setBookings(res.bookings || []);
      setTripPlans(res.tripPlans || []);
      setNotifications([
        ...(res.inquiries || []).filter(inquiry => String(inquiry.status).toLowerCase() === 'pending').map(inquiry => ({
          id: `inquiry-${inquiry.id}`,
          text: `Inquiry from ${inquiry.customerName} about ${inquiry.packageTitle}`,
          time: formatDate(inquiry.date),
          unread: true
        })),
        ...(res.bookings || []).filter(booking => String(booking.status).toLowerCase() === 'pending').map(booking => ({
          id: `booking-${booking.id}`,
          text: `Booking ${booking.id} is awaiting confirmation`,
          time: formatDate(booking.schedule),
          unread: true
        }))
      ]);
    } catch (err) {
      console.error('Failed to load agent data:', err);
      setInquiries([]);
      setTripPlans([]);
      setActionMsg(err.response?.data?.message || 'Live agent inquiries and trip plans are unavailable. Check the API connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenTripPlanModal = (plan = null) => {
    setEditingTripPlan(plan);
    if (!plan) {
      setTripPlanForm({
        customerName: '',
        title: '',
        destination: '',
        startDate: '',
        endDate: '',
        days: '5',
        groupSize: '2',
        budget: '',
        accommodation: '',
        transport: '',
        activities: '',
        quotePrice: '',
        status: 'Draft'
      });
    } else {
      const activities = Array.isArray(plan.activities)
        ? plan.activities.join('\n')
        : plan.activities || (typeof plan.itinerary === 'string'
          ? plan.itinerary
          : Array.isArray(plan.itinerary)
            ? plan.itinerary.map((day, index) => `Day ${index + 1}: ${day.title || day.activity || ''}`).join('\n')
            : '');
      const statuses = ['New Request', 'Draft', 'Sent to Traveler', 'Approved'];
      setTripPlanForm({
        customerName: plan.customerName || plan.customer_name || '',
        title: plan.title || '',
        destination: plan.destination || plan.destinationName || '',
        startDate: plan.startDate || plan.start_date || '',
        endDate: plan.endDate || plan.end_date || '',
        days: String(plan.days || 5),
        groupSize: String(plan.groupSize || plan.travelers || 2),
        budget: String(plan.budget ?? ''),
        accommodation: plan.accommodation || plan.stay || '',
        transport: plan.transport || '',
        activities,
        quotePrice: String(plan.quotePrice ?? ''),
        status: statuses.includes(plan.status) ? plan.status : 'New Request'
      });
    }
    setShowTripPlanModal(true);
  };

  const handleSaveTripPlan = (event) => {
    event.preventDefault();
    const days = Number(tripPlanForm.days);
    const groupSize = Number(tripPlanForm.groupSize);
    const budget = Number(tripPlanForm.budget);
    const quotePrice = tripPlanForm.quotePrice === '' ? 0 : Number(tripPlanForm.quotePrice);
    if (!tripPlanForm.title.trim() || !tripPlanForm.destination.trim()) {
      setActionMsg('Add a plan title and destination before saving.');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || !Number.isInteger(groupSize) || groupSize < 1 ||
        !Number.isFinite(budget) || budget < 0 || !Number.isFinite(quotePrice) || quotePrice < 0) {
      setActionMsg('Check the trip length, group size, budget, and quote price.');
      return;
    }

    const plan = {
      ...(editingTripPlan || {}),
      ...(editingTripPlan?.tplan_id ? { tplan_id: editingTripPlan.tplan_id } : {}),
      customerName: tripPlanForm.customerName.trim(),
      title: tripPlanForm.title.trim(),
      destination: tripPlanForm.destination.trim(),
      startDate: tripPlanForm.startDate,
      endDate: tripPlanForm.endDate,
      days,
      nights: Math.max(0, days - 1),
      groupSize,
      budget,
      accommodation: tripPlanForm.accommodation.trim(),
      transport: tripPlanForm.transport.trim(),
      activities: tripPlanForm.activities.trim(),
      itinerary: tripPlanForm.activities.trim(),
      quotePrice,
      status: tripPlanForm.status
    };
    const result = dashboardService.saveAgentTripPlan(plan);
    setTripPlans(previous => {
      const existingId = editingTripPlan?.tplan_id || editingTripPlan?.id;
      return existingId
        ? previous.map(item => String(item.tplan_id || item.id) === String(existingId) ? result.plan : item)
        : [result.plan, ...previous];
    });
    setShowTripPlanModal(false);
    setActionMsg('Custom trip plan saved.');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleSendTripPlanQuote = async (plan) => {
    if (!(Number(plan.quotePrice) > 0)) {
      setActionMsg('Add a quote price before sending this plan to the traveler.');
      setTimeout(() => setActionMsg(''), 3000);
      return;
    }
    const planId = Number(plan.tplan_id || plan.id);
    if (!Number.isInteger(planId) || planId < 1 || planId >= 1e12) {
      setActionMsg('Only a traveler trip plan saved on the server can receive a quote.');
      setTimeout(() => setActionMsg(''), 3000);
      return;
    }
    const previousPlans = tripPlans;
    setSendingQuoteId(planId);
    setTripPlans(previous => previous.map(item => String(item.tplan_id || item.id) === String(planId)
      ? { ...item, quoteStatus: 'Sent to Traveler' }
      : item));
    try {
      const savedPlan = await dashboardService.sendTripPlanQuote(planId, Number(plan.quotePrice));
      setTripPlans(previous => previous.map(item =>
        String(item.tplan_id || item.id) === String(planId) ? { ...item, ...savedPlan } : item
      ));
      setActionMsg('Quote sent to the traveler.');
    } catch (error) {
      setTripPlans(previousPlans);
      setActionMsg(error.response?.data?.message || error.message || 'Quote was not sent. Check the API connection and retry.');
    } finally {
      setSendingQuoteId(null);
    }
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleUpdatePlanStatus = (planId, nextStatus) => {
    const updated = dashboardService.updateCustomTripPlanStatus(planId, nextStatus);
    setTripPlans(updated);
    setActionMsg(`Trip Plan #${planId} marked as ${nextStatus}.`);
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleSaveCustomPlan = (e) => {
    e.preventDefault();
    const budgetVal = Number(planForm.budget);
    if (!planForm.title.trim() || !planForm.destination.trim()) {
      setPlanError('Enter both a plan title and destination.');
      return;
    }
    if (!String(planForm.budget).trim() || Number.isNaN(budgetVal) || budgetVal < 50) {
      setPlanError('Enter a valid trip budget of at least $50.');
      return;
    }
    setPlanError('');
    const daysVal = Math.max(1, parseInt(planForm.days, 10) || 5);
    const nightsVal = Math.max(0, parseInt(planForm.nights, 10) || Math.max(0, daysVal - 1));
    const guestsVal = Math.max(1, parseInt(planForm.guests, 10) || 2);
    const itineraryLines = String(planForm.highlights || '')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map((line, i) => ({ day: i + 1, title: line }));
    const updated = dashboardService.saveCustomTripPlan({
      title: planForm.title.trim(),
      customerName: planForm.customerName.trim() || 'New Traveler',
      destination: planForm.destination.trim(),
      travelDates: planForm.travelDates.trim() || 'Flexible dates',
      days: daysVal,
      nights: nightsVal,
      guests: guestsVal,
      budget: budgetVal,
      status: planForm.status,
      notes: planForm.notes.trim(),
      itinerary: itineraryLines.length > 0 ? itineraryLines : [{ day: 1, title: `Arrival in ${planForm.destination.trim()}` }]
    });
    setTripPlans(updated);
    setShowPlanModal(false);
    setPlanForm({ title: '', customerName: '', destination: '', travelDates: '', days: '5', nights: '4', guests: '2', budget: '2500', status: 'Draft', notes: '', highlights: '' });
    setActionMsg('Custom trip plan created and saved!');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleRestoreInquiries = () => {
    setInquiries(dashboardService.restoreAgentInquiries());
    setActionMsg('Sample customer inquiries loaded.');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleRestoreTripPlans = () => {
    setTripPlans(dashboardService.restoreDefaultTripPlans());
    setActionMsg('Sample custom trip plans loaded.');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleUpdateBookingStatus = async (bookingId, newStatus) => {
    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: newStatus } : b));
    dashboardService.updateAgentBookingStatus(bookingId, newStatus);
    setActionMsg(`Booking #${bookingId} status updated to ${newStatus}`);
    setTimeout(() => setActionMsg(''), 3000);
  };

  useEffect(() => {
    const role = (user?.role || '').toUpperCase();
    if (!user || (role !== 'TRAVEL_AGENT' && role !== 'ADMIN' && role !== 'SUPER_ADMIN')) {
      navigate('/login');
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load; state is set after the awaited request
    loadAgentData();
  }, [user, navigate]);

  const handleOpenNewPkgModal = () => {
    setEditingPkg(null);
    setPkgPriceError('');
    setPkgFormData({
      title: '',
      category: 'Culture & Heritage',
      location: '',
      days: '5',
      nights: '4',
      price: '1200',
      availability: 'Available',
      maxCapacity: 15,
      promo: '10% OFF Early Bird',
      discountType: 'percentage',
      discountValue: '10',
      imageUrl: '/destination-images/bali.webp',
      description: '',
      is_active: true
    });
    setShowPkgModal(true);
  };

  const handleOpenEditPkgModal = (pkg) => {
    setEditingPkg(pkg);
    setPkgPriceError('');
    const hasFixed = /\$|USD|flat discount/i.test(pkg.promo || '');
    const match = (pkg.promo || '').match(/\d+/);
    const val = match ? parseInt(match[0], 10) : 10;
    setPkgFormData({
      title: pkg.title,
      category: pkg.category,
      location: pkg.location,
      days: String(pkg.days ?? 5),
      nights: String(pkg.nights ?? 4),
      price: String(pkg.price ?? ''),
      availability: pkg.availability,
      maxCapacity: pkg.maxCapacity || 15,
      promo: pkg.promo || '',
      discountType: hasFixed ? 'fixed' : 'percentage',
      discountValue: String(val),
      imageUrl: pkg.imageUrl,
      description: pkg.description || '',
      is_active: pkg.is_active !== false
    });
    setShowPkgModal(true);
  };

  const handleTogglePkgActive = async (pkgId) => {
    setPackages(prev => prev.map(p => p.id === pkgId ? { ...p, is_active: p.is_active === false } : p));
    dashboardService.togglePackageActive(pkgId);
    setActionMsg('Tour Package visibility updated.');
    setTimeout(() => setActionMsg(''), 2500);
  };

  const handleSavePackage = async (e) => {
    e.preventDefault();
    const rawPrice = String(pkgFormData.price ?? '').trim();
    const parsedPrice = Number(rawPrice);
    if (!rawPrice || Number.isNaN(parsedPrice) || parsedPrice < 1) {
      setPkgPriceError('Enter a valid price per guest of at least $1.');
      return;
    }
    setPkgPriceError('');
    const parsedDays = Math.max(1, parseInt(pkgFormData.days, 10) || 1);
    const parsedNights = Math.max(0, parseInt(pkgFormData.nights, 10) || 0);
    const parsedDiscount = Math.max(0, Number(pkgFormData.discountValue) || 0);

    const computedPromo = parsedDiscount > 0
      ? (pkgFormData.discountType === 'percentage'
          ? `${parsedDiscount}% OFF Promo`
          : `${parsedDiscount} USD Flat Discount`)
      : (pkgFormData.promo || '');

    const pkgToSave = {
      ...(editingPkg ? { ...pkgFormData, id: editingPkg.id } : pkgFormData),
      days: parsedDays,
      nights: parsedNights,
      price: parsedPrice,
      discountValue: parsedDiscount,
      promo: computedPromo
    };
    const res = await dashboardService.saveAgentPackage(pkgToSave);
    if (res?.package) {
      setPackages(prev => editingPkg ? prev.map(p => p.id === editingPkg.id ? { ...p, ...res.package } : p) : [...prev, res.package]);
    }
    setActionMsg(editingPkg ? 'Tour Package updated successfully!' : 'New Tour Package created!');
    setShowPkgModal(false);
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleDeletePackage = async (pkgId) => {
    if (window.confirm('Are you sure you want to remove this tour package?')) {
      await dashboardService.deleteAgentPackage(pkgId);
      setPackages(prev => removeRecordById(prev, pkgId));
      setActionMsg('Package removed from catalog.');
      setTimeout(() => setActionMsg(''), 3000);
      loadAgentData();
    }
  };

  const handleSendReply = async (inquiryId) => {
    if (!replyText.trim()) return;
    const currentReply = replyText.trim();
    const previousInquiries = inquiries;
    setReplyingInquiryId(inquiryId);
    setInquiries(prev => prev.map(inq => inq.id === inquiryId ? { ...inq, status: 'Replied', reply: currentReply } : inq));
    try {
      await dashboardService.replyInquiry(inquiryId, currentReply);
      setActionMsg('Reply sent to the traveler.');
      setSelectedInquiry(null);
      setReplyText('');
    } catch (error) {
      setInquiries(previousInquiries);
      setActionMsg(error.response?.data?.message || error.message || 'Reply was not saved. Check the API connection and retry.');
    } finally {
      setReplyingInquiryId(null);
    }
    setTimeout(() => setActionMsg(''), 3000);
  };

  // Automated Payment Reminder
  const handleSendPaymentReminder = async (bookingId, customerName, amount) => {
    await dashboardService.sendPaymentReminder(bookingId, customerName, amount);
    setActionMsg(`Automatic payment reminder dispatched to ${customerName} for booking #${bookingId}!`);
    setTimeout(() => setActionMsg(''), 4000);
  };

  // Filtered Bookings
  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      const q = bookingSearch.toLowerCase();
      const matchesSearch = 
        String(b.id || '').toLowerCase().includes(q) ||
        String(b.customerName || '').toLowerCase().includes(q) ||
        String(b.packageTitle || '').toLowerCase().includes(q);
      const matchesStatus = 
        bookingStatusFilter === 'all' || 
        String(b.status || '').toLowerCase() === bookingStatusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  // Filtered Inquiries
  const filteredInquiries = useMemo(() => {
    return inquiries.filter(inq => {
      const q = inquirySearch.toLowerCase();
      const matchesSearch = 
        String(inq.id || '').toLowerCase().includes(q) ||
        String(inq.customerName || '').toLowerCase().includes(q) ||
        String(inq.packageTitle || '').toLowerCase().includes(q) ||
        String(inq.message || '').toLowerCase().includes(q);
      const matchesStatus = 
        inquiryStatusFilter === 'all' || 
        String(inq.status || '').toLowerCase() === inquiryStatusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });
  }, [inquiries, inquirySearch, inquiryStatusFilter]);

  // Filtered Packages
  const filteredPackages = useMemo(() => {
    return packages.filter(pkg => {
      const q = pkgSearch.toLowerCase();
      const matchesSearch = 
        String(pkg.title || '').toLowerCase().includes(q) ||
        String(pkg.location || '').toLowerCase().includes(q) ||
        String(pkg.description || '').toLowerCase().includes(q);
      const matchesCategory = 
        pkgCategoryFilter === 'all' || 
        String(pkg.category || '').toLowerCase() === pkgCategoryFilter.toLowerCase();
      return matchesSearch && matchesCategory;
    });
  }, [packages, pkgSearch, pkgCategoryFilter]);

  // Calculated Metrics
  const activePackagesCount = packages.filter(p => p.is_active !== false).length;
  const pendingInquiriesCount = inquiries.filter(i => (i.status || '').toLowerCase() === 'pending').length;
  const confirmedBookingsCount = bookings.filter(b => (b.status || '').toLowerCase() === 'confirmed').length;
  const pendingBookingsCount = bookings.filter(b => (b.status || '').toLowerCase() === 'pending').length;
  const grossSalesVolume = bookings
    .filter(b => (b.status || '').toLowerCase() !== 'cancelled')
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const commissionRate = Number(agencyProfile.commission_rate) || 0;
  const earnedCommission = bookings
    .filter(b => String(b.status || '').toLowerCase() === 'confirmed')
    .reduce((sum, b) => sum + (Number(b.amount) || 0) * commissionRate / 100, 0);
  const heldPaymentsBalance = bookings
    .filter(b => String(b.status || '').toLowerCase() === 'pending')
    .reduce((sum, b) => sum + (Number(b.amount) || 0) * commissionRate / 100, 0);
  const agentTransactions = useMemo(() => bookings.map(booking => ({
    id: booking.id,
    bookingRef: String(booking.id).startsWith('#') ? booking.id : `#${booking.id}`,
    customerName: booking.customerName || 'Customer',
    packageTitle: booking.packageTitle || 'Travel booking',
    grossAmount: Number(booking.amount) || 0,
    commissionAmount: (Number(booking.amount) || 0) * commissionRate / 100,
    status: String(booking.status || '').toLowerCase() === 'confirmed'
      ? 'Booked'
      : String(booking.status || '').toLowerCase() === 'cancelled' ? 'Cancelled' : 'Pending',
    date: booking.schedule || ''
  })), [bookings, commissionRate]);

  return (
    <div className="agent-dashboard-container">
      {/* 1. TOP HEADER & NAVIGATION BAR */}
      <div className="agent-header">
        <div className="agent-header-content">
          <div className="agent-title-badge">
            <div className="agent-logo-box">
              <Compass size={28} className="agent-logo-icon" />
            </div>
            <div>
              <div className="agent-title-row">
                <h2>{agencyProfile.agency_name || 'Horizon Escapes & Expeditions'}</h2>
                <span className="agent-license-badge">
                  ★ IATA & ASTA Accredited
                </span>
              </div>
              <p className="agent-header-subtitle">
                Licensed Global Tour Operator • License #{agencyProfile.license_number || 'AGT-8829-NY-2026'}
              </p>
            </div>
          </div>

          <div className="agent-header-actions">
            <CurrencySwitcher variant="dark" />
            {/* Branch Selector Pill */}
            <div className="agent-branch-select-box">
              <Building size={14} className="agent-branch-icon" />
              <div className="agent-branch-inner">
                <span className="agent-branch-label">Branch Hub:</span>
                <select 
                  value={selectedBranch} 
                  onChange={e => setSelectedBranch(e.target.value)}
                  className="agent-branch-dropdown"
                >
                  <option value="New York Global Flagship">New York Flagship (#AGT-8829-NY)</option>
                  <option value="London European Operations">London Operations (#AGT-8829-LDN)</option>
                  <option value="Tokyo Asia-Pacific Division">Tokyo Division (#AGT-8829-TYO)</option>
                  <option value="Zurich Alpine Expeditions Hub">Zurich Alpine Hub (#AGT-8829-ZRH)</option>
                </select>
              </div>
            </div>

            {/* Notification Bell */}
            <div className="agent-notification-wrapper">
              <button 
                type="button" 
                className="agent-bell-btn"
                onClick={() => setShowNotifications(!showNotifications)}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={20} />
                {notifications.some(n => n.unread) && (
                  <span className="agent-bell-badge">
                    {notifications.filter(n => n.unread).length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="agent-notifications-dropdown">
                  <div className="dropdown-header">
                    <h4>Agent Notifications</h4>
                    <button 
                      type="button" 
                      onClick={() => setNotifications(prev => prev.map(n => ({ ...n, unread: false })))}
                      className="mark-all-read-btn"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="notifications-list">
                    {notifications.length === 0 && <p className="notification-item">No pending booking or inquiry activity.</p>}
                    {notifications.map(n => (
                      <div key={n.id} className={`notification-item ${n.unread ? 'unread' : ''}`}>
                        <p>{n.text}</p>
                        <span className="notification-time">{n.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Agent Profile Pill */}
            <div className="agent-user-profile">
              <div className="agent-avatar">
                <SmartImage
                  src={agentProfile.avatarUrl || '/guide-avatar.svg'}
                  alt={agentProfile.fullName || 'Agent'}
                  fallback="/guide-avatar.svg"
                />
              </div>
              <div className="agent-info">
                <span className="agent-name">{agentProfile.fullName}</span>
                <span className="agent-role-tag">{agentProfile.title}</span>
                <span className="agent-role-tag">Last login: {formatDate(agentProfile.lastLogin) || 'Not recorded'}</span>
              </div>
              <button 
                className="agent-logout-btn" 
                onClick={() => { logout(); navigate('/login'); }}
                title="Sign out of Agent Portal"
              >
                <LogOut size={16} /> Logout
              </button>
            </div>
          </div>
        </div>
      </div>

      {actionMsg && (
        <div className="agent-toast-message">
          <CheckCircle size={18} /> {actionMsg}
        </div>
      )}

      {/* 2. REORDERED & POLISHED DASHBOARD TABS BAR */}
      <div className="agent-tabs-bar">
        <button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          <TrendingUp size={17} /> Overview & Analytics
        </button>
        <button className={`tab-btn ${activeTab === 'packages' ? 'active' : ''}`} onClick={() => setActiveTab('packages')}>
          <Package size={17} /> Tour Packages Catalog ({packages.length})
        </button>
        <button className={`tab-btn ${activeTab === 'itineraries' ? 'active' : ''}`} onClick={() => setActiveTab('itineraries')}>
          <Calendar size={17} /> Itineraries & Schedules
        </button>
        <button className={`tab-btn ${activeTab === 'bookings' ? 'active' : ''}`} onClick={() => setActiveTab('bookings')}>
          <Users size={17} /> Customer Bookings ({bookings.length})
          {pendingBookingsCount > 0 && <span className="tab-badge alert">{pendingBookingsCount}</span>}
        </button>
        <button className={`tab-btn ${activeTab === 'inquiries' ? 'active' : ''}`} onClick={() => setActiveTab('inquiries')}>
          <MessageSquare size={17} /> Customer Inquiries 
          {pendingInquiriesCount > 0 && <span className="tab-badge alert">{pendingInquiriesCount}</span>}
        </button>
        <button className={`tab-btn ${activeTab === 'tripplans' ? 'active' : ''}`} onClick={() => setActiveTab('tripplans')}>
          <Compass size={17} /> Custom Trip Plans ({tripPlans.length})
        </button>
        <button className={`tab-btn ${activeTab === 'payments' ? 'active' : ''}`} onClick={() => setActiveTab('payments')}>
          <CreditCard size={17} /> Payments &amp; Held Funds
        </button>
        <button className={`tab-btn ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => setActiveTab('profile')}>
          <Building2 size={17} /> Agency Info &amp; Profile
        </button>
      </div>

      <div className="agent-content-area">
        {loading ? (
          <div className="agent-loading-state">
            <Clock size={32} className="spin-icon" />
            <p>Loading agent portal data...</p>
          </div>
        ) : (
          <>
            {/* TAB 1: EXECUTIVE OVERVIEW & ANALYTICS */}
            {activeTab === 'overview' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Travel Operations Command Center</h3>
                    <p>Real-time analytics across tour packages, customer reservations, commission revenue, and inquiries.</p>
                  </div>
                  <div className="header-action-group">
                    <button className="btn-create-pkg" onClick={handleOpenNewPkgModal}>
                      <Plus size={18} /> Create New Tour Package
                    </button>
                  </div>
                </div>

                {/* 4 Executive KPI Cards */}
                <div className="agent-kpi-grid">
                  <div className="agent-kpi-card">
                    <div className="agent-kpi-header">
                      <span className="agent-kpi-title">Managed Packages</span>
                      <div className="agent-kpi-icon-wrap emerald">
                        <Package size={20} />
                      </div>
                    </div>
                    <div className="agent-kpi-body">
                      <div className="agent-kpi-value">{packages.length}</div>
                      <div className="agent-kpi-meta">
                        <span className="agent-badge-pill green">{activePackagesCount} Active</span>
                        <span className="agent-meta-sub">Public in Catalog</span>
                      </div>
                    </div>
                  </div>

                  <div className="agent-kpi-card">
                    <div className="agent-kpi-header">
                      <span className="agent-kpi-title">Customer Bookings</span>
                      <div className="agent-kpi-icon-wrap blue">
                        <Users size={20} />
                      </div>
                    </div>
                    <div className="agent-kpi-body">
                      <div className="agent-kpi-value">{bookings.length}</div>
                      <div className="agent-kpi-meta">
                        <span className="agent-badge-pill green">{confirmedBookingsCount} Confirmed</span>
                        <span className="agent-meta-sub">{pendingBookingsCount} Pending</span>
                      </div>
                    </div>
                  </div>

                  <div className="agent-kpi-card">
                    <div className="agent-kpi-header">
                      <span className="agent-kpi-title">Commission Earnings</span>
                      <div className="agent-kpi-icon-wrap gold">
                        <DollarSign size={20} />
                      </div>
                    </div>
                    <div className="agent-kpi-body">
                      <div className="agent-kpi-value">{formatPrice(earnedCommission)}</div>
                      <div className="agent-kpi-meta">
                        <span className="agent-badge-pill gold">{agencyProfile.commission_rate}% Tier</span>
                        <span className="agent-meta-sub">{formatPrice(grossSalesVolume)} Gross Volume</span>
                      </div>
                    </div>
                  </div>

                  <div className="agent-kpi-card">
                    <div className="agent-kpi-header">
                      <span className="agent-kpi-title">Customer Inquiries</span>
                      <div className="agent-kpi-icon-wrap amber">
                        <MessageSquare size={20} />
                      </div>
                    </div>
                    <div className="agent-kpi-body">
                      <div className="agent-kpi-value">{inquiries.length}</div>
                      <div className="agent-kpi-meta">
                        {pendingInquiriesCount > 0 ? (
                          <span className="agent-badge-pill red">{pendingInquiriesCount} Awaiting Reply</span>
                        ) : (
                          <span className="agent-badge-pill green">All Answered</span>
                        )}
                        <span className="agent-meta-sub">&lt; 2hr Avg Response</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Shortcuts */}
                <div className="agent-quick-shortcuts-panel">
                  <h4>Quick Agency Actions</h4>
                  <div className="agent-shortcuts-grid">
                    <button type="button" className="agent-shortcut-btn" onClick={() => setActiveTab('packages')}>
                      <Package size={18} className="shortcut-icon" />
                      <div>
                        <strong>Package Catalog</strong>
                        <span>Manage prices & promos</span>
                      </div>
                      <ArrowRight size={16} className="shortcut-arrow" />
                    </button>
                    <button type="button" className="agent-shortcut-btn" onClick={() => setActiveTab('bookings')}>
                      <Users size={18} className="shortcut-icon" />
                      <div>
                        <strong>Review Bookings</strong>
                        <span>Issue tickets & vouchers</span>
                      </div>
                      <ArrowRight size={16} className="shortcut-arrow" />
                    </button>
                    <button type="button" className="agent-shortcut-btn" onClick={() => setActiveTab('inquiries')}>
                      <MessageSquare size={18} className="shortcut-icon" />
                      <div>
                        <strong>Client Q&A</strong>
                        <span>{pendingInquiriesCount} {pendingInquiriesCount === 1 ? 'question' : 'questions'} pending</span>
                      </div>
                      <ArrowRight size={16} className="shortcut-arrow" />
                    </button>
                    <button type="button" className="agent-shortcut-btn" onClick={() => setActiveTab('payments')}>
                      <CreditCard size={18} className="shortcut-icon" />
                      <div>
                        <strong>Held Funds &amp; Payouts</strong>
                        <span>{formatPrice(heldPaymentsBalance)} eligible for payout</span>
                      </div>
                      <ArrowRight size={16} className="shortcut-arrow" />
                    </button>
                  </div>
                </div>

                {/* Two Column Split: Recent Bookings & Operations Status */}
                <div className="agent-overview-split">
                  {/* Left Column: Recent Bookings Snapshot */}
                  <div className="agent-overview-card">
                    <div className="overview-card-header">
                      <div>
                        <h4>Recent Customer Reservations</h4>
                        <p>Latest bookings submitted across your agency packages</p>
                      </div>
                      <button 
                        type="button" 
                        className="btn-view-all-link"
                        onClick={() => setActiveTab('bookings')}
                      >
                        View All ({bookings.length}) →
                      </button>
                    </div>

                    <div className="agent-table-container">
                      <table className="agent-table">
                        <thead>
                          <tr>
                            <th>Ref</th>
                            <th>Customer</th>
                            <th>Package</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bookings.slice(0, 4).map(b => (
                            <tr key={b.id}>
                              <td><strong>{String(b.id).startsWith('#') ? b.id : `#${b.id}`}</strong></td>
                              <td>{b.customerName}</td>
                              <td>{b.packageTitle}</td>
                              <td>{formatPrice(b.amount, { decimals: currency === 'INR' || currency === 'JPY' ? 0 : 2 })}</td>
                              <td>
                                <span className={`status-pill ${String(b.status || '').toLowerCase()}`}>
                                  {b.status}
                                </span>
                              </td>
                              <td>
                                <button
                                  className="btn-action-small"
                                  onClick={() => handleUpdateBookingStatus(b.id, 'Confirmed')}
                                  disabled={b.status === 'Confirmed'}
                                  title="Confirm booking"
                                >
                                  <Check size={13} /> {b.status === 'Confirmed' ? 'Confirmed' : 'Confirm'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Right Column: Agency Details & Held Funds Snapshot */}
                  <div className="agent-overview-card">
                    <div className="overview-card-header">
                      <div>
                        <h4>Agency Details &amp; Held Funds</h4>
                        <p>License verification and protected payment balance</p>
                      </div>
                      <span className="status-pill status-active">Verified Partner</span>
                    </div>

                    <div className="agent-ops-credentials">
                      <div className="ops-credential-row">
                        <span className="ops-label">Legal Name:</span>
                        <strong className="ops-val">{agencyProfile.agency_name}</strong>
                      </div>
                      <div className="ops-credential-row">
                        <span className="ops-label">Tourism License:</span>
                        <span className="ops-code">{agencyProfile.license_number}</span>
                      </div>
                      <div className="ops-credential-row">
                        <span className="ops-label">Commission Rate:</span>
                        <strong className="ops-val" style={{ color: '#059669' }}>{agencyProfile.commission_rate}% Platform Tier</strong>
                      </div>
                      <div className="ops-credential-row">
                        <span className="ops-label">Held Funds Balance:</span>
                        <strong className="ops-val" style={{ color: '#d97706', fontSize: '1.1rem' }}>{formatPrice(heldPaymentsBalance)}</strong>
                      </div>
                    </div>

                    <div className="escrow-payout-cta">
                      <p>Protected payments are automatically released weekly to your verified business bank account.</p>
                      <button
                        type="button"
                        className="btn-request-payout-banner"
                        onClick={handleRequestPayout}
                      >
                        <DollarSign size={16} /> {payoutRequested ? 'Payout Submitted' : `Request Payout (${formatPrice(heldPaymentsBalance)})`}
                      </button>
                    </div>

                    <div className="recent-inquiries-box">
                      <h5>Latest Client Inquiry:</h5>
                      {inquiries.length > 0 ? (
                        <div className="mini-inquiry-item">
                          <p className="mini-inquiry-text">&quot;{inquiries[0].message}&quot;</p>
                          <div className="mini-inquiry-footer">
                            <span>From: <strong>{inquiries[0].customerName}</strong> ({formatDate(inquiries[0].date)})</span>
                            <button 
                              type="button" 
                              className="mini-reply-btn"
                              onClick={() => { setActiveTab('inquiries'); setSelectedInquiry(inquiries[0].id); }}
                            >
                              Reply
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p style={{ fontSize: '0.82rem', color: '#64748b' }}>No pending inquiries at this time.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: PACKAGES CATALOG TAB */}
            {activeTab === 'packages' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Managed Tour Packages & Pricing Catalog</h3>
                    <p>Create, update, and manage travel package availability and promotional discount offers.</p>
                  </div>
                  <button className="btn-create-pkg" onClick={handleOpenNewPkgModal}>
                    <Plus size={18} /> Create New Tour Package
                  </button>
                </div>

                {/* Search & Category Filter Toolbar */}
                <div className="agent-filter-bar">
                  <div className="agent-search-box">
                    <Search size={18} className="search-icon" />
                    <input 
                      type="text" 
                      placeholder="Search packages by title, location, or highlight..."
                      value={pkgSearch}
                      onChange={e => setPkgSearch(e.target.value)}
                    />
                  </div>

                  <div className="agent-filter-pills">
                    {['all', 'Culture & Heritage', 'Honeymoon Specials', 'Beach & Islands', 'Mountain Escapes', 'Luxury & Wellness'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`filter-pill-btn ${pkgCategoryFilter.toLowerCase() === cat.toLowerCase() ? 'active' : ''}`}
                        onClick={() => setPkgCategoryFilter(cat)}
                      >
                        {cat === 'all' ? 'All Categories' : cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="agent-packages-grid">
                  {filteredPackages.length === 0 ? (
                    <div className="agent-empty-search">
                      <p>No tour packages match the selected criteria.</p>
                    </div>
                  ) : (
                    filteredPackages.map(pkg => (
                      <div key={pkg.id} className="agent-card">
                        <div className="agent-card-image-wrap">
                          <SmartImage src={pkg.imageUrl} alt={pkg.title} />
                          {pkg.promo && <span className="promo-badge"><Tag size={12} /> {pkg.promo}</span>}
                        </div>

                        <div className="agent-card-body">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                            <span className="category-text">{pkg.category}</span>
                            <button
                              type="button"
                              onClick={() => handleTogglePkgActive(pkg.id)}
                              style={{
                                padding: '0.2rem 0.55rem',
                                borderRadius: '20px',
                                border: 'none',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                background: pkg.is_active !== false ? '#dcfce7' : '#fee2e2',
                                color: pkg.is_active !== false ? '#15803d' : '#991b1b'
                              }}
                              title="Toggle public visibility"
                            >
                              {pkg.is_active !== false ? '● Active' : '○ Inactive'}
                            </button>
                          </div>
                          <h4>{pkg.title}</h4>
                          <p className="location-text"><MapPin size={14} /> {pkg.location}</p>

                          <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0.35rem 0 0.6rem', lineHeight: '1.4' }}>
                            {pkg.description || 'Verified all-inclusive regional tour package with guided experiences, premium hotels, and scenic transfers.'}
                          </p>

                          <div className="duration-capacity-row">
                            <span><Clock size={14} /> {pkg.days} Days / {pkg.nights} Nights</span>
                            <span><Users size={14} /> Capacity: {pkg.bookedCount || 0}/{pkg.maxCapacity || 15} Guests</span>
                          </div>

                          <div className="card-footer-row">
                            <div className="price-tag">
                              <span className="price-label">Price per guest</span>
                              <span className="price-num">{formatPrice(pkg.price)}</span>
                            </div>
                            <div className="action-btn-group">
                              <button className="btn-icon-edit" onClick={() => handleOpenEditPkgModal(pkg)} title="Edit Package">
                                <Edit size={16} />
                              </button>
                              <button className="btn-icon-delete" onClick={() => handleDeletePackage(pkg.id)} title="Delete Package">
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: ITINERARIES & SCHEDULES TAB */}
            {activeTab === 'itineraries' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Package Itineraries & Tour Schedules</h3>
                    <p>Manage daily itineraries, pickup schedules, and sightseeing landmarks.</p>
                  </div>
                </div>

                <div className="itineraries-list">
                  {packages.map(pkg => (
                    <div key={pkg.id} className="itinerary-card">
                      <div className="itinerary-header">
                        <h4>{pkg.title} ({pkg.location})</h4>
                        <span className="availability-tag">{pkg.availability}</span>
                      </div>

                      <div className="itinerary-timeline">
                        {(pkg.itinerary || [
                          { day: 1, title: 'Arrival & Welcome Dinner', note: 'Airport pickup, hotel check-in, and group welcome meal.' },
                          { day: 2, title: 'Guided Landmark Excursion', note: 'Full-day local sights with a licensed tour guide.' },
                          { day: 3, title: 'Leisure Day & Culture Walk', note: 'Flexible exploration, cafes, and local markets.' }
                        ]).map((day, idx) => (
                          <div key={idx} className="timeline-day-row">
                            <div className="timeline-day-badge">
                              <span>DAY</span>
                              <strong>{day.day || idx + 1}</strong>
                            </div>
                            <div className="timeline-day-content">
                              <h5>{day.title}</h5>
                              <p>{day.note || `Scheduled highlight stop in ${pkg.location}`}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: CUSTOMER PACKAGE BOOKINGS TAB */}
            {activeTab === 'bookings' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Confirmed Customer Package Bookings</h3>
                    <p>Review customer reservations for tour packages managed by your agency.</p>
                  </div>
                </div>

                {/* Search & Status Filters */}
                <div className="agent-filter-bar">
                  <div className="agent-search-box">
                    <Search size={18} className="search-icon" />
                    <input 
                      type="text" 
                      placeholder="Search bookings by ref #, guest name, or tour package..."
                      value={bookingSearch}
                      onChange={e => setBookingSearch(e.target.value)}
                    />
                  </div>

                  <div className="agent-filter-pills">
                    {['all', 'confirmed', 'pending', 'cancelled'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`filter-pill-btn ${bookingStatusFilter === st ? 'active' : ''}`}
                        onClick={() => setBookingStatusFilter(st)}
                      >
                        {st.charAt(0).toUpperCase() + st.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="agent-table-container">
                  <table className="agent-table">
                    <thead>
                      <tr>
                        <th>Booking Ref</th>
                        <th>Customer Name</th>
                        <th>Booked Package</th>
                        <th>Travel Dates</th>
                        <th>Guests</th>
                        <th>Total Revenue</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBookings.length === 0 ? (
                        <tr>
                          <td colSpan="8" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                            No customer package bookings match your search.
                          </td>
                        </tr>
                      ) : (
                        filteredBookings.map(b => (
                          <tr key={b.id}>
                            <td><strong>{String(b.id).startsWith('#') ? b.id : `#${b.id}`}</strong></td>
                            <td>{b.customerName}</td>
                            <td>{b.packageTitle}</td>
                            <td>{formatDate(b.schedule)}</td>
                            <td>{b.guests} Guests</td>
                            <td>{formatPrice(b.amount, { decimals: currency === 'INR' || currency === 'JPY' ? 0 : 2 })}</td>
                            <td>
                              <span className={`status-pill ${String(b.status || '').toLowerCase()}`}>
                                {b.status}
                              </span>
                            </td>
                            <td>
                              <div className="agent-booking-actions">
                                <button
                                  type="button"
                                  className="agent-act-btn confirm"
                                  onClick={() => handleUpdateBookingStatus(b.id, 'Confirmed')}
                                  disabled={b.status === 'Confirmed'}
                                  title="Confirm this package booking"
                                >
                                  <CheckCircle size={13} /> Confirm
                                </button>
                                <button
                                  type="button"
                                  className="agent-act-btn remind"
                                  onClick={() => handleSendPaymentReminder(b.id, b.customerName, b.amount)}
                                  title="Send payment reminder"
                                >
                                  <Bell size={13} /> Remind
                                </button>
                                <button
                                  type="button"
                                  className="agent-act-btn voucher"
                                  onClick={() => {
                                    generateBookingPDF({
                                      id: b.id,
                                      guestName: b.customerName,
                                      email: 'customer@travelsphere.org',
                                      title: b.packageTitle,
                                      amount: b.amount,
                                      currency,
                                      startDate: b.schedule,
                                      guests: b.guests
                                    });
                                  }}
                                  title="Download PDF Voucher"
                                >
                                  <FileDown size={13} /> Voucher
                                </button>
                                <button
                                  type="button"
                                  className="agent-act-btn cancel"
                                  onClick={() => handleUpdateBookingStatus(b.id, 'Cancelled')}
                                  disabled={b.status === 'Cancelled'}
                                  title="Cancel this booking"
                                >
                                  <Trash2 size={13} /> Cancel
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: CUSTOMER INQUIRIES TAB */}
            {activeTab === 'inquiries' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Customer Inquiries & Q&A</h3>
                    <p>Respond to customer questions regarding itineraries, meal plans, and departure dates.</p>
                  </div>
                </div>

                {/* Inquiry Search & Status Filters */}
                <div className="agent-filter-bar">
                  <div className="agent-search-box">
                    <Search size={18} className="search-icon" />
                    <input 
                      type="text" 
                      placeholder="Search inquiries by customer name, tour package, or question..."
                      value={inquirySearch}
                      onChange={e => setInquirySearch(e.target.value)}
                    />
                  </div>

                  <div className="agent-filter-pills">
                    {['all', 'pending', 'replied'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`filter-pill-btn ${inquiryStatusFilter === st ? 'active' : ''}`}
                        onClick={() => setInquiryStatusFilter(st)}
                      >
                        {st.charAt(0).toUpperCase() + st.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="inquiries-grid">
                  {filteredInquiries.length === 0 ? (
                    <div className="agent-empty-search" style={{ gridColumn: '1 / -1' }}>
                      <p>No customer inquiries found matching your filters.</p>
                      {inquiries.length === 0 && (
                        <button type="button" className="agent-act-btn voucher" style={{ marginTop: '0.75rem' }} onClick={handleRestoreInquiries}>
                          Load Sample Inquiries
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredInquiries.map(inq => (
                      <div key={inq.id} className="inquiry-card">
                        <div className="inq-header">
                          <span className="inq-id">{inq.id}</span>
                          <span className={`status-pill ${String(inq.status || '').toLowerCase()}`}>{inq.status}</span>
                        </div>
                        <h4>{inq.packageTitle}</h4>
                        <p className="inq-meta">
                          From: <strong>{inq.customerName}</strong> • {formatDate(inq.date)}
                          {inq.guests ? ` • ${inq.guests} Guests` : ''}
                          {inq.budget ? ` • Budget: ${inq.budget}` : ''}
                        </p>
                        {inq.travelDates && (
                          <p style={{ fontSize: '0.78rem', color: '#065f46', fontWeight: 600, margin: '-0.35rem 0 0.5rem' }}>
                            Preferred dates: {inq.travelDates}
                          </p>
                        )}
                        <div className="inq-message-box">&quot;{inq.message}&quot;</div>

                        {inq.reply ? (
                          <div className="inq-reply-box">
                            <strong>Your Agent Reply:</strong> {inq.reply}
                          </div>
                        ) : (
                          <div className="inq-form">
                            <input 
                              type="text" 
                              placeholder="Type agent reply to customer..."
                              value={selectedInquiry === inq.id ? replyText : ''}
                              onChange={e => { setSelectedInquiry(inq.id); setReplyText(e.target.value); }}
                            />
                            <button className="btn-send-reply" disabled={replyingInquiryId === inq.id} onClick={() => handleSendReply(inq.id)}>
                              <Send size={16} /> {replyingInquiryId === inq.id ? 'Sending…' : 'Send Reply'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: CUSTOM TRIP PLANS */}
            {activeTab === 'tripplans' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Custom Trip Plans</h3>
                    <p>Build custom day-by-day itineraries, review traveler requests, and send clear quotes.</p>
                  </div>
                  <button
                    type="button"
                    className="btn-create-pkg"
                    onClick={() => { setPlanError(''); setShowPlanModal(true); }}
                  >
                    <Plus size={18} /> Create Custom Plan
                  </button>
                </div>

                {tripPlans.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '3rem 1.5rem', background: '#ffffff', borderRadius: '14px', border: '1px dashed #cbd5e1', color: '#64748b' }}>
                    <Compass size={40} color="#059669" style={{ marginBottom: '0.85rem', opacity: 0.75 }} />
                    <h4 style={{ color: '#0f172a', marginBottom: '0.5rem' }}>No Custom Trip Plans Yet</h4>
                    <p style={{ maxWidth: '460px', margin: '0 auto 1.25rem' }}>
                      Click &quot;Create Custom Plan&quot; above to draft a tailored itinerary, or load sample plans to explore the workflow.
                    </p>
                    <button type="button" className="agent-act-btn voucher" onClick={handleRestoreTripPlans}>
                      Load Sample Plans
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: '1.25rem' }}>
                    {tripPlans.map((plan) => {
                      const planId = plan.tplan_id || plan.id;
                      const st = String(plan.status || 'New Request');
                      return (
                      <div key={planId} className="itinerary-card" style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '1.5rem', boxShadow: '0 4px 12px rgba(0,0,0,0.03)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.75rem' }}>
                          <div>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              Plan #{planId}
                            </span>
                            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>
                              {plan.title || `Custom Trip to ${plan.destination || 'Destination'}`}
                            </h4>
                            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                              {plan.customerName || 'Traveler'} • {plan.destination || 'Custom Route'}
                            </p>
                          </div>
                          <span className="availability-tag" style={{ background: st === 'Approved' ? '#dcfce7' : st === 'Sent to Traveler' ? '#e0f2fe' : '#fef3c7', color: st === 'Approved' ? '#065f46' : st === 'Sent to Traveler' ? '#0369a1' : '#92400e', border: 'none', whiteSpace: 'nowrap' }}>
                            {st}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.82rem', color: '#475569', marginBottom: '0.85rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem' }}>
                          <span><strong>{plan.days || 5}</strong> Days / <strong>{plan.nights || 4}</strong> Nights</span>
                          <span>•</span>
                          <span><strong>{plan.guests || 2}</strong> Guests</span>
                          <span>•</span>
                          <span>Budget: <strong style={{ color: '#0f172a' }}>{formatPrice(plan.budget || plan.price || 1200)}</strong></span>
                        </div>

                        {plan.notes && (
                          <p style={{ fontSize: '0.82rem', color: '#475569', margin: '0 0 0.75rem', fontStyle: 'italic' }}>
                            &quot;{plan.notes}&quot;
                          </p>
                        )}

                        <div style={{ fontSize: '0.85rem', color: '#475569', marginBottom: '1.1rem', lineHeight: '1.5' }}>
                          <p style={{ fontWeight: 600, color: '#1e293b', marginBottom: '0.35rem' }}>Day-by-Day Outline:</p>
                          <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                            {typeof plan.itinerary === 'string'
                              ? plan.itinerary
                              : Array.isArray(plan.itinerary)
                                ? plan.itinerary.map((d, i) => <div key={i}><strong>Day {d.day || i + 1}:</strong> {d.title || d.activity || ''}</div>)
                                : 'Custom itinerary with stays, transfers, and guided highlights.'}
                          </div>
                          {expandedTripPlanId === String(plan.tplan_id || plan.id) && (
                            <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.35rem' }}>
                              <p><strong>Stay:</strong> {plan.accommodation || 'To be arranged'}</p>
                              <p><strong>Transport:</strong> {plan.transport || 'To be arranged'}</p>
                              <p><strong>Activities:</strong> {plan.activities || 'To be planned with the traveler'}</p>
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-cancel"
                            onClick={() => setExpandedTripPlanId(current => current === String(plan.tplan_id || plan.id) ? null : String(plan.tplan_id || plan.id))}
                            aria-expanded={expandedTripPlanId === String(plan.tplan_id || plan.id)}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="agent-act-btn voucher"
                            onClick={() => handleUpdatePlanStatus(planId, 'Approved')}
                          >
                            <Check size={13} /> Mark Approved
                          </button>
                          <button type="button" className="btn-edit-package" onClick={() => handleOpenTripPlanModal(plan)}>
                            <Edit size={14} /> Edit
                          </button>
                          {(plan.quoteStatus || plan.quote_status) === 'Sent to Traveler' ? (
                            <span className="btn-confirm-action" aria-live="polite">Awaiting traveler response</span>
                          ) : ['Approved', 'Declined'].includes(plan.quoteStatus || plan.quote_status) ? (
                            <span className="btn-confirm-action">{plan.quoteStatus || plan.quote_status}</span>
                          ) : (
                            <button
                              type="button"
                              className="btn-confirm-action"
                              disabled={!(Number(plan.quotePrice) > 0) || sendingQuoteId === Number(plan.tplan_id || plan.id)}
                              onClick={() => handleSendTripPlanQuote(plan)}
                            >
                              <Send size={14} /> {sendingQuoteId === Number(plan.tplan_id || plan.id) ? 'Sending…' : 'Send Quote'}
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 7: PAYMENTS & HELD FUNDS */}
            {activeTab === 'payments' && (
              <div className="tab-pane">
                <div className="pane-header-row" style={{ alignItems: 'center' }}>
                  <div>
                    <h3>Payments &amp; Held Funds</h3>
                    <p>Track gross bookings, verified payments, your {agencyProfile.commission_rate}% commission, and scheduled bank payouts.</p>
                  </div>
                  <button
                    type="button"
                    className="btn-payout-primary"
                    onClick={handleRequestPayout}
                  >
                    <DollarSign size={18} /> {payoutRequested ? 'Payout Requested' : 'Request Commission Payout'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1.25rem', marginBottom: '1.75rem' }}>
                  <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Gross Bookings Volume</span>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>{formatPrice(grossSalesVolume, { decimals: currency === 'INR' || currency === 'JPY' ? 0 : 2 })}</div>
                    <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>{confirmedBookingsCount} Confirmed Trips</span>
                  </div>
                  <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Agency Commission</span>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#059669', marginTop: '4px' }}>{agencyProfile.commission_rate}%</div>
                    <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Standard Partner Rate</span>
                  </div>
                  <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Total Earned</span>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#059669', marginTop: '4px' }}>{formatPrice(earnedCommission)}</div>
                    <span style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600 }}>Confirmed bookings</span>
                  </div>
                  <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                    <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Held Funds Balance</span>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#d97706', marginTop: '4px' }}>{formatPrice(heldPaymentsBalance)}</div>
                    <span style={{ fontSize: '0.75rem', color: '#d97706', fontWeight: 600 }}>Protected until trip confirmation</span>
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="agent-data-table">
                    <thead>
                      <tr>
                        <th>Transaction ID</th>
                        <th>Booking Ref</th>
                        <th>Customer</th>
                        <th>Package Title</th>
                        <th>Gross Booking</th>
                        <th>Commission ({commissionRate}%)</th>
                        <th>Booking Status</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {agentTransactions.length === 0 && <tr><td colSpan="8">No booking transactions are available.</td></tr>}
                      {agentTransactions.map((txn) => (
                        <tr key={txn.id}>
                          <td><strong>{txn.id}</strong></td>
                          <td><code>{txn.bookingRef}</code></td>
                          <td>{txn.customerName}</td>
                          <td>{txn.packageTitle}</td>
                          <td><strong>{formatPrice(txn.grossAmount)}</strong></td>
                          <td><strong style={{ color: '#059669' }}>+{formatPrice(txn.commissionAmount, { decimals: currency === 'INR' || currency === 'JPY' ? 0 : 2 })}</strong></td>
                          <td>
                            <span className={`status-pill ${txn.status === 'Booked' ? 'status-active' : txn.status === 'Cancelled' ? 'status-inactive' : 'status-pending'}`}>
                              {txn.status}
                            </span>
                          </td>
                          <td style={{ fontSize: '0.85rem', color: '#64748b' }}>{formatDate(txn.date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 8: AGENCY INFO & PROFILE */}
            {activeTab === 'profile' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Agency Details &amp; Verification</h3>
                    <p>Manage your agency information, license details, staff access, and account security.</p>
                  </div>
                </div>

                <div className="agent-profile-layout">
                  <form onSubmit={handleSaveAgencyProfile} className="agent-profile-combined-form">
                    {/* SECTION 1: PERSONAL AGENT PROFILE */}
                    <div className="profile-section-card">
                      <div className="section-card-title">
                        <UserCheck size={20} className="section-icon" />
                        <div>
                          <h4>Agent Profile &amp; Contact Details</h4>
                          <p>Your name, role, contact information, and profile photo</p>
                        </div>
                      </div>

                      <div className="profile-avatar-row">
                        <div className="profile-avatar-preview">
                          <SmartImage
                            src={agentProfile.avatarUrl || '/guide-avatar.svg'}
                            alt={agentProfile.fullName || 'Agent avatar'}
                            fallback="/guide-avatar.svg"
                          />
                        </div>
                        <div className="profile-avatar-inputs">
                          <label>Profile Avatar URL (High Res Photo)</label>
                          <input 
                            type="url" 
                            value={agentProfile.avatarUrl || ''} 
                            onChange={e => setAgentProfile({ ...agentProfile, avatarUrl: e.target.value })}
                            placeholder="https://images.unsplash.com/photo-..." 
                          />
                          <span className="input-hint">Displayed in the header and customer inquiry responses.</span>
                        </div>
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>Agent Full Name</label>
                          <input 
                            type="text" 
                            value={agentProfile.fullName} 
                            onChange={e => setAgentProfile({ ...agentProfile, fullName: e.target.value })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Staff Identification No.</label>
                          <input 
                            type="text" 
                            value={agentProfile.staffId} 
                            onChange={e => setAgentProfile({ ...agentProfile, staffId: e.target.value })} 
                            required 
                          />
                        </div>
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>Agent Role / Job Title</label>
                          <input 
                            type="text" 
                            value={agentProfile.title} 
                            onChange={e => setAgentProfile({ ...agentProfile, title: e.target.value })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Assigned Operations Branch</label>
                          <select 
                            value={agentProfile.branchAssigned} 
                            onChange={e => {
                              setAgentProfile({ ...agentProfile, branchAssigned: e.target.value });
                              setSelectedBranch(e.target.value);
                            }}
                          >
                            <option value="New York Global Flagship">New York Global Flagship</option>
                            <option value="London European Operations">London European Operations</option>
                            <option value="Tokyo Asia-Pacific Division">Tokyo Asia-Pacific Division</option>
                            <option value="Zurich Alpine Expeditions Hub">Zurich Alpine Expeditions Hub</option>
                          </select>
                        </div>
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>Agent Direct Email</label>
                          <input 
                            type="email" 
                            value={agentProfile.email} 
                            onChange={e => setAgentProfile({ ...agentProfile, email: e.target.value })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Agent Direct Phone / Mobile</label>
                          <input 
                            type="tel" 
                            value={agentProfile.phone} 
                            onChange={e => setAgentProfile({ ...agentProfile, phone: e.target.value })} 
                            required 
                          />
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: AGENCY DETAILS & VERIFICATION */}
                    <div className="profile-section-card">
                      <div className="section-card-title">
                        <Building2 size={20} className="section-icon" />
                        <div>
                          <h4>Agency Info &amp; License</h4>
                          <p>Official business details and travel accreditation</p>
                        </div>
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>Agency Legal Name</label>
                          <input 
                            type="text" 
                            value={agencyProfile.agency_name} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, agency_name: e.target.value })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Tourism License Number (DOT / IATA)</label>
                          <input 
                            type="text" 
                            value={agencyProfile.license_number} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, license_number: e.target.value })} 
                            required 
                          />
                        </div>
                      </div>

                      <div className="form-grid-3">
                        <div className="form-group">
                          <label>Contracted Commission Rate (%)</label>
                          <input 
                            type="number" 
                            step="0.1" 
                            value={agencyProfile.commission_rate} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, commission_rate: parseFloat(e.target.value) || 0 })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Industry Experience (Years)</label>
                          <input 
                            type="number" 
                            value={agencyProfile.experience_years} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, experience_years: parseInt(e.target.value, 10) || 0 })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Accreditations</label>
                          <input 
                            type="text" 
                            value={agencyProfile.accreditation} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, accreditation: e.target.value })} 
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Destinations Portfolio Covered</label>
                        <input 
                          type="text" 
                          value={agencyProfile.destinations_covered} 
                          onChange={e => setAgencyProfile({ ...agencyProfile, destinations_covered: e.target.value })} 
                          required 
                        />
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>Official Inquiries Email</label>
                          <input 
                            type="email" 
                            value={agencyProfile.contact_email} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, contact_email: e.target.value })} 
                            required 
                          />
                        </div>
                        <div className="form-group">
                          <label>Dedicated Telephone / Hotline</label>
                          <input 
                            type="text" 
                            value={agencyProfile.contact_phone} 
                            onChange={e => setAgencyProfile({ ...agencyProfile, contact_phone: e.target.value })} 
                            required 
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Registered Headquarters / Office Address</label>
                        <input 
                          type="text" 
                          value={agencyProfile.office_address} 
                          onChange={e => setAgencyProfile({ ...agencyProfile, office_address: e.target.value })} 
                          required 
                        />
                      </div>
                    </div>

                    {/* SECTION 3: CHANGE PORTAL PASSWORD */}
                    <div className="profile-section-card">
                      <div className="section-card-title">
                        <Lock size={20} className="section-icon" />
                        <div>
                          <h4>Change Portal Password</h4>
                          <p>Secure your agency operations portal account</p>
                        </div>
                      </div>

                      <div className="form-grid-2">
                        <div className="form-group">
                          <label>New Password</label>
                          <input 
                            type="password" 
                            value={passwordData.newPassword} 
                            onChange={e => setPasswordData({ ...passwordData, newPassword: e.target.value })} 
                            placeholder="••••••••••••" 
                          />
                        </div>
                        <div className="form-group">
                          <label>Confirm New Password</label>
                          <input 
                            type="password" 
                            value={passwordData.confirmPassword} 
                            onChange={e => setPasswordData({ ...passwordData, confirmPassword: e.target.value })} 
                            placeholder="••••••••••••" 
                          />
                        </div>
                      </div>
                    </div>

                    {/* SAVE BUTTON */}
                    <div className="profile-save-row">
                      <button 
                        type="submit" 
                        className="btn-save-profile"
                      >
                        <Save size={18} /> Save Agency & Staff Profile
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* PACKAGE CREATION/EDIT MODAL */}
      {showPkgModal && createPortal(
        <div className="modal-overlay" data-lenis-prevent style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="agent-modal-card" data-lenis-prevent>
            <div className="agent-modal-header">
              <h3>{editingPkg ? 'Edit Tour Package' : 'Create New Tour Package'}</h3>
            </div>
            <div className="agent-modal-body" data-lenis-prevent>
            <form onSubmit={handleSavePackage}>
              <div className="form-group">
                <label>Package Title</label>
                <input 
                  type="text" 
                  value={pkgFormData.title} 
                  onChange={e => setPkgFormData({ ...pkgFormData, title: e.target.value })}
                  required
                  placeholder="e.g. Kyoto Cherry Blossom & Temple Discovery"
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Category</label>
                  <select 
                    value={pkgFormData.category} 
                    onChange={e => setPkgFormData({ ...pkgFormData, category: e.target.value })}
                  >
                    <option value="Culture & Heritage">Culture & Heritage</option>
                    <option value="Honeymoon Specials">Honeymoon Specials</option>
                    <option value="Beach & Islands">Beach & Islands</option>
                    <option value="Mountain Escapes">Mountain Escapes</option>
                    <option value="Luxury & Wellness">Luxury & Wellness</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Destination Location</label>
                  <input 
                    type="text" 
                    value={pkgFormData.location} 
                    onChange={e => setPkgFormData({ ...pkgFormData, location: e.target.value })}
                    required
                    placeholder="e.g. Kyoto, Japan"
                  />
                </div>
              </div>

              <div className="form-row-3">
                <div className="form-group">
                  <label>Days</label>
                  <input
                    type="number"
                    value={pkgFormData.days}
                    onChange={e => setPkgFormData({ ...pkgFormData, days: e.target.value })}
                    required
                    min="1"
                  />
                </div>
                <div className="form-group">
                  <label>Nights</label>
                  <input
                    type="number"
                    value={pkgFormData.nights}
                    onChange={e => setPkgFormData({ ...pkgFormData, nights: e.target.value })}
                    required
                    min="0"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="agent-pkg-price">Price per Guest ($)</label>
                  <input
                    id="agent-pkg-price"
                    type="number"
                    value={pkgFormData.price}
                    onChange={e => {
                      setPkgFormData({ ...pkgFormData, price: e.target.value });
                      if (pkgPriceError) setPkgPriceError('');
                    }}
                    placeholder="e.g. 1200"
                    required
                    min="1"
                    step="1"
                  />
                  {pkgPriceError && <span className="agent-form-error" role="alert">{pkgPriceError}</span>}
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Discount Type</label>
                  <select
                    value={pkgFormData.discountType || 'percentage'}
                    onChange={e => setPkgFormData({ ...pkgFormData, discountType: e.target.value })}
                  >
                    <option value="percentage">Percentage Discount (%)</option>
                    <option value="fixed">Fixed Flat Discount (USD)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Discount Value ({pkgFormData.discountType === 'percentage' ? '%' : '$'})</label>
                  <input
                    type="number"
                    value={pkgFormData.discountValue}
                    onChange={e => setPkgFormData({ ...pkgFormData, discountValue: e.target.value })}
                    placeholder="e.g. 15"
                    min="0"
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Promotional Offer Tag</label>
                  <input 
                    type="text" 
                    value={pkgFormData.promo} 
                    onChange={e => setPkgFormData({ ...pkgFormData, promo: e.target.value })}
                    placeholder="e.g. 15% OFF Early Bird"
                  />
                </div>

                <div className="form-group">
                  <label>Image URL</label>
                  <input 
                    type="text" 
                    value={pkgFormData.imageUrl} 
                    onChange={e => setPkgFormData({ ...pkgFormData, imageUrl: e.target.value })}
                    placeholder="/destination-images/ladakh.webp"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Package Description & Highlights</label>
                <textarea 
                  value={pkgFormData.description || ''} 
                  onChange={e => setPkgFormData({ ...pkgFormData, description: e.target.value })}
                  placeholder="Comprehensive day-by-day highlights, included meals, passes, and guides..."
                  rows="3"
                  style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.75rem 0 1.25rem' }}>
                <input
                  type="checkbox"
                  id="agent-pkg-active-check"
                  checked={pkgFormData.is_active !== false}
                  onChange={e => setPkgFormData({ ...pkgFormData, is_active: e.target.checked })}
                />
                <label htmlFor="agent-pkg-active-check" style={{ margin: 0, cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem' }}>
                  Active Tour Package (Published in Public Explore Catalog)
                </label>
              </div>

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowPkgModal(false)}>Cancel</button>
                <button type="submit" className="btn-save">Save Package</button>
              </div>
            </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CREATE CUSTOM TRIP PLAN MODAL */}
      {showPlanModal && createPortal(
        <div className="modal-overlay" data-lenis-prevent style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="agent-modal-card" data-lenis-prevent>
            <div className="agent-modal-header">
              <h3>Create Custom Trip Plan</h3>
            </div>
            <div className="agent-modal-body" data-lenis-prevent>
              <form onSubmit={handleSaveCustomPlan}>
                {planError && (
                  <div className="agent-form-error" role="alert" style={{ marginBottom: '0.75rem', padding: '0.5rem 0.75rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
                    {planError}
                  </div>
                )}
                <div className="form-group">
                  <label>Plan Title</label>
                  <input type="text" value={planForm.title} onChange={e => setPlanForm({ ...planForm, title: e.target.value })} placeholder="e.g. Amalfi Coast Honeymoon" required />
                </div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label>Traveler Name</label>
                    <input type="text" value={planForm.customerName} onChange={e => setPlanForm({ ...planForm, customerName: e.target.value })} placeholder="e.g. Maya Patel" />
                  </div>
                  <div className="form-group">
                    <label>Destination</label>
                    <input type="text" value={planForm.destination} onChange={e => setPlanForm({ ...planForm, destination: e.target.value })} placeholder="e.g. Sorrento & Capri, Italy" required />
                  </div>
                </div>
                <div className="form-row-3">
                  <div className="form-group">
                    <label>Days</label>
                    <input type="number" min="1" value={planForm.days} onChange={e => setPlanForm({ ...planForm, days: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Nights</label>
                    <input type="number" min="0" value={planForm.nights} onChange={e => setPlanForm({ ...planForm, nights: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label>Guests</label>
                    <input type="number" min="1" value={planForm.guests} onChange={e => setPlanForm({ ...planForm, guests: e.target.value })} />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label>Budget ($)</label>
                    <input type="number" min="50" value={planForm.budget} onChange={e => setPlanForm({ ...planForm, budget: e.target.value })} placeholder="2500" required />
                  </div>
                  <div className="form-group">
                    <label>Status</label>
                    <select value={planForm.status} onChange={e => setPlanForm({ ...planForm, status: e.target.value })}>
                      <option value="New Request">New Request</option>
                      <option value="Draft">Draft</option>
                      <option value="Sent to Traveler">Sent to Traveler</option>
                      <option value="Approved">Approved</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Day-by-Day Outline (one day per line)</label>
                  <textarea rows="3" value={planForm.highlights} onChange={e => setPlanForm({ ...planForm, highlights: e.target.value })} placeholder="Arrival & coastal transfer&#10;Private boat tour to Capri&#10;Cooking class & sunset dinner" style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
                <div className="form-group">
                  <label>Traveler Notes / Preferences</label>
                  <textarea rows="2" value={planForm.notes} onChange={e => setPlanForm({ ...planForm, notes: e.target.value })} placeholder="Dietary needs, room preferences, pace..." style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-cancel" onClick={() => setShowPlanModal(false)}>Cancel</button>
                  <button type="submit" className="btn-save">Save Custom Plan</button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}
      {showTripPlanModal && createPortal(
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agent-trip-plan-title"
          onClick={() => setShowTripPlanModal(false)}
        >
          <div className="agent-modal-card" onClick={event => event.stopPropagation()}>
            <h3 id="agent-trip-plan-title">{editingTripPlan ? 'Edit Custom Trip Plan' : 'Create Custom Trip Plan'}</h3>
            <form onSubmit={handleSaveTripPlan}>
              <div className="form-group">
                <label htmlFor="trip-plan-customer">Traveler name</label>
                <input
                  id="trip-plan-customer"
                  type="text"
                  value={tripPlanForm.customerName}
                  onChange={event => setTripPlanForm({ ...tripPlanForm, customerName: event.target.value })}
                  placeholder="Traveler name"
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="trip-plan-title">Plan title</label>
                  <input
                    id="trip-plan-title"
                    type="text"
                    value={tripPlanForm.title}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, title: event.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="trip-plan-destination">Destination</label>
                  <input
                    id="trip-plan-destination"
                    type="text"
                    value={tripPlanForm.destination}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, destination: event.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="trip-plan-start-date">Start date</label>
                  <input
                    id="trip-plan-start-date"
                    type="date"
                    value={tripPlanForm.startDate}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, startDate: event.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="trip-plan-end-date">End date</label>
                  <input
                    id="trip-plan-end-date"
                    type="date"
                    value={tripPlanForm.endDate}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, endDate: event.target.value })}
                  />
                </div>
              </div>
              <div className="form-row-3">
                <div className="form-group">
                  <label htmlFor="trip-plan-days">Days</label>
                  <input
                    id="trip-plan-days"
                    type="number"
                    min="1"
                    step="1"
                    value={tripPlanForm.days}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, days: event.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="trip-plan-group">Travelers</label>
                  <input
                    id="trip-plan-group"
                    type="number"
                    min="1"
                    step="1"
                    value={tripPlanForm.groupSize}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, groupSize: event.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="trip-plan-budget">Budget ($)</label>
                  <input
                    id="trip-plan-budget"
                    type="number"
                    min="0"
                    step="1"
                    value={tripPlanForm.budget}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, budget: event.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="trip-plan-stay">Accommodation</label>
                <input
                  id="trip-plan-stay"
                  type="text"
                  value={tripPlanForm.accommodation}
                  onChange={event => setTripPlanForm({ ...tripPlanForm, accommodation: event.target.value })}
                  placeholder="Hotel, room type, and stay details"
                />
              </div>
              <div className="form-group">
                <label htmlFor="trip-plan-transport">Transport</label>
                <input
                  id="trip-plan-transport"
                  type="text"
                  value={tripPlanForm.transport}
                  onChange={event => setTripPlanForm({ ...tripPlanForm, transport: event.target.value })}
                  placeholder="Transfers, rail passes, or car hire"
                />
              </div>
              <div className="form-group">
                <label htmlFor="trip-plan-activities">Activities and day-by-day highlights</label>
                <textarea
                  id="trip-plan-activities"
                  rows="4"
                  value={tripPlanForm.activities}
                  onChange={event => setTripPlanForm({ ...tripPlanForm, activities: event.target.value })}
                  placeholder="Add one activity or itinerary highlight per line"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.75rem 0.95rem', border: '1px solid #d1d5db', borderRadius: '10px', font: 'inherit', resize: 'vertical' }}
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="trip-plan-quote">Traveler quote ($)</label>
                  <input
                    id="trip-plan-quote"
                    type="number"
                    min="0"
                    step="1"
                    value={tripPlanForm.quotePrice}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, quotePrice: event.target.value })}
                    placeholder="Set before sending a quote"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="trip-plan-status">Plan stage</label>
                  <select
                    id="trip-plan-status"
                    value={tripPlanForm.status}
                    onChange={event => setTripPlanForm({ ...tripPlanForm, status: event.target.value })}
                  >
                    <option>New Request</option>
                    <option>Draft</option>
                    <option>Sent to Traveler</option>
                    <option>Approved</option>
                  </select>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowTripPlanModal(false)}>Cancel</button>
                <button type="submit" className="btn-save">Save Plan</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default AgentDashboard;
