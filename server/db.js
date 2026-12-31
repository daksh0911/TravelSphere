import mysql from 'mysql2/promise';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const parseDatabaseUrl = (rawUrl) => {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.protocol.startsWith('mysql')) return null;
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || 'root'),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname.replace(/^\//, '') || 'travel_db',
      sslEnabled: ['true', '1', 'required'].includes((parsed.searchParams.get('ssl') || parsed.searchParams.get('ssl-mode') || '').toLowerCase())
    };
  } catch {
    return null;
  }
};

const urlConfig = parseDatabaseUrl(process.env.MYSQL_URL || process.env.DATABASE_URL);
const mysqlHost = urlConfig?.host || process.env.DB_HOST || '127.0.0.1';
const mysqlPort = urlConfig?.port || Number(process.env.DB_PORT || 3306);
const mysqlUser = urlConfig?.user || process.env.DB_USER || 'root';
const mysqlPassword = urlConfig?.password ?? (process.env.DB_PASSWORD || '');
const mysqlDatabase = urlConfig?.database || process.env.DB_NAME || 'travel_db';
const useSsl = urlConfig?.sslEnabled || process.env.DB_SSL === 'true';

export const realMysqlPool = mysql.createPool({
  host: mysqlHost,
  port: mysqlPort,
  user: mysqlUser,
  password: mysqlPassword,
  database: mysqlDatabase,
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 0,
  idleTimeout: 200,
  queueLimit: 0,
  connectTimeout: 2500,
  enableKeepAlive: false,
  ...(useSsl ? { ssl: { rejectUnauthorized: process.env.DB_SSL_STRICT !== 'false' } } : {})
});

// Self-verify connection on startup without failing offline environments
realMysqlPool.getConnection()
  .then((conn) => {
    console.log('✅ Connected to MySQL travel_db database');
    conn.release();
  })
  .catch((err) => {
    console.warn('⚠️ MySQL connection notice:', err.message);
  });

export const closeDb = async () => {
  if (realMysqlPool) {
    try {
      await realMysqlPool.end();
    } catch (e) {
      void e;
    }
  }
};

export const checkDbHealth = async () => {
  try {
    await realMysqlPool.execute('SELECT 1 AS ok');
    return { connected: true };
  } catch (err) {
    return { connected: false, reason: err.message };
  }
};

const pool = realMysqlPool;

// Legacy placeholder hashes from older seed.sql revisions so existing un-reset seed DBs still authenticate cleanly,
// while any password change immediately invalidates demo alternate passwords.
export const LEGACY_SEED_HASHES = new Set([
  '$2b$10$TN4NqDfDA0acJ1GwnMLybOPI54V3AzEKSLmpDCfdPv5zZylxLrpTa',
  '$2b$10$3bM7mUfC4Udf8klOdNbJHePI5vgWYv9aPSGnUX6uXKLauZ3J0uzvq',
  '$2b$10$8mn.k6.jIJELbB/3UXjaVuzXep/cOII/a39obiJEPmLxql8omBnyC',
  '$2b$10$G3tE68xh4mqt1oI/FQD1ze1OU6FCil3VFnTFA2Gx8EULL88vRWFO2',
  '$2b$10$1.vXDdrfSqLwkDsmmLkEreDzjNbfEMIaBQss3BEShwrOU.34VVGuC',
  '$2b$10$XSnZxHJE7xX4USBAGV4VoOxFkQJFXm6xP616WmWauQN5tf/fEi5di'
]);

const EMAIL_ALIASES = {};

