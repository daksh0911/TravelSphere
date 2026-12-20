import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Compass,
  FileText,
  Headphones,
  Heart,
  MapPin,
  Plane,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Star,
  WandSparkles
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import Reveal from './Reveal';
import HeroSearchBox from './HeroSearchBox';
import SmartImage from '../../../components/common/SmartImage';
import ImageReveal from '../../../components/common/ImageReveal';
import MagneticLink from '../../../components/common/MagneticLink';
import DestinationGallery from './DestinationGallery';
import { DESTINATIONS, DESTINATIONS_BY_ID, FEATURED_DESTINATION_IDS } from '../../../data/destinations';
import { PACKAGE_CATALOG } from '../../../data/packageCatalog';
import { FEATURED_HOTEL_IDS, HOTELS } from '../../../data/hotelsCatalog';
import { VEHICLES } from '../../../data/vehicleCatalog';
import api from '../../../services/api';
import { useCurrency } from '../../../context/useCurrency';
import { useAuth } from '../../../context/useAuth';
import usePageTitle from '../../../hooks/usePageTitle';
import './Home.css';

const FEATURED = FEATURED_DESTINATION_IDS.map((id) => {
  const item = DESTINATIONS_BY_ID[id];
  return { id: item.id, name: item.name, region: item.region, meta: item.homeMeta || item.tagline, image: item.image };
});

const FEATURED_PACKAGE_IDS = [1, 5, 4, 2];
const FEATURED_PACKAGES = FEATURED_PACKAGE_IDS
  .map((id) => PACKAGE_CATALOG[id])
  .filter(Boolean);

const FEATURED_HOTELS = FEATURED_HOTEL_IDS
  .map((id) => HOTELS.find((h) => h.id === id))
  .filter(Boolean);

// Derived directly from canonical vehicleCatalog so seats, price, and specs never drift
const HOME_VEHICLES = [1, 6, 17]
  .map((id) => VEHICLES.find((v) => v.id === id))
  .filter(Boolean);

const SEASONAL_PICKS = [
  { destId: 'maldives', packageId: 1, note: 'Check local sea & reef conditions before booking' },
  { destId: 'kyoto', packageId: 5, note: 'Check spring sakura & autumn foliage calendars' },
  { destId: 'swiss-alps', packageId: 4, note: 'Year-round glacier rail & alpine trail conditions' },
];

const MOOD_CHIPS = [
  { label: 'Beach calm', to: '/packages?category=Beach%20%26%20islands' },
  { label: 'Honeymoon', to: '/packages?category=Honeymoon' },
  { label: 'Wellness', to: '/packages?category=Wellness' },
  { label: 'Mountain & Adventure', to: '/packages?category=Adventure' },
  { label: 'Culture & Heritage', to: '/packages?category=Culture' },
  { label: 'Luxury stays', to: '/packages?category=Luxury' },
  { label: 'Budget-friendly', to: '/packages?maxPrice=1000' },
  { label: 'AI-built route', to: '/itinerary-planner' },
];

const TRUST_ITEMS = [
  { icon: CheckCircle2, label: 'Clear inclusions before checkout' },
  { icon: ShieldCheck, label: 'Secure payments (UPI, cards, net banking)' },
  { icon: FileText, label: 'Instant PDF vouchers & booking status' },
  { icon: Headphones, label: 'Ticketed support & TravelMate AI' },
];

const AFTER_BOOKING_ITEMS = [
  { icon: FileText, title: 'Instant PDF vouchers', desc: 'Download booking invoices, itinerary summaries, and ticket details from your dashboard.' },
  { icon: CheckCircle2, title: 'Live booking status', desc: 'Track active, confirmed, completed, and cancelled reservations in one place.' },
  { icon: RefreshCcw, title: 'Self-service cancellations', desc: 'Cancel eligible active trips directly from your Bookings tab with clear status updates.' },
  { icon: Headphones, title: 'Ticketed support & AI chat', desc: 'Submit tracked support tickets or get instant guidance anytime from TravelMate AI.' },
];

