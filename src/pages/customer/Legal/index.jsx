import { useState } from 'react';
import { Link } from 'react-router-dom';
import './Legal.css';
import usePageTitle from '../../../hooks/usePageTitle';
import { getPrivacyPreferences, savePrivacyPreferences } from '../../../utils/privacy';

const CONTENT = {
  terms: {
    label: 'TRAVELSPHERE TERMS',
    title: 'Travel with clarity.',
    intro: 'These terms explain how TravelSphere works when you browse, request, and confirm travel services through our platform.',
    sections: [
      ['Eligibility & Account Use', 'You must be at least 18 years old to create an account or make a booking. You are responsible for keeping your sign-in credentials secure and providing accurate traveler details.'],
      ['Booking Requests & Confirmations', 'A request or demo checkout is subject to availability and partner confirmation. Prices, taxes, and inclusions are shown before you proceed to checkout.'],
      ['Partner Services', 'Hotels, transport providers, guides, and travel agents are independent partners. Their individual terms, availability, and cancellation policies apply to the service you choose.'],
      ['Changes, Cancellations & Refunds', 'Cancellation eligibility and refund timelines depend on the selected stay, fare, or package. Eligible active bookings may be cancelled from your Dashboard; contact Support for partner-assisted changes.'],
      ['Intellectual Property', 'All TravelSphere branding, interface design, curated copy, and custom software belong to TravelSphere or its licensors and may not be copied or redistributed without permission.'],
      ['Limitation of Liability & Force Majeure', 'TravelSphere is not liable for indirect or consequential losses, nor for delays, closures, or disruptions caused by weather, natural disasters, carrier actions, government restrictions, or other events outside our control.'],
      ['Dispute Resolution & Governing Law', 'We aim to resolve disputes amicably through our Support team first. Where unresolved, these terms are governed by applicable consumer-protection and commercial laws in the jurisdiction where TravelSphere operates.'],
      ['Legal Contact', 'Questions about these terms may be sent to support@travelsphere.com or submitted through our Support center.']
    ]
  },
  privacy: {
    label: 'TRAVELSPHERE PRIVACY & DATA RIGHTS',
    title: 'Your details, respected.',
    intro: 'TravelSphere respects your privacy and aligns with global privacy principles including CCPA/CPRA and GDPR. We never sell your personal information, and session replay recording is disabled by default.',
    sections: [
      ['Zero Session Replay Tracking by Default', 'TravelSphere enforces a zero-session-replay recording policy by default. Your keystrokes, form entries, pointer paths, and screen interactions are never recorded or sold to behavioral replay vendors.'],
      ['CCPA / CPRA Notice at Collection & Do Not Sell', 'Under the CCPA/CPRA, residents have the right to opt out of the sale or sharing of personal information. TravelSphere does not sell personal information for monetary or other consideration.'],
      ['Consumer Rights (Access, Correction, Deletion)', 'You may request access to, correction of, or deletion of your personal data at any time through our Support center or your Account dashboard.'],
      ['Data Retention & Storage', 'Account and booking records are retained only as long as needed to support your reservations, legal accounting obligations, and requested trip history. Local browser preferences (saved items, currency, demo sessions) remain on your device until cleared.'],
      ['Cookies & Local Storage', 'We use strictly essential cookies/local storage for authentication state, currency preferences, saved wishlists, and privacy choices. No third-party advertising trackers are enabled by default.'],
      ['Service Providers & Subprocessors', 'We rely on hosting, mapping (OpenStreetMap/Leaflet tiles), and typography (Google Fonts) providers solely to deliver the application. Each provider processes only standard request metadata required to serve content.'],
      ['Children’s Privacy (COPPA)', 'TravelSphere is not directed to children under 13, and we do not knowingly collect personal information from children without verified parental consent.'],
      ['Security Safeguards', 'We enforce industry-standard safeguards including HTTPS encryption in transit, Content Security Policy (CSP) headers, industry-standard salted password hashing, and role-based access control (RBAC).'],
      ['Privacy Officer Contact', 'For privacy requests or data-protection inquiries, contact privacy@travelsphere.com or submit a tracked ticket via Support.']
    ]
  }
};

export default function LegalPage({ type = 'terms' }) {
  usePageTitle(type === 'privacy' ? 'Privacy Policy' : 'Terms of Service');
  const content = CONTENT[type] || CONTENT.terms;
  const [prefs, setPrefs] = useState(() => getPrivacyPreferences());
  const [savedNotice, setSavedNotice] = useState(false);

  const togglePreference = (key) => {
    const updated = savePrivacyPreferences({ [key]: !prefs[key] });
    setPrefs(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="legal-page">
      <div className="legal-wrap">
        <span className="legal-eyebrow">{content.label}</span>
        <h1>{content.title}</h1>
        <p className="legal-intro">{content.intro}</p>
        <div className="legal-updated">Last updated · December 2026 · <Link to="/support" style={{ color: '#a3704c', fontWeight: 700 }}>Support Center</Link> · <Link to="/user-dashboard" style={{ color: '#a3704c', fontWeight: 700 }}>Account Dashboard</Link></div>

        {type === 'privacy' && (
          <div className="privacy-controls-card">
            <h3>Your CCPA & Privacy Preferences</h3>
            <p>Manage your privacy options below. Changes take effect immediately on this browser.</p>

            <div className="privacy-toggle-list">
              <div className="privacy-toggle-item">
                <div>
                  <strong>Do Not Sell or Share My Personal Information (CCPA)</strong>
                  <small>Enforces strict opt-out of third-party personal data sharing or advertising.</small>
                </div>
                <button
                  type="button"
                  className={`privacy-toggle-btn ${prefs.doNotSellOrShare ? 'active' : ''}`}
                  onClick={() => togglePreference('doNotSellOrShare')}
                  aria-pressed={prefs.doNotSellOrShare}
                >
                  {prefs.doNotSellOrShare ? 'Opted Out (Active)' : 'Allow Sharing'}
                </button>
              </div>

              <div className="privacy-toggle-item">
                <div>
                  <strong>Session Replay & Interaction Recording</strong>
                  <small>Disabled by default. Prevents recording of user interactions and form sessions.</small>
                </div>
                <button
                  type="button"
                  className={`privacy-toggle-btn ${!prefs.sessionReplayEnabled ? 'active' : ''}`}
                  onClick={() => togglePreference('sessionReplayEnabled')}
                  aria-pressed={!prefs.sessionReplayEnabled}
                >
                  {!prefs.sessionReplayEnabled ? 'Disabled (Protected)' : 'Enabled'}
                </button>
              </div>
            </div>

            {savedNotice && <div className="privacy-save-alert">Privacy preferences updated and saved.</div>}
          </div>
        )}

        <div className="legal-sections">
          {content.sections.map(([heading, text]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <p>{text}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