// Safely add missing columns on existing MySQL databases without manual migration
const ensureColumn = async (table, column, definition) => {
  try {
    const [cols] = await pool.execute(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
    if (cols.length === 0) {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  } catch (err) {
    console.warn(`Schema column check note (${table}.${column}):`, err.message);
  }
};

// Canonical catalog data aligned with src/data/packageCatalog.js & Customer Dashboard
export const CANONICAL_FALLBACK_PACKAGES = [
  { package_id: 1, id: 1, title: 'Maldives Overwater Luxury Escape', category: 'Beach & Islands', location: 'Maldives', destination: 'North Male Atoll, Maldives', description: 'Bask in turquoise crystal waters, private overwater lagoon villas, sunrise yoga, and dolphin catamaran cruises.', days: 5, nights: 4, price: 1045.00, rating: 4.9, image_url: '/package-images/1-maldives.webp', is_active: 1 },
  { package_id: 2, id: 2, title: 'Santorini Villa & Yacht Week', category: 'Honeymoon Specials', location: 'Santorini, Greece', destination: 'Santorini, Greece', description: 'Caldera rim suite stays, private catamaran sunset cruise, and volcanic wine tasting.', days: 6, nights: 5, price: 1242.00, rating: 4.8, image_url: '/package-images/2-santorini.webp', is_active: 1 },
  { package_id: 3, id: 3, title: 'Bali Wellness & Temple Trails', category: 'Luxury & Wellness', location: 'Bali, Indonesia', destination: 'Ubud & Seminyak, Bali', description: 'Ubud jungle suites, Tirta Empul water purification, and Ayurvedic holistic wellness.', days: 5, nights: 4, price: 636.00, rating: 4.7, image_url: '/package-images/3-bali.webp', is_active: 1 },
  { package_id: 4, id: 4, title: 'Swiss Alps Scenic Glacier Express', category: 'Mountain Escapes', location: 'Interlaken, Switzerland', destination: 'Interlaken & Zermatt, Switzerland', description: 'Matterhorn glacier excursions, First Cliff Walk, and panoramic First Class trains.', days: 8, nights: 7, price: 1985.00, rating: 5.0, image_url: '/package-images/4-swiss-alps.webp', is_active: 1 },
  { package_id: 5, id: 5, title: 'Kyoto Culture & Sakura Blossom Tour', category: 'Culture & Heritage', location: 'Kyoto, Japan', destination: 'Kyoto, Japan', description: 'Historic UNESCO temples, blooming sakura gardens, tea ceremonies, and bamboo groves.', days: 7, nights: 6, price: 955.00, rating: 4.9, image_url: '/package-images/5-kyoto.webp', is_active: 1 },
  { package_id: 6, id: 6, title: 'Dubai Desert & Skyline Escape', category: 'Luxury & Wellness', location: 'Dubai, UAE', destination: 'Dubai, UAE', description: 'Futuristic architectural wonders, private desert resort, and Marina dinner yacht cruises.', days: 4, nights: 3, price: 450.00, rating: 4.9, image_url: '/package-images/6-dubai.webp', is_active: 1 },
  { package_id: 7, id: 7, title: 'Paris VIP Art & Seine Gastronomy', category: 'International Getaways', location: 'Paris, France', destination: 'Paris, France', description: 'Louvre VIP entry, Montmartre walks, Versailles tour, and champagne Seine river cruise.', days: 5, nights: 4, price: 1650.00, rating: 4.8, image_url: '/package-images/7-paris.webp', is_active: 1 },
  { package_id: 8, id: 8, title: 'Rajasthan Royal Palaces & Desert Safari', category: 'Culture & Heritage', location: 'Jaipur & Udaipur, India', destination: 'Jaipur & Udaipur, India', description: 'Heritage palace stays, Amber Fort guided tour, and Lake Pichola sunset boat cruise.', days: 6, nights: 5, price: 1280.00, rating: 4.8, image_url: '/package-images/8-rajasthan.webp', is_active: 1 },
  { package_id: 10, id: 10, title: 'Bangkok Temple & Riverside Escape', category: 'Culture', location: 'Bangkok, Thailand', destination: 'Bangkok, Thailand', description: 'Grand Palace and Wat Pho tour, Chao Phraya river cruise, and riverside hotel stay.', days: 4, nights: 3, price: 490.00, rating: 4.8, image_url: '/package-images/9-bangkok.webp', is_active: 1 },
  { package_id: 11, id: 11, title: 'Amsterdam Historic Canals & Keukenhof', category: 'Culture', location: 'Amsterdam, Netherlands', destination: 'Amsterdam, Netherlands', description: 'Canal-side boutique hotel, Van Gogh Museum skip-the-line, and Keukenhof tulip entry.', days: 5, nights: 4, price: 1550.00, rating: 4.7, image_url: '/package-images/10-amsterdam.webp', is_active: 1 },
  { package_id: 12, id: 12, title: 'Rome Antiquity & Trattoria Trails', category: 'Culture', location: 'Rome, Italy', destination: 'Rome, Italy', description: 'Historic-centre stay, Colosseum guided visit, and neighbourhood food walk.', days: 5, nights: 4, price: 1180.00, rating: 4.8, image_url: '/package-images/11-rome.webp', is_active: 1 },
  { package_id: 13, id: 13, title: 'Cairo Pyramids & Nile Evenings', category: 'Culture', location: 'Cairo, Egypt', destination: 'Cairo, Egypt', description: 'Nile-side hotel, Giza pyramid visit, and Old Cairo guide.', days: 5, nights: 4, price: 780.00, rating: 4.7, image_url: '/package-images/12-cairo.webp', is_active: 1 },
  { package_id: 14, id: 14, title: 'Sydney Harbour & Coastal Walks', category: 'Adventure', location: 'Sydney, Australia', destination: 'Sydney, Australia', description: 'Harbour-side stay, Bondi to Coogee walk, and Blue Mountains day trip.', days: 6, nights: 5, price: 1490.00, rating: 4.8, image_url: '/package-images/13-sydney.webp', is_active: 1 },
  { package_id: 15, id: 15, title: 'Cape Town Mountain & Winelands', category: 'Adventure', location: 'Cape Town, South Africa', destination: 'Cape Town, South Africa', description: 'City boutique hotel, Table Mountain visit, and Stellenbosch wine route.', days: 6, nights: 5, price: 1320.00, rating: 4.8, image_url: '/package-images/14-capetown.webp', is_active: 1 },
  { package_id: 16, id: 16, title: 'New York Neighbourhoods & Museums', category: 'Culture', location: 'New York, United States', destination: 'New York, United States', description: 'Manhattan hotel, Museum Mile pass, and Brooklyn waterfront walk.', days: 5, nights: 4, price: 1690.00, rating: 4.7, image_url: '/package-images/15-new-york.webp', is_active: 1 },
  { package_id: 17, id: 17, title: 'Banff Lakes & Rocky Mountain Roads', category: 'Adventure', location: 'Banff, Canada', destination: 'Banff, Canada', description: 'Mountain lodge, Lake Louise visit, and scenic parkway drive.', days: 7, nights: 6, price: 1890.00, rating: 4.9, image_url: '/package-images/16-banff.webp', is_active: 1 }
];

export const CANONICAL_FALLBACK_GUIDES = [
  { guide_id: 1, id: 1, name: 'Marco Rossi', location: 'Interlaken & Swiss Alps', bio: 'Certified Alpine Explorer & Cultural Historian with over 9 years of guided mountain treks in Western Europe.', photo_url: '/destination-images/swiss-alps.webp', image_url: '/destination-images/swiss-alps.webp', languages: ['English', 'Italian', 'French', 'German'], price_per_day: 380.00, dailyRate: 380.00, rating: 4.95, tours_completed: 142, is_active: 1 },
  { guide_id: 2, id: 2, name: 'Yuki Tanaka', location: 'Kyoto, Japan', bio: 'Licensed national guide-interpreter specializing in Kansai ancient temples, Zen gardens, and Gion culture.', photo_url: '/destination-images/kyoto.webp', image_url: '/destination-images/kyoto.webp', languages: ['Japanese', 'English', 'Mandarin'], price_per_day: 400.00, dailyRate: 400.00, rating: 4.98, tours_completed: 168, is_active: 1 },
  { guide_id: 3, id: 3, name: 'Elena Rostova', location: 'Santorini & Aegean Islands', bio: 'Maritime history scholar and Santorini caldera tour specialist covering Akrotiri excavations and Aegean islands.', photo_url: '/destination-images/santorini.webp', image_url: '/destination-images/santorini.webp', languages: ['Greek', 'English', 'Spanish'], price_per_day: 350.00, dailyRate: 350.00, rating: 4.92, tours_completed: 115, is_active: 1 },
  { guide_id: 4, id: 4, name: 'Ibrahim Rasheed', location: 'North Male Atoll, Maldives', bio: 'PADI Master Diver and certified marine biologist with 12 years of coral conservation leadership in the Maldives.', photo_url: '/destination-images/maldives.webp', image_url: '/destination-images/maldives.webp', languages: ['English', 'Dhivehi', 'French'], price_per_day: 320.00, dailyRate: 320.00, rating: 4.95, tours_completed: 130, is_active: 1 }
];

const CANONICAL_FALLBACK_DESTINATIONS = [
  { destination_id: 1, name: 'Maldives Atolls', country: 'Maldives', location: 'North Male Atoll, Maldives', description: 'Turquoise lagoons, private overwater villas, and sunset dolphin cruises.', best_time_to_visit: 'Nov - Apr', image_url: '/destination-images/maldives.webp', price: 1045.00, rating: 4.9, is_active: 1 },
  { destination_id: 2, name: 'Santorini Sunset Caldera', country: 'Greece', location: 'Oia, Greece', description: 'Whitewashed cliffside villas, azure domes, and Aegean Sea sunset views.', best_time_to_visit: 'May - Oct', image_url: '/destination-images/santorini.webp', price: 1242.00, rating: 4.8, is_active: 1 },
  { destination_id: 3, name: 'Bali Tropical Escapes', country: 'Indonesia', location: 'Ubud & Seminyak, Indonesia', description: 'Lush rice terraces, spiritual wellness spas, and sacred Hindu water temples.', best_time_to_visit: 'Apr - Oct', image_url: '/destination-images/bali.webp', price: 636.00, rating: 4.7, is_active: 1 },
  { destination_id: 4, name: 'Swiss Alps Glacier Peaks', country: 'Switzerland', location: 'Interlaken, Switzerland', description: 'Snow-capped Alpine summits, glacier trains, and high-altitude hiking.', best_time_to_visit: 'Jun - Sep / Dec - Mar', image_url: '/destination-images/swiss-alps.webp', price: 1985.00, rating: 5.0, is_active: 1 },
  { destination_id: 5, name: 'Kyoto Ancient Temples', country: 'Japan', location: 'Kyoto, Japan', description: 'Historic UNESCO shrines, bamboo groves, and traditional tea houses.', best_time_to_visit: 'Mar - May / Oct - Nov', image_url: '/destination-images/kyoto.webp', price: 955.00, rating: 4.9, is_active: 1 },
  { destination_id: 6, name: 'Dubai Luxury Skyline', country: 'UAE', location: 'Dubai, UAE', description: 'Burj Khalifa views, Arabian dune safaris, and luxury marina yachting.', best_time_to_visit: 'Oct - Apr', image_url: '/destination-images/dubai.webp', price: 450.00, rating: 4.9, is_active: 1 },
  { destination_id: 7, name: 'Paris VIP Art & Culture', country: 'France', location: 'Paris, France', description: 'The Eiffel Tower, Louvre masterpieces, and Seine river gourmet cruises.', best_time_to_visit: 'Apr - Oct', image_url: '/destination-images/paris.webp', price: 1650.00, rating: 4.8, is_active: 1 },
  { destination_id: 8, name: 'Rajasthan Royal Palaces', country: 'India', location: 'Jaipur & Udaipur, India', description: 'Heritage palace hotels, Amber Fort views, and Lake Pichola cruises.', best_time_to_visit: 'Oct - Mar', image_url: '/destination-images/rajasthan.webp', price: 1280.00, rating: 4.8, is_active: 1 }
];

const CANONICAL_FALLBACK_HOTELS = [
  { hotel_id: 1, name: 'Aman Kyoto Luxury Ryokan', address: '1 Okitayama Washimine-cho, Kita-ku, Kyoto, Japan', price_per_night: 450.00, price_per_unit: 450.00, star_rating: 5, rating: 4.9, image_url: '/hotel-images/aman-kyoto.jpg', amenities: ['Free WiFi', 'Private Onsen', 'Fine Dining'], is_active: 1 },
  { hotel_id: 2, name: 'Canaves Oia Suites Santorini', address: 'Oia, Santorini 84702, Greece', price_per_night: 520.00, price_per_unit: 520.00, star_rating: 5, rating: 4.9, image_url: '/hotel-images/canaves-oia.webp', amenities: ['Caldera View', 'Infinity Pool', 'Spa Suites'], is_active: 1 },
  { hotel_id: 3, name: 'Capella Ubud Rainforest Reserve', address: 'Ubud, Gianyar, Bali, Indonesia', price_per_night: 380.00, price_per_unit: 380.00, star_rating: 5, rating: 4.8, image_url: '/hotel-images/capella-ubud.webp', amenities: ['Private Pool', 'Holistic Spa', 'Butler Service'], is_active: 1 },
  { hotel_id: 4, name: 'Victoria-Jungfrau Grand Hotel & Spa', address: 'Hoheweg 41, 3800 Interlaken, Switzerland', price_per_night: 490.00, price_per_unit: 490.00, star_rating: 5, rating: 4.9, image_url: '/hotel-images/victoria-jungfrau.jpg', amenities: ['Thermal Spa', 'Mountain View', 'Alpine Sauna'], is_active: 1 },
  { hotel_id: 5, name: 'Hotel Lutetia Paris Palace', address: '45 Boulevard Raspail, 75006 Paris, France', price_per_night: 650.00, price_per_unit: 650.00, star_rating: 5, rating: 4.9, image_url: '/hotel-images/lutetia-paris.webp', amenities: ['Michelin Dining', 'Akasha Spa', 'Luxury Suites'], is_active: 1 }
];

const CANONICAL_FALLBACK_VEHICLES = [
  { vehicle_id: 1, type: 'car', model: 'Mercedes-Benz E-Class', capacity: 4, price_per_day: 120.00, image_url: '/vehicle-images/mercedes-e-class.webp', is_active: 1 },
  { vehicle_id: 6, type: 'car', model: 'Range Rover Velar', capacity: 5, price_per_day: 185.00, image_url: '/vehicle-images/range-rover-velar.webp', is_active: 1 },
  { vehicle_id: 101, type: 'flight', model: 'Air France AF-104 Transatlantic Jet', capacity: 280, price_per_day: 420.00, image_url: '/destination-images/paris.webp', is_active: 1 },
  { vehicle_id: 102, type: 'train', model: 'JR Central Nozomi Shinkansen', capacity: 350, price_per_day: 148.00, image_url: '/destination-images/kyoto.webp', is_active: 1 },
  { vehicle_id: 103, type: 'bus', model: 'Alpine Panorama Luxury Coach', capacity: 45, price_per_day: 68.00, image_url: '/destination-images/swiss-alps.webp', is_active: 1 }
];

const CANONICAL_FALLBACK_FAQS = [
  { faq_id: 1, question: 'How do I book a tour package?', answer: 'Select your preferred destination or package from Explore Packages, click Book Trip, and complete secure checkout.', category: 'Bookings', sort_order: 1, is_active: 1 },
  { faq_id: 2, question: 'What payment methods do you accept?', answer: 'TravelSphere accepts Credit/Debit Cards, UPI, Net Banking, and Digital Wallets.', category: 'Payments', sort_order: 2, is_active: 1 },
  { faq_id: 3, question: 'What is your cancellation and refund policy?', answer: 'Upcoming bookings can be cancelled directly from your Dashboard up to departure date.', category: 'Cancellations', sort_order: 3, is_active: 1 },
  { faq_id: 4, question: 'Can I book flights, trains, and cars separately?', answer: 'Yes! Open Flights, Trains, Buses, or Cars in My Bookings to search live schedules and reserve seats.', category: 'Transport', sort_order: 4, is_active: 1 },
  { faq_id: 5, question: 'How are tour guides assigned?', answer: 'Licensed local guides can be added at Checkout or hired standalone from the Tour Guides tab.', category: 'Guides', sort_order: 5, is_active: 1 }
];

const CANONICAL_FALLBACK_COUPONS = [
  { coupon_id: 1, code: 'TRAVEL20', discount_type: 'percentage', discount_value: 20.00, min_amount: 100.00, max_uses: 500, used_count: 0, expires_at: '2028-12-31', is_active: 1 },
  { coupon_id: 2, code: 'EXPLORE50', discount_type: 'fixed', discount_value: 50.00, min_amount: 200.00, max_uses: 200, used_count: 0, expires_at: '2028-12-31', is_active: 1 },
  { coupon_id: 3, code: 'WELCOME10', discount_type: 'percentage', discount_value: 10.00, min_amount: 100.00, max_uses: 500, used_count: 12, expires_at: '2028-12-31', is_active: 1 }
];

// Package Details Dictionary indexed 1..8 matching src/data/packageCatalog.js
const PACKAGE_DETAILS_MAP = {
  1: {
    title: 'Maldives Overwater Luxury Escape',
    destination: 'North Male Atoll, Maldives',
    category: 'Beach & Islands',
    location: 'Maldives',
    days: 5,
    nights: 4,
    price: 1045,
    rating: 4.9,
    hotel: {
      name: 'Gili Lankanfushi Luxury Overwater Resort',
      details: 'Eco-luxury villa perched over clear sapphire lagoons, featuring direct ocean access, open-air pavilions, and beachfront dining.',
      address: 'Lankanfushi Island, North Male Atoll 08290, Maldives',
      rating: 4.95,
      amenities: ['Private Overwater Sun Deck', 'Ayurvedic Ocean Spa', 'Seaplane Airport Transfers', '24/7 Butler Service', 'Snorkel Gear', 'High-Speed Wi-Fi'],
      imageUrl: '/hotel-images/maldives-stay.webp'
    },
    guide: {
      name: 'Ibrahim Rasheed',
      bio: 'PADI Master Diver and certified marine biologist with 12 years of coral conservation leadership in the Maldives.',
      languages: ['English', 'Dhivehi', 'French'],
      rating: 4.95,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private Twin-Otter Seaplane & Luxury Speedboat',
      model: 'Trans Maldivian Twin Otter Seaplane',
      capacity: 'Up to 6 guests with luggage cargo',
      details: 'All scenic aerial seaplane flights between Velana Intl Airport (MLE) and resort jetty included.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Arrival & Scenic Seaplane Flight', desc: 'VIP greeting at Male Airport, 25-minute scenic seaplane flight over coral atolls, and check-in to your overwater villa.' },
      { day: 2, title: 'House Reef Snorkeling & Coral Conservation', desc: 'Guided marine safari exploring vibrant coral gardens followed by an afternoon lagoon workshop.' },
      { day: 3, title: 'Private Sandbank Picnic & Dolphin Cruise', desc: 'Speedboat excursion to an uninhabited sandbank followed by sunset dolphin watching cruise.' },
      { day: 4, title: 'Ayurvedic Wellness & Sunset Paddleboarding', desc: 'Revitalizing massage at the overwater spa and private beachfront dinner under the stars.' },
      { day: 5, title: 'Lagoon Breakfast & Departure', desc: 'Floating sunrise breakfast followed by seaplane transfer back to Male Airport.' }
    ],
    includedServices: ['4 nights overwater villa stay', 'Roundtrip scenic seaplane transfers', 'Daily gourmet breakfast & beachfront dinners', 'Guided coral reef snorkeling safari', 'Sunset dolphin catamaran cruise'],
    excludedServices: ['International flights to Male (MLE)', 'Personal travel insurance', 'Discretionary gratuities'],
    facilities: ['Overwater Pool Villa', 'Seaplane Transfers', 'Lagoon Spa Included', 'Dolphin Cruise', 'High-Speed Wi-Fi'],
    images: ['/package-images/1-maldives.webp', '/destination-images/maldives.webp', '/hotel-images/maldives-stay.webp']
  },
  2: {
    title: 'Santorini Villa & Yacht Week',
    destination: 'Santorini, Greece',
    category: 'Honeymoon Specials',
    location: 'Santorini, Greece',
    days: 6,
    nights: 5,
    price: 1242,
    rating: 4.8,
    hotel: {
      name: 'Canaves Oia Suites & Luxury Spa',
      details: 'Iconic cliff-top retreat carved into the caldera basin with infinity pool vistas of the Aegean Sea and champagne sunsets.',
      address: 'Oia, Santorini 84702, Greece',
      rating: 4.9,
      amenities: ['Cliffside Infinity Heated Pool', 'Private Plunge Pools', 'Sunset Champagne Bar', 'Daily Yoga', 'High-Speed Wi-Fi'],
      imageUrl: '/hotel-images/canaves-oia.webp'
    },
    guide: {
      name: 'Elena Rostova',
      bio: 'Maritime history scholar and Santorini caldera tour specialist covering Akrotiri excavations and Aegean islands.',
      languages: ['English', 'Greek', 'Spanish'],
      rating: 4.92,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private Luxury Catamaran & Mercedes V-Class',
      model: 'Lagoon 520 Yacht & Mercedes-Benz V-Class',
      capacity: 'Up to 6 guests with dedicated yacht crew',
      details: 'All island airport/port transfers, vineyard chauffeuring, and full-day caldera catamaran cruise included.',
      imageUrl: '/vehicle-images/range-rover-velar.webp'
    },
    itinerary: [
      { day: 1, title: 'Arrival & Caldera Sunset Welcome', desc: 'VIP greeting at Thira Airport, private transfer to Oia, and panoramic caldera sunset dinner.' },
      { day: 2, title: 'Private Catamaran Aegean Cruise', desc: 'Full-day private yacht sail to Red Beach, White Beach, and volcanic hot springs with onboard chef lunch.' },
      { day: 3, title: 'Ancient Akrotiri Ruins', desc: 'Guided exploration through prehistoric Akrotiri and seaside taverna lunch.' },
      { day: 4, title: 'Volcanic Wineries & Oia Stroll', desc: 'Private sommelier-led tasting followed by sunset walk through marble alleys of Oia.' },
      { day: 5, title: 'Pyrgos Medieval Village & Ammoudi Bay', desc: 'Discover hillside chapels and farewell seafood dinner by the water.' },
      { day: 6, title: 'Champagne Breakfast & Departure', desc: 'Terrace breakfast and private transfer to Santorini airport or port.' }
    ],
    includedServices: ['5 nights cliffside suite stay', 'Daily champagne breakfast', 'Private full-day catamaran charter', 'Executive ground transfers', 'Wine tastings & guided Akrotiri tour'],
    excludedServices: ['International flights to Greece', 'Travel insurance', 'Gratuities'],
    facilities: ['Sea View Suite', 'Private Heated Pool', 'Yacht Cruise Included', 'Wine Tasting', 'High-Speed Wi-Fi'],
    images: ['/package-images/2-santorini.webp', '/destination-images/santorini.webp', '/hotel-images/canaves-oia.webp']
  },
  3: {
    title: 'Bali Wellness & Temple Trails',
    destination: 'Ubud & Seminyak, Bali',
    category: 'Luxury & Wellness',
    location: 'Bali, Indonesia',
    days: 5,
    nights: 4,
    price: 636,
    rating: 4.7,
    hotel: {
      name: 'Capella Ubud Luxury Rainforest Reserve',
      details: 'Secluded rainforest sanctuary along the sacred Wos River in Ubud with private saltwater plunge pools and holistic wellness healing.',
      address: 'Ubud, Gianyar, Bali 80561, Indonesia',
      rating: 4.9,
      amenities: ['Private Saltwater Pool', 'Ayurvedic Yoga Pavilion', 'Forest Fine Dining', 'Personal Culturist'],
      imageUrl: '/hotel-images/capella-ubud.webp'
    },
    guide: {
      name: 'Wayan Sudiarta',
      bio: 'Accredited Balinese cultural elder guiding sacred temple ceremonies, rice terrace walks, and wellness retreats.',
      languages: ['English', 'Indonesian', 'Balinese'],
      rating: 4.92,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private Air-Conditioned 4x4 SUV',
      model: 'Toyota Fortuner 4x4 Chauffeur',
      capacity: 'Up to 4 travelers',
      details: 'Private air-conditioned SUV and chauffeur for all temple visits and scenic highland transfers.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Denpasar Arrival & Ubud Rainforest', desc: 'Warm garland welcome at DPS airport and transfer to Capella Ubud for herbal dinner.' },
      { day: 2, title: 'Tirta Empul Purification & Rice Terraces', desc: 'Traditional Melukat water blessing ceremony and Tegalalang terraced walk.' },
      { day: 3, title: 'Mount Batur Sunrise & Hot Springs', desc: 'Scenic sunrise over Mount Batur followed by lakeside thermal hot springs.' },
      { day: 4, title: 'Sacred Monkey Forest & Silver Craft', desc: 'Rainforest sanctuary visit, artisan silver workshop, and sunset dining.' },
      { day: 5, title: 'Holistic Spa Ritual & Departure', desc: '120-minute Balinese spa ritual and private chauffeur airport transfer.' }
    ],
    includedServices: ['4 nights rainforest villa stay', 'Daily organic breakfast & 2 wellness lunches', 'Private 4x4 chauffeur', 'Temple blessings & 120-min spa ritual'],
    excludedServices: ['International flights to Bali', 'Visa on arrival fee', 'Personal insurance'],
    facilities: ['Private Pool', 'Holistic Spa', 'Temple Blessing Included', 'Private 4x4 Chauffeur'],
    images: ['/package-images/3-bali.webp', '/destination-images/bali.webp', '/hotel-images/capella-ubud.webp']
  },
  4: {
    title: 'Swiss Alps Scenic Glacier Express',
    destination: 'Interlaken & Zermatt, Switzerland',
    category: 'Mountain Escapes',
    location: 'Interlaken, Switzerland',
    days: 8,
    nights: 7,
    price: 1985,
    rating: 5.0,
    hotel: {
      name: 'Victoria-Jungfrau Grand Hotel & Spa',
      details: 'Historic 5-star Swiss palace hotel at the foot of the Jungfrau massif featuring a 5,500 sq m spa and alpine views.',
      address: 'Hoheweg 41, 3800 Interlaken, Switzerland',
      rating: 4.95,
      amenities: ['5,500m2 Thermal Spa', 'First-Class Rail Passes', 'Alpine View Rooms', 'Michelin Dining'],
      imageUrl: '/hotel-images/victoria-jungfrau.jpg'
    },
    guide: {
      name: 'Marco Rossi',
      bio: 'Certified Alpine Explorer & Cultural Historian with over 9 years leading mountain expeditions across Switzerland.',
      languages: ['English', 'Italian', 'French', 'German'],
      rating: 4.95,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Swiss First Class Panoramic Train',
      model: 'Glacier Express Excellence Class',
      capacity: 'First-Class reserved panoramic dome seating',
      details: '8-Day Swiss Travel First Pass covering Glacier Express, Jungfraujoch, and Gornergrat cogwheel railways.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Zurich Arrival & Rail to Interlaken', desc: 'First Class lake-route rail to Interlaken and check-in at Victoria-Jungfrau.' },
      { day: 2, title: 'Jungfraujoch Top of Europe', desc: 'Cogwheel ascent to 3,454m with Ice Palace and Sphinx Observatory.' },
      { day: 3, title: 'Lauterbrunnen Waterfalls & Murren', desc: 'Valley of 72 Waterfalls and car-free alpine village fondue tasting.' },
      { day: 4, title: 'Glacier Express to Zermatt', desc: 'Scenic dome-car train traverse into Zermatt beneath the Matterhorn.' },
      { day: 5, title: 'Gornergrat & Matterhorn Reflection', desc: 'Open-air railway to Gornergrat at 3,089m with panoramic 4,000m peaks.' },
      { day: 6, title: 'Lake Brienz Steamer & Harder Kulm', desc: 'Historic paddle-steamer cruise and evening mountain funicular dinner.' },
      { day: 7, title: 'Thermal Spa & Alpine Chocolate Workshop', desc: 'Relaxing thermal baths and Swiss chocolatier masterclass.' },
      { day: 8, title: 'First-Class Return to Zurich', desc: 'Terrace breakfast and scenic First Class transfer to airport.' }
    ],
    includedServices: ['7 nights 5-star Swiss accommodation', 'Daily buffet breakfast & 3 alpine dinners', '8-Day First Class Swiss Travel Pass', 'Jungfraujoch & Gornergrat excursions', 'Luxury thermal spa access'],
    excludedServices: ['International airfare', 'Personal ski equipment', 'Travel insurance'],
    facilities: ['Glacier Express 1st Class', 'Luxury Spa', 'Matterhorn Excursion', 'Certified Alpine Lead'],
    images: ['/package-images/4-swiss-alps.webp', '/destination-images/swiss-alps.webp', '/hotel-images/victoria-jungfrau.jpg']
  },
  5: {
    title: 'Kyoto Culture & Sakura Blossom Tour',
    destination: 'Kyoto, Japan',
    category: 'Culture & Heritage',
    location: 'Kyoto, Japan',
    days: 7,
    nights: 6,
    price: 955,
    rating: 4.9,
    hotel: {
      name: 'Aman Kyoto Luxury Pavilion',
      details: 'Nestled in a secret garden of moss-covered boulders and towering cedar groves, offering mineral onsens and kaiseki banquets.',
      address: '1 Okitayama Washimine-cho, Kita-ku, Kyoto 603-8458, Japan',
      rating: 4.95,
      amenities: ['Natural Mineral Onsen', 'Kaiseki Breakfast', 'High-Speed Wi-Fi', 'Private Garden Terrace'],
      imageUrl: '/hotel-images/aman-kyoto.jpg'
    },
    guide: {
      name: 'Yuki Tanaka',
      bio: 'Licensed national guide-interpreter specializing in Kansai ancient temples, Zen gardens, and Gion culture.',
      languages: ['Japanese', 'English', 'Mandarin'],
      rating: 4.98,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private Executive Van & Shinkansen Green Car',
      model: 'Toyota Alphard & Nozomi Shinkansen',
      capacity: 'Up to 5 passengers with luggage forwarding',
      details: 'Private temple chauffeuring and reserved Green Car bullet train passes included.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Arrival & Gion Lantern Evening', desc: 'Airport greeting, check-in at Aman Kyoto, and twilight walk through historic Gion.' },
      { day: 2, title: 'Fushimi Inari & Kiyomizu-dera', desc: 'Early entry to Fushimi Inari shrine and traditional matcha tea ceremony.' },
      { day: 3, title: 'Arashiyama Bamboo & Tenryu-ji', desc: 'Morning rickshaw ride through bamboo paths and Hozu River cruise.' },
      { day: 4, title: 'Golden Pavilion & Nishiki Market', desc: 'VIP Kinkaku-ji access and culinary walking tour in Nishiki Market.' },
      { day: 5, title: 'Nara Deer Sanctuary & Todai-ji', desc: 'Chauffeur day trip to Nara Great Buddha and sacred cedar park.' },
      { day: 6, title: 'Uji Green Tea Farm & Onsen Evening', desc: 'Tea harvest experience in Uji and evening natural mineral onsen soak.' },
      { day: 7, title: 'Farewell Tea & Departure', desc: 'Garden breakfast and private airport transfer.' }
    ],
    includedServices: ['6 nights at Aman Kyoto', 'Daily gourmet breakfast & 2 Kaiseki dinners', 'Private chauffeur & Shinkansen Green Car', 'Temple entrance permits & tea ceremony'],
    excludedServices: ['International flights', 'Visa procurement fees', 'Travel insurance'],
    facilities: ['Mineral Onsen', 'Shinkansen Included', 'Chauffeur Driven', 'English Speaking Guide'],
    images: ['/package-images/5-kyoto.webp', '/destination-images/kyoto.webp', '/hotel-images/aman-kyoto.jpg']
  },
  6: {
    title: 'Dubai Desert & Skyline Escape',
    destination: 'Dubai, UAE',
    category: 'Luxury & Wellness',
    location: 'Dubai, UAE',
    days: 4,
    nights: 3,
    price: 450,
    rating: 4.9,
    hotel: {
      name: 'Jumeirah Emirates Towers & Desert Resort',
      details: 'Architectural icons paired with Arabian desert conservation tranquility and marina views.',
      address: 'Sheikh Zayed Road, Dubai, UAE',
      rating: 4.9,
      amenities: ['Skyline Lounge', 'Desert Infinity Pool', 'Private Safari', '24/7 Concierge'],
      imageUrl: '/hotel-images/jumeirah-emirates-towers.webp'
    },
    guide: {
      name: 'Tariq Al-Fahim',
      bio: 'Licensed UAE cultural ambassador and desert naturalist specializing in Bedouin heritage and modern Dubai.',
      languages: ['English', 'Arabic'],
      rating: 4.9,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private 4x4 Range Rover & Marina Yacht',
      model: 'Range Rover Vogue & Private Yacht',
      capacity: 'Up to 4 guests',
      details: 'DXB transfers, desert 4x4 safari, and sunset marina yacht cruise included.',
      imageUrl: '/vehicle-images/range-rover-velar.webp'
    },
    itinerary: [
      { day: 1, title: 'Dubai Arrival & Burj Khalifa VIP', desc: 'Airport pickup, Burj Khalifa Level 148 sunset lounge, and fountain dining.' },
      { day: 2, title: 'Arabian Desert Conservation Safari', desc: 'Morning wildlife drive, falconry show, and dune dinner under the stars.' },
      { day: 3, title: 'Dubai Marina Yacht Cruise', desc: 'Private 2-hour Palm Jumeirah yacht charter with onboard refreshments.' },
      { day: 4, title: 'Historic Creek Souks & Departure', desc: 'Abra boat ride through gold & spice souks and transfer to DXB airport.' }
    ],
    includedServices: ['3 nights luxury hotel stay', 'Daily breakfast & desert starlight dinner', 'Private 4x4 safari', 'Burj Khalifa VIP access & yacht charter'],
    excludedServices: ['International flights', 'UAE tourist visa', 'Travel insurance'],
    facilities: ['Desert Safari', 'Yacht Cruise', 'Burj Khalifa VIP', '4x4 Chauffeur'],
    images: ['/package-images/6-dubai.webp', '/destination-images/dubai.webp', '/hotel-images/jumeirah-emirates-towers.webp']
  },
  7: {
    title: 'Paris VIP Art & Seine Gastronomy',
    destination: 'Paris, France',
    category: 'International Getaways',
    location: 'Paris, France',
    days: 5,
    nights: 4,
    price: 1650,
    rating: 4.8,
    hotel: {
      name: 'Hotel Lutetia, Saint-Germain-des-Pres',
      details: 'Legendary Left Bank palace hotel combining Belle Epoque heritage, Michelin cuisine, and holistic spa.',
      address: '45 Boulevard Raspail, 75006 Paris, France',
      rating: 4.88,
      amenities: ['Akasha Holistic Spa', 'Michelin Dining', 'Left Bank Views', 'Concierge'],
      imageUrl: '/hotel-images/lutetia-paris.webp'
    },
    guide: {
      name: 'Claire Beauchamp',
      bio: 'Sorbonne art historian curating private museum visits at the Louvre, Musee d-Orsay, and Versailles.',
      languages: ['English', 'French', 'Spanish'],
      rating: 4.95,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Mercedes-Benz E-Class & Seine Yacht',
      model: 'Mercedes-Benz E-Class Sedan',
      capacity: 'Up to 3 guests',
      details: 'CDG transfers, private Versailles chauffeur, and evening champagne Seine river cruise.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Paris Arrival & Saint-Germain Stroll', desc: 'Meet at CDG, check in at Hotel Lutetia, and welcome bistro dinner.' },
      { day: 2, title: 'Louvre VIP Skip-the-Line', desc: 'Guided art tour of the Louvre followed by Palais-Royal lunch.' },
      { day: 3, title: 'Versailles Palace & Gardens', desc: 'Chauffeur trip to Palace of Versailles Hall of Mirrors and gardens.' },
      { day: 4, title: 'Montmartre & Champagne Seine Cruise', desc: 'Artist quarter walk and private evening Seine champagne cruise.' },
      { day: 5, title: 'Parisian Breakfast & Departure', desc: 'Leisurely morning pastry tasting and private CDG airport transfer.' }
    ],
    includedServices: ['4 nights at Hotel Lutetia', 'Daily breakfast & 2 gourmet dinners', 'Louvre VIP tickets', 'Seine champagne cruise', 'Private Versailles transfers'],
    excludedServices: ['International airfare', 'Schengen visa fees', 'Travel insurance'],
    facilities: ['Palace Hotel Stay', 'Private Seine Cruise', 'Versailles Excursion', 'Private Chauffeur'],
    images: ['/package-images/7-paris.webp', '/destination-images/paris.webp', '/hotel-images/lutetia-paris.webp']
  },
  8: {
    title: 'Rajasthan Royal Palaces & Desert Safari',
    destination: 'Jaipur & Udaipur, India',
    category: 'Culture & Heritage',
    location: 'Jaipur & Udaipur, India',
    days: 6,
    nights: 5,
    price: 1280,
    rating: 4.8,
    hotel: {
      name: 'Rambagh Palace, Jaipur',
      details: 'Former residence of the Maharaja of Jaipur with marble corridors, royal peacock gardens, and heritage hospitality.',
      address: 'Bhawani Singh Road, Jaipur 302005, India',
      rating: 4.95,
      amenities: ['Jiva Grand Spa', 'Royal Gardens', 'Heritage Car Transfers', 'Royal Butler'],
      imageUrl: '/hotel-images/rambagh-palace.webp'
    },
    guide: {
      name: 'Vikram Singh Rathore',
      bio: 'Licensed royal heritage guide with 16 years leading cultural tours across Jaipur and Udaipur palaces.',
      languages: ['English', 'Hindi', 'German'],
      rating: 4.95,
      photoUrl: '/guide-avatar.svg'
    },
    transportation: {
      type: 'Private Luxury Chauffeur & Lake Barge',
      model: 'Toyota Innova Crysta & Royal Boat',
      capacity: 'Up to 5 guests',
      details: 'Private intercity chauffeur between Jaipur & Udaipur and sunset Lake Pichola boat cruise.',
      imageUrl: '/vehicle-images/mercedes-e-class.webp'
    },
    itinerary: [
      { day: 1, title: 'Jaipur Arrival & Rambagh Welcome', desc: 'Garland reception, check in at Rambagh Palace, and royal dinner.' },
      { day: 2, title: 'Amber Fort & City Palace Jaipur', desc: 'Private guided tour of Amber Fort, Sheesh Mahal, and Hawa Mahal.' },
      { day: 3, title: 'Aravalli Drive to Udaipur', desc: 'Private scenic drive to Udaipur lakeside heritage hotel.' },
      { day: 4, title: 'Lake Pichola & City Palace Udaipur', desc: 'Royal City Palace tour and sunset cruise to Jagmandir Island.' },
      { day: 5, title: 'Artisan Crafts & Folk Evening', desc: 'Block-printing workshop and Rajasthani cultural music showcase.' },
      { day: 6, title: 'Lakeside Breakfast & Departure', desc: 'Breakfast and chauffeur drop-off at Udaipur airport.' }
    ],
    includedServices: ['5 nights royal palace stays', 'Daily breakfast & 2 royal banquets', 'Private chauffeur throughout Rajasthan', 'Lake Pichola sunset cruise'],
    excludedServices: ['Domestic/international flights', 'Indian visa fees', 'Monument camera charges'],
    facilities: ['Palace Stay', 'Lake Pichola Cruise', 'Amber Fort Guided', 'Private Chauffeur'],
    images: ['/package-images/8-rajasthan.webp', '/destination-images/rajasthan.webp', '/hotel-images/rambagh-palace.webp']
  }
};

