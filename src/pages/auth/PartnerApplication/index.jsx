import { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../../services/api';
import usePageTitle from '../../../hooks/usePageTitle';
import { isValidPhoneNumber } from '../../../utils/countryPhoneConfig';
import '../Register/Register.css';

const PARTNER_ROLES = [
  ['HOTEL_MANAGER', 'Hotel Manager'],
  ['TRANSPORT_PROVIDER', 'Transport Provider'],
  ['TOUR_GUIDE', 'Tour Guide'],
  ['TRAVEL_AGENT', 'Travel Agent']
];

export default function PartnerApplicationPage() {
  usePageTitle('Partner Application');
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'HOTEL_MANAGER',
    businessName: '',
    licenseNumber: '',
    message: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const change = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  const submit = async event => {
    event.preventDefault();
    if (!isValidPhoneNumber(form.phone, { required: true })) {
      setError('Enter any phone number with 7 to 15 digits (e.g. 1234567890).');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.post('/partner-applications', form);
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not reach the application service. Your application was not saved; please try again when online.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="register-page-new">
      <header className="register-topbar">
        <Link to="/" className="register-brand"><span>TS</span> TravelSphere</Link>
        <div className="register-topbar-right"><Link to="/register">Traveler registration</Link></div>
      </header>
      <section className="register-form-side" style={{ maxWidth: 720, margin: '3rem auto', padding: '2rem' }}>
        <div className="register-form-head">
          <div>
            <span className="register-eyebrow dark">PARTNER ONBOARDING</span>
            <h1>Apply to work<br /><em>with TravelSphere.</em></h1>
          </div>
        </div>
        {error && <div className="register-message error" role="alert"><AlertCircle size={17} />{error}</div>}
        {submitted ? (
          <div className="register-message success" role="status">
            <CheckCircle2 size={18} />
            <span>Application submitted for review. It is pending approval; no account or access has been created.</span>
          </div>
        ) : (
          <form className="register-form-new" onSubmit={submit}>
            <label className="register-field"><span>Partner role</span>
              <select name="role" value={form.role} onChange={change} required>
                {PARTNER_ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="register-field"><span>Full name</span><input name="name" value={form.name} onChange={change} autoComplete="name" required maxLength={100} /></label>
            <label className="register-field"><span>Email</span><input type="email" name="email" value={form.email} onChange={change} autoComplete="email" required maxLength={254} /></label>
            <label className="register-field"><span>Phone</span><input type="tel" name="phone" value={form.phone} onChange={change} autoComplete="tel" placeholder="1234567890" required maxLength={40} /></label>
            <label className="register-field"><span>Business / organization name</span><input name="businessName" value={form.businessName} onChange={change} required maxLength={150} /></label>
            <label className="register-field"><span>License number {form.role === 'TRAVEL_AGENT' ? '(required)' : '(optional)'}</span><input name="licenseNumber" value={form.licenseNumber} onChange={change} required={form.role === 'TRAVEL_AGENT'} maxLength={100} /></label>
            <label className="register-field"><span>Additional details</span><textarea name="message" value={form.message} onChange={change} rows={4} maxLength={2000} /></label>
            <button className="register-submit-new" type="submit" disabled={loading}>
              {loading ? 'Submitting application…' : <>Submit for review <ArrowRight size={17} /></>}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
