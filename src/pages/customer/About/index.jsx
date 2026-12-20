import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe, Users, Award, Heart, MapPin, Star, ArrowRight, Phone, Headphones, Clock3 } from 'lucide-react';
import './About.css';
import SmartImage from '../../../components/common/SmartImage';
import UrgentTravelLineModal from '../../../components/common/UrgentTravelLineModal';

import usePageTitle from '../../../hooks/usePageTitle';
const stats = [
  { value: '16', label: 'Curated Destinations' },
  { value: '16', label: 'Tour Packages' },
  { value: '17', label: 'Partner Stays' },
  { value: '24', label: 'Rental Vehicles' },
];

const team = [
  { name: 'Daksh', role: 'Founder & Journey Curator', initials: 'D' },
  { name: 'Hriday', role: 'Head of Travel Experiences', initials: 'H' },
  { name: 'Manav', role: 'Technology & Platform Lead', initials: 'M' },
  { name: 'Misha', role: 'Guest Experience Guide', initials: 'MS' },
  { name: 'Mahi', role: 'Destination Storyteller', initials: 'MH' },
];

const values = [
  { icon: <Globe size={26} />, title: 'Curated Reach', desc: '16 handpicked destinations across Asia, Europe, India, Africa, Oceania, and North America.' },
  { icon: <Heart size={26} />, title: 'Traveler-First', desc: 'Clear inclusions, live currency conversion across 6 currencies, and tracked support tickets.' },
  { icon: <Award size={26} />, title: 'Unified Platform', desc: 'Destinations, tour packages, stays, scheduled transit, and rental vehicles in one place.' },
  { icon: <Users size={26} />, title: 'Expert Planning', desc: 'Pair guided itineraries with AI trip planning tailored to your pace and budget.' },
];

const AboutPage = () => {
  usePageTitle('About Us');
  const [urgentLineOpen, setUrgentLineOpen] = useState(false);

  return (
    <div className="about-page">

      {/* Hero */}
      <div className="about-hero">
        <div className="about-hero-overlay" />
        <div className="about-hero-content">
          <div className="about-hero-badge">
            <Globe size={14} />
            <span>ABOUT US</span>
          </div>
          <h1 className="about-hero-title">We Make the World<br />Your Playground</h1>
          <p className="about-hero-desc">
            TravelSphere was founded with a single mission — to make extraordinary travel experiences accessible to everyone, everywhere.
          </p>
        </div>
      </div>

      <div className="about-container">

        {/* Stats */}
        <div className="about-stats-row">
          {stats.map((s, i) => (
            <div key={i} className="about-stat-card">
              <div className="about-stat-value">{s.value}</div>
              <div className="about-stat-label">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Story Section */}
        <div className="about-story-grid">
          <div className="about-story-text">
            <div className="about-section-badge">OUR STORY</div>
            <h2 className="about-section-title">One Workspace for Every Journey</h2>
            <p className="about-story-para">
              TravelSphere brings curated destinations, multi-day tour packages, boutique stays, scheduled flights, high-speed rail, and rental vehicles together in a single, transparent booking platform.
            </p>
            <p className="about-story-para">
              We believe planning should feel calm and clear — compare options side by side, switch across 6 currencies, generate custom day-by-day itineraries, and track every reservation from one dashboard.
            </p>
            <Link to="/packages" className="about-cta-btn" style={{ textDecoration: 'none' }}>
              <span>Explore Our Journeys</span>
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="about-story-img-wrap">
            <SmartImage
              src="/destination-images/ladakh.webp"
              alt="Mountain landscape in Ladakh"
              className="about-story-img"
            />
            <div className="about-story-badge-float">
              <Star size={16} fill="#f59e0b" color="#f59e0b" />
              <span>16 curated global destinations</span>
            </div>
          </div>
        </div>

        {/* Values */}
        <div className="about-values-section">
          <div className="about-section-badge center">OUR VALUES</div>
          <h2 className="about-section-title center">What Sets Us Apart</h2>
          <div className="about-values-grid">
            {values.map((v, i) => (
              <div key={i} className="about-value-card">
                <div className="about-value-icon">{v.icon}</div>
                <h3 className="about-value-title">{v.title}</h3>
                <p className="about-value-desc">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Team */}
        <div className="about-team-section">
          <div className="about-section-badge center">OUR TEAM</div>
          <h2 className="about-section-title center">Meet the People Behind the Magic</h2>
          <div className="about-team-grid">
            {team.map((member, i) => (
              <div key={i} className="about-team-card">
                <div className="about-team-avatar" aria-hidden="true">{member.initials}</div>
                <h4 className="about-team-name">{member.name}</h4>
                <p className="about-team-role">{member.role}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 24/7 Urgent Travel Line */}
        <div className="about-urgent-section">
          <div className="about-urgent-info">
            <div className="about-urgent-badge">
              <Headphones size={14} />
              <span>24/7 URGENT TRAVEL LINE</span>
            </div>
            <h3>On the road and need immediate help?</h3>
            <p>
              Flight delays, missed transfers, or last-minute hotel changes—our live urgent travel desk is open 24/7 for real-time assistance worldwide.
            </p>
            <div className="about-urgent-meta">
              <span><Phone size={15} /> +1 800 872 835 (+1 800 TRAVEL)</span>
              <span><Phone size={15} /> +91 98253 88470</span>
              <span><Clock3 size={15} /> Under 5 min priority callback</span>
            </div>
          </div>
          <div className="about-urgent-actions">
            <button type="button" className="about-urgent-btn" onClick={() => setUrgentLineOpen(true)}>
              <Phone size={16} /> Open Urgent Travel Line
            </button>
            <Link to="/support?category=During%20travel" className="about-urgent-link">
              Support & FAQs <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {/* CTA Banner */}
        <div className="about-cta-banner">
          <MapPin size={32} color="#60a5fa" />
          <h3 className="about-cta-title">Ready to Start Your Adventure?</h3>
          <p className="about-cta-desc">Join thousands of happy travelers who trust TravelSphere to craft their perfect getaway.</p>
          <div className="about-cta-actions">
            <Link to="/destinations" className="about-btn-primary" style={{ textDecoration: 'none' }}>Browse Destinations</Link>
            <Link to="/contact" className="about-btn-secondary" style={{ textDecoration: 'none' }}>Contact Us</Link>
          </div>
        </div>

      </div>

      <UrgentTravelLineModal isOpen={urgentLineOpen} onClose={() => setUrgentLineOpen(false)} />
    </div>
  );
};

export default AboutPage;