// ----------------- SAFE TABLE / COLUMN ENSURE HELPERS -----------------
let packagesReady;
export const ensurePackagesExist = async () => {
  if (packagesReady) return packagesReady;
  packagesReady = (async () => {
    await ensureColumn('packages', 'category', "VARCHAR(100) NULL DEFAULT 'Culture & Heritage'");
    await ensureColumn('packages', 'location', 'VARCHAR(200) NULL');
    await ensureColumn('packages', 'tagent_id', 'INT NULL');

    const [packages] = await pool.execute('SELECT package_id, category, location FROM packages ORDER BY package_id ASC');
    if (packages.length === 0) {
      for (const pkg of CANONICAL_FALLBACK_PACKAGES) {
        await pool.execute(
          `INSERT INTO packages (package_id, title, category, location, description, days, nights, price, image_url, rating, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE category = COALESCE(category, VALUES(category)), location = COALESCE(location, VALUES(location))`,
          [pkg.package_id, pkg.title, pkg.category, pkg.location, pkg.description, pkg.days, pkg.nights, pkg.price, pkg.image_url, pkg.rating]
        );
      }
    } else {
      // Backfill category & location for existing rows seeded without them
      for (const row of packages) {
        const canonical = CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === Number(row.package_id));
        if (canonical && (!row.category || !row.location)) {
          await pool.execute(
            `UPDATE packages SET category = COALESCE(NULLIF(category, ''), ?), location = COALESCE(NULLIF(location, ''), ?) WHERE package_id = ?`,
            [canonical.category, canonical.location, row.package_id]
          );
        }
      }
    }
  })().catch(err => {
    packagesReady = undefined;
    console.warn('Packages setup notice:', err.message);
  });
  return packagesReady;
};

let bookingsColumnsReady;
const ensureBookingColumns = async () => {
  if (bookingsColumnsReady) return bookingsColumnsReady;
  bookingsColumnsReady = (async () => {
    await ensureColumn('bookings', 'booking_type', "VARCHAR(30) DEFAULT 'package'");
    await ensureColumn('bookings', 'package_title', 'VARCHAR(255) NULL');
    await ensureColumn('bookings', 'destination_name', 'VARCHAR(200) NULL');
    await ensureColumn('bookings', 'departure_city', 'VARCHAR(200) NULL');
    await ensureColumn('bookings', 'carrier', 'VARCHAR(150) NULL');
    await ensureColumn('bookings', 'seat', 'VARCHAR(150) NULL');
    await ensureColumn('bookings', 'gate', 'VARCHAR(80) NULL');
    await ensureColumn('bookings', 'departure_time', 'VARCHAR(50) NULL');
    await ensureColumn('bookings', 'payment_method', 'VARCHAR(50) NULL');
    await ensureColumn('bookings', 'guide_name', 'VARCHAR(150) NULL');
  })().catch(err => {
    bookingsColumnsReady = undefined;
    console.warn('Bookings column migration notice:', err.message);
  });
  return bookingsColumnsReady;
};

