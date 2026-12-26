import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';
import Button from '../common/Button';
import './Footer.css';

const Footer = () => {
  const [subscribed, setSubscribed] = useState(false);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email || !consent) return;
    try {
      localStorage.setItem('ts_newsletter_preference', JSON.stringify({ email: email.trim(), consent: true, savedAt: new Date().toISOString() }));
    } catch { /* storage unavailable */ }
    setSubscribed(true);
    setEmail('');
    setConsent(false);
    setTimeout(() => setSubscribed(false), 6000);
  };

  return (
    <footer className="footer">
      <div className="container">
        {/* Newsletter Section */}
        <div className="newsletter-section">
          <div className="newsletter-content">
            <div className="newsletter-icon">
              <Mail size={32} color="var(--color-primary)" />
            </div>
            <h3>Travel ideas, once a week.</h3>
            <p>Hand-picked destinations, seasonal tips, and planning updates. No spam.</p>
            {subscribed ? (
              <div style={{ background: 'rgba(34, 197, 94, 0.12)', border: '1px solid rgba(34, 197, 94, 0.35)', color: '#15803d', padding: '0.75rem 1.25rem', borderRadius: '14px', fontWeight: 600, fontSize: '0.88rem', margin: '1rem auto', maxWidth: '480px' }}>
                ✓ Preference saved in this browser. Live email delivery is not connected yet.
              </div>
            ) : (
              <form className="newsletter-form-wrap" onSubmit={handleSubscribe}>
                <div className="newsletter-form">
                  <input 
                    type="email" 
                    placeholder="Enter your email address" 
                    aria-label="Email address for travel newsletter"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required 
                  />
                  <Button type="submit" variant="primary" disabled={!consent}>Subscribe</Button>
                </div>
                <label className="newsletter-consent">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    required
                  />
                  <span>I agree to receive emails from TravelSphere. I can unsubscribe anytime.</span>
                </label>
                {!consent && (
                  <p className="newsletter-disclaimer" style={{ marginTop: '0.35rem', color: '#64748b' }}>
                    Tick the consent box above to enable Subscribe.
                  </p>
                )}
              </form>
            )}
            <p className="newsletter-disclaimer">We respect your privacy. Unsubscribe at any time.</p>
          </div>
        </div>

        {/* Main Footer Links */}
        <div className="footer-links-grid">
          <div className="footer-col">
            <div className="footer-logo">
              <span className="logo-icon">TS</span>
              <span className="logo-text">TravelSphere</span>
            </div>
            <p className="footer-description">
              Your gateway to discover and explore the globe. Experience the world with comfort and reliability.
            </p>
            <div className="social-links">
              <Link to="/contact" style={{ width: 'auto', padding: '0 0.75rem', fontSize: '0.78rem', fontWeight: 600, borderRadius: '9999px', textDecoration: 'none' }}>Contact Concierge</Link>
              <Link to="/support" style={{ width: 'auto', padding: '0 0.75rem', fontSize: '0.78rem', fontWeight: 600, borderRadius: '9999px', textDecoration: 'none' }}>Help Center</Link>
            </div>
          </div>
          
          <div className="footer-col">
            <h4>Quick Links</h4>
            <ul>
              <li><Link to="/about">About Us</Link></li>
              <li><Link to="/contact">Contact Us</Link></li>
              <li><Link to="/support">FAQs &amp; Support</Link></li>
              <li><Link to="/terms">Terms of Service</Link></li>
              <li><Link to="/privacy">Privacy Policy</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Destinations</h4>
            <ul>
              <li><Link to="/destinations?region=Europe">Europe Tours</Link></li>
              <li><Link to="/destinations?region=Asia">Asia Adventures</Link></li>
              <li><Link to="/destinations?region=Indian%20Ocean">Indian Ocean</Link></li>
              <li><Link to="/destinations?region=North%20America">North America</Link></li>
              <li><Link to="/destinations?region=Africa">Africa Safaris</Link></li>
              <li><Link to="/destinations?region=Oceania">Australia Tours</Link></li>
              <li><Link to="/destinations">All destinations</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Contact Us</h4>
            <ul className="contact-info">
              <li><Mail size={16} /> <a href="mailto:hello@travelsphere.com" style={{ color: 'inherit', textDecoration: 'none' }}>hello@travelsphere.com</a></li>
              <li><Phone size={16} /> <span><a href="tel:+1800872835" style={{ color: 'inherit', textDecoration: 'none' }}>+1 800 TRAVEL</a> / <a href="tel:+919825388470" style={{ color: 'inherit', textDecoration: 'none' }}>+91 9825388470</a></span></li>
              <li><MapPin size={16} /> 123 Horizon Blvd, Suite 400, New York, NY 10001</li>
            </ul>
          </div>
        </div>

        {/* Accepted Payments Strip */}
        <div className="footer-payments-row" aria-label="Supported checkout payment methods">
          <span className="footer-payments-label">Supported checkout methods:</span>
          <div className="footer-payment-pills">
            <span>Visa</span>
            <span>Mastercard</span>
            <span>UPI</span>
            <span>Net Banking</span>
            <span>Wallet</span>
          </div>
        </div>

        {/* Footer Bottom */}
        <div className="footer-bottom">
          <p>&copy; {new Date().getFullYear()} TravelSphere. All rights reserved.</p>
          <div className="footer-bottom-links">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
