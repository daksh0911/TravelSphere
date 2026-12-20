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
              <a href="https://facebook.com" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>
              </a>
              <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" aria-label="Twitter">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"></path></svg>
              </a>
              <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>
              </a>
              <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect x="2" y="9" width="4" height="12"></rect><circle cx="4" cy="4" r="2"></circle></svg>
              </a>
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