// ----------------- USERS CRUD & AUTH HELPERS -----------------
export const createUser = async ({ name, email, password, phone, country = '', role = 'CUSTOMER', avatar_url = '' }) => {
  const passwordHash = bcrypt.hashSync(password, 10);
  await ensureColumn('users', 'country', "VARCHAR(100) NULL DEFAULT ''");
  await ensureColumn('users', 'provider', "VARCHAR(50) NULL DEFAULT 'email'");
  const [result] = await pool.execute(
    `INSERT INTO users (name, email, password, phone, country, role, avatar_url, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    [name, email.toLowerCase().trim(), passwordHash, phone || '', country || '', role || 'CUSTOMER', avatar_url || '']
  );

  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, phone, country, avatar_url, role, is_active, created_at FROM users WHERE user_id = ?`,
    [result.insertId]
  );
  return rows[0];
};

export const findUserByEmail = async (email) => {
  const cleanEmail = String(email || '').toLowerCase().trim();
  const targetEmail = EMAIL_ALIASES[cleanEmail] || cleanEmail;
  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, password, phone, avatar_url, role, is_active, created_at FROM users WHERE email = ? OR email = ?`,
    [cleanEmail, targetEmail]
  );
  if (rows[0]) return rows[0];

  const [adminRows] = await pool.execute(
    `SELECT admin_id AS user_id, admin_id AS id, name, email, password, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM admin WHERE email = ? OR email = ?`,
    [cleanEmail, targetEmail]
  );
  return adminRows[0] || null;
};

export const findUserById = async (userId, role = '') => {
  if (String(role).toUpperCase() === 'ADMIN') {
    const [adminRows] = await pool.execute(
      `SELECT admin_id AS user_id, admin_id AS id, name, email, password, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM admin WHERE admin_id = ?`,
      [userId]
    );
    if (adminRows[0]) return adminRows[0];
  }
  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, password, phone, avatar_url, role, is_active, created_at FROM users WHERE user_id = ?`,
    [userId]
  );
  return rows[0] || null;
};

export const findUserByPhone = async (phone) => {
  if (!phone) return null;
  const cleanPhone = String(phone).trim();
  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, password, phone, avatar_url, role, is_active, created_at FROM users WHERE phone = ?`,
    [cleanPhone]
  );
  if (rows[0]) return rows[0];

  const [adminRows] = await pool.execute(
    `SELECT admin_id AS user_id, admin_id AS id, name, email, password, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM admin WHERE phone = ?`,
    [cleanPhone]
  );
  return adminRows[0] || null;
};

export const getAllUsers = async () => {
  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, phone, avatar_url, role, is_active, created_at FROM users ORDER BY user_id DESC`
  );
  return rows;
};

export const updateUserProfile = async (userId, { name, phone, avatar_url }) => {
  if (avatar_url !== undefined) {
    await pool.execute(
      `UPDATE users SET name = ?, phone = ?, avatar_url = ? WHERE user_id = ?`,
      [name, phone || '', avatar_url || '', userId]
    );
  } else {
    await pool.execute(
      `UPDATE users SET name = ?, phone = ? WHERE user_id = ?`,
      [name, phone || '', userId]
    );
  }
  const [rows] = await pool.execute(
    `SELECT user_id, user_id AS id, name, email, phone, avatar_url, role, is_active, created_at FROM users WHERE user_id = ?`,
    [userId]
  );
  return rows[0];
};

export const changeUserPassword = async ({ userId, email, role, currentPassword, newPassword, legacyDemoAlts = {} }) => {
  let account = userId ? await findUserById(userId, role) : null;
  if (!account && email) account = await findUserByEmail(email);
  if (!account) return { success: false, status: 404, message: 'Account record not found.' };

  const storedHash = String(account.password || '');
  const isLegacyHash = LEGACY_SEED_HASHES.has(storedHash);
  const passwordMatches =
    (await bcrypt.compare(currentPassword, storedHash)) ||
    (isLegacyHash && Boolean(legacyDemoAlts[account.email]?.includes(currentPassword)));

  if (!passwordMatches) {
    return { success: false, status: 401, message: 'Current password is incorrect.' };
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  if (String(account.role || '').toUpperCase() === 'ADMIN') {
    const [resAdmin] = await pool.execute('UPDATE admin SET password = ? WHERE email = ?', [nextHash, account.email]);
    if (resAdmin.affectedRows === 0) {
      await pool.execute('UPDATE users SET password = ? WHERE user_id = ?', [nextHash, account.user_id]);
    }
  } else {
    await pool.execute('UPDATE users SET password = ? WHERE user_id = ?', [nextHash, account.user_id]);
  }
  return { success: true, message: 'Password updated successfully!' };
};

// ----------------- PACKAGES QUERIES & CRUD -----------------
export const getAllPackages = async () => {
  try {
    await ensurePackagesExist();
    const [rows] = await pool.execute('SELECT * FROM packages WHERE is_active = 1 ORDER BY package_id ASC');
    if (rows.length > 0) {
      return rows.map(row => {
        const canonical = CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === Number(row.package_id));
        return {
          ...row,
          id: row.package_id,
          category: row.category || canonical?.category || 'Culture & Heritage',
          location: row.location || canonical?.location || 'Global Destination',
          destination: row.location || canonical?.destination || 'Global Destination',
          image_url: row.image_url || canonical?.image_url || '/package-images/1-maldives.webp'
        };
      });
    }
  } catch (err) {
    console.warn('MySQL packages query fallback:', err.message);
  }
  return CANONICAL_FALLBACK_PACKAGES;
};

export const getPackageById = async (packageId) => {
  const numId = Number(packageId);
  if (!Number.isInteger(numId) || numId <= 0) return null;

  const enriched = PACKAGE_DETAILS_MAP[numId] || null;
  let base = null;

  try {
    await ensurePackagesExist();
    const [rows] = await pool.execute('SELECT * FROM packages WHERE package_id = ? AND is_active = 1', [numId]);
    base = rows[0] || null;
  } catch (err) {
    console.warn('MySQL package detail fallback:', err.message);
  }

  if (!base && !enriched) return null;

  const fallbackMeta = CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === numId);
  const hotelFallback = PACKAGE_DETAILS_MAP[1].hotel;
  const guideFallback = PACKAGE_DETAILS_MAP[1].guide;
  const transportFallback = PACKAGE_DETAILS_MAP[1].transportation;

  return {
    id: base?.package_id || numId,
    package_id: base?.package_id || numId,
    title: base?.title || enriched?.title || 'Curated Tour Package',
    category: base?.category || enriched?.category || fallbackMeta?.category || 'Culture & Heritage',
    location: base?.location || enriched?.location || fallbackMeta?.location || 'Global Destination',
    description: base?.description || fallbackMeta?.description || 'Thoughtfully crafted travel journey featuring verified stays and licensed guides.',
    days: Number(base?.days || enriched?.days || 5),
    nights: Number(base?.nights || enriched?.nights || 4),
    price: Number(base?.price || enriched?.price || 1200),
    rating: Number(base?.rating || enriched?.rating || 4.8),
    imageUrl: base?.image_url || enriched?.images?.[0] || '/package-images/1-maldives.webp',
    image: base?.image_url || enriched?.images?.[0] || '/package-images/1-maldives.webp',
    destination: enriched?.destination || base?.location || 'Global Destination',
    hotel: enriched?.hotel || hotelFallback,
    guide: enriched?.guide || guideFallback,
    transportation: enriched?.transportation || transportFallback,
    itinerary: enriched?.itinerary || [{ day: 1, title: 'Arrival & Welcome', desc: 'Private arrival transfer and hotel check-in.' }],
    includedServices: enriched?.includedServices || ['Curated hotel accommodation', 'Daily gourmet breakfast', 'Local guide & transfers'],
    excludedServices: enriched?.excludedServices || ['International airfare', 'Personal travel insurance'],
    facilities: enriched?.facilities || ['Wi-Fi Included', 'Concierge Support', 'Private Transfers'],
    images: enriched?.images || [base?.image_url || '/package-images/1-maldives.webp']
  };
};

// ----------------- USER DASHBOARD AGGREGATION -----------------
export const getUserDashboardData = async (email) => {
  const user = await findUserByEmail(email);
  if (!user) return null;

  const userId = user.user_id;

  await ensurePackagesExist();
  await ensureBookingColumns();
  const packagesList = await getAllPackages();

  const [bookings] = await pool.execute(
    `SELECT 
        b.booking_id,
        CONCAT('BK-', b.booking_id) AS display_id,
        b.package_id,
        b.hotel_id,
        b.vehicle_id,
        b.guide_id,
        b.coupon_id,
        COALESCE(NULLIF(b.booking_type, ''), IF(b.guide_id IS NOT NULL AND b.package_id IS NULL AND b.hotel_id IS NULL AND b.vehicle_id IS NULL, 'guide', IF(b.hotel_id IS NOT NULL AND b.package_id IS NULL, 'hotel', IF(b.vehicle_id IS NOT NULL AND b.package_id IS NULL, COALESCE(v.type, 'car'), 'package')))) AS booking_type,
        b.start_date,
        b.end_date,
        b.guests,
        b.subtotal,
        b.discount,
        b.total_amount,
        b.status,
        b.notes,
        b.created_at,
        COALESCE(NULLIF(b.package_title, ''), p.title, h.name, v.model, CONCAT('Private Guided Excursion with ', g.name), 'Travel Reservation') AS package_title,
        COALESCE(NULLIF(b.destination_name, ''), p.location, h.address, g.location, '') AS destination_name,
        COALESCE(b.departure_city, '') AS departure_city,
        COALESCE(b.carrier, '') AS carrier,
        COALESCE(b.seat, '') AS seat,
        COALESCE(b.gate, '') AS gate,
        COALESCE(b.departure_time, '') AS departure_time,
        COALESCE(b.payment_method, 'card') AS payment_method,
        COALESCE(NULLIF(b.guide_name, ''), g.name, NULL) AS guide_name,
        COALESCE(p.image_url, h.image_url, v.image_url, g.image_url, g.photo_url, '/package-images/1-maldives.webp') AS package_image,
        p.days,
        p.nights
     FROM bookings b
     LEFT JOIN packages p ON b.package_id = p.package_id
     LEFT JOIN hotels h ON b.hotel_id = h.hotel_id
     LEFT JOIN vehicles v ON b.vehicle_id = v.vehicle_id
     LEFT JOIN tour_guides g ON b.guide_id = g.guide_id
     WHERE b.user_id = ?
     ORDER BY b.booking_id DESC`,
    [userId]
  );

  const wishlist = await getWishlistByUser(userId);
  const reviews = await getReviewsByUser(userId);
  const notifications = await getNotificationsByUser(userId);
  const tripPlans = await getTripPlansByUser(userId);
  const supportTickets = await getSupportTicketsByUser({ userId, email: user.email });

  const { password: _password, ...userProfile } = user;

  return {
    user: userProfile,
    bookings,
    wishlist,
    reviews,
    notifications,
    tripPlans,
    supportTickets,
    allPackages: packagesList,
    stats: {
      totalBookings: bookings.length,
      activeBookings: bookings.filter(b => b.status === 'confirmed').length,
      wishlistCount: wishlist.length,
      reviewsCount: reviews.length,
      unreadNotificationsCount: notifications.filter(n => !n.is_read).length
    }
  };
};

// ----------------- SERVER-SIDE PRICING & FOREIGN KEY RESOLUTION -----------------
const resolveExistingFk = async (conn, table, column, id) => {
  const num = Number(id);
  if (!Number.isInteger(num) || num <= 0) return null;
  try {
    const [rows] = await conn.execute(`SELECT \`${column}\` FROM \`${table}\` WHERE \`${column}\` = ? LIMIT 1`, [num]);
    return rows.length > 0 ? num : null;
  } catch {
    return null;
  }
};

export const calculateAuthoritativeBookingQuote = async ({
  conn = pool,
  userId,
  packageId = null,
  hotelId = null,
  _vehicleId = null,
  guideId = null,
  couponCode = '',
  couponId = null,
  bookingType = 'package',
  guests = 2,
  startDate = null,
  endDate = null,
  clientAmount = null
}) => {
  const guestCount = Math.max(1, Math.min(30, Number(guests) || 1));
  const typeClean = String(bookingType || 'package').toLowerCase();

  let computedSubtotal = null;
  let resolvedPackageTitle = null;
  let resolvedDestination = null;

  // 1. Authoritative lookup for Tour Package
  if (packageId && (typeClean === 'package' || !['flight', 'train', 'bus', 'car', 'bike', 'guide'].includes(typeClean))) {
    const [pkgRows] = await conn.execute('SELECT package_id, title, location, price FROM packages WHERE package_id = ? AND is_active = 1', [Number(packageId)]).catch(() => [[]]);
    const pkgRow = pkgRows[0] || CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === Number(packageId));
    if (pkgRow) {
      computedSubtotal = Number(pkgRow.price) * guestCount;
      resolvedPackageTitle = pkgRow.title;
      resolvedDestination = pkgRow.location || pkgRow.destination || '';
    }
  }

  // 2. Standalone Tour Guide Booking
  if (typeClean === 'guide' && guideId) {
    const [guideRows] = await conn.execute('SELECT guide_id, name, location, price_per_day FROM tour_guides WHERE guide_id = ? AND is_active = 1', [Number(guideId)]).catch(() => [[]]);
    const gRow = guideRows[0] || CANONICAL_FALLBACK_GUIDES.find(g => g.guide_id === Number(guideId));
    if (gRow) {
      computedSubtotal = Number(gRow.price_per_day || gRow.dailyRate || 350);
      resolvedPackageTitle = `Private Guided Excursion with ${gRow.name}`;
      resolvedDestination = gRow.location || '';
    }
  } else if (guideId && computedSubtotal !== null) {
    // Optional add-on tour guide fee during CheckoutModal
    const ADDON_GUIDE_FEES = { 1: 120, 2: 95, 3: 110, 4: 85, 110: 95, 111: 120, 112: 110, 113: 85 };
    const [gRows] = await conn.execute('SELECT guide_id, price_per_day FROM tour_guides WHERE guide_id = ?', [Number(guideId)]).catch(() => [[]]);
    const addonFee = ADDON_GUIDE_FEES[Number(guideId)] ?? (gRows[0] ? Math.min(200, Number(gRows[0].price_per_day)) : 0);
    computedSubtotal += addonFee;
  }

  // 3. Hotel Booking
  if (typeClean === 'hotel' && hotelId && computedSubtotal === null) {
    const [hRows] = await conn.execute('SELECT hotel_id, name, address, COALESCE(price_per_night, price_per_unit) AS rate FROM hotels WHERE hotel_id = ?', [Number(hotelId)]).catch(() => [[]]);
    const hRow = hRows[0] || CANONICAL_FALLBACK_HOTELS.find(h => h.hotel_id === Number(hotelId));
    if (hRow) {
      const days = startDate && endDate ? Math.max(1, Math.ceil((new Date(endDate) - new Date(startDate)) / 86400000) || 1) : 1;
      computedSubtotal = Number(hRow.rate || hRow.price_per_night || 250) * days;
      resolvedPackageTitle = hRow.name;
      resolvedDestination = hRow.address || '';
    }
  }

  // 4. Transport & Fast-Booking Minimum Validation
  if (computedSubtotal === null) {
    const MIN_TYPE_RATE = { flight: 40, train: 15, bus: 10, car: 25, bike: 20, vehicle: 25, hotel: 50, guide: 50, package: 50 };
    const minUnit = MIN_TYPE_RATE[typeClean] ?? 20;
    const rawClient = Number(clientAmount);
    if (!Number.isFinite(rawClient) || rawClient < minUnit || rawClient > 500000) {
      return { valid: false, message: `Invalid booking amount for ${typeClean} (minimum $${minUnit}).` };
    }
    computedSubtotal = Number(rawClient.toFixed(2));
  }

  // 5. Authoritative Coupon Verification (expiry, min_amount, max_uses, per-user redemption)
  let verifiedDiscount = 0;
  let verifiedCouponId = null;
  if (couponCode || couponId) {
    await ensureCouponsTable().catch(() => {});
    const whereClause = couponCode ? 'UPPER(code) = UPPER(?)' : 'coupon_id = ?';
    const paramVal = couponCode ? String(couponCode).trim() : Number(couponId);
    const [cRows] = await conn.execute(
      `SELECT coupon_id, code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active FROM coupons WHERE ${whereClause} AND is_active = 1 LIMIT 1`,
      [paramVal]
    ).catch(() => [[]]);
    const coupon = cRows[0];
    if (!coupon) {
      return { valid: false, message: 'Invalid or inactive coupon code.' };
    }
    if (coupon.expires_at && new Date(coupon.expires_at) < new Date(new Date().toISOString().slice(0, 10))) {
      return { valid: false, message: 'This coupon code has expired.' };
    }
    if (coupon.max_uses != null && Number(coupon.used_count || 0) >= Number(coupon.max_uses)) {
      return { valid: false, message: 'This coupon has reached its maximum usage limit.' };
    }
    if (coupon.min_amount && computedSubtotal < Number(coupon.min_amount)) {
      return { valid: false, message: `Minimum booking amount of $${coupon.min_amount} required for this coupon.` };
    }
    if (userId) {
      const [priorUse] = await conn.execute(
        `SELECT booking_id FROM bookings WHERE user_id = ? AND coupon_id = ? AND status != 'cancelled' LIMIT 1`,
        [userId, coupon.coupon_id]
      ).catch(() => [[]]);
      if (priorUse.length > 0) {
        return { valid: false, message: `You have already redeemed coupon ${coupon.code}.` };
      }
    }
    verifiedCouponId = coupon.coupon_id;
    verifiedDiscount = coupon.discount_type === 'percentage'
      ? Math.round((computedSubtotal * Number(coupon.discount_value)) / 100)
      : Number(coupon.discount_value);
    verifiedDiscount = Math.min(verifiedDiscount, computedSubtotal);
  }

  const finalTotal = Math.max(0, Number((computedSubtotal - verifiedDiscount).toFixed(2)));
  return {
    valid: true,
    subtotal: computedSubtotal,
    discount: verifiedDiscount,
    totalAmount: finalTotal,
    couponId: verifiedCouponId,
    resolvedPackageTitle,
    resolvedDestination
  };
};

