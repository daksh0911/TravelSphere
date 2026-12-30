import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { 
  Bus, 
  Plane, 
  Train, 
  Car,
  CheckCircle, 
  XCircle,
  Plus, 
  Edit, 
  Trash2, 
  Clock, 
  Users,
  Navigation,
  Building2,
  Save
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useCurrency } from '../../context/useCurrency';
import { formatDate } from '../../utils/dateFormat';
import { removeRecordById } from '../../utils/recordOperations';
import dashboardService from '../../services/dashboardDataService';
import { isServerAuthenticated } from '../../services/api';
import SmartImage from '../../components/common/SmartImage';
import DashboardNavbar from '../../components/common/DashboardNavbar';
import useBodyScrollLock from '../../hooks/useBodyScrollLock';
import './TransportDashboard.css';

const transportImageForType = (type) => ({
  Flight: '/destination-images/new-york.webp',
  Train: '/destination-images/tokyo.webp',
  Bus: '/destination-images/swiss-alps.webp',
  Car: '/vehicle-images/mercedes-e-class.webp',
  SUV: '/vehicle-images/range-rover-velar.webp'
}[type] || '/travel-image-placeholder.svg');

const TransportDashboard = () => {
  const { user, logout } = useAuth();
  const { formatPrice, convert, symbol, currency, rates } = useCurrency();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('services');
  const initialTransportData = useMemo(() => {
    if (isServerAuthenticated()) return { services: [], bookings: [] };
    return dashboardService.getTransportDataSync ? dashboardService.getTransportDataSync() : { services: [], bookings: [] };
  }, []);
  const [services, setServices] = useState(initialTransportData.services || []);
  const [bookings, setBookings] = useState(initialTransportData.bookings || []);
  const [loading, setLoading] = useState(() => isServerAuthenticated());
  const [loadError, setLoadError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Company Profile State (PDF Table 13)
  const [companyProfile, setCompanyProfile] = useState(() => {
    if (!isServerAuthenticated()) {
      try {
        const stored = localStorage.getItem('ts_transport_company');
        if (stored) return JSON.parse(stored);
      } catch { /* ignore */ }
    }
    return {
      companyName: user?.company || user?.name || 'Transport Provider',
      licenseNumber: user?.license_number || '',
      fleetSize: Number(user?.fleet_size) || 0,
      vehicleTypes: '',
      operatingRegions: '',
      contactEmail: user?.email || '',
      contactPhone: user?.phone || '',
      registeredAddress: user?.address || ''
    };
  });
  const [companyMsg, setCompanyMsg] = useState('');

  // Transport Service Modal state
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [serviceFormData, setServiceFormData] = useState(() => ({
    serviceType: 'Flight',
    title: '',
    origin: '',
    destination: '',
    departureTime: '08:00 AM',
    arrivalTime: '02:00 PM',
    travelDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    duration: '6h 00m',
    price: 350,
    seatsTotal: 150,
    seatsAvailable: 50,
    vehicleName: 'Airbus A320',
    model: 'Airbus A320 Neo',
    imageUrl: transportImageForType('Flight'),
    is_active: true,
    status: 'On Schedule'
  }));

  const loadTransportData = async () => {
    setLoadError('');
    try {
      const [res, dbProf] = await Promise.all([
        dashboardService.getTransportData(),
        dashboardService.getProviderProfile().catch(() => null),
      ]);
      setServices(res.services);
      setBookings(res.bookings);
      if (dbProf && dbProf.company_name) {
        const parseArr = (val) => {
          if (Array.isArray(val)) return val.join(', ');
          if (typeof val === 'string') {
            try { const p = JSON.parse(val); return Array.isArray(p) ? p.join(', ') : val; } catch { return val; }
          }
          return '';
        };
        setCompanyProfile(prev => ({
          ...prev,
          companyName: dbProf.company_name || prev.companyName,
          licenseNumber: dbProf.business_license || prev.licenseNumber,
          fleetSize: Number(dbProf.fleet_size) || prev.fleetSize,
          vehicleTypes: parseArr(dbProf.vehicle_types) || prev.vehicleTypes,
          operatingRegions: parseArr(dbProf.service_regions) || prev.operatingRegions,
          contactEmail: dbProf.contact_email || prev.contactEmail,
          contactPhone: dbProf.contact_phone || prev.contactPhone,
          registeredAddress: dbProf.office_address || prev.registeredAddress,
        }));
      }
    } catch (err) {
      console.error('Failed to load transport data:', err);
      setLoadError(err.response?.data?.message || err.message || 'Unable to load live transport fleet data. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const role = (user?.role || '').toUpperCase();
    if (!user || (role !== 'TRANSPORT_PROVIDER' && role !== 'ADMIN' && role !== 'SUPER_ADMIN')) {
      navigate('/login');
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load; state is set after the awaited request
    loadTransportData();
    const handleLiveSync = () => loadTransportData();
    window.addEventListener('ts_transport_services_updated', handleLiveSync);
    window.addEventListener('storage', handleLiveSync);
    return () => {
      window.removeEventListener('ts_transport_services_updated', handleLiveSync);
      window.removeEventListener('storage', handleLiveSync);
    };
  }, [user, navigate]);

  const handleSaveCompanyProfile = async (e) => {
    e.preventDefault();
    try {
      await dashboardService.saveTransportProfile(companyProfile);
      setCompanyMsg('Transport company profile saved to database!');
    } catch (err) {
      setCompanyMsg(err.response?.data?.message || 'Could not save company profile. Please try again.');
    }
    setTimeout(() => setCompanyMsg(''), 3500);
  };

  const getPresetForServiceType = (serviceType) => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const presets = {
      Flight: {
        title: 'Skyways Express Flight SK-990',
        origin: 'New York (JFK)',
        destination: 'London (LHR)',
        departureTime: '09:30 AM',
        arrivalTime: '09:45 PM',
        duration: '7h 15m',
        price: convert(720),
        seatsTotal: 200,
        seatsAvailable: 200,
        vehicleName: 'Boeing 787 Dreamliner',
        model: 'Boeing 787-9 Long Range',
        imageUrl: transportImageForType('Flight')
      },
      Train: {
        title: 'Rajdhani Superfast Express',
        trainNumber: '12951',
        origin: 'New Delhi (NDLS)',
        destination: 'Mumbai Central (MMCT)',
        departureTime: '04:55 PM',
        arrivalTime: '08:35 AM',
        duration: '15h 40m',
        price: convert(148),
        seatsTotal: 120,
        seatsAvailable: 120,
        vehicleName: 'Train #12951',
        model: 'LHB AC Express',
        imageUrl: transportImageForType('Train')
      },
      Bus: {
        title: 'Alpine Glacier Panorama Coach',
        registrationNumber: 'GJ-01-TS-4820',
        origin: 'Geneva Airport Central',
        destination: 'Interlaken Chalets',
        boardingPoint: 'Geneva Central Bay 4',
        droppingPoint: 'Interlaken Ost Terminal',
        arrivalDate: tomorrow,
        departureTime: '09:30 AM',
        arrivalTime: '12:30 PM',
        duration: '3h 00m',
        price: convert(68),
        seatsTotal: 48,
        seatsAvailable: 48,
        vehicleName: 'Bus GJ-01-TS-4820',
        model: 'Irizar i8 Luxury Volvo',
        imageUrl: transportImageForType('Bus')
      },
      Car: {
        title: 'Mercedes-Benz E-Class',
        carBrand: 'Mercedes-Benz',
        model: 'E-Class W214 Hybrid',
        registrationNumber: 'GJ-01-TS-9012',
        origin: 'Zurich Airport Hub',
        destination: 'Interlaken Chalets',
        departureTime: '09:00',
        arrivalTime: '11:15 AM',
        duration: '2h 15m',
        price: convert(240),
        pricePerKm: convert(2),
        securityDeposit: convert(150),
        airConditioning: 'Yes',
        driverIncluded: 'Yes',
        driverName: 'Marco Rossi',
        driverContact: '+1 555-0199',
        seatsTotal: 4,
        seatsAvailable: 4,
        vehicleName: 'Mercedes-Benz E-Class Executive Sedan',
        imageUrl: transportImageForType('Car')
      },
      SUV: {
        title: 'Range Rover Velar Alpine 4x4 Expedition',
        origin: 'Geneva City Center',
        destination: 'Zermatt Glacier Base',
        departureTime: '08:00 AM',
        arrivalTime: '11:45 AM',
        duration: '3h 45m',
        price: convert(360),
        seatsTotal: 5,
        seatsAvailable: 5,
        vehicleName: 'Range Rover Velar All-Terrain AWD',
        model: 'Velar P400 R-Dynamic',
        imageUrl: transportImageForType('SUV')
      },
      Bike: {
        title: 'BMW R 1250 GS High-Alpine Pass Tour',
        origin: 'Interlaken Hub',
        destination: 'Grimsel & Furka Pass',
        departureTime: '10:00 AM',
        arrivalTime: '04:30 PM',
        duration: '6h 30m',
        price: convert(185),
        seatsTotal: 2,
        seatsAvailable: 2,
        vehicleName: 'BMW R 1250 GS Adventure Touring',
        model: 'R 1250 GS Trophy Edition',
        imageUrl: '/vehicle-images/bmw-r1250gs.webp'
      }
    };
    return {
      serviceType,
      ...(presets[serviceType] || presets.Flight),
      travelDate: tomorrow,
      is_active: true,
      status: 'On Schedule'
    };
  };

  useBodyScrollLock(showServiceModal);

  // Escape key for service modal
  useEffect(() => {
    if (!showServiceModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowServiceModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showServiceModal]);

  const handleOpenServiceModal = (service = null) => {
    setEditingService(service);
    if (service) {
      setServiceFormData({
        ...service,
        price: convert(service.price),
        travelDate: service.travelDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        model: service.model || service.vehicleName || '',
        imageUrl: service.imageUrl || transportImageForType(service.serviceType),
        is_active: service.is_active !== false
      });
    } else {
      setServiceFormData(getPresetForServiceType('Flight'));
    }
    setShowServiceModal(true);
  };

  const handleToggleServiceActive = async (serviceId) => {
    const target = services.find(s => s.id === serviceId);
    if (!target) return;
    const updated = { ...target, is_active: target.is_active === false };
    try {
      if (isServerAuthenticated()) {
        await dashboardService.updateTransportSchedule(serviceId, { active: updated.is_active });
      } else {
        await dashboardService.saveTransportService(updated);
      }
    } catch (error) {
      setActionMsg(error.response?.data?.message || 'Could not update service availability.');
      return;
    }
    setActionMsg(`Service #${serviceId} active status updated.`);
    setTimeout(() => setActionMsg(''), 2500);
    loadTransportData();
  };

  const handleQuickUpdateSchedule = async (serviceId, patch) => {
    try {
      await dashboardService.updateTransportSchedule(serviceId, patch);
    } catch (error) {
      setActionMsg(error.response?.data?.message || 'Could not save schedule.');
      return;
    }
    setActionMsg(`Schedule for route #${serviceId} updated successfully.`);
    setTimeout(() => setActionMsg(''), 2500);
    loadTransportData();
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    const activeRate = rates?.[currency]?.rate || 1;
    const enteredPrice = Number(serviceFormData.price) || 0;
    const priceInUSD = activeRate === 1 ? enteredPrice : Number((enteredPrice / activeRate).toFixed(6));
    const availNum = Math.max(0, Number(serviceFormData.seatsAvailable ?? 0));
    const totalNum = Number(serviceFormData.seatsTotal || 0);
    const bookedSeatsOnEdit = editingService
      ? Math.max(0, Number(editingService.seatsTotal || 0) - Number(editingService.seatsAvailable ?? editingService.seatsTotal ?? 0))
      : 0;
    const finalTotal = !editingService
      ? Math.max(availNum, serviceFormData.serviceType === 'Train' ? availNum : totalNum)
      : (serviceFormData.serviceType === 'Train' ? availNum + bookedSeatsOnEdit : totalNum);
    const finalAvailable = editingService
      ? Math.max(0, Math.min(availNum, Math.max(0, finalTotal - bookedSeatsOnEdit)))
      : availNum;

    const normalizedService = {
      ...serviceFormData,
      price: priceInUSD,
      seatsTotal: !editingService ? availNum : finalTotal,
      seatsAvailable: finalAvailable,
      ...(serviceFormData.serviceType === 'Train' ? {
        seatsTotal: !editingService ? availNum : (availNum + bookedSeatsOnEdit),
        seatsAvailable: availNum,
        vehicleName: serviceFormData.trainNumber ? `Train #${serviceFormData.trainNumber}` : (serviceFormData.vehicleName || 'Express Rail')
      } : {}),
      ...(serviceFormData.serviceType === 'Bus' ? {
        seatsTotal: totalNum,
        seatsAvailable: editingService ? Math.max(0, totalNum - bookedSeatsOnEdit) : totalNum,
        vehicleName: serviceFormData.registrationNumber ? `Bus ${serviceFormData.registrationNumber}` : (serviceFormData.vehicleName || 'Executive Coach')
      } : {}),
      ...(serviceFormData.serviceType === 'Car' ? {
        title: `${serviceFormData.carBrand || ''} ${serviceFormData.model || ''}`.trim() || serviceFormData.title || 'Car Rental',
        destination: serviceFormData.destination || '',
        seatsTotal: totalNum,
        seatsAvailable: editingService ? Math.max(0, totalNum - bookedSeatsOnEdit) : totalNum,
        vehicleName: `${serviceFormData.carBrand || ''} ${serviceFormData.model || ''}`.trim() + (serviceFormData.registrationNumber ? ` (${serviceFormData.registrationNumber})` : ''),
        pricePerKm: activeRate === 1 ? (Number(serviceFormData.pricePerKm) || 0) : Number(((Number(serviceFormData.pricePerKm) || 0) / activeRate).toFixed(6)),
        securityDeposit: activeRate === 1 ? (Number(serviceFormData.securityDeposit) || 0) : Number(((Number(serviceFormData.securityDeposit) || 0) / activeRate).toFixed(6)),
        driverName: serviceFormData.driverIncluded === 'Yes' ? (serviceFormData.driverName || '') : '',
        driverContact: serviceFormData.driverIncluded === 'Yes' ? (serviceFormData.driverContact || '') : ''
      } : {})
    };
    const serviceToSave = editingService ? { ...normalizedService, id: editingService.id } : normalizedService;
    try {
      await dashboardService.saveTransportService(serviceToSave);
    } catch (error) {
      alert(error.response?.data?.message || 'Could not save transport service.');
      return;
    }
    setActionMsg(editingService ? 'Transport schedule updated!' : 'New transportation route added!');
    setShowServiceModal(false);
    setTimeout(() => setActionMsg(''), 3000);
    loadTransportData();
  };

  const handleDeleteService = async (serviceId) => {
    if (window.confirm('Delete this transportation service route?')) {
      await dashboardService.deleteTransportService(serviceId);
      setServices(prev => removeRecordById(prev, serviceId));
      setActionMsg('Service route deleted.');
      setTimeout(() => setActionMsg(''), 3000);
      loadTransportData();
    }
  };

  const handleBookingStatus = async (bookingId, status) => {
    try {
      await dashboardService.updateTransportBookingStatus(bookingId, status);
    } catch (error) {
      setActionMsg(error.response?.data?.message || 'Could not save the change. Please try again.');
      return;
    }
    setActionMsg(`Transport Ticket #${bookingId} updated to ${status}`);
    setTimeout(() => setActionMsg(''), 3000);
    loadTransportData();
  };

  const getTransportIcon = (type) => {
    switch ((type || '').toLowerCase()) {
      case 'flight': return <Plane size={20} className="type-icon flight" />;
      case 'bus': return <Bus size={20} className="type-icon bus" />;
      case 'train': return <Train size={20} className="type-icon train" />;
      case 'car': return <Car size={20} className="type-icon car" />;
      default: return <Navigation size={20} className="type-icon" />;
    }
  };

  return (
    <div className="transport-dashboard-container">
      {/* Unified Dashboard Navbar */}
      <DashboardNavbar
        brandIcon={Navigation}
        roleLabel="Transport"
        title={companyProfile.companyName || user?.company || 'Transport Provider'}
        userName={user?.name || 'Michael Chang'}
        userInitials={(user?.name || companyProfile.companyName || 'TP').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
        accentColor="#0f172a"
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={() => { logout(); navigate('/login'); }}
        sections={[
          { id: 'services', icon: Navigation, name: `Routes & Fleet (${services.length})` },
          { id: 'schedules', icon: Clock, name: 'Schedules' },
          { id: 'bookings', icon: Users, name: `Reservations (${bookings.length})` },
          { id: 'company', icon: Building2, name: 'Company Profile' },
        ]}
      />

      {actionMsg && (
        <div className="transport-toast-message">
          <CheckCircle size={18} /> {actionMsg}
        </div>
      )}

      <div className="transport-content-area" role="main">
        {loading ? (
          <div className="transport-loading-state">
            <Clock size={32} className="spin-icon" />
            <p>Loading transport fleet data...</p>
          </div>
        ) : loadError ? (
          <div className="transport-loading-state" role="alert" style={{ gap: '0.75rem' }}>
            <XCircle size={32} color="#dc2626" />
            <p style={{ color: '#991b1b', fontWeight: 700, margin: 0 }}>{loadError}</p>
            <button
              type="button"
              onClick={() => { setLoading(true); loadTransportData(); }}
              style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* TRANSPORT ROUTES TAB */}
            {activeTab === 'services' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Active Transportation Services & Fleet</h3>
                    <p>Manage ticket pricing, seat allocations, flight numbers, vehicle models, and active status.</p>
                  </div>
                  <button className="btn-add-service" onClick={() => handleOpenServiceModal()}>
                    <Plus size={18} /> Add Transport Route
                  </button>
                </div>

                <div className="services-grid">
                  {services.map(svc => (
                    <div key={svc.id} className="service-card">
                      <div className="svc-card-img-wrap" style={{ position: 'relative' }}>
                        <SmartImage src={svc.imageUrl || transportImageForType(svc.serviceType)} alt={`${svc.serviceType} service: ${svc.vehicleName || svc.title}`} className="svc-thumb" />
                        <button
                          type="button"
                          onClick={() => handleToggleServiceActive(svc.id)}
                          style={{
                            position: 'absolute',
                            top: '8px',
                            right: '8px',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '20px',
                            border: 'none',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            background: svc.is_active !== false ? '#dcfce7' : '#fee2e2',
                            color: svc.is_active !== false ? '#15803d' : '#991b1b',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                          }}
                        >
                          {svc.is_active !== false ? '● Active' : '○ Inactive'}
                        </button>
                      </div>
                      <div className="svc-card-header">
                        <div className="svc-type-box">
                          {getTransportIcon(svc.serviceType)}
                          <span className="svc-type-text">{svc.serviceType}</span>
                        </div>
                        <span className="svc-status-tag">{svc.status}</span>
                      </div>

                      <h4>{svc.title}</h4>
                      <p className="vehicle-info-text">
                        {svc.vehicleName} {svc.model ? `• Model: ${svc.model}` : ''}
                        {svc.travelDate ? ` • Date: ${svc.travelDate}` : ''}
                      </p>

                      <div className="route-flow-box">
                        {String(svc.serviceType || '').toLowerCase() === 'car' ? (
                          <>
                            <div className="route-point">
                              <span className="point-label">PICKUP LOCATION</span>
                              <strong>{svc.origin}</strong>
                              <span className="time-text">Pickup Time: {svc.departureTime || 'Flexible'}</span>
                            </div>
                            {svc.destination && (
                              <div className="route-point">
                                <span className="point-label">DESTINATION</span>
                                <strong>{svc.destination}</strong>
                                <span className="time-text">{svc.airConditioning === 'No' ? 'Non-AC' : 'AC'} · {svc.driverIncluded === 'No' ? 'Self-Drive' : 'With Driver'}</span>
                              </div>
                            )}
                            <div className="route-point align-right car-availability">
                              <span className="point-label">AVAILABILITY</span>
                              <strong>{svc.travelDate ? `${svc.travelDate}${svc.availableUntil ? ` to ${svc.availableUntil}` : ''}` : 'Available Daily'}</strong>
                              {!svc.destination && (
                                <span className="time-text">{svc.airConditioning === 'No' ? 'Non-AC' : 'AC'} · {svc.driverIncluded === 'No' ? 'Self-Drive' : 'With Driver'}</span>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="route-point">
                              <span className="point-label">ORIGIN</span>
                              <strong>{svc.origin}</strong>
                              <span className="time-text">{svc.departureTime}</span>
                            </div>
                            <div className="route-arrow">
                              <span>{svc.duration}</span>
                              <div className="line"></div>
                            </div>
                            <div className="route-point align-right">
                              <span className="point-label">DESTINATION</span>
                              <strong>{svc.destination}</strong>
                              <span className="time-text">{svc.arrivalTime}</span>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="seat-pricing-bar">
                        <div>
                          <span className="price-label">Price / Fare</span>
                          <span className="ticket-price">{formatPrice(svc.price)} <small>{svc.serviceType === 'Car' ? '/ day' : '/ seat'}</small></span>
                        </div>
                        <div>
                          <span className="price-label">Seats Available</span>
                          <span className="seat-count"><strong>{svc.seatsAvailable}</strong> / {svc.seatsTotal}</span>
                        </div>
                      </div>

                      <div className="svc-card-actions">
                        <button className="btn-edit-svc" onClick={() => handleOpenServiceModal(svc)}>
                          <Edit size={16} /> Edit Route
                        </button>
                        <button className="btn-delete-svc" onClick={() => handleDeleteService(svc.id)}>
                          <Trash2 size={16} /> Delete
                        </button>
                      </div>
                    </div>
                  ))}
                  {services.length === 0 && <p className="empty-state">No transport services have been added yet.</p>}
                </div>
              </div>
            )}

            {/* SCHEDULES TAB */}
            {activeTab === 'schedules' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Master Departure & Arrival Schedules</h3>
                    <p>Live schedule updates for flights, trains, and intercity Volvo coaches. Modify times and departure statuses.</p>
                  </div>
                </div>

                <div className="schedules-list">
                  {services.length === 0 && <p className="empty-state">No schedules available.</p>}
                  {services.map(svc => {
                    const statusSlug = String(svc.status || 'On Schedule').toLowerCase().replace(/\s+/g, '-');
                    return (
                    <div key={svc.id} className={`schedule-card status-${statusSlug}`}>
                      <div className="schedule-card-top">
                        <div className="schedule-identity">
                          <div className="sch-icon-box">{getTransportIcon(svc.serviceType)}</div>
                          <div className="sch-details">
                            <div className="sch-title-row">
                              <h4>{svc.title}</h4>
                              <span className="sch-type-pill">{svc.serviceType}</span>
                            </div>
                            <p className="sch-route-flow">
                              <strong>{svc.origin}</strong>
                              <span className="sch-arrow">→</span>
                              <strong>{svc.destination}</strong>
                              <span className="sch-vehicle">• {svc.vehicleName}</span>
                            </p>
                          </div>
                        </div>
                        <div className="sch-status">
                          <select
                            className={`sch-status-select ${statusSlug}`}
                            value={svc.status}
                            onChange={e => handleQuickUpdateSchedule(svc.id, { status: e.target.value })}
                          >
                            <option value="On Schedule">On Schedule</option>
                            <option value="Delayed">Delayed</option>
                            <option value="Departed">Departed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>
                      </div>

                      <div className="schedule-card-times">
                        <div className="sch-time-field">
                          <label>Travel Date</label>
                          <input
                            type="date"
                            min={new Date().toLocaleDateString('en-CA')}
                            value={svc.travelDate || ''}
                            onChange={e => handleQuickUpdateSchedule(svc.id, { travelDate: e.target.value })}
                          />
                        </div>
                        <div className="sch-time-field">
                          <label>Departure Time</label>
                          <input
                            type="text"
                            defaultValue={svc.departureTime}
                            onBlur={e => handleQuickUpdateSchedule(svc.id, { departureTime: e.target.value })}
                          />
                        </div>
                        <div className="sch-time-field">
                          <label>Arrival Time</label>
                          <input
                            type="text"
                            defaultValue={svc.arrivalTime}
                            onBlur={e => handleQuickUpdateSchedule(svc.id, { arrivalTime: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PASSENGER RESERVATIONS TAB */}
            {activeTab === 'bookings' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Passenger Bookings & Ticket Manifest</h3>
                    <p>View confirmed customer seats, passenger names, and issued tickets.</p>
                  </div>
                </div>

                <div className="transport-table-container">
                  <table className="transport-table dashboard-records">
                    <thead>
                      <tr>
                        <th>Ticket ID</th>
                        <th>Passenger Name</th>
                        <th>Transport Service</th>
                        <th>Travel Date</th>
                        <th>Seat Number(s)</th>
                        <th>Fare Paid</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map(b => {
                        const normStatus = String(b.status || '').trim().toLowerCase();
                        const isPending = normStatus === 'pending';
                        const isConfirmed = normStatus === 'confirmed';
                        return (
                        <tr key={b.id}>
                          <td><strong>{String(b.id).startsWith('#') ? b.id : `#${b.id}`}</strong></td>
                          <td data-label="Passenger">{b.passengerName}</td>
                          <td data-label="Service">{b.serviceTitle}</td>
                          <td data-label="Travel date" className="ticket-value">{formatDate(b.travelDate)}</td>
                          <td data-label="Seats"><span className="seat-badge">{b.seatNumbers}</span></td>
                          <td data-label="Fare paid" className="ticket-value"><strong>{formatPrice(b.totalAmount)}</strong></td>
                          <td data-label="Status"><span className={`status-pill ${normStatus}`}>{b.status}</span></td>
                          <td>
                            <div className="transport-res-actions">
                              {isPending ? (
                                <>
                                  <button type="button" className="btn-confirm-bk" onClick={() => handleBookingStatus(b.id, 'Confirmed')}>Confirm</button>
                                  <button type="button" className="btn-cancel-bk" onClick={() => handleBookingStatus(b.id, 'Cancelled')}>Reject</button>
                                </>
                              ) : isConfirmed ? (
                                <button type="button" className="btn-cancel-bk" onClick={() => handleBookingStatus(b.id, 'Cancelled')}>Cancel</button>
                              ) : (
                                <span className="res-closed-pill">Closed</span>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                      {bookings.length === 0 && <tr><td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No passenger bookings are available.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* COMPANY PROFILE TAB (PDF Table 13) */}
            {activeTab === 'company' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Transport Carrier & Logistics Company Profile</h3>
                    <p>Manage licensed carrier credentials, fleet registration numbers, and operational jurisdictions.</p>
                  </div>
                </div>

                <div className="transport-company-profile">
                  {companyMsg && (
                    <div style={{ background: '#dcfce7', color: '#15803d', padding: '0.75rem 1rem', borderRadius: '8px', marginBottom: '1.25rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <CheckCircle size={18} /> {companyMsg}
                    </div>
                  )}

                  <form onSubmit={handleSaveCompanyProfile} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Company / Carrier Legal Name</label>
                      <input
                        type="text"
                        value={companyProfile.companyName}
                        onChange={e => setCompanyProfile({ ...companyProfile, companyName: e.target.value })}
                        required
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                      />
                    </div>

                    <div className="form-row-2">
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Operator License Number</label>
                        <input
                          type="text"
                          value={companyProfile.licenseNumber}
                          onChange={e => setCompanyProfile({ ...companyProfile, licenseNumber: e.target.value })}
                          required
                          style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Total Active Fleet Size</label>
                        <input
                          type="number"
                          value={companyProfile.fleetSize > 0 ? companyProfile.fleetSize : services.length}
                          onChange={e => setCompanyProfile({ ...companyProfile, fleetSize: parseInt(e.target.value, 10) || 1 })}
                          required
                          min="1"
                          style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Vehicle Types & Categories</label>
                      <input
                        type="text"
                        value={companyProfile.vehicleTypes}
                        onChange={e => setCompanyProfile({ ...companyProfile, vehicleTypes: e.target.value })}
                        required
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Operating Regions & Hubs</label>
                      <input
                        type="text"
                        value={companyProfile.operatingRegions}
                        onChange={e => setCompanyProfile({ ...companyProfile, operatingRegions: e.target.value })}
                        required
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                      />
                    </div>

                    <div className="form-row-2">
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Operations Email</label>
                        <input
                          type="email"
                          value={companyProfile.contactEmail}
                          onChange={e => setCompanyProfile({ ...companyProfile, contactEmail: e.target.value })}
                          required
                          style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Dispatch Phone</label>
                        <input
                          type="tel"
                          value={companyProfile.contactPhone}
                          onChange={e => setCompanyProfile({ ...companyProfile, contactPhone: e.target.value })}
                          required
                          style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>Registered Logistics Address</label>
                      <input
                        type="text"
                        value={companyProfile.registeredAddress}
                        onChange={e => setCompanyProfile({ ...companyProfile, registeredAddress: e.target.value })}
                        required
                        style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                      />
                    </div>

                    <div style={{ paddingTop: '0.75rem', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="submit"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.7rem 1.5rem', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, fontSize: '0.92rem', cursor: 'pointer' }}
                      >
                        <Save size={16} /> Save Company Profile
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* SERVICE MODAL */}
      {showServiceModal && createPortal(
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          data-lenis-prevent
          onClick={(e) => { if (e.target === e.currentTarget) setShowServiceModal(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <div className="transport-modal-card" data-lenis-prevent onClick={(e) => e.stopPropagation()}>
            <div className="transport-modal-header">
              <h3>{editingService ? 'Edit Transportation Service' : 'Add New Transport Route'}</h3>
              <button type="button" className="transport-modal-close" onClick={() => setShowServiceModal(false)} aria-label="Close modal">×</button>
            </div>
            <div className="transport-modal-body" data-lenis-prevent>
            <form onSubmit={handleSaveService}>
              {serviceFormData.serviceType === 'Train' ? (
                <>
                  <div className="form-group">
                    <label>Service Type</label>
                    <select 
                      value={serviceFormData.serviceType} 
                      onChange={e => {
                        const nextType = e.target.value;
                        if (!editingService) {
                          setServiceFormData(getPresetForServiceType(nextType));
                        } else {
                          setServiceFormData({ ...serviceFormData, serviceType: nextType });
                        }
                      }}
                    >
                      <option value="Flight">Flight (Airway)</option>
                      <option value="Bus">Bus (Volvo / Express Coach)</option>
                      <option value="Train">Train (High Speed / Rail)</option>
                      <option value="Car">Car / Executive Chauffeur</option>
                      <option value="SUV">SUV (All-Terrain AWD)</option>
                      <option value="Bike">Motorbike / Adventure Tour</option>
                    </select>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Basic Information
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Train Name</label>
                      <input
                        type="text"
                        value={serviceFormData.title}
                        onChange={e => setServiceFormData({ ...serviceFormData, title: e.target.value })}
                        required
                        placeholder="e.g. Rajdhani Superfast Express"
                      />
                    </div>
                    <div className="form-group">
                      <label>Train Number</label>
                      <input
                        type="text"
                        value={serviceFormData.trainNumber || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, trainNumber: e.target.value })}
                        required
                        placeholder="e.g. 12951"
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Route Information
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Source Station</label>
                      <input
                        type="text"
                        value={serviceFormData.origin}
                        onChange={e => setServiceFormData({ ...serviceFormData, origin: e.target.value })}
                        required
                        placeholder="e.g. New Delhi (NDLS)"
                      />
                    </div>
                    <div className="form-group">
                      <label>Destination Station</label>
                      <input
                        type="text"
                        value={serviceFormData.destination}
                        onChange={e => setServiceFormData({ ...serviceFormData, destination: e.target.value })}
                        required
                        placeholder="e.g. Mumbai Central (MMCT)"
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Schedule
                  </div>
                  <div className="form-group">
                    <label>Date</label>
                    <input
                      type="date"
                      min={new Date().toLocaleDateString('en-CA')}
                      value={serviceFormData.travelDate || ''}
                      onChange={e => setServiceFormData({ ...serviceFormData, travelDate: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Departure Time</label>
                      <input
                        type="text"
                        value={serviceFormData.departureTime}
                        onChange={e => setServiceFormData({ ...serviceFormData, departureTime: e.target.value })}
                        required
                        placeholder="e.g. 04:55 PM"
                      />
                    </div>
                    <div className="form-group">
                      <label>Arrival Time</label>
                      <input
                        type="text"
                        value={serviceFormData.arrivalTime}
                        onChange={e => setServiceFormData({ ...serviceFormData, arrivalTime: e.target.value })}
                        required
                        placeholder="e.g. 08:35 AM"
                      />
                    </div>
                  </div>

                  <div className="form-row-2" style={{ marginTop: '0.35rem' }}>
                    <div className="form-group">
                      <label>Ticket Price ({symbol})</label>
                      <input
                        type="number"
                        min="1"
                        value={serviceFormData.price}
                        onChange={e => setServiceFormData({ ...serviceFormData, price: parseFloat(e.target.value) })}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Available Seats</label>
                      <input
                        type="number"
                        min="0"
                        value={serviceFormData.seatsAvailable}
                        onChange={e => setServiceFormData({ ...serviceFormData, seatsAvailable: parseInt(e.target.value, 10) || 0 })}
                        required
                      />
                    </div>
                  </div>
                </>
              ) : serviceFormData.serviceType === 'Bus' ? (
                <>
                  <div className="form-group">
                    <label>Service Type</label>
                    <select 
                      value={serviceFormData.serviceType} 
                      onChange={e => {
                        const nextType = e.target.value;
                        if (!editingService) {
                          setServiceFormData(getPresetForServiceType(nextType));
                        } else {
                          setServiceFormData({ ...serviceFormData, serviceType: nextType });
                        }
                      }}
                    >
                      <option value="Flight">Flight (Airway)</option>
                      <option value="Bus">Bus (Volvo / Express Coach)</option>
                      <option value="Train">Train (High Speed / Rail)</option>
                      <option value="Car">Car / Executive Chauffeur</option>
                      <option value="SUV">SUV (All-Terrain AWD)</option>
                      <option value="Bike">Motorbike / Adventure Tour</option>
                    </select>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Basic Information
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Operator Name</label>
                      <input
                        type="text"
                        value={serviceFormData.title}
                        onChange={e => setServiceFormData({ ...serviceFormData, title: e.target.value })}
                        required
                        placeholder="e.g. Volvo AC Sleeper Express"
                      />
                    </div>
                    <div className="form-group">
                      <label>Registration Number</label>
                      <input
                        type="text"
                        value={serviceFormData.registrationNumber || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, registrationNumber: e.target.value })}
                        required
                        placeholder="e.g. GJ-01-TS-4820"
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Route Information
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Source City</label>
                      <input
                        type="text"
                        value={serviceFormData.origin}
                        onChange={e => setServiceFormData({ ...serviceFormData, origin: e.target.value })}
                        required
                        placeholder="e.g. Ahmedabad"
                      />
                    </div>
                    <div className="form-group">
                      <label>Destination City</label>
                      <input
                        type="text"
                        value={serviceFormData.destination}
                        onChange={e => setServiceFormData({ ...serviceFormData, destination: e.target.value })}
                        required
                        placeholder="e.g. Udaipur"
                      />
                    </div>
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Boarding Point</label>
                      <input
                        type="text"
                        value={serviceFormData.boardingPoint || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, boardingPoint: e.target.value })}
                        required
                        placeholder="e.g. Paldi Bus Stand"
                      />
                    </div>
                    <div className="form-group">
                      <label>Dropping Point</label>
                      <input
                        type="text"
                        value={serviceFormData.droppingPoint || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, droppingPoint: e.target.value })}
                        required
                        placeholder="e.g. Udaipole Terminal"
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Schedule
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Departure Date</label>
                      <input
                        type="date"
                        min={new Date().toLocaleDateString('en-CA')}
                        value={serviceFormData.travelDate || ''}
                        onChange={e => {
                          const dep = e.target.value;
                          setServiceFormData(prev => ({
                            ...prev,
                            travelDate: dep,
                            arrivalDate: prev.arrivalDate && prev.arrivalDate < dep ? dep : (prev.arrivalDate || dep)
                          }));
                        }}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Arrival Date</label>
                      <input
                        type="date"
                        min={serviceFormData.travelDate || new Date().toLocaleDateString('en-CA')}
                        value={serviceFormData.arrivalDate || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, arrivalDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Departure Time</label>
                      <input
                        type="text"
                        value={serviceFormData.departureTime}
                        onChange={e => setServiceFormData({ ...serviceFormData, departureTime: e.target.value })}
                        required
                        placeholder="e.g. 09:30 PM"
                      />
                    </div>
                    <div className="form-group">
                      <label>Arrival Time</label>
                      <input
                        type="text"
                        value={serviceFormData.arrivalTime}
                        onChange={e => setServiceFormData({ ...serviceFormData, arrivalTime: e.target.value })}
                        required
                        placeholder="e.g. 06:00 AM"
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Seat &amp; Pricing
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Total Seats / Berths</label>
                      <input
                        type="number"
                        min="1"
                        value={serviceFormData.seatsTotal}
                        onChange={e => {
                          const total = parseInt(e.target.value, 10) || 0;
                          const bookedOnEdit = editingService
                            ? Math.max(0, Number(editingService.seatsTotal || 0) - Number(editingService.seatsAvailable ?? editingService.seatsTotal ?? 0))
                            : 0;
                          setServiceFormData(prev => ({
                            ...prev,
                            seatsTotal: total,
                            seatsAvailable: editingService ? Math.max(0, total - bookedOnEdit) : total
                          }));
                        }}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Ticket Price ({symbol})</label>
                      <input
                        type="number"
                        min="1"
                        value={serviceFormData.price}
                        onChange={e => setServiceFormData({ ...serviceFormData, price: parseFloat(e.target.value) })}
                        required
                      />
                    </div>
                  </div>
                </>
              ) : serviceFormData.serviceType === 'Car' ? (
                <>
                  <div className="form-group">
                    <label>Service Type</label>
                    <select 
                      value={serviceFormData.serviceType} 
                      onChange={e => {
                        const nextType = e.target.value;
                        if (!editingService) {
                          setServiceFormData(getPresetForServiceType(nextType));
                        } else {
                          setServiceFormData({ ...serviceFormData, serviceType: nextType });
                        }
                      }}
                    >
                      <option value="Flight">Flight (Airway)</option>
                      <option value="Bus">Bus (Volvo / Express Coach)</option>
                      <option value="Train">Train (High Speed / Rail)</option>
                      <option value="Car">Car / Executive Chauffeur</option>
                      <option value="SUV">SUV (All-Terrain AWD)</option>
                      <option value="Bike">Motorbike / Adventure Tour</option>
                    </select>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Basic Information
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Car Brand</label>
                      <input
                        type="text"
                        value={serviceFormData.carBrand || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, carBrand: e.target.value })}
                        required
                        placeholder="e.g. Mercedes-Benz, Toyota"
                      />
                    </div>
                    <div className="form-group">
                      <label>Car Model</label>
                      <input
                        type="text"
                        value={serviceFormData.model || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, model: e.target.value })}
                        required
                        placeholder="e.g. E-Class, Innova Crysta"
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Registration Number</label>
                    <input
                      type="text"
                      value={serviceFormData.registrationNumber || ''}
                      onChange={e => setServiceFormData({ ...serviceFormData, registrationNumber: e.target.value })}
                      required
                      placeholder="e.g. GJ-01-TS-9012"
                    />
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Capacity Details
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Seating Capacity</label>
                      <input
                        type="number"
                        min="1"
                        value={serviceFormData.seatsTotal}
                        onChange={e => {
                          const total = parseInt(e.target.value, 10) || 0;
                          const bookedOnEdit = editingService
                            ? Math.max(0, Number(editingService.seatsTotal || 0) - Number(editingService.seatsAvailable ?? editingService.seatsTotal ?? 0))
                            : 0;
                          setServiceFormData(prev => ({
                            ...prev,
                            seatsTotal: total,
                            seatsAvailable: editingService ? Math.max(0, total - bookedOnEdit) : total
                          }));
                        }}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Air Conditioning</label>
                      <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.25rem' }}>
                        {['Yes', 'No'].map(opt => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setServiceFormData(prev => ({ ...prev, airConditioning: opt }))}
                            style={{
                              flex: 1,
                              padding: '0.55rem 0.75rem',
                              borderRadius: '8px',
                              border: `1px solid ${(serviceFormData.airConditioning || 'Yes') === opt ? '#0284c7' : '#cbd5e1'}`,
                              background: (serviceFormData.airConditioning || 'Yes') === opt ? '#e0f2fe' : '#fff',
                              color: (serviceFormData.airConditioning || 'Yes') === opt ? '#0369a1' : '#334155',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Rental Pricing
                  </div>
                  <div className="form-row-3">
                    <div className="form-group">
                      <label>Price Per Day ({symbol})</label>
                      <input
                        type="number"
                        min="1"
                        value={serviceFormData.price}
                        onChange={e => setServiceFormData({ ...serviceFormData, price: parseFloat(e.target.value) })}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Price Per KM ({symbol})</label>
                      <input
                        type="number"
                        min="0"
                        value={serviceFormData.pricePerKm ?? ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, pricePerKm: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Security Deposit ({symbol})</label>
                      <input
                        type="number"
                        min="0"
                        value={serviceFormData.securityDeposit ?? ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, securityDeposit: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Availability
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Pickup Location</label>
                      <input
                        type="text"
                        value={serviceFormData.origin}
                        onChange={e => setServiceFormData({ ...serviceFormData, origin: e.target.value })}
                        required
                        placeholder="e.g. Ahmedabad Airport / SG Highway"
                      />
                    </div>
                    <div className="form-group">
                      <label>Destination / Drop-off</label>
                      <input
                        type="text"
                        value={serviceFormData.destination || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, destination: e.target.value })}
                        required
                        placeholder="e.g. Udaipur / City Center"
                      />
                    </div>
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Pickup Time</label>
                      <input
                        type="time"
                        value={serviceFormData.departureTime || '09:00'}
                        onChange={e => setServiceFormData({ ...serviceFormData, departureTime: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Available Date</label>
                      <input
                        type="date"
                        min={new Date().toLocaleDateString('en-CA')}
                        value={serviceFormData.travelDate || ''}
                        onChange={e => setServiceFormData({ ...serviceFormData, travelDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0.65rem 0 0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.25rem' }}>
                    Driver Information
                  </div>
                  <div className="form-group">
                    <label>Driver Included?</label>
                    <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.25rem' }}>
                      {['Yes', 'No'].map(opt => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setServiceFormData(prev => ({
                            ...prev,
                            driverIncluded: opt,
                            ...(opt === 'No' ? { driverName: '', driverContact: '' } : {})
                          }))}
                          style={{
                            flex: 1,
                            padding: '0.55rem 0.75rem',
                            borderRadius: '8px',
                            border: `1px solid ${(serviceFormData.driverIncluded || 'Yes') === opt ? '#0284c7' : '#cbd5e1'}`,
                            background: (serviceFormData.driverIncluded || 'Yes') === opt ? '#e0f2fe' : '#fff',
                            color: (serviceFormData.driverIncluded || 'Yes') === opt ? '#0369a1' : '#334155',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(serviceFormData.driverIncluded || 'Yes') === 'Yes' && (
                    <div className="form-row-2">
                      <div className="form-group">
                        <label>Driver Name</label>
                        <input
                          type="text"
                          value={serviceFormData.driverName || ''}
                          onChange={e => setServiceFormData({ ...serviceFormData, driverName: e.target.value })}
                          required
                          placeholder="e.g. Rajesh Patel"
                        />
                      </div>
                      <div className="form-group">
                        <label>Contact Number</label>
                        <input
                          type="tel"
                          value={serviceFormData.driverContact || ''}
                          onChange={e => setServiceFormData({ ...serviceFormData, driverContact: e.target.value })}
                          required
                          placeholder="e.g. +91 9876543210"
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : (
              <>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Service Type</label>
                  <select 
                    value={serviceFormData.serviceType} 
                    onChange={e => {
                      const nextType = e.target.value;
                      if (!editingService) {
                        setServiceFormData(getPresetForServiceType(nextType));
                      } else {
                        setServiceFormData({ ...serviceFormData, serviceType: nextType });
                      }
                    }}
                  >
                    <option value="Flight">Flight (Airway)</option>
                    <option value="Bus">Bus (Volvo / Express Coach)</option>
                    <option value="Train">Train (High Speed / Rail)</option>
                    <option value="Car">Car / Executive Chauffeur</option>
                    <option value="SUV">SUV (All-Terrain AWD)</option>
                    <option value="Bike">Motorbike / Adventure Tour</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Ticket Fare Price ({symbol})</label>
                  <input 
                    type="number" 
                    value={serviceFormData.price} 
                    onChange={e => setServiceFormData({ ...serviceFormData, price: parseFloat(e.target.value) })}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>
                    {serviceFormData.serviceType === 'Flight'
                      ? 'Flight / Airline Title'
                      : serviceFormData.serviceType === 'Bus'
                      ? 'Bus / Coach Route Title'
                      : 'Vehicle / Rental Title'}
                  </label>
                  <input 
                    type="text" 
                    value={serviceFormData.title} 
                    onChange={e => setServiceFormData({ ...serviceFormData, title: e.target.value })}
                    required
                    placeholder={serviceFormData.serviceType === 'Flight' ? 'e.g. Indigo 6E-204' : serviceFormData.serviceType === 'Bus' ? 'e.g. Volvo AC Sleeper' : 'e.g. Mercedes E-Class'}
                  />
                </div>

                <div className="form-group">
                  <label>Travel / Schedule Date</label>
                  <input 
                    type="date" 
                    min={new Date().toLocaleDateString('en-CA')}
                    value={serviceFormData.travelDate || ''} 
                    onChange={e => setServiceFormData({ ...serviceFormData, travelDate: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Origin City / Station</label>
                  <input 
                    type="text" 
                    value={serviceFormData.origin} 
                    onChange={e => setServiceFormData({ ...serviceFormData, origin: e.target.value })}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Destination City / Station</label>
                  <input 
                    type="text" 
                    value={serviceFormData.destination} 
                    onChange={e => setServiceFormData({ ...serviceFormData, destination: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Departure Time</label>
                  <input 
                    type="text" 
                    value={serviceFormData.departureTime} 
                    onChange={e => setServiceFormData({ ...serviceFormData, departureTime: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Arrival Time</label>
                  <input 
                    type="text" 
                    value={serviceFormData.arrivalTime} 
                    onChange={e => setServiceFormData({ ...serviceFormData, arrivalTime: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Total Seats Capacity</label>
                  <input 
                    type="number" 
                    min="1"
                    value={serviceFormData.seatsTotal} 
                    onChange={e => {
                      const total = parseInt(e.target.value, 10) || 0;
                      const bookedOnEdit = editingService
                        ? Math.max(0, Number(editingService.seatsTotal || 0) - Number(editingService.seatsAvailable ?? editingService.seatsTotal ?? 0))
                        : 0;
                      setServiceFormData(prev => ({
                        ...prev,
                        seatsTotal: total,
                        seatsAvailable: editingService ? Math.max(0, total - bookedOnEdit) : total
                      }));
                    }}
                  />
                </div>

                <div className="form-group">
                  <label>Available Seats</label>
                  <input 
                    type="number" 
                    min="0"
                    max={editingService ? (serviceFormData.seatsTotal || undefined) : undefined}
                    value={serviceFormData.seatsAvailable} 
                    onChange={e => {
                      const avail = parseInt(e.target.value, 10) || 0;
                      setServiceFormData(prev => ({
                        ...prev,
                        seatsAvailable: avail,
                        ...(!editingService ? { seatsTotal: avail } : {})
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Vehicle Name / Designation</label>
                  <input 
                    type="text" 
                    value={serviceFormData.vehicleName || ''} 
                    onChange={e => setServiceFormData({ ...serviceFormData, vehicleName: e.target.value })}
                    placeholder="e.g. Boeing 787 Dreamliner"
                  />
                </div>

                <div className="form-group">
                  <label>Vehicle Model / Make (PDF Table 12)</label>
                  <input 
                    type="text" 
                    value={serviceFormData.model || ''} 
                    onChange={e => setServiceFormData({ ...serviceFormData, model: e.target.value })}
                    placeholder="e.g. 787-9 Long-Range"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Vehicle Photo URL</label>
                <input 
                  type="text" 
                  value={serviceFormData.imageUrl || ''} 
                  onChange={e => setServiceFormData({ ...serviceFormData, imageUrl: e.target.value })}
                  placeholder="/destination-images/new-york.webp"
                />
              </div>
              </>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.5rem 0 1rem' }}>
                <input
                  type="checkbox"
                  id="svc-active-checkbox"
                  checked={serviceFormData.is_active !== false}
                  onChange={e => setServiceFormData({ ...serviceFormData, is_active: e.target.checked })}
                />
                <label htmlFor="svc-active-checkbox" style={{ margin: 0, cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}>
                  Active Vehicle / Route (Visible to travelers)
                </label>
              </div>

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowServiceModal(false)}>Cancel</button>
                <button type="submit" className="btn-save">Save Service Route</button>
              </div>
            </form>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default TransportDashboard;
