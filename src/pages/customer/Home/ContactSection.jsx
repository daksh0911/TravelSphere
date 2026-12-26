import { useRef, useState } from 'react';
import { 
  Mail, 
  Phone, 
  MapPin, 
  Clock, 
  MessageSquare, 
  User, 
  Calendar, 
  ArrowRight, 
  Send, 
  Compass, 
  HelpCircle, 
  AlertCircle,
  Hotel, 
  Car, 
  CreditCard, 
  Navigation,
  CheckCircle2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../../services/api';
import './ContactSection.css';
import SmartImage from '../../../components/common/SmartImage';

const ContactSection = () => {
  // Form State
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    inquiryType: '',
    subject: '',
    message: '',
    agreeTerms: false
  });

  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [errors, setErrors] = useState({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  const fullNameRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const inquiryTypeRef = useRef(null);
  const subjectRef = useRef(null);
  const messageRef = useRef(null);
  const consentRef = useRef(null);
  const summaryRef = useRef(null);

  const FIELD_REFS = {
    fullName: fullNameRef,
    email: emailRef,
    phone: phoneRef,
    inquiryType: inquiryTypeRef,
    subject: subjectRef,
    message: messageRef,
    agreeTerms: consentRef
  };

  const FIELD_LABELS = {
    fullName: 'Full Name',
    email: 'Email Address',
    phone: 'Phone Number',
    inquiryType: 'Inquiry Type',
    subject: 'Subject',
    message: 'Message',
    agreeTerms: 'Privacy Policy Consent'
  };

  const validateFields = (data) => {
    const next = {};
    if (!data.fullName.trim()) {
      next.fullName = 'Enter your full name.';
    } else if (data.fullName.trim().length < 2) {
      next.fullName = 'Full name must be at least 2 characters.';
    }
    if (!data.email.trim()) {
      next.email = 'Enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      next.email = 'Enter a valid email address.';
    }
    if (data.phone.trim() && data.phone.replace(/\D/g, '').length < 7) {
      next.phone = 'Enter a phone number with at least 7 digits.';
    }
    if (!data.inquiryType) {
      next.inquiryType = 'Choose an inquiry topic.';
    }
    if (!data.subject.trim()) {
      next.subject = 'Choose or enter a subject.';
    }
    if (!data.message.trim()) {
      next.message = 'Describe how we can help.';
    } else if (data.message.trim().length < 10) {
      next.message = 'Include at least 10 characters so we can help properly.';
    }
    if (!data.agreeTerms) {
      next.agreeTerms = 'Accept the Privacy Policy to submit your message.';
    }
    return next;
  };

  const isFormReady = Object.keys(validateFields(formData)).length === 0;

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextData = { ...formData, [name]: type === 'checkbox' ? checked : value };
    setFormData(nextData);
    if (hasAttemptedSubmit) {
      setErrors(validateFields(nextData));
    } else if (errors[name]) {
      setErrors(prev => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
    }
  };

  const [submitError, setSubmitError] = useState(false);

  const saveContactLocally = (subjectLine) => {
    try {
      const existing = JSON.parse(localStorage.getItem('ts_admin_contacts') || '[]');
      const record = {
        id: Date.now(),
        name: formData.fullName.trim(),
        email: formData.email.trim(),
        subject: subjectLine,
        message: formData.message.trim(),
        is_read: 0,
        replied_at: null,
        reply: '',
        created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
      };
      localStorage.setItem('ts_admin_contacts', JSON.stringify([record, ...(Array.isArray(existing) ? existing : [])]));
      return true;
    } catch {
      return false;
    }
  };

  const resetFormFields = () => {
    setFormData({
      fullName: '',
      email: '',
      phone: '',
      inquiryType: '',
      subject: '',
      message: '',
      agreeTerms: false
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    const nextErrors = validateFields(formData);
    setErrors(nextErrors);
    const errorKeys = Object.keys(nextErrors);
    if (errorKeys.length > 0) {
      const firstKey = ['fullName', 'email', 'phone', 'inquiryType', 'subject', 'message', 'agreeTerms'].find(k => nextErrors[k]);
      requestAnimationFrame(() => {
        if (firstKey && FIELD_REFS[firstKey]?.current) {
          FIELD_REFS[firstKey].current.focus();
        } else {
          summaryRef.current?.focus();
        }
      });
      return;
    }

    setSubmitting(true);
    setSubmitMessage('');
    setSubmitError(false);
    const subjectLine = formData.subject || `${formData.inquiryType || 'General'} Inquiry (${formData.phone || 'No phone'})`;
    try {
      const { data } = await api.post('/contact', {
        name: formData.fullName,
        email: formData.email,
        subject: subjectLine,
        message: formData.message
      }, { timeout: 15000 });
      if (data?.success) {
        setSubmitted(true);
        setSubmitMessage('Message sent successfully! Our travel team will contact you shortly.');
        resetFormFields();
      } else {
        const savedLocal = saveContactLocally(subjectLine);
        if (savedLocal) resetFormFields();
        setSubmitError(false);
        setSubmitMessage(
          savedLocal
            ? 'Thank you — your message has been saved on this device. For immediate assistance, email support@travelsphere.com.'
            : (data?.message || 'Unable to send your message right now. Please email support@travelsphere.com directly.')
        );
      }
    } catch {
      const savedLocal = saveContactLocally(subjectLine);
      if (savedLocal) resetFormFields();
      setSubmitError(!savedLocal);
      setSubmitMessage(
        savedLocal
          ? 'Thank you — your message has been saved on this device. For immediate assistance, email support@travelsphere.com.'
          : 'Message could not be delivered right now because the messaging service is unavailable. Please email support@travelsphere.com directly.'
      );
    } finally {
      setSubmitting(false);
      setTimeout(() => {
        setSubmitted(false);
        setSubmitError(false);
        setSubmitMessage('');
      }, 7000);
    }
  };

  const handleReset = () => {
    setFormData({
      fullName: '',
      email: '',
      phone: '',
      inquiryType: '',
      subject: '',
      message: '',
      agreeTerms: false
    });
    setSubmitted(false);
    setErrors({});
    setHasAttemptedSubmit(false);
    setSubmitMessage('');
    setSubmitError(false);
  };

  return (
    <section className="contact-section">
      
      {/* Top Hero Banner */}
      <div 
        className="contact-hero-banner"
        style={{ 
          backgroundImage: `url("./destination-images/ladakh.webp")`
        }}
      >
        <div className="contact-hero-overlay"></div>
        <div className="contact-hero-content">
          <div className="contact-hero-badge">
            <Mail size={14} />
            <span>GET IN TOUCH</span>
          </div>
          <h1 className="contact-hero-title">We're Here to Help You Travel Better</h1>
          <p className="contact-hero-desc">
            Have questions about bookings, destinations, hotels, or tour packages? Our travel experts are always ready to assist you in crafting the perfect journey.
          </p>
          <div className="contact-hero-actions">
            <Link to="/support" className="contact-btn-support">Contact Support</Link>
            <Link to="/packages" className="contact-btn-explore">Explore Packages</Link>
          </div>
        </div>
      </div>

      <div className="contact-container">

        {/* Top Contact Info Cards Row (5 Cards) */}
        <div className="contact-cards-row">
          
          {/* Card 1 */}
          <div className="info-card">
            <div className="info-icon-box">
              <MapPin size={22} />
            </div>
            <h4 className="info-card-title">Office Address</h4>
            <p className="info-card-text">
              123 Horizon Blvd, Suite 400<br />
              New York, NY 10001
            </p>
          </div>

          {/* Card 2 */}
          <div className="info-card">
            <div className="info-icon-box">
              <Phone size={22} />
            </div>
            <h4 className="info-card-title">Phone Number</h4>
            <p className="info-card-text">
              <a href="tel:+1800872835" style={{ color: 'inherit', whiteSpace: 'nowrap' }}>+1 800 TRAVEL</a><br />
              <a href="tel:+919825388470" style={{ color: 'inherit', whiteSpace: 'nowrap' }}>+91 9825388470</a> (International)
            </p>
          </div>

          {/* Card 3 */}
          <div className="info-card">
            <div className="info-icon-box orange">
              <Mail size={22} />
            </div>
            <h4 className="info-card-title">Email Address</h4>
            <p className="info-card-text">
              <a href="mailto:hello@travelsphere.com" style={{ color: 'inherit' }}>hello@travelsphere.com</a><br />
              <a href="mailto:support@travelsphere.com" style={{ color: 'inherit' }}>support@travelsphere.com</a>
            </p>
          </div>

          {/* Card 4 */}
          <div className="info-card">
            <div className="info-icon-box">
              <Clock size={22} />
            </div>
            <h4 className="info-card-title">Business Hours</h4>
            <p className="info-card-text">
              Mon - Fri: 9AM - 8PM EST<br />
              Sat - Sun: 10AM - 4PM EST
            </p>
          </div>

          {/* Card 5 */}
          <div className="info-card">
            <div className="info-icon-box">
              <MessageSquare size={22} />
            </div>
            <h4 className="info-card-title">Live Chat</h4>
            <p className="info-card-text">
              Available 24/7 for<br />
              premium members
            </p>
          </div>

        </div>

        {/* Main Split Grid (Form Left, Guides & Map Right) */}
        <div className="contact-main-grid">

          {/* Left Column: Form */}
          <div className="contact-form-card">
            <div className="form-header">
              <h3 className="form-title">Send us a Message</h3>
              <p className="form-subtitle">Fill out the form below and we'll get back to you within 24 hours.</p>
            </div>

            {submitted && (
              <div className="submit-success-alert">
                <CheckCircle2 size={18} />
                <span>Thank you! Your message has been sent successfully. We will contact you shortly.</span>
              </div>
            )}

            <form className="contact-form" onSubmit={handleSubmit} noValidate>

              {Object.keys(errors).length > 0 && (
                <div
                  ref={summaryRef}
                  role="alert"
                  tabIndex={-1}
                  className="contact-error-summary"
                  style={{
                    marginBottom: '1rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: '0.85rem'
                  }}
                >
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.35rem' }}>
                    <AlertCircle size={16} aria-hidden="true" /> Please fix {Object.keys(errors).length} {Object.keys(errors).length === 1 ? 'issue' : 'issues'} before sending:
                  </strong>
                  <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '2px' }}>
                    {Object.entries(errors).map(([key, msg]) => (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => FIELD_REFS[key]?.current?.focus()}
                          style={{ background: 'none', border: 'none', padding: 0, color: '#991b1b', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', textAlign: 'left' }}
                        >
                          {FIELD_LABELS[key] || key}: {msg}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              
              {/* Row 1: Full Name & Email */}
              <div className="form-row-2col">
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-full-name">FULL NAME *</label>
                  <div className="form-input-wrap">
                    <User size={18} className="form-icon" aria-hidden="true" />
                    <input 
                      ref={fullNameRef}
                      id="contact-full-name"
                      type="text"
                      name="fullName"
                      placeholder="John Doe"
                      autoComplete="name"
                      className="form-input"
                      value={formData.fullName}
                      onChange={handleInputChange}
                      aria-invalid={Boolean(errors.fullName)}
                      aria-describedby={errors.fullName ? 'contact-full-name-error' : undefined}
                      required
                    />
                  </div>
                  {errors.fullName && <small id="contact-full-name-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.fullName}</small>}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="contact-email">EMAIL ADDRESS *</label>
                  <div className="form-input-wrap">
                    <Mail size={18} className="form-icon" aria-hidden="true" />
                    <input 
                      ref={emailRef}
                      id="contact-email"
                      type="email"
                      name="email"
                      placeholder="john@example.com"
                      autoComplete="email"
                      className="form-input"
                      value={formData.email}
                      onChange={handleInputChange}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'contact-email-error' : undefined}
                      required
                    />
                  </div>
                  {errors.email && <small id="contact-email-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.email}</small>}
                </div>
              </div>

              {/* Row 2: Phone & Inquiry Type */}
              <div className="form-row-2col">
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-phone">PHONE NUMBER</label>
                  <div className="form-input-wrap">
                    <Phone size={18} className="form-icon" aria-hidden="true" />
                    <input 
                      ref={phoneRef}
                      id="contact-phone"
                      type="tel"
                      name="phone"
                      placeholder="+1 (555) 000-0000"
                      autoComplete="tel"
                      className="form-input"
                      value={formData.phone}
                      onChange={handleInputChange}
                      aria-invalid={Boolean(errors.phone)}
                      aria-describedby={errors.phone ? 'contact-phone-error' : undefined}
                    />
                  </div>
                  {errors.phone && <small id="contact-phone-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.phone}</small>}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="contact-inquiry-type">INQUIRY TYPE *</label>
                  <div className="form-input-wrap">
                    <Compass size={18} className="form-icon" aria-hidden="true" />
                    <select 
                      ref={inquiryTypeRef}
                      id="contact-inquiry-type"
                      name="inquiryType"
                      className="form-select"
                      value={formData.inquiryType}
                      onChange={handleInputChange}
                      aria-invalid={Boolean(errors.inquiryType)}
                      aria-describedby={errors.inquiryType ? 'contact-inquiry-type-error' : undefined}
                      required
                    >
                      <option value="">Select a topic</option>
                      <option value="general">General Inquiry</option>
                      <option value="booking">Booking & Reservation</option>
                      <option value="tour">Custom Tour Package</option>
                      <option value="hotel">Hotel Accommodation</option>
                      <option value="vehicle">Vehicle Rental</option>
                      <option value="cancellation">Cancellation & Refund</option>
                    </select>
                  </div>
                  {errors.inquiryType && <small id="contact-inquiry-type-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.inquiryType}</small>}
                </div>
              </div>

              {/* Subject */}
              <div className="form-group">
                <label className="form-label" htmlFor="contact-subject">SUBJECT *</label>
                <div className="form-input-wrap">
                  <HelpCircle size={18} className="form-icon" aria-hidden="true" />
                  <input 
                    ref={subjectRef}
                    id="contact-subject"
                    type="text"
                    name="subject"
                    placeholder="Brief summary of your request"
                    className="form-input"
                    value={formData.subject}
                    onChange={handleInputChange}
                    aria-invalid={Boolean(errors.subject)}
                    aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                    required
                  />
                </div>
                {errors.subject && <small id="contact-subject-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.subject}</small>}
              </div>

              {/* Message */}
              <div className="form-group">
                <label className="form-label" htmlFor="contact-message">MESSAGE *</label>
                <div className="form-input-wrap" style={{ alignItems: 'flex-start' }}>
                  <MessageSquare size={18} className="form-icon" style={{ marginTop: '0.4rem' }} aria-hidden="true" />
                  <textarea 
                    ref={messageRef}
                    id="contact-message"
                    name="message"
                    placeholder="Please provide as much detail as possible..."
                    className="form-textarea"
                    rows="4"
                    value={formData.message}
                    onChange={handleInputChange}
                    aria-invalid={Boolean(errors.message)}
                    aria-describedby={errors.message ? 'contact-message-error' : undefined}
                    required
                  ></textarea>
                </div>
                {errors.message && <small id="contact-message-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.message}</small>}
              </div>

              {/* Privacy Consent Checkbox */}
              <div className="form-group">
                <div className={`checkbox-row ${formData.agreeTerms ? 'checked' : ''}`} style={{ cursor: 'default' }}>
                  <input
                    ref={consentRef}
                    id="contact-consent"
                    name="agreeTerms"
                    type="checkbox"
                    checked={formData.agreeTerms}
                    onChange={handleInputChange}
                    aria-invalid={Boolean(errors.agreeTerms)}
                    aria-describedby={errors.agreeTerms ? 'contact-consent-error' : undefined}
                    required
                    style={{ width: '18px', height: '18px', accentColor: '#a3704c', flexShrink: 0, cursor: 'pointer', marginTop: '2px' }}
                  />
                  <label htmlFor="contact-consent" className="checkbox-text" style={{ cursor: 'pointer' }}>
                    I agree to the <Link to="/privacy">Privacy Policy</Link> and consent to having my data processed to respond to this inquiry.
                  </label>
                </div>
                {errors.agreeTerms && <small id="contact-consent-error" role="alert" style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>{errors.agreeTerms}</small>}
              </div>

              {/* Action Buttons */}
              <div className="form-actions-row">
                <button
                  type="submit"
                  className="send-msg-btn"
                  disabled={submitting}
                  aria-disabled={!isFormReady || submitting}
                  style={!isFormReady && !submitting ? { opacity: 0.72 } : undefined}
                >
                  <Send size={16} aria-hidden="true" />
                  <span>{submitting ? 'Sending...' : 'Send Message'}</span>
                </button>
                <button type="button" className="reset-form-btn" onClick={handleReset}>
                  Reset
                </button>
              </div>

              {submitMessage && (
                <div
                  role={submitError ? 'alert' : 'status'}
                  style={{
                    marginTop: '1rem',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    background: submitError ? '#fef2f2' : '#ecfdf5',
                    border: submitError ? '1px solid #fecaca' : '1px solid #a7f3d0',
                    color: submitError ? '#991b1b' : '#065f46',
                    fontSize: '0.875rem',
                    fontWeight: 600
                  }}
                >
                  {submitMessage}
                </div>
              )}

            </form>
          </div>

          {/* Right Column: Guides & Map */}
          <div className="contact-right-col">
            
            {/* Quick Help Guides */}
            <div className="quick-guides-section">
              <div className="quick-guides-header">
                <HelpCircle size={20} color="#1d6bf3" />
                <span>Quick Help Guides</span>
              </div>

              <div className="guides-grid">
                
                {/* Guide 1 */}
                <div className="guide-card">
                  <div className="guide-icon-box">
                    <Calendar size={20} />
                  </div>
                  <h4 className="guide-title">Booking Support</h4>
                  <Link to="/faq" className="guide-link">
                    <span>Learn more</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>

                {/* Guide 2 */}
                <div className="guide-card">
                  <div className="guide-icon-box">
                    <Hotel size={20} />
                  </div>
                  <h4 className="guide-title">Hotel Assistance</h4>
                  <Link to="/faq" className="guide-link">
                    <span>Learn more</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>

                {/* Guide 3 */}
                <div className="guide-card">
                  <div className="guide-icon-box">
                    <Car size={20} />
                  </div>
                  <h4 className="guide-title">Vehicle Rentals</h4>
                  <Link to="/faq" className="guide-link">
                    <span>Learn more</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>

                {/* Guide 4 */}
                <div className="guide-card">
                  <div className="guide-icon-box">
                    <CreditCard size={20} />
                  </div>
                  <h4 className="guide-title">Payment Help</h4>
                  <Link to="/faq" className="guide-link">
                    <span>Learn more</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>

              </div>
            </div>

            {/* Head Office Visual Card */}
            <div className="map-card-box">
              <div className="map-img-wrapper">
                <SmartImage 
                  src="/destination-images/new-york.webp" 
                  alt="TravelSphere Global Headquarters - New York, NY" 
                  className="map-img"
                  loading="lazy"
                />
              </div>
              <div className="map-content">
                <div>
                  <h4 className="map-title">Head Office</h4>
                  <p className="map-address">
                    123 Horizon Blvd, Suite 400<br />
                    New York, NY 10001, United States
                  </p>
                </div>
                <a
                  href="https://www.google.com/maps/search/?api=1&query=New+York+NY+10001"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="get-directions-btn"
                  style={{ textDecoration: 'none' }}
                >
                  <Navigation size={16} />
                  <span>Get Directions</span>
                </a>
              </div>
            </div>

          </div>

        </div>

        {/* Call To Action Banner ("Let's Plan Your Next Adventure Together") */}
        <div className="adventure-cta-banner">
          <h3 className="adventure-cta-title">Let's Plan Your Next Adventure Together</h3>
          <p className="adventure-cta-desc">
            Ready to turn your travel dreams into reality? Connect with our experts today and start building the itinerary of a lifetime.
          </p>
          <div className="adventure-cta-actions">
            <Link to="/packages" className="adventure-btn-primary">Book a Tour Now</Link>
            <Link to="/destinations" className="adventure-btn-secondary">Browse Destinations</Link>
          </div>
        </div>

      </div>
    </section>
  );
};

export default ContactSection;