// Create a new booking in MySQL bookings table with safe FK verification
export const createBooking = async ({
  userId,
  packageId = null,
  hotelId = null,
  vehicleId = null,
  guideId = null,
  couponId = null,
  couponCode = null,
  bookingType = 'package',
  packageTitle = null,
  destinationName = null,
  departureCity = null,
  carrier = null,
  seat = null,
  gate = null,
  departureTime = null,
  paymentMethod = 'card',
  guideName = null,
  startDate,
  endDate,
  guests,
  subtotal = null,
  discount = 0.00,
  totalAmount,
  status = 'confirmed',
  notes = ''
}, existingConn = null) => {
  await ensurePackagesExist().catch(() => {});
  await ensureBookingColumns();
  await ensureTourGuidesTable().catch(() => {});

  const conn = existingConn || pool;
  const fkPackageId = await resolveExistingFk(conn, 'packages', 'package_id', packageId);
  const fkHotelId = await resolveExistingFk(conn, 'hotels', 'hotel_id', hotelId);
  const fkVehicleId = await resolveExistingFk(conn, 'vehicles', 'vehicle_id', vehicleId);
  const fkGuideId = await resolveExistingFk(conn, 'tour_guides', 'guide_id', guideId);
  const fkCouponId = await resolveExistingFk(conn, 'coupons', 'coupon_id', couponId);

  const finalSubtotal = subtotal !== null ? Number(subtotal) : Number(totalAmount);
  const [result] = await conn.execute(
    `INSERT INTO bookings (
       user_id, package_id, hotel_id, vehicle_id, guide_id, coupon_id,
       booking_type, package_title, destination_name, departure_city, carrier, seat, gate, departure_time, payment_method, guide_name,
       start_date, end_date, guests, subtotal, discount, total_amount, status, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      fkPackageId,
      fkHotelId,
      fkVehicleId,
      fkGuideId,
      fkCouponId,
      String(bookingType || 'package').slice(0, 30),
      packageTitle || null,
      destinationName || null,
      departureCity || null,
      carrier || null,
      seat || null,
      gate || null,
      departureTime || null,
      paymentMethod || 'card',
      guideName || null,
      startDate || new Date().toISOString().slice(0, 10),
      endDate || new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10),
      guests ? Number(guests) : 2,
      finalSubtotal,
      Number(discount) || 0.00,
      Number(totalAmount),
      status || 'confirmed',
      notes || (couponCode ? `Coupon ${couponCode} applied` : '')
    ]
  );
  return result.insertId;
};

// Atomic transactional checkout & payment recording
export const processCheckoutTransaction = async (payload) => {
  await ensurePackagesExist().catch(() => {});
  await ensureBookingColumns();
  await ensurePaymentsTable();
  await ensureNotificationsTable();
  await ensureCouponsTable().catch(() => {});
  await ensureTourGuidesTable().catch(() => {});

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let bookingId = payload.bookingId ? Number(payload.bookingId) : null;
    let finalAmount = Number(payload.amount);
    let couponId = payload.couponId ? Number(payload.couponId) : null;

    if (bookingId) {
      const [existingRows] = await conn.execute(
        'SELECT booking_id, user_id, total_amount, status, coupon_id FROM bookings WHERE booking_id = ? FOR UPDATE',
        [bookingId]
      );
      const existing = existingRows[0];
      if (!existing) {
        const err = new Error('Booking not found.');
        err.statusCode = 404;
        throw err;
      }
      if (String(existing.user_id) !== String(payload.userId)) {
        const err = new Error('You cannot pay for another user booking.');
        err.statusCode = 403;
        throw err;
      }
      if (existing.status === 'cancelled') {
        const err = new Error('Cancelled bookings cannot be paid.');
        err.statusCode = 400;
        throw err;
      }
      finalAmount = Number(existing.total_amount);
      couponId = existing.coupon_id || couponId;
    } else {
      const quote = await calculateAuthoritativeBookingQuote({
        conn,
        userId: payload.userId,
        packageId: payload.packageId,
        hotelId: payload.hotelId,
        vehicleId: payload.vehicleId,
        guideId: payload.guideId,
        couponId: payload.couponId,
        couponCode: payload.couponCode,
        bookingType: payload.bookingType,
        guests: payload.guests,
        startDate: payload.startDate,
        endDate: payload.endDate,
        clientAmount: payload.subtotal || payload.amount
      });
      if (!quote.valid) {
        const err = new Error(quote.message);
        err.statusCode = 400;
        throw err;
      }

      finalAmount = quote.totalAmount;
      couponId = quote.couponId;

      bookingId = await createBooking({
        ...payload,
        packageTitle: payload.packageTitle || quote.resolvedPackageTitle,
        destinationName: payload.destinationName || quote.resolvedDestination,
        couponId,
        subtotal: quote.subtotal,
        discount: quote.discount,
        totalAmount: finalAmount,
        status: 'confirmed'
      }, conn);
    }

    const ref = payload.transactionRef || `TXN-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    const [payRes] = await conn.execute(
      `INSERT INTO payments (booking_id, user_id, amount, method, status, transaction_ref, paid_at)
       VALUES (?, ?, ?, ?, 'completed', ?, CURRENT_TIMESTAMP)`,
      [bookingId, payload.userId, finalAmount, payload.method || 'card', ref]
    );

    if (couponId) {
      await conn.execute(
        'UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE coupon_id = ? AND (max_uses IS NULL OR used_count < max_uses)',
        [couponId]
      );
    }

    await conn.execute(
      `INSERT INTO notifications (user_id, title, message, is_read) VALUES (?, ?, ?, 0)`,
      [
        payload.userId,
        'Payment Successful',
        `Your payment of $${Number(finalAmount).toFixed(2)} for booking #BK-${bookingId} was confirmed (Ref: ${ref}).`
      ]
    );

    await conn.commit();
    return {
      bookingId,
      paymentId: payRes.insertId,
      transactionRef: ref,
      amount: finalAmount
    };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
};

// ----------------- WISHLIST -----------------
export const addToWishlist = async ({ userId, packageId }) => {
  const [existing] = await pool.execute(
    `SELECT wishlist_id FROM wishlist WHERE user_id = ? AND target_id = ? AND target_type = 'package'`,
    [userId, packageId]
  );
  if (existing.length > 0) return existing[0].wishlist_id;

  const [result] = await pool.execute(
    `INSERT INTO wishlist (user_id, target_type, target_id) VALUES (?, 'package', ?)`,
    [userId, packageId]
  );
  return result.insertId;
};

export const removeFromWishlist = async ({ userId, packageId }) => {
  const [result] = await pool.execute(
    `DELETE FROM wishlist WHERE user_id = ? AND (target_id = ? OR wishlist_id = ?) AND target_type = 'package'`,
    [userId, packageId, packageId]
  );
  return result.affectedRows > 0;
};

export const getWishlistByUser = async (userId) => {
  await ensurePackagesExist().catch(() => {});
  const [rows] = await pool.execute(
    `SELECT 
        w.wishlist_id,
        w.target_id,
        w.added_at,
        p.package_id,
        p.title,
        p.description,
        p.price,
        p.rating,
        p.image_url,
        p.days,
        p.nights,
        p.location
     FROM wishlist w
     LEFT JOIN packages p ON w.target_id = p.package_id AND w.target_type = 'package'
     WHERE w.user_id = ?
     ORDER BY w.wishlist_id DESC`,
    [userId]
  );

  return rows.map(row => {
    const pkgId = Number(row.package_id || row.target_id);
    const canonical = CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === pkgId);
    return {
      ...row,
      id: pkgId,
      package_id: pkgId,
      title: row.title || canonical?.title || `Saved Adventure #${pkgId}`,
      description: row.description || canonical?.description || '',
      price: Number(row.price || canonical?.price || 1045),
      rating: Number(row.rating || canonical?.rating || 4.8),
      image_url: row.image_url || canonical?.image_url || '/package-images/1-maldives.webp',
      image: row.image_url || canonical?.image_url || '/package-images/1-maldives.webp',
      destination: row.location || canonical?.location || 'Global Destination',
      days: Number(row.days || canonical?.days || 5),
      nights: Number(row.nights || canonical?.nights || 4)
    };
  });
};