const JOURNEY_STEPS = [
  ['01', 'Tell us the feeling', 'Beach calm, city energy, a little wonder—we start with what you want to feel.'],
  ['02', 'Shape the route', 'Browse the right destinations, stays, vehicles, and experiences in one place.'],
  ['03', 'Go with confidence', 'Clear inclusions, flexible support, and the important details already handled.'],
];

const headlineVariants = {
  hidden: {},
  visible: { transition: { delayChildren: 0.12, staggerChildren: 0.14 } },
};

const headlineLineVariants = {
  hidden: { opacity: 0, y: 28, filter: 'blur(7px)' },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
  },
};

export default function Home() {
  usePageTitle();
  const prefersReducedMotion = useReducedMotion();
  const { formatPrice } = useCurrency();
  const { user } = useAuth();
  const [liveReviews, setLiveReviews] = useState([]);

  useEffect(() => {
    let active = true;
    api.get('/reviews', { timeout: 2000 })
      .then((res) => {
        if (active && Array.isArray(res.data?.reviews)) {
          setLiveReviews(res.data.reviews.slice(0, 3));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Personalization: show saved items already on this device (hidden cleanly when empty)
  const userEmail = user?.email || '';
  const savedItems = useMemo(() => {
    const items = [];
    try {
      const savedDestIds = JSON.parse(localStorage.getItem('ts_saved_destinations') || '[]');
      if (Array.isArray(savedDestIds)) {
        savedDestIds.slice(0, 3).forEach((id) => {
          const dest = DESTINATIONS_BY_ID[id];
          if (dest) {
            items.push({ key: `dest-${id}`, kind: 'Destination', title: dest.name, subtitle: dest.country, image: dest.image, to: `/destinations/${dest.id}` });
          }
        });
      }
      const savedHotelIds = JSON.parse(localStorage.getItem('ts_saved_hotels') || '[]');
      if (Array.isArray(savedHotelIds)) {
        savedHotelIds.slice(0, 2).forEach((id) => {
          const hotel = HOTELS.find((h) => Number(h.id) === Number(id));
          if (hotel) {
            items.push({ key: `hotel-${id}`, kind: 'Stay', title: hotel.name, subtitle: hotel.city, image: hotel.image, to: `/hotels?q=${encodeURIComponent(hotel.name)}` });
          }
        });
      }
      const wishKey = userEmail
        ? `ts_package_wishlist_${String(userEmail).trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`
        : 'ts_package_wishlist';
      const savedPkgIds = JSON.parse(localStorage.getItem(wishKey) || '[]');
      if (Array.isArray(savedPkgIds)) {
        savedPkgIds.slice(0, 2).forEach((id) => {
          const pkg = PACKAGE_CATALOG[Number(id)];
          if (pkg) {
            items.push({ key: `pkg-${id}`, kind: 'Package', title: pkg.title, subtitle: pkg.location, image: pkg.imageUrl, to: `/packages/${pkg.id}` });
          }
        });
      }
    } catch { /* storage unavailable */ }
    return items.slice(0, 4);
  }, [userEmail]);

  const totalCatalogPackages = 16;

  return (
    <div className="new-home">
      {/* 1. HERO SECTION */}
      <section className="new-home-hero">
        <div className="hero-background" aria-hidden="true">
          <div
            className="hero-static-bg"
            style={{ backgroundImage: `url('/hero-lago-di-braies.webp')` }}
          />
        </div>
        <div className="hero-scrim" aria-hidden="true" />

        <div className="hero-layout">
          <div className="hero-copy">
            <Reveal direction="right"><span className="new-eyebrow"><Sparkles size={14} /> Trips shaped around you</span></Reveal>
            <motion.h1
              initial={prefersReducedMotion ? false : 'hidden'}
              animate="visible"
              variants={headlineVariants}
            >
              <motion.span className="hero-title-line" variants={headlineLineVariants}>Find the version</motion.span>
              <motion.span className="hero-title-line" variants={headlineLineVariants}>of the world that</motion.span>
              <motion.span className="hero-title-line" variants={headlineLineVariants}><em>feels like yours.</em></motion.span>
            </motion.h1>
            <Reveal direction="right">
              <p className="hero-lede">Tell us the feeling. Browse curated stays, routes, packages, and AI itineraries—all in one place.</p>
            </Reveal>

            <Reveal direction="right">
              <HeroSearchBox />
            </Reveal>

            <Reveal direction="right">
              <div className="hero-actions">
                <MagneticLink to="/itinerary-planner" className="hero-primary">Plan my trip <ArrowRight size={17} /></MagneticLink>
                <Link to="/packages" className="hero-secondary"><Compass size={16} /> See curated trips</Link>
              </div>
            </Reveal>

            <Reveal direction="right">
              <div className="hero-proof">
                <span className="hero-proof-mark"><Compass size={17} /></span>
                <div>
                  <strong>{DESTINATIONS.length} destinations · {totalCatalogPackages} packages · {HOTELS.length} stays · {VEHICLES.length} vehicles</strong>
                  <small>Real catalog inventory with live currency conversion across 6 currencies</small>
                </div>
              </div>
            </Reveal>
          </div>

          <Reveal direction="left" className="hero-orbit-wrap">
            <div className="hero-orbit-card">
              <div className="orbit-image">
                <ImageReveal className="orbit-image-reveal">
                  <SmartImage src="/destination-images/kyoto.webp" alt="Kyoto garden and traditional architecture" sizes="(max-width: 900px) 92vw, 420px" priority />
                </ImageReveal>
                <div className="orbit-image-label"><MapPin size={13} /> Kyoto, Japan <span>·</span> A slower kind of journey</div>
              </div>
              <div className="orbit-card-content">
                <div><small>A place to slow down</small><h2>Find your softer<br /><em>side.</em></h2></div>
                <Link to="/destinations/kyoto" className="round-arrow" aria-label="Explore Kyoto"><ArrowRight size={19} /></Link>
              </div>
            </div>
            <div className="orbit-pill pill-top"><WandSparkles size={15} /><span>Made around<br /><strong>your rhythm</strong></span></div>
          </Reveal>
        </div>
      </section>

      {/* 2. TRUST BAR */}
      <section className="home-trust-bar" aria-label="TravelSphere platform guarantees">
        <div className="new-home-section home-trust-grid">
          {TRUST_ITEMS.map(({ icon: Icon, label }) => (
            <div className="home-trust-item" key={label}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. PERSONALIZATION STRIP (shown only when saved items exist on this device) */}
      {savedItems.length > 0 && (
        <section className="new-home-section home-saved-section">
          <div className="section-topline compact">
            <div>
              <span className="new-eyebrow dark"><Bookmark size={13} /> Continue planning</span>
              <h2 className="home-sub-heading">Saved on <em>this device.</em></h2>
            </div>
            <Link to="/user-dashboard" className="section-link">Open dashboard <ArrowRight size={15} /></Link>
          </div>
          <div className="home-saved-grid">
            {savedItems.map((item) => (
              <Link key={item.key} to={item.to} className="home-saved-card">
                <div className="home-saved-thumb">
                  <SmartImage src={item.image} alt={item.title} sizes="96px" />
                </div>
                <div className="home-saved-body">
                  <span>{item.kind}</span>
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </div>
                <ArrowRight size={15} className="home-saved-arrow" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 4. FEATURED DESTINATIONS GALLERY */}
      <section className="new-home-section discovery-section">
        <Reveal><div className="section-topline"><div><span className="new-eyebrow dark">A little inspiration</span><h2>Start with a <em>somewhere.</em></h2></div><Link to="/destinations" className="section-link">View all destinations <ArrowRight size={15} /></Link></div></Reveal>
        <DestinationGallery destinations={FEATURED} />
      </section>

      {/* 5. BROWSE BY FEELING / MOOD & BUDGET CHIPS */}
      <section className="new-home-section home-mood-section" aria-label="Browse trips by mood or budget">
        <Reveal>
          <div className="home-mood-header">
            <span className="new-eyebrow dark">Start with a mood</span>
            <h2 className="home-sub-heading">What do you want to <em>feel?</em></h2>
          </div>
          <div className="home-mood-chips">
            {MOOD_CHIPS.map((chip) => (
              <Link key={chip.label} to={chip.to} className="home-mood-chip">
                {chip.label}
              </Link>
            ))}
          </div>
        </Reveal>
      </section>

      {/* 6. FEATURED CURATED PACKAGES */}
      <section className="new-home-section home-showcase-section">
        <Reveal>
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark">Curated trips</span>
              <h2>Ready when <em>you are.</em></h2>
              <p className="section-subcopy">Hand-built itineraries with stays, transfers, and guided experiences included.</p>
            </div>
            <Link to="/packages" className="section-link">Browse all packages <ArrowRight size={15} /></Link>
          </div>
        </Reveal>
        <div className="home-cards-grid-4">
          {FEATURED_PACKAGES.map((pkg, idx) => (
            <Reveal key={pkg.id} delay={idx * 70}>
              <article className="home-editorial-card">
                <div className="home-editorial-media">
                  <SmartImage src={pkg.imageUrl} alt={pkg.title} sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 23vw" />
                  <span className="home-vehicle-tag">{pkg.days} Days · {pkg.nights}N</span>
                </div>
                <div className="home-editorial-body">
                  <div className="home-editorial-meta">
                    <span>{pkg.location}</span>
                    <span className="home-rating-pill"><Star size={12} fill="currentColor" aria-hidden="true" /> {Number(pkg.rating).toFixed(1)}</span>
                  </div>
                  <h3>{pkg.title}</h3>
                  <div className="home-editorial-footer">
                    <div>
                      <small>From</small>
                      <strong>{formatPrice(pkg.price)} <span>/person</span></strong>
                    </div>
                    <Link to={`/packages/${pkg.id}`} className="home-card-cta" aria-label={`View trip: ${pkg.title}`}>
                      View trip <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 7. FEATURED STAYS / HOTELS */}
      <section className="new-home-section home-showcase-section home-alt-surface">
        <Reveal>
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark">Where you’ll sleep</span>
              <h2>Stays with a <em>story.</em></h2>
              <p className="section-subcopy">Property references with indicative nightly ranges—confirm exact dates before checkout.</p>
            </div>
            <Link to="/hotels" className="section-link">Explore all stays <ArrowRight size={15} /></Link>
          </div>
        </Reveal>
        <div className="home-cards-grid-4">
          {FEATURED_HOTELS.map((hotel, idx) => (
            <Reveal key={hotel.id} delay={idx * 70}>
              <article className="home-editorial-card">
                <div className="home-editorial-media">
                  <SmartImage src={hotel.image} alt={hotel.name} sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 23vw" />
                  <span className="home-vehicle-tag">{hotel.type}</span>
                </div>
                <div className="home-editorial-body">
                  <div className="home-editorial-meta">
                    <span>{hotel.city}</span>
                    {hotel.rating && (
                      <span className="home-rating-pill">
                        <Star size={12} fill="currentColor" aria-hidden="true" /> {hotel.rating} ({hotel.reviews})
                      </span>
                    )}
                  </div>
                  <h3>{hotel.name}</h3>
                  <div className="home-editorial-footer">
                    <div>
                      <small>Indicative from</small>
                      <strong>{formatPrice(hotel.price)} <span>/night</span></strong>
                    </div>
                    <Link to={`/hotels?q=${encodeURIComponent(hotel.name)}`} className="home-card-cta" aria-label={`See rooms: ${hotel.name}`}>
                      See rooms <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 8. SCENIC ROAD ADVENTURES / VEHICLES */}
      <section className="new-home-section vehicles-showcase-section">
        <Reveal>
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark">Scenic Road Adventures</span>
              <h2>Drive the route on <em>your terms.</em></h2>
            </div>
            <Link to="/vehicles" className="section-link">Explore more options <ArrowRight size={15} /></Link>
          </div>
        </Reveal>
        <div className="home-vehicles-grid">
          {HOME_VEHICLES.map((vehicle, idx) => (
            <Reveal key={vehicle.id} delay={idx * 80}>
              <article className="home-vehicle-card">
                <div className="home-vehicle-media">
                  <SmartImage src={vehicle.image} alt={vehicle.name} sizes="(max-width: 600px) 92vw, (max-width: 1024px) 46vw, 24vw" />
                  <span className="home-vehicle-tag">{vehicle.tag}</span>
                </div>
                <div className="home-vehicle-body">
                  <div className="home-vehicle-header">
                    <span className="home-vehicle-cat">{vehicle.type}</span>
                    <strong className="home-vehicle-price">{formatPrice(vehicle.price)}<small>/day</small></strong>
                  </div>
                  <h3>{vehicle.name}</h3>
                  <div className="home-vehicle-meta">
                    <span>{vehicle.seats} Seats</span>
                    <span>•</span>
                    <span>{vehicle.gear}</span>
                    <span>•</span>
                    <span>{vehicle.luggage} Bags</span>
                  </div>
                  <p className="home-vehicle-pickup"><MapPin size={12} aria-hidden="true" /> {vehicle.pickup}</p>
                  <Link to={`/vehicles/${vehicle.id}`} className="home-vehicle-btn" aria-label={`Reserve vehicle: ${vehicle.name}`}>
                    <span>Reserve vehicle</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 9. SEASONAL PICKS */}
      <section className="new-home-section home-showcase-section">
        <Reveal>
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark"><CalendarDays size={13} /> Plan by season</span>
              <h2>Worth checking <em>right now.</em></h2>
            </div>
            <Link to="/destinations" className="section-link">Compare destinations <ArrowRight size={15} /></Link>
          </div>
        </Reveal>
        <div className="home-vehicles-grid">
          {SEASONAL_PICKS.map((pick, idx) => {
            const dest = DESTINATIONS_BY_ID[pick.destId];
            const pkg = PACKAGE_CATALOG[pick.packageId];
            if (!dest || !pkg) return null;
            return (
              <Reveal key={pick.destId} delay={idx * 80}>
                <article className="home-editorial-card">
                  <div className="home-editorial-media">
                    <SmartImage src={dest.image} alt={dest.name} sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 30vw" />
                    <span className="home-vehicle-tag">{dest.region}</span>
                  </div>
                  <div className="home-editorial-body">
                    <div className="home-editorial-meta">
                      <span>{dest.name === dest.country ? dest.region : dest.country}</span>
                      <span>{pkg.days} Days</span>
                    </div>
                    <h3>{dest.name}</h3>
                    <p className="home-card-note">{pick.note}</p>
                    <div className="home-editorial-footer">
                      <div>
                        <small>Package from</small>
                        <strong>{formatPrice(pkg.price)} <span>/person</span></strong>
                      </div>
                      <Link to={`/packages/${pkg.id}`} className="home-card-cta" aria-label={`View itinerary: ${dest.name}`}>
                        View itinerary <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 10. LIVE REVIEWS / HONEST CATALOG SNAPSHOT */}
      <section className="signal-section">
        <div className="signal-glow" />
        <div className="new-home-section home-reviews-wrap">
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark">Loved by travelers</span>
              <h2>Real trips. <em>Real feedback.</em></h2>
            </div>
            <Link to="/user-dashboard" className="section-link">Manage your reviews <ArrowRight size={15} /></Link>
          </div>

          <div className="home-stats-row">
            <div><strong>{DESTINATIONS.length}</strong><span>Curated destinations</span></div>
            <div><strong>{totalCatalogPackages}</strong><span>Tour packages</span></div>
            <div><strong>{HOTELS.length}</strong><span>Partner stay references</span></div>
            <div><strong>{VEHICLES.length}</strong><span>Rental vehicles</span></div>
          </div>

          {liveReviews.length > 0 ? (
            <div className="signal-cards home-reviews-grid">
              {liveReviews.map((rev) => (
                <article key={rev.review_id || rev.id}>
                  <div className="home-review-stars" aria-label={`${rev.rating} out of 5 stars`}>
                    {Array.from({ length: Math.min(5, Math.max(1, Number(rev.rating) || 5)) }).map((_, i) => (
                      <Star key={i} size={14} fill="currentColor" aria-hidden="true" />
                    ))}
                  </div>
                  <p className="home-review-quote">“{rev.comment}”</p>
                  <div className="home-review-author">
                    <strong>{rev.user_name || 'Verified Traveler'}</strong>
                    <span>{rev.package_title || 'TravelSphere Trip'}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="home-reviews-empty">
              <p>Traveler reviews appear here as completed trips are rated. Browse curated journeys or manage trip reviews from your dashboard.</p>
              <Link to="/packages" className="signal-link">Explore curated trips <ArrowRight size={15} /></Link>
            </div>
          )}
        </div>
      </section>

      {/* 11. VALUE CARDS */}
      <section className="signal-section home-values-section">
        <div className="signal-glow" />
        <div className="new-home-section signal-inner">
          <Reveal direction="right">
            <span className="new-eyebrow dark">Why it feels different</span>
            <h2>Less searching.<br /><em>More arriving.</em></h2>
            <p>TravelSphere brings the whole journey together, without making you feel like you’re shopping for one.</p>
            <Link to="/about" className="signal-link">How we travel <ArrowRight size={16} /></Link>
          </Reveal>
          <div className="signal-cards">
            <Reveal delay={80}><article><span className="signal-icon"><Heart size={18} /></span><h3>Curated, not crowded</h3><p>Destinations and packages organized clearly so you spend less time sorting and more time planning.</p></article></Reveal>
            <Reveal delay={180}><article><span className="signal-icon"><Headphones size={18} /></span><h3>Support when you need it</h3><p>Tracked support tickets, contact assistance, and TravelMate AI before, during, and after your trip.</p></article></Reveal>
            <Reveal delay={280}><article><span className="signal-icon"><ShieldCheck size={18} /></span><h3>Clear from the start</h3><p>See what’s included, compare prices across 6 currencies, and checkout transparently.</p></article></Reveal>
          </div>
        </div>
      </section>

      {/* 12. AFTER-BOOKING SECTION */}
      <section className="new-home-section home-after-booking">
        <Reveal>
          <div className="section-topline">
            <div>
              <span className="new-eyebrow dark">After you book</span>
              <h2>We stay with you <em>the whole way.</em></h2>
            </div>
            <Link to="/user-dashboard" className="section-link">Open my dashboard <ArrowRight size={15} /></Link>
          </div>
        </Reveal>
        <div className="home-cards-grid-4">
          {AFTER_BOOKING_ITEMS.map(({ icon: Icon, title, desc }, idx) => (
            <Reveal key={title} delay={idx * 70}>
              <article className="home-after-card">
                <span className="signal-icon"><Icon size={18} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{desc}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 13. JOURNEY STEPS */}
      <section className="new-home-section journey-section">
        <Reveal><div className="section-topline"><div><span className="new-eyebrow dark">The TravelSphere rhythm</span><h2>Three moves to<br /><em>somewhere better.</em></h2></div><Link to="/support" className="section-link">Need a human? <ArrowRight size={15} /></Link></div></Reveal>
        <div className="journey-steps">
          {JOURNEY_STEPS.map(([number, title, copy], index) => (
            <Reveal key={number} delay={index * 120} className="journey-step"><span className="journey-number">{number}</span><div><h3>{title}</h3><p>{copy}</p></div><ArrowRight className="journey-arrow" size={19} /></Reveal>
          ))}
        </div>
      </section>

      {/* 14. FINAL CTA */}
      <section className="home-trip-cta">
        <div className="new-home-section cta-inner">
          <Reveal direction="right">
            <span className="new-eyebrow dark">Your next chapter</span>
            <h2>Where does your mind<br /><em>keep going?</em></h2>
            <p>Tell us in a sentence. TravelMate will sketch a trip itinerary in seconds, or reach out to our support team anytime.</p>
            <div className="cta-actions">
              <MagneticLink to="/itinerary-planner" className="hero-primary">Plan my trip <ArrowRight size={17} /></MagneticLink>
              <Link to="/support" className="cta-secondary">Talk to support</Link>
            </div>
          </Reveal>
          <Reveal direction="left" delay={140} className="cta-art"><div className="cta-ring ring-one" /><div className="cta-ring ring-two" /><div className="cta-art-card"><Plane size={22} /><span>Next stop</span><strong>Somewhere<br />you’ll remember.</strong></div></Reveal>
        </div>
      </section>
    </div>
  );
}
