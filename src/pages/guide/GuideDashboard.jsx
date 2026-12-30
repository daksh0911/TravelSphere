import { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { 
  MapPin, 
  Calendar, 
  UserCheck, 
  DollarSign, 
  CheckCircle, 
  Edit, 
  Clock, 
  Phone, 
  Globe, 
  Award,
  Check,
  X
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useCurrency } from '../../context/useCurrency';
import dashboardService from '../../services/dashboardDataService';
import { isServerAuthenticated } from '../../services/api';
import './GuideDashboard.css';
import SmartImage from '../../components/common/SmartImage';
import DashboardNavbar from '../../components/common/DashboardNavbar';

const GuideDashboard = () => {
  const { user, logout } = useAuth();
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('requests');
  const initialGuideData = useMemo(() => {
    if (isServerAuthenticated()) return { profile: {}, requests: [] };
    return dashboardService.getGuideDataSync ? dashboardService.getGuideDataSync() : { profile: {}, requests: [] };
  }, []);
  const [profile, setProfile] = useState(initialGuideData.profile || {});
  const [requests, setRequests] = useState(initialGuideData.requests || []);
  const [loading, setLoading] = useState(() => isServerAuthenticated());
  const [loadError, setLoadError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Profile Edit modal state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileFormData, setProfileFormData] = useState({});
  const [selectedCustomerTour, setSelectedCustomerTour] = useState(null);

  const buildDefault14Days = useCallback((overrides = {}) => {
    const dates = {};
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const key = d.toISOString().split('T')[0];
      dates[key] = overrides[key] || 'Available';
    }
    return dates;
  }, []);

  // Date-by-Date Availability State (persisted in TiDB guide_date_availability)
  const [dateAvailability, setDateAvailability] = useState(() => buildDefault14Days());

  const loadGuideData = useCallback(async () => {
    setLoadError('');
    try {
      const res = await dashboardService.getGuideData();
      setProfile(res.profile);
      setRequests(res.requests);
      setProfileFormData(res.profile);
      if (res.dateAvailability) {
        setDateAvailability(buildDefault14Days(res.dateAvailability));
      }
    } catch (err) {
      console.error('Failed to load guide data:', err);
      setLoadError(err.response?.data?.message || err.message || 'Unable to load live guide portal data. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [buildDefault14Days]);

  useEffect(() => {
    const role = (user?.role || '').toUpperCase();
    if (!user || (role !== 'TOUR_GUIDE' && role !== 'ADMIN' && role !== 'SUPER_ADMIN')) {
      navigate('/login');
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load; state is set after the awaited request
    loadGuideData();
  }, [user, navigate, loadGuideData]);

  const handleToggleDateAvail = async (dateKey) => {
    const nextStatus = dateAvailability[dateKey] === 'Available' ? 'Blocked' : 'Available';
    const prev = dateAvailability;
    setDateAvailability({ ...prev, [dateKey]: nextStatus });
    try {
      const serverDates = await dashboardService.saveGuideAvailability({ date: dateKey, status: nextStatus });
      setDateAvailability(buildDefault14Days({ ...prev, [dateKey]: nextStatus, ...serverDates }));
      setActionMsg(`Availability for ${dateKey} saved as ${nextStatus}.`);
    } catch (error) {
      setDateAvailability(prev);
      setActionMsg(error.response?.data?.message || error.message || 'Could not update availability.');
    }
    setTimeout(() => setActionMsg(''), 2500);
  };

  const handleEditMeetingPoint = async (tourId, currentLoc) => {
    const newLoc = window.prompt('Enter new tour meeting point:', currentLoc);
    if (newLoc && newLoc.trim()) {
      try {
        await dashboardService.saveGuideArrangement(tourId, { meetingPoint: newLoc.trim() });
      } catch (error) {
        setActionMsg(error.response?.data?.message || 'Could not update tour.');
        return;
      }
      setRequests(prev => prev.map(r => r.id === tourId ? { ...r, location: newLoc.trim() } : r));
      setActionMsg(`Meeting point for tour #${tourId} updated.`);
      setTimeout(() => setActionMsg(''), 3000);
    }
  };

  const handleRescheduleTour = async (tourId, currentDate) => {
    const newDate = window.prompt('Enter rescheduled tour date (YYYY-MM-DD):', currentDate);
    if (newDate && newDate.trim()) {
      try {
        await dashboardService.saveGuideArrangement(tourId, { tourDate: newDate.trim() });
      } catch (error) {
        setActionMsg(error.response?.data?.message || 'Could not update tour.');
        return;
      }
      setRequests(prev => prev.map(r => r.id === tourId ? { ...r, requestDate: newDate.trim() } : r));
      setActionMsg(`Tour #${tourId} rescheduled to ${newDate.trim()}.`);
      setTimeout(() => setActionMsg(''), 3000);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleaned = {
      ...profileFormData,
      languages: String(profileFormData.languages || '').split(',').map(s => s.trim()).filter(Boolean),
      hourlyRate: Math.max(1, parseFloat(profileFormData.hourlyRate) || 60),
      dailyRate: Math.max(1, parseFloat(profileFormData.dailyRate) || 350),
      avatarUrl: String(profileFormData.avatarUrl || '').trim() || '/guide-avatar.svg',
    };
    try {
      await dashboardService.saveGuideProfile(cleaned);
      setProfile(cleaned);
      setProfileFormData(cleaned);
      setShowProfileModal(false);
      setActionMsg('Tour Guide Profile & Rates saved to database!');
    } catch (err) {
      setActionMsg(err.response?.data?.message || 'Could not save guide profile. Please try again.');
    }
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleQuickAvailabilityStatus = async (newStatus) => {
    const updatedProfile = { ...profile, status: newStatus };
    try {
      await dashboardService.saveGuideProfile(updatedProfile, true);
    } catch (error) {
      setActionMsg(error.response?.data?.message || 'Could not save availability.');
      return;
    }
    setProfile(updatedProfile);
    setProfileFormData(updatedProfile);
    setActionMsg(`Guide availability status updated to "${newStatus}".`);
    setTimeout(() => setActionMsg(''), 3000);
  };

  const handleSetAllDatesStatus = async (targetStatus) => {
    const prev = dateAvailability;
    const updated = {};
    Object.keys(prev).forEach(k => {
      updated[k] = targetStatus;
    });
    setDateAvailability(updated);
    try {
      const serverDates = await dashboardService.saveGuideAvailability({ dates: updated });
      setDateAvailability(buildDefault14Days({ ...updated, ...serverDates }));
      setActionMsg(`All upcoming 14 days saved as ${targetStatus}.`);
    } catch (error) {
      setDateAvailability(prev);
      setActionMsg(error.response?.data?.message || error.message || 'Could not update availability dates.');
    }
    setTimeout(() => setActionMsg(''), 2500);
  };

  const handleRequestStatus = async (requestId, status) => {
    try {
      await dashboardService.updateGuideRequestStatus(requestId, status);
    } catch (error) {
      setActionMsg(error.response?.data?.message || 'Could not update tour request.');
      return;
    }
    setRequests(prev => prev.map(r => r.id === requestId ? { ...r, status } : r));
    setActionMsg(`Tour Request #${requestId} updated to ${status}`);
    setTimeout(() => setActionMsg(''), 3000);
  };

  const pendingRequests = requests.filter(r => String(r.status || '').toLowerCase() === 'pending');
  const acceptedTours = requests.filter(r => {
    const st = String(r.status || '').toLowerCase();
    return st === 'accepted' || st === 'completed';
  });

  return (
    <div className="guide-dashboard-container">
      {/* Unified Dashboard Navbar */}
      <DashboardNavbar
        brandIcon={Award}
        roleLabel="Tour Guide"
        title={profile.fullName || 'Marco Rossi'}
        userName={profile.fullName || 'Marco Rossi'}
        userInitials="TG"
        accentColor="#9a3412"
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={() => { logout(); navigate('/login'); }}
        sections={[
          { id: 'requests', icon: UserCheck, name: 'Tour Requests', badge: pendingRequests.length, alert: true },
          { id: 'schedules', icon: Calendar, name: `Schedules (${acceptedTours.length})` },
          { id: 'profile', icon: Award, name: 'Profile & Status' },
        ]}
      />

      {actionMsg && (
        <div className="guide-toast-message">
          <CheckCircle size={18} /> {actionMsg}
        </div>
      )}

      <div className="guide-content-area" role="main">
        {loading ? (
          <div className="guide-loading-state">
            <Clock size={32} className="spin-icon" />
            <p>Loading tour guide portal data...</p>
          </div>
        ) : loadError ? (
          <div className="guide-loading-state" role="alert" style={{ gap: '0.75rem' }}>
            <X size={32} color="#dc2626" />
            <p style={{ color: '#991b1b', fontWeight: 700, margin: 0 }}>{loadError}</p>
            <button
              type="button"
              onClick={() => { setLoading(true); loadGuideData(); }}
              style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', border: 'none', background: '#9a3412', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* TOUR REQUESTS TAB */}
            {activeTab === 'requests' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Incoming Customer Tour Requests</h3>
                    <p>Review customer booking requests, group sizes, and tour dates.</p>
                  </div>
                </div>

                <div className="requests-grid">
                  {requests.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '2rem 1.25rem', textAlign: 'center', color: '#475569' }}>
                      <strong style={{ display: 'block', fontSize: '1.05rem', color: '#0f172a', marginBottom: '0.35rem' }}>No incoming tour requests yet</strong>
                      <span style={{ fontSize: '0.88rem' }}>When travelers book guided tours assigned to your profile, requests will appear here automatically.</span>
                    </div>
                  )}
                  {requests.map(req => {
                    const normStatus = String(req.status || '').trim().toLowerCase();
                    const isPending = normStatus === 'pending';
                    const isAccepted = normStatus === 'accepted';
                    return (
                    <div key={req.id} className="request-card">
                      <div className="req-header">
                        <span className="req-id">#{req.id}</span>
                        <span className={`status-pill ${normStatus}`}>{req.status}</span>
                      </div>

                      <h4>{req.tourName}</h4>
                      <p className="req-location"><MapPin size={14} /> {req.location}</p>

                      <div className="req-customer-box">
                        <p><strong>Customer:</strong> {req.customerName}</p>
                        <p><Phone size={13} /> {req.phone || 'Not provided'}</p>
                        <p className="req-date-guests">
                          <span><strong>Date:</strong> {req.requestDate}</span>
                          <span><strong>Guests:</strong> {req.guests} Persons</span>
                        </p>
                        {req.specialNotes && (
                          <p><strong>Special Request:</strong> &quot;{req.specialNotes}&quot;</p>
                        )}
                      </div>

                      <div className="req-footer">
                        <div className="req-fee-bar">
                          <span className="req-fee-label">Guide Fee</span>
                          <strong className="req-fee-amount">{formatPrice(req.totalAmount)}</strong>
                        </div>
                        <div className="req-actions">
                          <button
                            type="button"
                            className="guide-act-btn details"
                            onClick={() => setSelectedCustomerTour(req)}
                          >
                            View Details
                          </button>
                          {isPending && (
                            <>
                              <button type="button" className="btn-accept" onClick={() => handleRequestStatus(req.id, 'Accepted')}>
                                <Check size={15} /> Accept
                              </button>
                              <button type="button" className="btn-reject" onClick={() => handleRequestStatus(req.id, 'Rejected')}>
                                <X size={15} /> Reject
                              </button>
                            </>
                          )}
                          {isAccepted && (
                            <button type="button" className="btn-reject" onClick={() => handleRequestStatus(req.id, 'Rejected')}>
                              <X size={15} /> Reject
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TOUR SCHEDULES TAB */}
            {activeTab === 'schedules' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Confirmed Tour Schedules & Customer Details</h3>
                    <p>Manage confirmed guided excursions, meeting points, and customer details.</p>
                  </div>
                </div>

                <div className="guide-table-container">
                  <table className="guide-table dashboard-records">
                    <thead>
                      <tr>
                        <th>Req Ref</th>
                        <th>Confirmed Tour Name</th>
                        <th>Meeting Location</th>
                        <th>Tour Date</th>
                        <th>Customer Contact</th>
                        <th>Group Size</th>
                        <th>Total Fee</th>
                        <th>Tour Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {acceptedTours.length === 0 ? (
                        <tr>
                          <td colSpan="9" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                            No confirmed or completed tours scheduled yet. Accept a tour request to see it here.
                          </td>
                        </tr>
                      ) : acceptedTours.map(t => {
                        const normStatus = String(t.status || '').trim().toLowerCase();
                        return (
                        <tr key={t.id}>
                          <td><strong>#{t.id}</strong></td>
                          <td data-label="Tour"><strong>{t.tourName}</strong></td>
                          <td data-label="Meeting point">{t.location}</td>
                          <td data-label="Date" className="guide-schedule-value">{t.requestDate}</td>
                          <td data-label="Customer">
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span>{t.customerName}</span>
                              <small style={{ color: '#64748b' }}>{t.phone || 'No phone'}</small>
                            </div>
                          </td>
                          <td data-label="Group size" className="guide-schedule-value">{t.guests} Guests</td>
                          <td data-label="Total fee" className="guide-schedule-value"><strong>{formatPrice(t.totalAmount)}</strong></td>
                          <td data-label="Status"><span className={`status-pill ${normStatus}`}>{t.status}</span></td>
                          <td>
                            <div className="guide-schedule-actions">
                              <button
                                type="button"
                                className="guide-act-btn details"
                                onClick={() => setSelectedCustomerTour(t)}
                                title="View full customer details"
                              >
                                Details
                              </button>
                              {normStatus === 'accepted' && (
                                <>
                                  <button
                                    type="button"
                                    className="guide-act-btn neutral"
                                    onClick={() => handleEditMeetingPoint(t.id, t.location)}
                                    title="Edit meeting location"
                                  >
                                    Meeting Point
                                  </button>
                                  <button
                                    type="button"
                                    className="guide-act-btn neutral"
                                    onClick={() => handleRescheduleTour(t.id, t.requestDate)}
                                    title="Reschedule tour date"
                                  >
                                    Reschedule
                                  </button>
                                  <button
                                    type="button"
                                    className="guide-act-btn complete"
                                    onClick={() => handleRequestStatus(t.id, 'Completed')}
                                  >
                                    Complete
                                  </button>
                                  <button
                                    type="button"
                                    className="guide-act-btn danger"
                                    onClick={() => handleRequestStatus(t.id, 'Cancelled')}
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* PROFILE & AVAILABILITY TAB */}
            {activeTab === 'profile' && (
              <div className="tab-pane">
                <div className="pane-header-row">
                  <div>
                    <h3>Guide Profile & Availability Management</h3>
                    <p>Update bio, languages spoken, hourly rate, and active availability status.</p>
                  </div>
                  <button className="btn-edit-profile" onClick={() => setShowProfileModal(true)}>
                    <Edit size={18} /> Edit Guide Profile
                  </button>
                </div>

                <div className="guide-profile-card">
                  <SmartImage
                    src={profile.avatarUrl || '/guide-avatar.svg'}
                    fallback="/guide-avatar.svg"
                    alt={profile.fullName || 'Tour guide'}
                    className="guide-avatar-img"
                    priority
                  />
                  <div className="guide-profile-info">
                    <div className="guide-badge-row">
                      <span className={`status-badge ${String(profile.status || 'Available').toLowerCase().replace(/\s+/g, '-')}`}>
                        {profile.status || 'Available'}
                      </span>
                      <span className="rating-pill">★ {profile.rating} Rating ({profile.completedTours} Tours Completed)</span>
                    </div>
                    <h2>{profile.fullName}</h2>
                    <p className="guide-location"><MapPin size={16} /> Base Location: {profile.city}</p>
                    <p className="guide-bio">{profile.bio}</p>

                    <div className="guide-meta-grid">
                      <div>
                        <span className="meta-label"><Globe size={14} /> Languages Spoken</span>
                        <div className="lang-tags">
                          {(profile.languages || []).map((lang, i) => (
                            <span key={i} className="lang-pill">{lang}</span>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="meta-label"><DollarSign size={14} /> Guide Rates</span>
                        <p className="rate-text"><strong>{formatPrice(profile.hourlyRate)}</strong> / hr • <strong>{formatPrice(profile.dailyRate)}</strong> / full day</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Date-by-Date Availability Calendar (PDF Table 10) */}
                <div className="guide-availability">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>📅 Availability Management & 14-Day Schedule</h4>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>Set your overall booking status or click any date below to toggle Available / Blocked.</p>
                    </div>
                    <div className="guide-availability-controls">
                      <select
                        aria-label="Availability status"
                        value={profile.status || 'Available'}
                        onChange={(e) => handleQuickAvailabilityStatus(e.target.value)}
                        style={{ padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700, background: '#f8fafc', color: '#0f172a' }}
                      >
                        <option value="Available">● Available for Booking</option>
                        <option value="On Tour">● On Tour</option>
                        <option value="Off Duty">● Off Duty</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSetAllDatesStatus('Available')}
                        style={{ padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#166534', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Mark All Available
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetAllDatesStatus('Blocked')}
                        style={{ padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Block All Dates
                      </button>
                    </div>
                  </div>

                  <div className="guide-availability-days">
                    {Object.entries(dateAvailability).map(([dateStr, status]) => (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => handleToggleDateAvail(dateStr)}
                        style={{
                          padding: '0.65rem 0.5rem',
                          borderRadius: '8px',
                          border: status === 'Available' ? '1px solid #bbf7d0' : '1px solid #fecaca',
                          background: status === 'Available' ? '#f0fdf4' : '#fef2f2',
                          color: status === 'Available' ? '#166534' : '#991b1b',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.2rem',
                          fontWeight: 600,
                          fontSize: '0.82rem'
                        }}
                      >
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{dateStr}</span>
                        <span>{status === 'Available' ? '● Available' : '✕ Blocked'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* EDIT PROFILE MODAL (Centered via Portal) */}
      {showProfileModal && createPortal(
        <div className="modal-overlay" data-lenis-prevent style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="guide-modal-card" data-lenis-prevent>
            <div className="guide-modal-header">
              <h3>Update Tour Guide Profile</h3>
              <button type="button" aria-label="Close profile editor" onClick={() => setShowProfileModal(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveProfile}>
              <div className="form-group">
                <label>Full Name</label>
                <input 
                  type="text" 
                  value={profileFormData.fullName || ''} 
                  onChange={e => setProfileFormData({ ...profileFormData, fullName: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label>Spoken Languages (PDF Table 11 - Comma-separated)</label>
                <input 
                  type="text" 
                  value={Array.isArray(profileFormData.languages) ? profileFormData.languages.join(', ') : (profileFormData.languages || '')} 
                  onChange={e => {
                    setProfileFormData({ ...profileFormData, languages: e.target.value });
                  }}
                  placeholder="e.g. English, Italian, German, French"
                />
              </div>

              <div className="form-group">
                <label>Availability Status</label>
                <select 
                  value={profileFormData.status || 'Available'} 
                  onChange={e => setProfileFormData({ ...profileFormData, status: e.target.value })}
                >
                  <option value="Available">Available for Booking</option>
                  <option value="On Tour">On Tour</option>
                  <option value="Off Duty">Off Duty</option>
                </select>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Hourly Rate ($)</label>
                  <input
                    type="number"
                    min="1"
                    value={profileFormData.hourlyRate ?? ''}
                    onChange={e => setProfileFormData({ ...profileFormData, hourlyRate: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Daily Rate ($)</label>
                  <input
                    type="number"
                    min="1"
                    value={profileFormData.dailyRate ?? ''}
                    onChange={e => setProfileFormData({ ...profileFormData, dailyRate: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Base City / Location (PDF Table 10)</label>
                  <input 
                    type="text" 
                    value={profileFormData.city || ''} 
                    onChange={e => setProfileFormData({ ...profileFormData, city: e.target.value })}
                    placeholder="e.g. Rome, Italy"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Profile Photo URL</label>
                  <input 
                    type="text" 
                    value={profileFormData.avatarUrl || ''} 
                    onChange={e => setProfileFormData({ ...profileFormData, avatarUrl: e.target.value })}
                    placeholder="/guide-images/marco.webp"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Guide Bio / Expertise</label>
                <input 
                  type="text" 
                  value={profileFormData.bio || ''} 
                  onChange={e => setProfileFormData({ ...profileFormData, bio: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowProfileModal(false)}>Cancel</button>
                <button type="submit" className="btn-save">Save Profile</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* CUSTOMER DETAILS MODAL */}
      {selectedCustomerTour && createPortal(
        <div className="modal-overlay" data-lenis-prevent onClick={() => setSelectedCustomerTour(null)} style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="guide-modal-card" data-lenis-prevent onClick={e => e.stopPropagation()}>
            <div className="guide-modal-header">
              <h3>Customer & Tour Details</h3>
              <button type="button" aria-label="Close customer details" onClick={() => setSelectedCustomerTour(null)}>
                <X size={20} />
              </button>
            </div>
            <div style={{ display: 'grid', gap: '0.75rem', fontSize: '0.9rem', color: '#334155' }}>
              <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <div><strong>Booking Ref:</strong> #{selectedCustomerTour.id}</div>
                <div><strong>Status:</strong> {selectedCustomerTour.status}</div>
                <div><strong>Customer Name:</strong> {selectedCustomerTour.customerName}</div>
                <div><strong>Phone Number:</strong> {selectedCustomerTour.phone || 'Not provided'}</div>
                {selectedCustomerTour.email && <div><strong>Email:</strong> {selectedCustomerTour.email}</div>}
              </div>
              <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <div><strong>Tour Name:</strong> {selectedCustomerTour.tourName}</div>
                <div><strong>Meeting Location:</strong> {selectedCustomerTour.location}</div>
                <div><strong>Tour Date:</strong> {selectedCustomerTour.requestDate}</div>
                <div><strong>Group Size:</strong> {selectedCustomerTour.guests} Guests</div>
                <div><strong>Guide Fee:</strong> {formatPrice(selectedCustomerTour.totalAmount)}</div>
              </div>
              <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fde68a' }}>
                <strong>Special Request / Notes:</strong>
                <p style={{ margin: '0.35rem 0 0', color: '#78350f' }}>{selectedCustomerTour.specialNotes || 'No special requests provided.'}</p>
              </div>
            </div>
            <div className="modal-actions" style={{ marginTop: '1.25rem' }}>
              <button type="button" className="btn-save" onClick={() => setSelectedCustomerTour(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default GuideDashboard;