// ----------------- SUPPORT TICKETS -----------------
let ticketsReady;
const ensureTicketsTable = () => (ticketsReady ??= (async () => {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS support_tickets (
       ticket_id INT AUTO_INCREMENT PRIMARY KEY,
       ticket_code VARCHAR(40) NULL,
       user_id INT NULL,
       name VARCHAR(100) NOT NULL,
       email VARCHAR(254) NOT NULL,
       category VARCHAR(100) NOT NULL DEFAULT 'General',
       topic VARCHAR(80) NOT NULL DEFAULT 'general',
       subject VARCHAR(200) NULL,
       message TEXT NOT NULL,
       status VARCHAR(20) NOT NULL DEFAULT 'open',
       response TEXT NULL,
       responded_at TIMESTAMP NULL DEFAULT NULL,
       created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
     )`
  );
  await ensureColumn('support_tickets', 'ticket_code', 'VARCHAR(40) NULL');
  await ensureColumn('support_tickets', 'user_id', 'INT NULL');
  await ensureColumn('support_tickets', 'category', "VARCHAR(100) NOT NULL DEFAULT 'General'");
  await ensureColumn('support_tickets', 'subject', 'VARCHAR(200) NULL');
  await ensureColumn('support_tickets', 'response', 'TEXT NULL');
  await ensureColumn('support_tickets', 'responded_at', 'TIMESTAMP NULL DEFAULT NULL');
})().catch(err => { ticketsReady = undefined; throw err; }));

export const createSupportTicket = async ({ ticketCode = null, userId = null, name, email, category = null, topic = 'general', subject = null, message }) => {
  await ensureTicketsTable();
  const code = ticketCode || `TS-${Date.now().toString().slice(-8)}`;
  const [result] = await pool.execute(
    `INSERT INTO support_tickets (ticket_code, user_id, name, email, category, topic, subject, message, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
    [code, userId || null, name, email, category || topic || 'General', topic || 'general', subject || topic || 'Support Request', message]
  );
  return { ticketId: result.insertId, ticketCode: code };
};

export const listSupportTickets = async (limit = 100) => {
  await ensureTicketsTable();
  const [rows] = await pool.execute(
    `SELECT ticket_id, COALESCE(ticket_code, CONCAT('TS-', ticket_id)) AS id, ticket_code, user_id, name, email, category, topic, subject, message, status, response, responded_at, created_at FROM support_tickets ORDER BY ticket_id DESC LIMIT ${Number(limit) | 0}`
  );
  return rows;
};

export const getSupportTicketsByUser = async ({ userId = null, email = '' }) => {
  try {
    await ensureTicketsTable();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const [rows] = await pool.execute(
      `SELECT ticket_id, COALESCE(ticket_code, CONCAT('TS-', ticket_id)) AS id, ticket_code, user_id, name, email, category, topic, subject, message, status, response, responded_at, created_at
       FROM support_tickets
       WHERE (? IS NOT NULL AND user_id = ?) OR LOWER(email) = ?
       ORDER BY ticket_id DESC`,
      [userId || null, userId || null, cleanEmail]
    );
    return rows;
  } catch (err) {
    console.warn('Support tickets fetch notice:', err.message);
    return [];
  }
};

export const updateSupportTicketStatus = async (ticketId, status, responseText = null) => {
  await ensureTicketsTable();
  if (responseText !== null) {
    const [result] = await pool.execute(
      `UPDATE support_tickets SET status = ?, response = ?, responded_at = CURRENT_TIMESTAMP WHERE ticket_id = ?`,
      [status, responseText, ticketId]
    );
    return result.affectedRows > 0;
  }
  const [result] = await pool.execute('UPDATE support_tickets SET status = ? WHERE ticket_id = ?', [status, ticketId]);
  return result.affectedRows > 0;
};

// ----------------- REVIEWS -----------------
let reviewsReady;
const ensureReviewsTable = () => (reviewsReady ??= (async () => {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS reviews (
       review_id INT AUTO_INCREMENT PRIMARY KEY,
       user_id INT NOT NULL,
       booking_id INT NULL,
       package_id INT NULL,
       package_title VARCHAR(255) NULL,
       rating TINYINT NOT NULL,
       comment TEXT NULL,
       updated_at TIMESTAMP NULL DEFAULT NULL,
       created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
     )`
  );
  await ensureColumn('reviews', 'package_id', 'INT NULL');
  await ensureColumn('reviews', 'package_title', 'VARCHAR(255) NULL');
  await ensureColumn('reviews', 'updated_at', 'TIMESTAMP NULL DEFAULT NULL');
})().catch(err => { reviewsReady = undefined; throw err; }));

export const createReview = async ({ userId, bookingId = null, packageId = null, packageTitle = null, rating, comment }) => {
  await ensureReviewsTable();

  let resolvedTitle = packageTitle || null;
  let validBookingId = bookingId ? Number(bookingId) : null;
  let resolvedPkgId = packageId ? Number(packageId) : null;

  if (validBookingId) {
    const [bRows] = await pool.execute(
      `SELECT b.booking_id, b.user_id, b.package_id, b.package_title, b.status, b.end_date, p.title AS pkg_title
       FROM bookings b
       LEFT JOIN packages p ON b.package_id = p.package_id
       WHERE b.booking_id = ?`,
      [validBookingId]
    );
    const bk = bRows[0];
    if (!bk || String(bk.user_id) !== String(userId)) {
      const err = new Error('Selected booking not found in your account.');
      err.statusCode = 403;
      throw err;
    }
    const isPastEndDate = bk.end_date && new Date(bk.end_date) < new Date(new Date().toISOString().slice(0, 10));
    if (String(bk.status || '').toLowerCase() !== 'completed' && !isPastEndDate) {
      const err = new Error('Reviews can only be submitted after your trip dates have completed.');
      err.statusCode = 400;
      throw err;
    }
    resolvedTitle = resolvedTitle || bk.package_title || bk.pkg_title || null;
    resolvedPkgId = resolvedPkgId || bk.package_id || null;
  }

  if (!resolvedTitle && resolvedPkgId) {
    const canonical = CANONICAL_FALLBACK_PACKAGES.find(p => p.package_id === resolvedPkgId);
    resolvedTitle = canonical?.title || null;
  }

  const fkBookingId = validBookingId ? await resolveExistingFk(pool, 'bookings', 'booking_id', validBookingId) : null;

  const [result] = await pool.execute(
    `INSERT INTO reviews (user_id, booking_id, package_id, package_title, rating, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    [userId, fkBookingId, resolvedPkgId, resolvedTitle || 'Tour Experience', rating, comment || null]
  );
  return { reviewId: result.insertId, package_title: resolvedTitle || 'Tour Experience', booking_id: fkBookingId, package_id: resolvedPkgId };
};

export const updateReview = async ({ reviewId, userId, rating, comment, isAdmin = false }) => {
  await ensureReviewsTable();
  const [result] = isAdmin
    ? await pool.execute(
        'UPDATE reviews SET rating = ?, comment = ?, updated_at = CURRENT_TIMESTAMP WHERE review_id = ?',
        [rating, comment || null, reviewId]
      )
    : await pool.execute(
        'UPDATE reviews SET rating = ?, comment = ?, updated_at = CURRENT_TIMESTAMP WHERE review_id = ? AND user_id = ?',
        [rating, comment || null, reviewId, userId]
      );
  return result.affectedRows > 0;
};

export const getReviewsByUser = async (userId) => {
  try {
    await ensureReviewsTable();
    const [rows] = await pool.execute(
      `SELECT r.review_id, r.user_id, r.booking_id, r.package_id,
              COALESCE(NULLIF(r.package_title, ''), NULLIF(b.package_title, ''), p.title, 'Tour Experience') AS package_title,
              r.rating, r.comment, r.updated_at, r.created_at
       FROM reviews r
       LEFT JOIN bookings b ON r.booking_id = b.booking_id
       LEFT JOIN packages p ON COALESCE(r.package_id, b.package_id) = p.package_id
       WHERE r.user_id = ?
       ORDER BY r.review_id DESC`,
      [userId]
    );
    return rows;
  } catch (err) {
    console.warn('Reviews fetch notice:', err.message);
    return [];
  }
};

export const getAllReviews = async (includeEmail = false) => {
  try {
    await ensureReviewsTable();
    const emailSelect = includeEmail ? ', u.email AS user_email' : '';
    const [rows] = await pool.execute(
      `SELECT r.review_id, r.user_id, r.booking_id, r.package_id,
              COALESCE(NULLIF(r.package_title, ''), p.title, 'Tour Experience') AS package_title,
              r.rating, r.comment, r.updated_at, r.created_at, u.name AS user_name${emailSelect}
       FROM reviews r
       LEFT JOIN users u ON r.user_id = u.user_id
       LEFT JOIN packages p ON r.package_id = p.package_id
       ORDER BY r.review_id DESC`
    );
    return rows;
  } catch (err) {
    console.warn('Reviews list fallback:', err.message);
    return [];
  }
};

export const deleteReview = async (reviewId, userId = null, isAdmin = false) => {
  await ensureReviewsTable();
  const [result] = isAdmin
    ? await pool.execute('DELETE FROM reviews WHERE review_id = ?', [reviewId])
    : await pool.execute('DELETE FROM reviews WHERE review_id = ? AND user_id = ?', [reviewId, userId]);
  return result.affectedRows > 0;
};

// ------------- CONTACT MESSAGES -------------
let contactReady;
const ensureContactTable = () => (contactReady ??= (async () => {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS contact_messages (
       contact_id INT AUTO_INCREMENT PRIMARY KEY,
       name VARCHAR(100) NOT NULL,
       email VARCHAR(150) NOT NULL,
       subject VARCHAR(200) NULL,
       message TEXT NOT NULL,
       reply TEXT NULL,
       is_read TINYINT(1) DEFAULT 0,
       replied_at TIMESTAMP NULL,
       created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
     )`
  );
  await ensureColumn('contact_messages', 'reply', 'TEXT NULL');
})().catch(err => { contactReady = undefined; throw err; }));

export const createContactMessage = async ({ name, email, subject, message }) => {
  await ensureContactTable();
  const [result] = await pool.execute(
    `INSERT INTO contact_messages (name, email, subject, message, is_read) VALUES (?, ?, ?, ?, 0)`,
    [name, email, subject || '', message]
  );
  return result.insertId;
};

export const listContactMessages = async (limit = 100) => {
  await ensureContactTable();
  const [rows] = await pool.execute(
    `SELECT contact_id, name, email, subject, message, reply, is_read, replied_at, created_at FROM contact_messages ORDER BY contact_id DESC LIMIT ${Number(limit) | 0}`
  );
  return rows;
};

export const replyContactMessage = async (contactId, reply) => {
  await ensureContactTable();
  const [result] = await pool.execute(
    'UPDATE contact_messages SET is_read = 1, reply = ?, replied_at = CURRENT_TIMESTAMP WHERE contact_id = ?',
    [reply, contactId]
  );
  return result.affectedRows > 0;
};

export const deleteContactMessage = async (contactId) => {
  await ensureContactTable();
  const [result] = await pool.execute('DELETE FROM contact_messages WHERE contact_id = ?', [contactId]);
  return result.affectedRows > 0;
};

// ----------------- PAYMENTS & COUPONS -----------------
let paymentsReady;
const ensurePaymentsTable = () => (paymentsReady ??= pool.execute(
  `CREATE TABLE IF NOT EXISTS payments (
     payment_id INT AUTO_INCREMENT PRIMARY KEY,
     booking_id INT NOT NULL,
     user_id INT NOT NULL,
     amount DECIMAL(10,2) NOT NULL,
     method VARCHAR(50) NOT NULL,
     status VARCHAR(50) DEFAULT 'completed',
     transaction_ref VARCHAR(200) NULL,
     paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   )`
).catch(err => { paymentsReady = undefined; throw err; }));

export const recordPayment = async ({ bookingId, userId, amount, method = 'card', transactionRef }) => {
  await ensurePaymentsTable();
  const ref = transactionRef || `TXN-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
  const [result] = await pool.execute(
    `INSERT INTO payments (booking_id, user_id, amount, method, status, transaction_ref, paid_at)
     VALUES (?, ?, ?, ?, 'completed', ?, CURRENT_TIMESTAMP)`,
    [bookingId, userId, amount, method, ref]
  );
  return { paymentId: result.insertId, transactionRef: ref };
};

let couponsReady;
const ensureCouponsTable = async () => {
  if (couponsReady) return couponsReady;
  couponsReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS coupons (
         coupon_id INT AUTO_INCREMENT PRIMARY KEY,
         code VARCHAR(50) UNIQUE NOT NULL,
         discount_type VARCHAR(20) NOT NULL,
         discount_value DECIMAL(10,2) NOT NULL,
         min_amount DECIMAL(10,2) DEFAULT 0.00,
         max_uses INT DEFAULT 100,
         used_count INT DEFAULT 0,
         expires_at DATE NULL,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
    const [existing] = await pool.execute('SELECT coupon_id FROM coupons LIMIT 1');
    if (existing.length === 0) {
      await pool.execute(
        `INSERT INTO coupons (code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active)
         VALUES ('TRAVEL20', 'percentage', 20.00, 100.00, 500, 0, '2028-12-31', 1),
                ('EXPLORE50', 'fixed', 50.00, 200.00, 200, 0, '2028-12-31', 1),
                ('WELCOME10', 'percentage', 10.00, 100.00, 500, 0, '2028-12-31', 1)`
      );
    }
  })().catch(err => { couponsReady = undefined; throw err; });
  return couponsReady;
};

export const validateCoupon = async (code, amount = 0, userId = null) => {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return { valid: false, message: 'Coupon code is required.' };
  try {
    await ensureCouponsTable();
    const [rows] = await pool.execute(
      `SELECT coupon_id, code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active
       FROM coupons
       WHERE UPPER(code) = UPPER(?) AND is_active = 1`,
      [cleanCode]
    );
    const coupon = rows[0];
    if (!coupon) return { valid: false, message: 'Invalid or expired coupon code.' };
    if (coupon.expires_at && new Date(coupon.expires_at) < new Date(new Date().toISOString().slice(0, 10))) {
      return { valid: false, message: 'This coupon code has expired.' };
    }
    if (coupon.max_uses != null && Number(coupon.used_count || 0) >= Number(coupon.max_uses)) {
      return { valid: false, message: 'This coupon has reached its maximum usage limit.' };
    }
    if (coupon.min_amount && Number(amount) < Number(coupon.min_amount)) {
      return { valid: false, message: `Minimum booking amount of $${coupon.min_amount} required.` };
    }
    if (userId) {
      const [prior] = await pool.execute(
        `SELECT booking_id FROM bookings WHERE user_id = ? AND coupon_id = ? AND status != 'cancelled' LIMIT 1`,
        [userId, coupon.coupon_id]
      ).catch(() => [[]]);
      if (prior.length > 0) {
        return { valid: false, message: `You have already used coupon ${coupon.code}. Each coupon can only be used once per account.` };
      }
    }
    const discount = coupon.discount_type === 'percentage'
      ? Math.round((Number(amount) * Number(coupon.discount_value)) / 100)
      : Number(coupon.discount_value);
    return { valid: true, couponId: coupon.coupon_id, discount: Math.min(discount, Number(amount)), code: coupon.code };
  } catch (err) {
    console.warn('Coupon validation DB fallback:', err.message);
    const fallback = CANONICAL_FALLBACK_COUPONS.find(c => c.code === cleanCode);
    if (!fallback) return { valid: false, message: 'Invalid or expired coupon code.' };
    if (Number(amount) < Number(fallback.min_amount)) {
      return { valid: false, message: `Minimum booking amount of $${fallback.min_amount} required.` };
    }
    const discount = fallback.discount_type === 'percentage'
      ? Math.round((Number(amount) * Number(fallback.discount_value)) / 100)
      : Number(fallback.discount_value);
    return { valid: true, couponId: fallback.coupon_id, discount: Math.min(discount, Number(amount)), code: fallback.code };
  }
};

export const getAllCoupons = async () => {
  try {
    await ensureCouponsTable();
    const [rows] = await pool.execute('SELECT * FROM coupons ORDER BY coupon_id DESC');
    return rows.length > 0 ? rows : CANONICAL_FALLBACK_COUPONS;
  } catch (err) {
    console.warn('Coupons query fallback:', err.message);
    return CANONICAL_FALLBACK_COUPONS;
  }
};

export const createCoupon = async ({ code, discount_type = 'percentage', discount_value, min_amount = 0, max_uses = 100, expires_at = '2028-12-31' }) => {
  await ensureCouponsTable();
  const [result] = await pool.execute(
    `INSERT INTO coupons (code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active)
     VALUES (?, ?, ?, ?, ?, 0, ?, 1)`,
    [code.toUpperCase().trim(), discount_type, Number(discount_value), Number(min_amount), Number(max_uses), expires_at]
  );
  return { coupon_id: result.insertId, code: code.toUpperCase().trim() };
};

export const deleteCoupon = async (id) => {
  await ensureCouponsTable();
  const [result] = await pool.execute('DELETE FROM coupons WHERE coupon_id = ?', [id]);
  return result.affectedRows > 0;
};

// -------------- NOTIFICATIONS --------------
let notificationsReady;
const ensureNotificationsTable = () => (notificationsReady ??= pool.execute(
  `CREATE TABLE IF NOT EXISTS notifications (
     notification_id INT AUTO_INCREMENT PRIMARY KEY,
     user_id INT NOT NULL,
     title VARCHAR(200) NOT NULL,
     message TEXT NULL,
     is_read TINYINT(1) DEFAULT 0,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   )`
).catch(err => { notificationsReady = undefined; throw err; }));

export const createNotification = async ({ userId, title, message }) => {
  await ensureNotificationsTable();
  const [result] = await pool.execute(
    'INSERT INTO notifications (user_id, title, message, is_read) VALUES (?, ?, ?, 0)',
    [userId, title, message]
  );
  return result.insertId;
};

export const getNotificationsByUser = async (userId) => {
  try {
    await ensureNotificationsTable();
    const [rows] = await pool.execute(
      'SELECT notification_id, user_id, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY notification_id DESC',
      [userId]
    );
    return rows;
  } catch (err) {
    console.warn('Notifications fetch notice:', err.message);
    return [];
  }
};

export const markNotificationRead = async (notificationId, userId) => {
  await ensureNotificationsTable();
  const [result] = await pool.execute(
    'UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ?',
    [notificationId, userId]
  );
  return result.affectedRows > 0;
};

export const markAllNotificationsRead = async (userId) => {
  await ensureNotificationsTable();
  await pool.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [userId]);
  return true;
};

// ----------------- DESTINATIONS -----------------
let destinationsReady;
export const ensureDestinationsTable = async () => {
  if (destinationsReady) return destinationsReady;
  destinationsReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS destinations (
         destination_id INT AUTO_INCREMENT PRIMARY KEY,
         name VARCHAR(150) NOT NULL,
         country VARCHAR(100) NOT NULL DEFAULT '',
         location VARCHAR(200) NOT NULL DEFAULT '',
         description TEXT NULL,
         best_time_to_visit VARCHAR(100) NULL,
         popular_attractions JSON NULL,
         image_url VARCHAR(500) NULL,
         price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
         rating DECIMAL(3,1) NULL DEFAULT 4.8,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
    await ensureColumn('destinations', 'country', "VARCHAR(100) NOT NULL DEFAULT ''");
    await ensureColumn('destinations', 'location', "VARCHAR(200) NOT NULL DEFAULT ''");
    await ensureColumn('destinations', 'best_time_to_visit', 'VARCHAR(100) NULL');
    await ensureColumn('destinations', 'price', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
  })().catch(err => { destinationsReady = undefined; throw err; });
  return destinationsReady;
};

export const getAllDestinations = async () => {
  try {
    await ensureDestinationsTable();
    const [rows] = await pool.execute('SELECT * FROM destinations WHERE is_active = 1 ORDER BY destination_id ASC');
    return rows.length > 0 ? rows : CANONICAL_FALLBACK_DESTINATIONS;
  } catch (err) {
    console.warn('Destinations query fallback:', err.message);
    return CANONICAL_FALLBACK_DESTINATIONS;
  }
};

export const createDestination = async ({ name, country, location = '', description = '', best_time_to_visit = '', image_url = '', price = 1200 }) => {
  await ensureDestinationsTable();
  const [result] = await pool.execute(
    `INSERT INTO destinations (name, country, location, description, best_time_to_visit, image_url, price, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    [name, country, location || country, description, best_time_to_visit, image_url, Number(price) || 1200]
  );
  return { destination_id: result.insertId, name, country, location: location || country, description, image_url };
};

export const updateDestination = async (id, { name, country, location, description, best_time_to_visit, image_url }) => {
  await ensureDestinationsTable();
  const [result] = await pool.execute(
    `UPDATE destinations SET
       name = COALESCE(?, name),
       country = COALESCE(?, country),
       location = COALESCE(?, location),
       description = COALESCE(?, description),
       best_time_to_visit = COALESCE(?, best_time_to_visit),
       image_url = COALESCE(?, image_url)
     WHERE destination_id = ?`,
    [name ?? null, country ?? null, location ?? null, description ?? null, best_time_to_visit ?? null, image_url ?? null, id]
  );
  return result.affectedRows > 0;
};

export const deleteDestination = async (id) => {
  await ensureDestinationsTable();
  const [result] = await pool.execute('UPDATE destinations SET is_active = 0 WHERE destination_id = ?', [id]);
  return result.affectedRows > 0;
};

// ----------------- PACKAGES CRUD -----------------
const resolvePartnerId = async (table, idCol, userId) => {
  if (!userId) return null;
  try {
    const [rows] = await pool.execute(`SELECT \`${idCol}\` AS pid FROM \`${table}\` WHERE user_id = ? LIMIT 1`, [userId]);
    return rows[0]?.pid ?? null;
  } catch {
    return null;
  }
};

export const isEntityOwnedByActor = async (domain, entityId, actorId) => {
  if (!entityId || !actorId) return false;
  try {
    if (domain === 'hotel') {
      const [rows] = await pool.execute(
        'SELECT 1 FROM hotels h INNER JOIN hotel_managers hm ON h.manager_id = hm.manager_id WHERE h.hotel_id = ? AND hm.user_id = ? LIMIT 1',
        [entityId, actorId]
      );
      return rows.length > 0;
    }
    if (domain === 'transport') {
      const [rows] = await pool.execute(
        'SELECT 1 FROM vehicles v INNER JOIN transport_providers tp ON v.tprovider_id = tp.tprovider_id WHERE v.vehicle_id = ? AND tp.user_id = ? LIMIT 1',
        [entityId, actorId]
      );
      return rows.length > 0;
    }
    if (domain === 'package') {
      const [rows] = await pool.execute(
        'SELECT 1 FROM packages p INNER JOIN travel_agents ta ON p.tagent_id = ta.tagent_id WHERE p.package_id = ? AND ta.user_id = ? LIMIT 1',
        [entityId, actorId]
      );
      return rows.length > 0;
    }
    if (domain === 'guide') {
      const [rows] = await pool.execute(
        'SELECT 1 FROM tour_guides g WHERE g.guide_id = ? AND g.user_id = ? LIMIT 1',
        [entityId, actorId]
      );
      return rows.length > 0;
    }
  } catch {
    return false;
  }
  return false;
};

export const createPackage = async ({ title, description, days, nights, price, image_url, category = 'International Getaways', location = 'Global Destination', actorId = null }) => {
  await ensurePackagesExist();
  const tagentId = await resolvePartnerId('travel_agents', 'tagent_id', actorId);
  const [result] = await pool.execute(
    `INSERT INTO packages (title, category, location, description, days, nights, price, image_url, rating, tagent_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5.0, ?, 1)`,
    [title, category || 'International Getaways', location || 'Global Destination', description || 'Curated Tour Package', Number(days) || 5, Number(nights) || 4, Number(price) || 1200, image_url || '/package-images/5-kyoto.webp', tagentId]
  );
  return { package_id: result.insertId, title, category, location, price, tagent_id: tagentId };
};

export const updatePackage = async (id, { title, description, days, nights, price, image_url, imageUrl, category, location }, { actorId = null, actorRole = '' } = {}) => {
  await ensurePackagesExist();
  const isAdmin = ['ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'].includes(String(actorRole || '').toUpperCase());
  if (!isAdmin && actorId != null) {
    const owned = await isEntityOwnedByActor('package', id, actorId);
    if (!owned) return { ok: false, status: 403, message: 'You can only edit your own tour packages.' };
  }
  const [result] = await pool.execute(
    `UPDATE packages SET 
       title = COALESCE(?, title),
       category = COALESCE(?, category),
       location = COALESCE(?, location),
       description = COALESCE(?, description),
       days = COALESCE(?, days),
       nights = COALESCE(?, nights),
       price = COALESCE(?, price),
       image_url = COALESCE(?, image_url)
     WHERE package_id = ?`,
    [title ?? null, category ?? null, location ?? null, description ?? null, days ? Number(days) : null, nights ? Number(nights) : null, price ? Number(price) : null, (image_url || imageUrl) ?? null, id]
  );
  return { ok: result.affectedRows > 0, status: result.affectedRows > 0 ? 200 : 404 };
};

export const deletePackage = async (id, { actorId = null, actorRole = '' } = {}) => {
  await ensurePackagesExist();
  const isAdmin = ['ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'].includes(String(actorRole || '').toUpperCase());
  if (!isAdmin && actorId != null) {
    const owned = await isEntityOwnedByActor('package', id, actorId);
    if (!owned) return { ok: false, status: 403, message: 'You can only delete your own tour packages.' };
  }
  const [result] = await pool.execute('UPDATE packages SET is_active = 0 WHERE package_id = ?', [id]);
  return { ok: result.affectedRows > 0, status: result.affectedRows > 0 ? 200 : 404 };
};

// ----------------- TRIP PLANS -----------------
let tripPlansReady;
export const ensureTripPlansTable = async () => {
  if (tripPlansReady) return tripPlansReady;
  tripPlansReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS trip_plans (
         tplan_id INT AUTO_INCREMENT PRIMARY KEY,
         user_id INT NOT NULL,
         destination_id INT NULL,
         title VARCHAR(200) NOT NULL,
         start_date DATE NULL,
         end_date DATE NULL,
         budget DECIMAL(10,2) NULL,
         itinerary JSON NULL,
         status VARCHAR(50) DEFAULT 'planned',
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
  })().catch(err => { tripPlansReady = undefined; throw err; });
  return tripPlansReady;
};

export const createTripPlan = async ({ userId, title, startDate, endDate, budget, itinerary, status = 'Planning' }) => {
  await ensureTripPlansTable();
  const itinObj = typeof itinerary === 'string'
    ? (() => { try { return JSON.parse(itinerary); } catch { return { raw: itinerary }; } })()
    : (itinerary || {});
  const itinJson = JSON.stringify(itinObj);
  const [result] = await pool.execute(
    `INSERT INTO trip_plans (user_id, title, start_date, end_date, budget, itinerary, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, title || 'Custom Itinerary', startDate || '2027-02-10', endDate || '2027-02-15', Number(budget) || 1500, itinJson, status || 'Planning']
  );
  return {
    tplan_id: result.insertId,
    plan_id: result.insertId,
    id: result.insertId,
    user_id: userId,
    title: title || 'Custom Itinerary',
    destination: itinObj.destinationName || '',
    start_date: startDate || '2027-02-10',
    end_date: endDate || '2027-02-15',
    startDate: startDate || '2027-02-10',
    endDate: endDate || '2027-02-15',
    budget: Number(budget) || 1500,
    itinerary: itinObj,
    itinerary_data: itinObj,
    status: status || 'Planning'
  };
};

export const getTripPlansByUser = async (userId) => {
  try {
    await ensureTripPlansTable();
    const [rows] = await pool.execute(
      `SELECT tplan_id, user_id, destination_id, title, start_date, end_date, budget, itinerary, status, created_at
       FROM trip_plans WHERE user_id = ? ORDER BY tplan_id DESC`,
      [userId]
    );
    return rows.map(r => {
      let parsed = {};
      if (typeof r.itinerary === 'string') {
        try { parsed = JSON.parse(r.itinerary || '{}'); } catch { parsed = {}; }
      } else if (r.itinerary && typeof r.itinerary === 'object') {
        parsed = r.itinerary;
      }
      return {
        ...r,
        plan_id: r.tplan_id,
        id: r.tplan_id,
        startDate: r.start_date,
        endDate: r.end_date,
        destination: parsed.destinationName || r.title || '',
        itinerary: parsed,
        itinerary_data: parsed
      };
    });
  } catch (err) {
    console.warn('Trip plans query fallback:', err.message);
    return [];
  }
};

export const updateTripPlan = async ({ planId, userId, title, startDate, endDate, budget, itinerary, status }) => {
  await ensureTripPlansTable();
  const itinJson = itinerary !== undefined
    ? (typeof itinerary === 'string' ? itinerary : JSON.stringify(itinerary))
    : null;
  const [result] = await pool.execute(
    `UPDATE trip_plans SET
       title = COALESCE(?, title),
       start_date = COALESCE(?, start_date),
       end_date = COALESCE(?, end_date),
       budget = COALESCE(?, budget),
       itinerary = COALESCE(?, itinerary),
       status = COALESCE(?, status)
     WHERE tplan_id = ? AND user_id = ?`,
    [title ?? null, startDate ?? null, endDate ?? null, budget != null ? Number(budget) : null, itinJson, status ?? null, planId, userId]
  );
  return result.affectedRows > 0;
};

export const deleteTripPlan = async ({ planId, userId, isAdmin = false }) => {
  await ensureTripPlansTable();
  const [result] = isAdmin
    ? await pool.execute('DELETE FROM trip_plans WHERE tplan_id = ?', [planId])
    : await pool.execute('DELETE FROM trip_plans WHERE tplan_id = ? AND user_id = ?', [planId, userId]);
  return result.affectedRows > 0;
};

// ----------------- HOTELS -----------------
let hotelsReady;
export const ensureHotelsTable = async () => {
  if (hotelsReady) return hotelsReady;
  hotelsReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS hotels (
         hotel_id INT AUTO_INCREMENT PRIMARY KEY,
         destination_id INT NULL,
         manager_id INT NULL,
         name VARCHAR(150) NOT NULL,
         address VARCHAR(300) NOT NULL,
         star_rating INT DEFAULT 5,
         price_per_unit DECIMAL(10,2) NOT NULL DEFAULT 250.00,
         price_per_night DECIMAL(10,2) NOT NULL DEFAULT 250.00,
         amenities JSON NULL,
         image_url VARCHAR(500) NULL,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
    await ensureColumn('hotels', 'manager_id', 'INT NULL');
    await ensureColumn('hotels', 'star_rating', 'INT DEFAULT 5');
    await ensureColumn('hotels', 'price_per_night', 'DECIMAL(10,2) NOT NULL DEFAULT 250.00');
  })().catch(err => { hotelsReady = undefined; throw err; });
  return hotelsReady;
};

export const getAllHotels = async () => {
  try {
    await ensureHotelsTable();
    const [rows] = await pool.execute('SELECT * FROM hotels WHERE is_active = 1 ORDER BY hotel_id ASC');
    if (rows.length > 0) {
      return rows.map(h => ({
        ...h,
        price_per_night: Number(h.price_per_night || h.price_per_unit || 250),
        price_per_unit: Number(h.price_per_unit || h.price_per_night || 250),
        star_rating: Number(h.star_rating || h.rating || 5)
      }));
    }
    return CANONICAL_FALLBACK_HOTELS;
  } catch (err) {
    console.warn('Hotels query fallback:', err.message);
    return CANONICAL_FALLBACK_HOTELS;
  }
};

export const createHotel = async ({ name, address, price_per_night, star_rating = 5, image_url = '', amenities = null, actorId = null }) => {
  await ensureHotelsTable();
  const managerId = await resolvePartnerId('hotel_managers', 'manager_id', actorId);
  const amJson = typeof amenities === 'string' ? amenities : JSON.stringify(amenities || []);
  const rate = Number(price_per_night) || 250;
  const [result] = await pool.execute(
    `INSERT INTO hotels (manager_id, name, address, price_per_unit, price_per_night, star_rating, rating, image_url, amenities, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [managerId, name, address || 'City Center', rate, rate, Number(star_rating) || 5, Number(star_rating) || 5, image_url || '/hotel-images/aman-kyoto.jpg', amJson]
  );
  return { hotel_id: result.insertId, name, price_per_night: rate, manager_id: managerId };
};

// ----------------- VEHICLES -----------------
let vehiclesReady;
export const ensureVehiclesTable = async () => {
  if (vehiclesReady) return vehiclesReady;
  vehiclesReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS vehicles (
         vehicle_id INT AUTO_INCREMENT PRIMARY KEY,
         tprovider_id INT NULL,
         type VARCHAR(100) NOT NULL,
         model VARCHAR(150) NOT NULL,
         capacity INT NOT NULL DEFAULT 4,
         price_per_day DECIMAL(10,2) NOT NULL DEFAULT 85.00,
         image_url VARCHAR(500) NULL,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
  })().catch(err => { vehiclesReady = undefined; throw err; });
  return vehiclesReady;
};

export const getAllVehicles = async () => {
  try {
    await ensureVehiclesTable();
    const [rows] = await pool.execute('SELECT * FROM vehicles WHERE is_active = 1 ORDER BY vehicle_id ASC');
    return rows.length > 0 ? rows : CANONICAL_FALLBACK_VEHICLES;
  } catch (err) {
    console.warn('Vehicles query fallback:', err.message);
    return CANONICAL_FALLBACK_VEHICLES;
  }
};

export const createVehicle = async ({ type, model, capacity = 4, price_per_day = 85.00, image_url = '', actorId = null }) => {
  await ensureVehiclesTable();
  const tproviderId = await resolvePartnerId('transport_providers', 'tprovider_id', actorId);
  const [result] = await pool.execute(
    `INSERT INTO vehicles (tprovider_id, type, model, capacity, price_per_day, image_url, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [tproviderId, type || 'Car', model, Number(capacity) || 4, Number(price_per_day) || 85.00, image_url || '/vehicle-images/mercedes-e-class.webp']
  );
  return { vehicle_id: result.insertId, type, model, price_per_day, tprovider_id: tproviderId };
};

// ----------------- TOUR GUIDES -----------------
let guidesReady;
export const ensureTourGuidesTable = async () => {
  if (guidesReady) return guidesReady;
  guidesReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS tour_guides (
         guide_id INT AUTO_INCREMENT PRIMARY KEY,
         user_id INT NULL,
         name VARCHAR(100) NOT NULL,
         bio TEXT NULL,
         photo_url VARCHAR(500) NULL,
         image_url VARCHAR(500) NULL,
         location VARCHAR(200) NULL,
         languages JSON NULL,
         price_per_day DECIMAL(10,2) NOT NULL DEFAULT 120.00,
         rating DECIMAL(3,2) DEFAULT 4.90,
         tours_completed INT DEFAULT 120,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
    await ensureColumn('tour_guides', 'image_url', 'VARCHAR(500) NULL');
    await ensureColumn('tour_guides', 'location', 'VARCHAR(200) NULL');
    await ensureColumn('tour_guides', 'tours_completed', 'INT DEFAULT 120');

    const [rows] = await pool.execute('SELECT guide_id FROM tour_guides LIMIT 1');
    if (rows.length === 0) {
      for (const g of CANONICAL_FALLBACK_GUIDES) {
        await pool.execute(
          `INSERT INTO tour_guides (guide_id, name, bio, photo_url, image_url, location, languages, rating, price_per_day, tours_completed, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [g.guide_id, g.name, g.bio, g.photo_url, g.image_url, g.location, JSON.stringify(g.languages), g.rating, g.price_per_day, g.tours_completed]
        );
      }
    }
  })().catch(err => { guidesReady = undefined; throw err; });
  return guidesReady;
};

export const getAllTourGuides = async () => {
  try {
    await ensureTourGuidesTable();
    const [rows] = await pool.execute('SELECT * FROM tour_guides WHERE is_active = 1 ORDER BY guide_id ASC');
    if (rows.length > 0) {
      return rows.map(g => ({
        ...g,
        id: g.guide_id,
        avatarUrl: g.image_url || g.photo_url || '/guide-avatar.svg',
        image_url: g.image_url || g.photo_url || '/guide-avatar.svg',
        dailyRate: Number(g.price_per_day || 150)
      }));
    }
    return CANONICAL_FALLBACK_GUIDES;
  } catch (err) {
    console.warn('Tour guides query fallback:', err.message);
    return CANONICAL_FALLBACK_GUIDES;
  }
};

// ----------------- FAQS -----------------
let faqsReady;
export const ensureFaqsTable = async () => {
  if (faqsReady) return faqsReady;
  faqsReady = (async () => {
    await pool.execute(
      `CREATE TABLE IF NOT EXISTS faqs (
         faq_id INT AUTO_INCREMENT PRIMARY KEY,
         question TEXT NOT NULL,
         answer TEXT NOT NULL,
         category VARCHAR(100) NULL,
         sort_order INT DEFAULT 0,
         is_active TINYINT(1) DEFAULT 1,
         created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
       )`
    );
  })().catch(err => { faqsReady = undefined; throw err; });
  return faqsReady;
};

export const getAllFaqs = async () => {
  try {
    await ensureFaqsTable();
    const [rows] = await pool.execute('SELECT * FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, faq_id ASC');
    return rows.length > 0 ? rows : CANONICAL_FALLBACK_FAQS;
  } catch (err) {
    console.warn('FAQs query fallback:', err.message);
    return CANONICAL_FALLBACK_FAQS;
  }
};

export const createFaq = async ({ question, answer, category = 'General', sort_order = 0 }) => {
  await ensureFaqsTable();
  const [result] = await pool.execute(
    'INSERT INTO faqs (question, answer, category, sort_order, is_active) VALUES (?, ?, ?, ?, 1)',
    [question, answer, category, Number(sort_order) || 0]
  );
  return { faq_id: result.insertId, question, answer, category };
};

export const deleteFaq = async (id) => {
  await ensureFaqsTable();
  const [result] = await pool.execute('UPDATE faqs SET is_active = 0 WHERE faq_id = ?', [id]);
  return result.affectedRows > 0;
};

// ----------------- BOOKING STATUS UPDATES (OWNERSHIP + BUSINESS RULES) -----------------
export const getBookingById = async (bookingId) => {
  const [rows] = await pool.execute(
    'SELECT booking_id, user_id, package_id, hotel_id, vehicle_id, guide_id, start_date, end_date, status FROM bookings WHERE booking_id = ?',
    [bookingId]
  );
  return rows[0] || null;
};

export const updateBookingStatus = async (bookingId, status, { actorId = null, actorRole = '', enforceOwnership = false, expectedDomain = null } = {}) => {
  const existing = await getBookingById(bookingId);
  if (!existing) return { success: false, status: 404, message: 'Booking not found.' };

  const roleUpper = String(actorRole || '').toUpperCase();
  const isAdmin = ['ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'].includes(roleUpper);
  const roleDomainMap = {
    HOTEL_MANAGER: 'hotel',
    TRANSPORT_PROVIDER: 'transport',
    TRAVEL_AGENT: 'package',
    TOUR_GUIDE: 'guide'
  };
  const domainMatches = (domain) => {
    if (domain === 'hotel') return existing.hotel_id != null;
    if (domain === 'transport') return existing.vehicle_id != null;
    if (domain === 'package') return existing.package_id != null;
    if (domain === 'guide') return existing.guide_id != null;
    return false;
  };
  const staffDomain = roleDomainMap[roleUpper] || null;

  if (enforceOwnership && !isAdmin) {
    if (expectedDomain && !domainMatches(expectedDomain)) {
      return { success: false, status: 403, message: 'Booking does not belong to this provider category.' };
    }
    if (staffDomain) {
      if (!domainMatches(staffDomain)) {
        return { success: false, status: 403, message: 'You can only update bookings within your assigned service domain.' };
      }
      const entityId =
        staffDomain === 'hotel' ? existing.hotel_id
          : staffDomain === 'transport' ? existing.vehicle_id
            : staffDomain === 'package' ? existing.package_id
              : existing.guide_id;
      const ownedByPartner = await isEntityOwnedByActor(staffDomain, entityId, actorId);
      if (!ownedByPartner) {
        return { success: false, status: 403, message: 'You can only update bookings assigned to your own listings.' };
      }
    } else {
      if (String(existing.user_id) !== String(actorId)) {
        return { success: false, status: 403, message: 'You can only update your own bookings.' };
      }
      if (status !== 'cancelled') {
        return { success: false, status: 403, message: 'Customers can only cancel active bookings.' };
      }
    }
  }

  if (status === 'cancelled') {
    const isPast = existing.end_date && new Date(existing.end_date) < new Date(new Date().toISOString().slice(0, 10));
    if (String(existing.status).toLowerCase() === 'completed' || isPast) {
      return { success: false, status: 400, message: 'Finished or completed bookings cannot be cancelled.' };
    }
  }

  await pool.execute('UPDATE bookings SET status = ? WHERE booking_id = ?', [status, bookingId]);
  return { success: true };
};

// ----------------- PROVIDER APPROVALS / USER STATUS -----------------
export const updateProviderStatus = async (role, providerId, status) => {
  const roleClean = String(role).toLowerCase();
  if (roleClean.includes('agent')) {
    const [result] = await pool.execute('UPDATE travel_agents SET status = ? WHERE tagent_id = ? OR user_id = ?', [status, providerId, providerId]);
    return result.affectedRows > 0;
  }
  if (roleClean.includes('hotel')) {
    const [result] = await pool.execute('UPDATE hotel_managers SET status = ? WHERE manager_id = ? OR user_id = ?', [status, providerId, providerId]);
    return result.affectedRows > 0;
  }
  if (roleClean.includes('transport')) {
    const [result] = await pool.execute('UPDATE transport_providers SET status = ? WHERE tprovider_id = ? OR user_id = ?', [status, providerId, providerId]);
    return result.affectedRows > 0;
  }
  const isActive = status === 'ACTIVE' ? 1 : 0;
  const [result] = await pool.execute('UPDATE users SET is_active = ? WHERE user_id = ?', [isActive, providerId]);
  return result.affectedRows > 0;
};

export const checkProviderStatus = async (user) => {
  if (!user || !user.role) return { allowed: true };
  const role = user.role.toUpperCase();
  const userId = user.user_id || user.id;

  try {
    if (role === 'TRAVEL_AGENT') {
      const [rows] = await pool.execute('SELECT status FROM travel_agents WHERE user_id = ?', [userId]);
      if (rows[0]?.status === 'PENDING') return { allowed: false, message: 'Your travel agent account is currently pending administrator verification.' };
      if (rows[0]?.status === 'REJECTED') return { allowed: false, message: 'Your travel agent application was rejected by the administrator.' };
    } else if (role === 'HOTEL_MANAGER') {
      const [rows] = await pool.execute('SELECT status FROM hotel_managers WHERE user_id = ?', [userId]);
      if (rows[0]?.status === 'PENDING') return { allowed: false, message: 'Your hotel manager account is currently pending administrator verification.' };
      if (rows[0]?.status === 'REJECTED') return { allowed: false, message: 'Your hotel manager application was rejected by the administrator.' };
    } else if (role === 'TRANSPORT_PROVIDER') {
      const [rows] = await pool.execute('SELECT status FROM transport_providers WHERE user_id = ?', [userId]);
      if (rows[0]?.status === 'PENDING') return { allowed: false, message: 'Your transport provider account is currently pending administrator verification.' };
      if (rows[0]?.status === 'REJECTED') return { allowed: false, message: 'Your transport provider application was rejected by the administrator.' };
    }
  } catch (err) {
    console.warn('Provider status check warn:', err.message);
  }
  return { allowed: true };
};

export const updateUserStatus = async (userId, status) => {
  const isActive = String(status).toUpperCase() === 'ACTIVE' ? 1 : 0;
  await pool.execute('UPDATE users SET is_active = ? WHERE user_id = ?', [isActive, userId]);
  const [rows] = await pool.execute(
    'SELECT user_id, user_id AS id, name, email, phone, avatar_url, is_active, role, created_at FROM users WHERE user_id = ?',
    [userId]
  );
  return rows[0] || null;
};

// ----------------- FORGOT PASSWORD & RESET (NO HARDCODED BACKDOOR) -----------------
let resetsReady;
const ensurePasswordResetsTable = () => (resetsReady ??= pool.execute(
  `CREATE TABLE IF NOT EXISTS password_resets (
     reset_id INT AUTO_INCREMENT PRIMARY KEY,
     email VARCHAR(254) NOT NULL,
     code_hash VARCHAR(128) NOT NULL,
     expires_at BIGINT NOT NULL,
     used TINYINT(1) DEFAULT 0,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   )`
).catch(err => { resetsReady = undefined; throw err; }));

const hashResetCode = (code) => crypto.createHash('sha256').update(String(code || '').trim().toUpperCase()).digest('hex');

export const requestPasswordReset = async (email) => {
  const cleanEmail = String(email || '').toLowerCase().trim();
  const user = await findUserByEmail(cleanEmail);
  if (!user) {
    // Generic message prevents account enumeration
    return { success: true, message: 'If an account matches this email address, password reset instructions have been issued.' };
  }
  const code = `RST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const codeHash = hashResetCode(code);
  const expiresAt = Date.now() + 15 * 60 * 1000;

  await ensurePasswordResetsTable();
  await pool.execute('UPDATE password_resets SET used = 1 WHERE email = ? AND used = 0', [user.email]);
  await pool.execute(
    'INSERT INTO password_resets (email, code_hash, expires_at, used) VALUES (?, ?, ?, 0)',
    [user.email, codeHash, expiresAt]
  );

  // Never disclose secret reset code in API response in production!
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[DEV PASSWORD RESET] Email: ${user.email} Code: ${code}`);
  }
  return {
    success: true,
    message: 'If an account matches this email address, a verification code has been sent.'
  };
};

export const completePasswordReset = async (email, code, newPassword) => {
  const cleanEmail = String(email || '').toLowerCase().trim();
  const targetEmail = EMAIL_ALIASES[cleanEmail] || cleanEmail;
  if (!newPassword || newPassword.length < 8 || newPassword.length > 128) {
    return { success: false, message: 'New password must be 8 to 128 characters long.' };
  }

  await ensurePasswordResetsTable();
  const codeHash = hashResetCode(code);
  const [rows] = await pool.execute(
    `SELECT reset_id, expires_at FROM password_resets
     WHERE (email = ? OR email = ?) AND code_hash = ? AND used = 0
     ORDER BY reset_id DESC LIMIT 1`,
    [cleanEmail, targetEmail, codeHash]
  );
  const resetEntry = rows[0];
  if (!resetEntry || Date.now() > Number(resetEntry.expires_at)) {
    return { success: false, message: 'Invalid or expired verification reset code.' };
  }

  const passwordHash = bcrypt.hashSync(newPassword, 10);
  await pool.execute('UPDATE users SET password = ? WHERE email = ? OR email = ?', [passwordHash, cleanEmail, targetEmail]);
  await pool.execute('UPDATE admin SET password = ? WHERE email = ? OR email = ?', [passwordHash, cleanEmail, targetEmail]);
  await pool.execute('UPDATE password_resets SET used = 1 WHERE reset_id = ?', [resetEntry.reset_id]);

  return { success: true, message: 'Password has been reset successfully! You can now log in.' };
};

let registrationOtpsReady;
const ensureRegistrationOtpsTable = () => (registrationOtpsReady ??= pool.execute(
  `CREATE TABLE IF NOT EXISTS registration_otps (
     otp_id INT AUTO_INCREMENT PRIMARY KEY,
     email VARCHAR(254) NOT NULL,
     phone VARCHAR(40) NOT NULL,
     code_hash VARCHAR(128) NOT NULL,
     expires_at BIGINT NOT NULL,
     attempts INT NOT NULL DEFAULT 0,
     max_attempts INT NOT NULL DEFAULT 5,
     used TINYINT(1) DEFAULT 0,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   )`
).catch(err => { registrationOtpsReady = undefined; throw err; }));

export const findLatestActiveRegistrationOtp = async (email, phone = '') => {
  await ensureRegistrationOtpsTable();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (phone) {
    const [rows] = await pool.execute(
      `SELECT otp_id, email, phone, code_hash, expires_at, attempts, max_attempts, used
       FROM registration_otps
       WHERE LOWER(TRIM(email)) = ? AND phone = ? AND used = 0
       ORDER BY otp_id DESC LIMIT 1`,
      [cleanEmail, phone]
    );
    return rows[0] || null;
  }
  const [rows] = await pool.execute(
    `SELECT otp_id, email, phone, code_hash, expires_at, attempts, max_attempts, used
     FROM registration_otps
     WHERE LOWER(TRIM(email)) = ? AND used = 0
     ORDER BY otp_id DESC LIMIT 1`,
    [cleanEmail]
  );
  return rows[0] || null;
};

export const createRegistrationOtp = async ({ email, phone, codeHash, expiresAt, maxAttempts = 5 }) => {
  await ensureRegistrationOtpsTable();
  const cleanEmail = String(email || '').trim().toLowerCase();
  await pool.execute('UPDATE registration_otps SET used = 1 WHERE LOWER(TRIM(email)) = ? AND used = 0', [cleanEmail]);
  const [result] = await pool.execute(
    `INSERT INTO registration_otps (email, phone, code_hash, expires_at, attempts, max_attempts, used)
     VALUES (?, ?, ?, ?, 0, ?, 0)`,
    [cleanEmail, phone, codeHash, expiresAt, maxAttempts]
  );
  return { otpId: result.insertId };
};

export const recordFailedRegistrationOtpAttempt = async (otpId, nextAttempts, exhausted) => {
  await pool.execute(
    'UPDATE registration_otps SET attempts = ?, used = ? WHERE otp_id = ?',
    [nextAttempts, exhausted ? 1 : 0, otpId]
  );
};

export const consumeRegistrationOtp = async (otpId) => {
  const [result] = await pool.execute(
    'UPDATE registration_otps SET used = 1 WHERE otp_id = ? AND used = 0',
    [otpId]
  );
  return Number(result?.affectedRows || 0) === 1;
};

export const expireRegistrationOtp = async (otpId) => {
  await pool.execute('UPDATE registration_otps SET used = 1 WHERE otp_id = ?', [otpId]);
};

export default pool;
