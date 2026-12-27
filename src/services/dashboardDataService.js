import api, { isServerAuthenticated } from './api.js';
import { removeRecordById } from '../utils/recordOperations.js';
import { formatCurrencyPrice, getStoredCurrency } from '../utils/currencyFormat.js';

// Unified service layer for all 5 Provider & Admin + Customer Dashboards
// Synchronized with TravelSphere's official public media catalog (packages, hotels, vehicles, destinations)

// Initial Mock Seed Data for Dashboards
const SEED_USERS = [
  { id: 100, name: 'Admin User', email: 'admin@travelsphere.org', role: 'ADMIN', phone: '+1-555-0100', status: 'ACTIVE', created_at: '2026-05-01' },
  { id: 101, name: 'Customer User', email: 'customer@travelsphere.org', role: 'CUSTOMER', phone: '+1-555-0192', status: 'ACTIVE', created_at: '2026-08-10' },
  { id: 102, name: 'Robert Vance', email: 'robert@example.com', role: 'CUSTOMER', phone: '+1-555-0144', status: 'ACTIVE', created_at: '2026-08-14' },
  { id: 103, name: 'Sophia Reed', email: 'sophia@example.com', role: 'CUSTOMER', phone: '+1-555-0188', status: 'ACTIVE', created_at: '2026-08-20' },
  { id: 104, name: 'Travel Agent', email: 'agent@travelsphere.org', role: 'TRAVEL_AGENT', phone: '+1-555-0101', status: 'ACTIVE', company: 'Horizon Escapes', created_at: '2026-07-12' },
  { id: 105, name: 'David Miller', email: 'david@wanderlust.com', role: 'TRAVEL_AGENT', phone: '+1-555-0104', status: 'PENDING', company: 'Wanderlust Tours', created_at: '2026-09-01' },
  { id: 106, name: 'Hotel Manager', email: 'hotel@travelsphere.org', role: 'HOTEL_MANAGER', phone: '+81-75-498-5000', status: 'ACTIVE', company: 'Aman Kyoto', created_at: '2026-06-15' },
  { id: 107, name: 'Amira Al-Mansoor', email: 'amira@almaharesort.com', role: 'HOTEL_MANAGER', phone: '+971-4-832-9900', status: 'PENDING', company: 'Al Maha Desert Resort & Spa', created_at: '2026-09-04' },
  { id: 108, name: 'Transport Provider', email: 'transport@travelsphere.org', role: 'TRANSPORT_PROVIDER', phone: '+1-555-0102', status: 'ACTIVE', company: 'Apex Luxury Transports', created_at: '2026-05-11' },
  { id: 109, name: 'Carlos Rodriguez', email: 'carlos@speedyfleets.com', role: 'TRANSPORT_PROVIDER', phone: '+1-555-0105', status: 'PENDING', company: 'Speedy Fleet Express', created_at: '2026-09-08' },
  { id: 110, name: 'Tour Guide', email: 'guide@travelsphere.org', role: 'TOUR_GUIDE', phone: '+1-555-0199', status: 'ACTIVE', company: 'Independent Alpine Guide', created_at: '2026-08-01' },
  { id: 111, name: 'Yuki Tanaka', email: 'yuki@tokyoguides.jp', role: 'TOUR_GUIDE', phone: '+81-90-5551', status: 'PENDING', company: 'Tokyo Heritage Guides', created_at: '2026-09-10' }
];

const getSeedDate = (daysFromToday) => {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const SEED_AGENT_PACKAGES = [
  {
    id: 1,
    title: 'Kyoto Culture & Sakura Blossom Tour',
    category: 'Culture & Heritage',
    location: 'Kyoto, Japan',
    days: 7,
    nights: 6,
    price: 955,
    availability: 'Available',
    maxCapacity: 15,
    bookedCount: 8,
    promo: '10% Early Bird OFF',
    rating: 4.9,
    imageUrl: '/package-images/5-kyoto.webp',
    itinerary: [
      { day: 1, title: 'Arrival in Kyoto & Gion Sunset Walk' },
      { day: 2, title: 'Fushimi Inari Shrine & Kiyomizu-dera Temple' },
      { day: 3, title: 'Arashiyama Bamboo Grove & Sagano Scenic Railway' },
      { day: 4, title: 'Traditional Tea Ceremony & Geisha Cultural Tour' }
    ]
  },
  {
    id: 2,
    title: 'Santorini Villa & Yacht Week',
    category: 'Honeymoon Specials',
    location: 'Santorini, Greece',
    days: 6,
    nights: 5,
    price: 1242,
    availability: 'Available',
    maxCapacity: 10,
    bookedCount: 6,
    promo: 'Complimentary Wine Tasting',
    rating: 4.8,
    imageUrl: '/package-images/2-santorini.webp',
    itinerary: [
      { day: 1, title: 'Oia Cliffside Villa Check-in & Caldera Sunset Dinner' },
      { day: 2, title: 'Volcanic Island & Hot Springs Catamaran Sail' },
      { day: 3, title: 'Santo Winery Private Tasting & Akrotiri Ruins' }
    ]
  },
  {
    id: 3,
    title: 'Swiss Alps Scenic Glacier Express',
    category: 'Mountain Escapes',
    location: 'Interlaken, Switzerland',
    days: 8,
    nights: 7,
    price: 1985,
    availability: 'Limited Seats',
    maxCapacity: 12,
    bookedCount: 10,
    promo: 'First Class Pass Included',
    rating: 5.0,
    imageUrl: '/package-images/4-swiss-alps.webp',
    itinerary: [
      { day: 1, title: 'Arrival in Zurich & Transfer to Interlaken Chalet' },
      { day: 2, title: 'Jungfraujoch - Top of Europe Glacier Expedition' }
    ]
  },
  {
    id: 4,
    title: 'Maldives Overwater Luxury Escape',
    category: 'Beach & Islands',
    location: 'Maldives',
    days: 5,
    nights: 4,
    price: 1045,
    availability: 'Available',
    maxCapacity: 8,
    bookedCount: 5,
    promo: 'Dolphin Cruise Included',
    rating: 4.9,
    imageUrl: '/package-images/1-maldives.webp',
    itinerary: [
      { day: 1, title: 'Seaplane Transfer to Overwater Private Villa' },
      { day: 2, title: 'Coral Reef Snorkeling & Sunset Lagoon Sail' }
    ]
  }
];

const SEED_HOTEL_INFO = {
  name: 'Aman Kyoto',
  location: 'Kyoto, Japan',
  city: 'Kyoto',
  licenseNumber: 'HTL-LIC-7721',
  totalRooms: 48,
  propertyType: '5-Star Luxury Resort & Onsen',
  rating: 4.8,
  address: '1 Okitayama Washimine-cho, Kita-ku, Kyoto, 603-8458, Japan',
  contactEmail: 'amankyoto@aman.com',
  contactPhone: '+81 75 498 5000',
  imageUrl: '/hotel-images/aman-kyoto.jpg',
  description: 'Set within an ethereal secret garden framed by ancient cedar forests and mountain streams, Aman Kyoto celebrates classical Japanese ryokan hospitality, mineral onsens, and minimalist architecture.',
  facilities: ['Natural Thermal Onsens', 'Taka-an Kaiseki Dining', 'Living Pavilion Lounge', 'Aman Spa & Wellness', 'Botanical Forest Gardens', '24/7 Concierge']
};

const SEED_HOTEL_ROOMS = [
  { id: 201, roomType: 'Susuki Pavilion', pricePerNight: 2800, capacity: '2 Adults', status: 'Available', amenities: 'King Bed, Forest Canopy View, Hinoki Cypress Tub, Tatami Living Area', imageUrl: '/hotel-images/aman-kyoto.webp' },
  { id: 202, roomType: 'Hotaru Pavilion', pricePerNight: 2400, capacity: '2 Adults', status: 'Available', amenities: 'Stream View, Private Garden Terrace, Cedar Mineral Onsen Tub, Floor-to-Ceiling Windows', imageUrl: '/destination-images/kyoto.webp' },
  { id: 203, roomType: 'Washigamine Villa Suite', pricePerNight: 3800, capacity: '4 Adults', status: 'Booked', amenities: 'Secluded 2-Bedroom Sanctuary, Secret Garden Panorama, Private Kaiseki Dining Room, Onsen Baths', imageUrl: '/hotel-images/capella-ubud.webp' },
  { id: 204, roomType: 'Takagamine Luxury Ryokan Room', pricePerNight: 1950, capacity: '2 Adults', status: 'Available', amenities: 'Traditional Tatami & Shoji Architecture, Living Area, Direct Botanical Forest Path, Mineral Spa Access', imageUrl: '/hotel-images/backwater-ripples-kumarakom.webp' }
];

const normalizeHotelRooms = (rooms, fallbackRooms = SEED_HOTEL_ROOMS) => {
  if (!Array.isArray(rooms)) return fallbackRooms;

  return rooms.map((room, index) => {
    const storedRoom = room && typeof room === 'object' ? room : {};
    const fallbackRoom = fallbackRooms.find(candidate =>
      candidate.id === storedRoom.id || candidate.roomType === storedRoom.roomType
    ) || fallbackRooms[index] || {};
    const storedPrice = Number(storedRoom.pricePerNight);
    const usesSharedHotelImage = ['/hotel-images/aman-kyoto.jpg', '/hotel-images/aman-kyoto.webp']
      .includes(storedRoom.imageUrl);

    return {
      ...fallbackRoom,
      ...storedRoom,
      roomType: storedRoom.roomType || fallbackRoom.roomType || `Suite ${index + 1}`,
      pricePerNight: storedRoom.pricePerNight != null && storedRoom.pricePerNight !== '' && Number.isFinite(storedPrice)
        ? storedPrice
        : fallbackRoom.pricePerNight ?? 300,
      capacity: storedRoom.capacity || fallbackRoom.capacity || '2 Adults',
      status: storedRoom.status || fallbackRoom.status || 'Available',
      amenities: storedRoom.amenities || fallbackRoom.amenities || 'Suite amenities to be confirmed',
      imageUrl: storedRoom.imageUrl && !usesSharedHotelImage
        ? storedRoom.imageUrl
        : fallbackRoom.imageUrl || '/hotel-images/aman-kyoto.jpg'
    };
  });
};

const SEED_HOTEL_RESERVATIONS = [
  { id: 'RES-8801', guestName: 'Alice Walker', roomType: 'Susuki Pavilion', checkIn: getSeedDate(15), checkOut: getSeedDate(20), guests: 2, totalAmount: 14000, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'RES-8802', guestName: 'Robert Vance', roomType: 'Hotaru Pavilion', checkIn: getSeedDate(25), checkOut: getSeedDate(29), guests: 2, totalAmount: 9600, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'RES-8803', guestName: 'Sophia Reed', roomType: 'Washigamine Villa Suite', checkIn: getSeedDate(5), checkOut: getSeedDate(9), guests: 4, totalAmount: 15200, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'RES-8804', guestName: 'David Miller', roomType: 'Takagamine Luxury Ryokan Room', checkIn: getSeedDate(35), checkOut: getSeedDate(39), guests: 2, totalAmount: 7800, status: 'Pending', paymentStatus: 'Deposit Paid' }
];

const SEED_TRANSPORT_SERVICES = [
  { 
    id: 301, 
    serviceType: 'Flight', 
    title: 'Skyways Transatlantic Jet (Flight SK-990)', 
    origin: 'New York (JFK)', 
    destination: 'London Heathrow (LHR)', 
    departureTime: '10:30 PM', 
    arrivalTime: '10:45 AM (+1)', 
    duration: '7h 15m', 
    price: 720, 
    seatsTotal: 220, 
    seatsAvailable: 220, 
    vehicleName: 'Boeing 787-9 Dreamliner Skyways', 
    imageUrl: '/destination-images/new-york.webp',
    status: 'On Schedule' 
  },
  { 
    id: 302, 
    serviceType: 'Train', 
    title: 'Kyoto Shinkansen High-Speed Express (Nozomi 104)', 
    origin: 'Tokyo Central Station', 
    destination: 'Kyoto Station', 
    departureTime: '08:00 AM', 
    arrivalTime: '10:15 AM', 
    duration: '2h 15m', 
    price: 148, 
    seatsTotal: 120, 
    seatsAvailable: 120, 
    vehicleName: 'Shinkansen N700S Bullet Train', 
    imageUrl: '/destination-images/kyoto.webp',
    status: 'On Schedule' 
  },
  { 
    id: 303, 
    serviceType: 'Bus', 
    title: 'Swiss Alpine Glacier Panorama Coach', 
    origin: 'Geneva Airport Central', 
    destination: 'Interlaken Chalets', 
    departureTime: '09:30 AM', 
    arrivalTime: '12:30 PM', 
    duration: '3h 00m', 
    price: 68, 
    seatsTotal: 48, 
    seatsAvailable: 48, 
    vehicleName: 'Scania Irizar i8 Executive Coach', 
    imageUrl: '/destination-images/swiss-alps.webp',
    status: 'On Schedule' 
  },
  { 
    id: 304, 
    serviceType: 'Car', 
    title: 'Mercedes-Benz E-Class Private Chauffeur', 
    origin: 'Zurich Airport Hub', 
    destination: 'Interlaken Chalets', 
    departureTime: '09:00 AM', 
    arrivalTime: '11:15 AM', 
    duration: '2h 15m', 
    price: 240, 
    seatsTotal: 4, 
    seatsAvailable: 4, 
    vehicleName: 'Mercedes-Benz E-Class Executive Sedan', 
    imageUrl: '/vehicle-images/mercedes-e-class.webp',
    status: 'On Schedule' 
  },
  { 
    id: 305, 
    serviceType: 'SUV', 
    title: 'Range Rover Velar Alpine 4x4 Expedition', 
    origin: 'Geneva City Center', 
    destination: 'Zermatt Glacier Base', 
    departureTime: '08:00 AM', 
    arrivalTime: '11:45 AM', 
    duration: '3h 45m', 
    price: 360, 
    seatsTotal: 5, 
    seatsAvailable: 5, 
    vehicleName: 'Range Rover Velar All-Terrain AWD', 
    imageUrl: '/vehicle-images/range-rover-velar.webp',
    status: 'On Schedule' 
  },
  { 
    id: 306, 
    serviceType: 'Bike', 
    title: 'BMW R 1250 GS High-Alpine Pass Tour', 
    origin: 'Interlaken Hub', 
    destination: 'Grimsel & Furka Pass', 
    departureTime: '10:00 AM', 
    arrivalTime: '04:30 PM', 
    duration: '6h 30m', 
    price: 185, 
    seatsTotal: 2, 
    seatsAvailable: 2, 
    vehicleName: 'BMW R 1250 GS Adventure Touring', 
    imageUrl: '/vehicle-images/bmw-r1250gs.webp',
    status: 'On Schedule' 
  }
];

const SEED_TRANSPORT_BOOKINGS = [
  { id: 'TRP-501', passengerName: 'Alice Walker', serviceTitle: 'Skyways Transatlantic Jet (Flight SK-990)', serviceType: 'Flight', travelDate: getSeedDate(7), seatNumbers: 'Suite 12A, 12B', totalAmount: 1440, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'TRP-502', passengerName: 'Robert Vance', serviceTitle: 'Kyoto Shinkansen High-Speed Express (Nozomi 104)', serviceType: 'Train', travelDate: getSeedDate(8), seatNumbers: 'Car 4 Seats 8A/8B', totalAmount: 296, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'TRP-503', passengerName: 'Sophia Reed', serviceTitle: 'Swiss Alpine Glacier Panorama Coach', serviceType: 'Bus', travelDate: getSeedDate(14), seatNumbers: 'Front View Seats 5 & 6', totalAmount: 136, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'TRP-504', passengerName: 'David Miller', serviceTitle: 'Mercedes-Benz E-Class Private Chauffeur', serviceType: 'Car', travelDate: getSeedDate(18), seatNumbers: 'VIP Rear Executive Suite', totalAmount: 240, status: 'Confirmed', paymentStatus: 'Paid' },
  { id: 'TRP-505', passengerName: 'Elena Rostova', serviceTitle: 'Range Rover Velar Alpine 4x4 Expedition', serviceType: 'SUV', travelDate: getSeedDate(25), seatNumbers: 'Full Cabin (Seats 1-4)', totalAmount: 360, status: 'Pending', paymentStatus: 'Deposit Paid' }
];

const SEED_GUIDE_PROFILE = {
  fullName: 'Marco Rossi',
  bio: 'Certified Alpine Explorer & Cultural Historian with over 9 years of guided mountain treks and historical city walks in Western Europe.',
  languages: ['English', 'Italian', 'French', 'German'],
  experienceYears: 9,
  hourlyRate: 65,
  dailyRate: 380,
  city: 'Interlaken & Swiss Alps',
  status: 'Available',
  availabilityCalendar: 'Full Availability for Autumn 2026',
  rating: 4.95,
  completedTours: 142,
  avatarUrl: '/destination-images/swiss-alps.webp'
};

const SEED_GUIDE_REQUESTS = [
  { id: 'G-701', customerName: 'Alice Walker', phone: '+1-555-0192', tourName: 'Matterhorn & Glacier Panorama Trail', location: 'Zermatt, Switzerland', requestDate: getSeedDate(4), guests: 2, totalAmount: 760, status: 'Pending', specialNotes: 'Interested in photography spots along alpine lakes.' },
  { id: 'G-702', customerName: 'Robert Vance', phone: '+1-555-0144', tourName: 'Interlaken Old Town & Castle Heritage Walk', location: 'Interlaken, Switzerland', requestDate: getSeedDate(10), guests: 4, totalAmount: 450, status: 'Accepted', specialNotes: 'Includes elderly family members, easy walking pace needed.' },
  { id: 'G-703', customerName: 'Sophia Reed', phone: '+1-555-0188', tourName: 'Jungfraujoch Top of Europe Guided Trek', location: 'Jungfrau Region, Switzerland', requestDate: getSeedDate(18), guests: 2, totalAmount: 680, status: 'Accepted', specialNotes: 'Private glacier exploration and Sphinx observatory visit.' },
  { id: 'G-704', customerName: 'David Miller', phone: '+1-555-0104', tourName: 'Grindelwald First Cliff & Alpine Meadow Trail', location: 'Grindelwald, Switzerland', requestDate: getSeedDate(25), guests: 3, totalAmount: 540, status: 'Pending', specialNotes: 'Looking for high alpine suspension bridge crossing.' }
];

const SEED_COMPLAINTS = [
  { id: 'CMP-101', customerName: 'Robert Vance', subject: 'Flight delay notification issue', category: 'Transportation', message: 'Departure time was delayed by 2 hours without SMS alert.', status: 'Open', response: '', createdAt: '2026-09-02' },
  { id: 'CMP-102', customerName: 'Sophia Reed', subject: 'Refund request for extra baggage', category: 'Payments', message: 'Baggage fee was charged twice at check-in counter.', status: 'In Progress', response: 'Admin inspecting carrier invoice.', createdAt: '2026-09-05' },
  { id: 'CMP-103', customerName: 'Alice Walker', subject: 'Hotel room view upgrade question', category: 'Hotel Stay', message: 'Query regarding lake view upgrade option.', status: 'Resolved', response: 'Upgraded guest to Deluxe Ocean Suite free of charge.', createdAt: '2026-08-28' }
];

// Seed Contact Messages
const SEED_CONTACT_MESSAGES = [
  { 
    id: 1, 
    name: 'Sophia Laurent', 
    email: 'sophia.laurent@paris.fr', 
    subject: 'Custom Family Package Inquiry (Swiss Alps)', 
    message: 'Hello TravelSphere team, we are planning a family trip of 6 to Zermatt in December. Can we customize the ski pass inclusion and arrange private airport transfers?', 
    is_read: 0, 
    replied_at: null, 
    reply: '', 
    created_at: '2026-11-18 10:24:00' 
  },
  { 
    id: 2, 
    name: 'David Miller', 
    email: 'david.m@california.edu', 
    subject: 'Student Group Discount Question', 
    message: 'Hi, does the student discount apply for bookings of more than 4 university students for the Kyoto heritage tour?', 
    is_read: 1, 
    replied_at: '2026-11-19 14:10:00', 
    reply: 'Yes David! You can use promo coupon EXPLORE50 or contact our agent portal for group concession rates.', 
    created_at: '2026-11-19 09:15:00' 
  },
  { 
    id: 3, 
    name: 'Mei-Ling Zhou', 
    email: 'meiling.zhou@singapore.sg', 
    subject: 'Vegetarian Meals & Dietary Requirements', 
    message: 'Could you please confirm if all ryokans and day-tours in Japan have certified halal or vegetarian dining alternatives?', 
    is_read: 0, 
    replied_at: null, 
    reply: '', 
    created_at: '2026-11-20 16:45:00' 
  }
];

const SEED_AGENT_INQUIRIES = [
  { id: 'INQ-401', packageTitle: 'Kyoto Culture & Sakura Blossom Tour', customerName: 'Alice Walker', travelDates: '2026-10-15 to 2026-10-21', guests: 2, budget: '$3,200', message: 'Are vegetarian Kaiseki dinners available during the Kyoto ryokan stay?', status: 'Pending', date: '2026-10-01' },
  { id: 'INQ-402', packageTitle: 'Swiss Alps Scenic Glacier Express', customerName: 'Robert Vance', travelDates: '2026-11-04 to 2026-11-11', guests: 4, budget: '$6,800', message: 'Does the First Class Swiss Rail Pass cover luggage transfers between hotels?', status: 'Replied', reply: 'Yes, full doorstep luggage courier is included in your first-class package ticket.', date: '2026-09-28' },
  { id: 'INQ-403', packageTitle: 'Maldives Overwater Luxury Escape', customerName: 'Priya Nair', travelDates: '2026-12-12 to 2026-12-17', guests: 2, budget: '$4,500', message: 'Can we upgrade to a sunset seaplane transfer and add a private beach dinner for our anniversary?', status: 'Pending', date: '2026-10-05' }
];

const SEED_CUSTOM_TRIP_PLANS = [
  {
    id: 'TP-301',
    tplan_id: 'TP-301',
    title: 'Kyoto & Hakone Autumn Retreat',
    customerName: 'Maya Patel',
    destination: 'Kyoto & Hakone, Japan',
    travelDates: '2026-11-12 to 2026-11-18',
    days: 7,
    nights: 6,
    guests: 2,
    budget: 3600,
    status: 'New Request',
    notes: 'Prefer boutique ryokans, scenic trains, vegetarian dining, and relaxed morning pacing.',
    itinerary: [
      { day: 1, title: 'Arrive in Kyoto & Higashiyama evening stroll' },
      { day: 2, title: 'Fushimi Inari early visit & Arashiyama bamboo grove' },
      { day: 3, title: 'Private tea ceremony & Nishiki food walk' },
      { day: 4, title: 'Bullet train to Hakone & hot spring ryokan stay' }
    ]
  },
  {
    id: 'TP-302',
    tplan_id: 'TP-302',
    title: 'Swiss Lakes & Alpine Rail Family Trip',
    customerName: 'Daniel Brooks',
    destination: 'Lucerne & Zermatt, Switzerland',
    travelDates: '2026-12-18 to 2026-12-24',
    days: 6,
    nights: 5,
    guests: 4,
    budget: 5400,
    status: 'Draft',
    notes: 'Traveling with two kids (8 & 11). Looking for family-friendly panoramic trains and centrally located hotels.',
    itinerary: [
      { day: 1, title: 'Zurich arrival & scenic transfer to Lucerne' },
      { day: 2, title: 'Mount Pilatus cableway & Lake Lucerne cruise' },
      { day: 3, title: 'Scenic train to Zermatt & village walk' }
    ]
  }
];

const SEED_ADMIN_PROFILE = {
  name: 'System Administrator',
  email: 'admin@travelsphere.org',
  phone: '+1-555-0100',
  photoUrl: '/destination-images/swiss-alps.webp',
  role: 'SUPER_ADMIN',
  lastLogin: '2026-11-21 18:30 UTC'
};

const SEED_TRANSPORT_COMPANY = {
  companyName: 'Apex Luxury Transports & Logistics',
  licenseNumber: 'TRP-LIC-9842',
  fleetSize: 24,
  vehicleTypes: 'Flight, Train, Bus, Car, SUV, Bike',
  operatingRegions: 'Switzerland, Japan, Greece, USA',
  contactEmail: 'dispatch@apextransports.com',
  contactPhone: '+1-555-0102',
  registeredAddress: 'Bahnhofstrasse 45, 8001 Zurich, Switzerland'
};

const normalizeTransportCompanyProfile = (profile) => {
  const storedProfile = profile && typeof profile === 'object' ? profile : {};
  const parsedFleetSize = Number.parseInt(String(storedProfile.fleetSize ?? ''), 10);

  return {
    ...SEED_TRANSPORT_COMPANY,
    ...storedProfile,
    fleetSize: Number.isFinite(parsedFleetSize) ? parsedFleetSize : SEED_TRANSPORT_COMPANY.fleetSize,
    operatingRegions: storedProfile.operatingRegions || storedProfile.regions || SEED_TRANSPORT_COMPANY.operatingRegions,
    registeredAddress: storedProfile.registeredAddress || storedProfile.address || SEED_TRANSPORT_COMPANY.registeredAddress
  };
};

const SEED_ADMIN_DESTINATIONS = [
  { id: 1, name: 'Kyoto', country: 'Japan', description: 'Ancient temples, bamboo groves, and traditional tea ceremonies.', best_time_to_visit: 'March - May (Sakura)', image_url: '/destination-images/kyoto.webp', price: 1250, is_active: true },
  { id: 2, name: 'Santorini', country: 'Greece', description: 'Whitewashed cliffside villas, blue domes, and caldera sunsets.', best_time_to_visit: 'May - October', image_url: '/destination-images/santorini.webp', price: 1450, is_active: true },
  { id: 3, name: 'Swiss Alps', country: 'Switzerland', description: 'Majestic glacier peaks, alpine lakes, and world-class ski trails.', best_time_to_visit: 'June - September / Dec - March', image_url: '/destination-images/swiss-alps.webp', price: 1680, is_active: true },
  { id: 4, name: 'Maldives', country: 'Maldives', description: 'Private overwater bungalows, coral reefs, and sunset cruises.', best_time_to_visit: 'November - April', image_url: '/destination-images/maldives.webp', price: 1850, is_active: true }
];

const SEED_ADMIN_COUPONS = [
  { id: 1, code: 'TRAVEL20', discount_type: 'percentage', discount_value: 20, min_amount: 100, max_uses: 500, used_count: 14, expires_at: '2027-12-31', is_active: true },
  { id: 2, code: 'EXPLORE50', discount_type: 'fixed', discount_value: 50, min_amount: 200, max_uses: 200, used_count: 8, expires_at: '2027-12-31', is_active: true }
];

const SEED_ADMIN_FAQS = [
  { id: 1, question: 'What payment methods does TravelSphere accept?', answer: 'We accept Credit/Debit Cards, UPI, Net Banking with major institutions, and Digital Wallets (Apple Pay, Google Pay).', category: 'Payments', sort_order: 1, is_active: true },
  { id: 2, question: 'How do I obtain my official travel booking voucher?', answer: 'Immediately after confirming your booking or checkout, you can download a verified PDF voucher complete with official QR manifest.', category: 'Bookings', sort_order: 2, is_active: true },
  { id: 3, question: 'Can I cancel or reschedule my reservation?', answer: 'Yes, cancellations and date rescheduling can be requested via your User Dashboard under the Trips section.', category: 'Cancellations', sort_order: 3, is_active: true }
];

const SEED_ADMIN_REVIEWS = [
  { id: 1, userName: 'Alice Walker', rating: 5, comment: 'Exceptional journey to Kyoto! The ryokan and certified guide Kenji were extraordinary.', created_at: '2026-10-18' },
  { id: 2, userName: 'Robert Vance', rating: 5, comment: 'First class Swiss Glacier Express was breathtaking from start to finish.', created_at: '2026-10-22' },
  { id: 3, userName: 'Sophia Reed', rating: 4, comment: 'Santorini villa views were unreal. Highly recommend the sunset catamaran excursion.', created_at: '2026-11-02' }
];

// LocalStorage Helper functions
const getStored = (key, fallback) => {
  try {
    const data = localStorage.getItem(key);
    if (!data) return fallback;
    const parsed = JSON.parse(data);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    // Only migrate legacy broken external image assets if needed; never wipe user-created or user-deleted records
    if (key === 'ts_hotel_rooms') {
      const fallbackRooms = Array.isArray(fallback) ? fallback : SEED_HOTEL_ROOMS;
      const roomsWithMigratedImages = Array.isArray(parsed)
        ? parsed.map((room, index) => {
            if (!room?.roomType?.includes('Canaves') && !room?.roomType?.includes('Al Maha')) return room;
            const fallbackRoom = fallbackRooms.find(candidate =>
              String(candidate.id) === String(room.id) || candidate.roomType === room.roomType
            ) || fallbackRooms[index];
            return { ...room, imageUrl: fallbackRoom?.imageUrl || '/travel-image-placeholder.svg' };
          })
        : parsed;
      const normalizedRooms = normalizeHotelRooms(roomsWithMigratedImages, fallbackRooms);
      if (JSON.stringify(normalizedRooms) !== JSON.stringify(parsed)) {
        localStorage.setItem(key, JSON.stringify(normalizedRooms));
      }
      return normalizedRooms;
    }
    if (key === 'ts_admin_destinations' && Array.isArray(parsed)) {
      const fallbackDestinations = Array.isArray(fallback) ? fallback : [];
      const normalizedDestinations = parsed.map((destination, index) => {
        const imageUrl = String(destination?.image_url || '');
        if (imageUrl && !imageUrl.includes('unsplash')) return destination;
        const fallbackDestination = fallbackDestinations.find(item =>
          String(item.id) === String(destination?.id)
        ) || fallbackDestinations[index];
        return {
          ...destination,
          image_url: fallbackDestination?.image_url || '/travel-image-placeholder.svg'
        };
      });
      if (JSON.stringify(normalizedDestinations) !== JSON.stringify(parsed)) {
        localStorage.setItem(key, JSON.stringify(normalizedDestinations));
      }
      return normalizedDestinations;
    }
    return parsed;
  } catch {
    return fallback;
  }
};

const setStored = (key, data) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error('LocalStorage save error:', e);
  }
};

const getRegisteredUsers = () => {
  try {
    const data = JSON.parse(localStorage.getItem('travelsphere_db_users') || '[]');
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

const mergeAdminUsers = (storedUsers, backendUsers = []) => {
  const merged = new Map();

  for (const user of storedUsers) {
    if (user?.email) {
      merged.set(String(user.email).trim().toLowerCase(), {
        ...user,
        status: user.status || (user.is_active === false ? 'INACTIVE' : 'ACTIVE')
      });
    }
  }

  for (const user of getRegisteredUsers()) {
    if (!user?.email) continue;
    const email = String(user.email).trim().toLowerCase();
    merged.set(email, {
      id: user.id,
      name: user.name || user.fullName || '',
      email,
      phone: user.phone || '',
      country: user.country || '',
      role: String(user.role || 'CUSTOMER').toUpperCase(),
      status: user.status || (user.is_active === false ? 'INACTIVE' : 'ACTIVE'),
      created_at: user.created_at || ''
    });
  }

  for (const user of backendUsers) {
    if (!user?.email) continue;
    const email = String(user.email).trim().toLowerCase();
    const existing = merged.get(email) || {};
    merged.set(email, {
      ...existing,
      id: user.id || user.user_id || existing.id,
      name: user.name || existing.name || '',
      email,
      phone: user.phone || existing.phone || '',
      country: user.country || existing.country || '',
      role: String(user.role || existing.role || 'CUSTOMER').toUpperCase(),
      status: user.is_active === 0 || user.is_active === false
        ? 'INACTIVE'
        : (user.status || existing.status || 'ACTIVE'),
      created_at: user.created_at || existing.created_at || ''
    });
  }

  return [...merged.values()];
};

// API Service Interface for Dashboards
export const dashboardService = {
  // ---------------- ADMIN DASHBOARD ----------------
  getAdminDataSync: () => {
    const users = mergeAdminUsers(getStored('ts_admin_users', SEED_USERS));
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    const complaints = getStored('ts_admin_complaints', SEED_COMPLAINTS);
    const hotelReservations = getStored('ts_hotel_reservations', SEED_HOTEL_RESERVATIONS);
    const transportBookings = getStored('ts_transport_bookings', SEED_TRANSPORT_BOOKINGS);
    const bookings = [
      ...hotelReservations.map((reservation) => ({
        id: reservation.id,
        customerName: reservation.guestName,
        serviceTitle: reservation.roomType,
        schedule: `${reservation.checkIn} to ${reservation.checkOut}`,
        amount: reservation.totalAmount,
        status: reservation.status,
        paymentStatus: reservation.paymentStatus,
      })),
      ...transportBookings.map((booking) => ({
        id: booking.id,
        customerName: booking.passengerName,
        serviceTitle: booking.serviceTitle,
        schedule: booking.travelDate,
        amount: booking.totalAmount,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
      })),
    ];

    const totalRevenue = hotelReservations.reduce((sum, r) => sum + r.totalAmount, 0) + 
                         transportBookings.reduce((sum, t) => sum + t.totalAmount, 0) + 
                         packages.reduce((sum, p) => sum + (p.price * p.bookedCount), 0);

    const destinations = getStored('ts_admin_destinations', SEED_ADMIN_DESTINATIONS);

    const coupons = getStored('ts_admin_coupons', SEED_ADMIN_COUPONS);

    const faqs = getStored('ts_admin_faqs', SEED_ADMIN_FAQS);

    const reviews = getStored('ts_admin_reviews', SEED_ADMIN_REVIEWS);

    const contactMessages = getStored('ts_admin_contacts', SEED_CONTACT_MESSAGES);

    return {
      users,
      packages,
      complaints,
      contactMessages,
      applications: [],
      bookings,
      destinations,
      coupons,
      faqs,
      reviews,
      stats: {
        totalRevenue,
        totalUsers: users.length,
        activePackages: packages.length,
        openComplaints: complaints.filter(c => c.status !== 'Resolved').length,
        unreadContacts: contactMessages.filter(c => !c.is_read).length
      }
    };
  },

  getAdminData: async () => {
    const syncData = dashboardService.getAdminDataSync();
    if (!isServerAuthenticated()) return syncData;
    try {
      const [
        usersRes,
        appsRes,
        pkgsRes,
        destsRes,
        couponsRes,
        faqsRes,
        reviewsRes,
        bookingsRes,
        ticketsRes,
        contactsRes,
        statsRes,
      ] = await Promise.allSettled([
        api.get('/users'),
        api.get('/admin/provider-applications'),
        api.get('/admin/catalog/packages'),
        api.get('/admin/catalog/destinations'),
        api.get('/coupons'),
        api.get('/admin/catalog/faqs'),
        api.get('/reviews'),
        api.get('/bookings'),
        api.get('/support/tickets'),
        api.get('/contact/messages'),
        api.get('/admin/stats'),
      ]);

      const ok = (r) => (r.status === 'fulfilled' ? r.value?.data : null);
      const usersData = ok(usersRes);
      const appsData = ok(appsRes);
      const pkgsData = ok(pkgsRes);
      const destsData = ok(destsRes);
      const couponsData = ok(couponsRes);
      const faqsData = ok(faqsRes);
      const reviewsData = ok(reviewsRes);
      const bookingsData = ok(bookingsRes);
      const ticketsData = ok(ticketsRes);
      const contactsData = ok(contactsRes);
      const statsData = ok(statsRes);

      const users = usersData?.success && Array.isArray(usersData.users)
        ? usersData.users.map(u => ({
            ...u,
            id: u.user_id || u.id,
            status: u.is_active === 0 || u.is_active === false ? 'INACTIVE' : 'ACTIVE',
          }))
        : syncData.users;

      const applications = Array.isArray(appsData?.applications)
        ? appsData.applications.map(application => ({
            ...application,
            id: application.application_id,
            applicationId: application.application_id,
            is_partner_application: true,
            name: application.applicant_name,
            company: application.business_name,
            role: application.requested_role,
            status: String(application.status || '').toUpperCase()
          }))
        : [];

      const packages = pkgsData?.success && Array.isArray(pkgsData.packages)
        ? pkgsData.packages.map(p => ({ ...p, is_active: Boolean(p.is_active), id: p.package_id || p.id, imageUrl: p.image_url || p.imageUrl }))
        : [];

      const destinations = destsData?.success && Array.isArray(destsData.destinations)
        ? destsData.destinations.map(d => ({ ...d, is_active: Boolean(d.is_active), id: d.destination_id || d.id }))
        : [];

      const coupons = couponsData?.success && Array.isArray(couponsData.coupons)
        ? couponsData.coupons.map(c => ({ ...c, id: c.coupon_id || c.id }))
        : syncData.coupons;

      const faqs = faqsData?.success && Array.isArray(faqsData.faqs)
        ? faqsData.faqs.map(f => ({ ...f, is_active: Boolean(f.is_active), id: f.faq_id || f.id }))
        : [];

      const reviews = reviewsData?.success && Array.isArray(reviewsData.reviews)
        ? reviewsData.reviews.map(r => ({ ...r, id: r.review_id || r.id }))
        : syncData.reviews;

      const bookings = bookingsData?.success && Array.isArray(bookingsData.bookings)
        ? bookingsData.bookings.map(b => ({
            ...b,
            id: `BK-${b.booking_id || b.id}`,
            booking_id: b.booking_id || b.id,
            amount: Number(b.total_amount || b.amount || 0),
            total_amount: Number(b.total_amount || b.amount || 0),
            status: b.status ? String(b.status).charAt(0).toUpperCase() + String(b.status).slice(1) : 'Confirmed',
          }))
        : syncData.bookings;

      const complaints = ticketsData?.success && Array.isArray(ticketsData.tickets)
        ? ticketsData.tickets.map(t => ({
            ...t,
            id: t.ticket_id || t.id,
            subject: t.subject || t.title || 'Support Ticket',
            customerName: t.customer_name || t.name || t.email,
            createdAt: t.created_at,
            status: String(t.status).toLowerCase() === 'resolved' ? 'Resolved' : t.status || 'Open',
          }))
        : [];

      const contactMessages = contactsData?.success && Array.isArray(contactsData.messages)
        ? contactsData.messages.map(m => ({ ...m, id: m.contact_id || m.id }))
        : [];

      const totalRevenue = statsData?.stats?.revenue !== undefined
        ? Number(statsData.stats.revenue)
        : bookings.reduce((sum, b) => sum + (String(b.status).toLowerCase() === 'cancelled' ? 0 : Number(b.total_amount || 0)), 0);

      return {
        ...syncData,
        users,
        applications,
        packages,
        destinations,
        coupons,
        faqs,
        reviews,
        bookings,
        complaints,
        contactMessages,
        stats: {
          totalRevenue,
          totalUsers: statsData?.stats?.users ?? users.length,
          activePackages: statsData?.stats?.packages ?? packages.length,
          openComplaints: statsData?.stats?.openTickets ?? complaints.filter(c => String(c.status).toLowerCase() !== 'resolved').length,
          unreadContacts: statsData?.stats?.unreadMessages ?? contactMessages.filter(c => !c.is_read).length
        }
      };
    } catch {
      return syncData;
    }
  },

  updateUserStatus: async (userId, newStatus) => {
    if (isServerAuthenticated()) {
      await api.put(`/users/${userId}/status`, { status: newStatus });
    }
    const users = getStored('ts_admin_users', SEED_USERS);
    const updated = users.map(u => String(u.id) === String(userId) ? { ...u, status: newStatus, is_active: newStatus === 'ACTIVE' } : u);
    setStored('ts_admin_users', updated);
    return { success: true };
  },

  // Contact Messages Handlers
  markContactMessageRead: async (contactId) => {
    if (isServerAuthenticated()) await api.put('/contact/messages/' + contactId + '/read');
    const messages = getStored('ts_admin_contacts', SEED_CONTACT_MESSAGES);
    const updated = messages.map(m => String(m.id) === String(contactId) ? { ...m, is_read: 1 } : m);
    setStored('ts_admin_contacts', updated);
    return { success: true };
  },
  replyContactMessage: async (contactId, replyText) => {
    if (isServerAuthenticated()) {
      await api.post(`/contact/messages/${contactId}/reply`, { reply: replyText });
    }
    const messages = getStored('ts_admin_contacts', SEED_CONTACT_MESSAGES);
    const updated = messages.map(m => String(m.id) === String(contactId) ? {
      ...m,
      is_read: 1,
      replied_at: new Date().toISOString().replace('T', ' ').substring(0, 19),
      reply: replyText
    } : m);
    setStored('ts_admin_contacts', updated);
    return { success: true };
  },

  deleteContactMessage: async (contactId) => {
    if (isServerAuthenticated()) {
      await api.delete(`/contact/messages/${contactId}`);
    }
    const messages = getStored('ts_admin_contacts', SEED_CONTACT_MESSAGES);
    const updated = removeRecordById(messages, contactId);
    setStored('ts_admin_contacts', updated);
    return { success: true };
  },

  // FAQ Toggle Active Status
  toggleFaqActive: async (faqId, active) => {
    if (isServerAuthenticated()) return api.put('/admin/catalog/faqs/' + faqId + '/visibility', { active });
    const faqs = getStored('ts_admin_faqs', SEED_ADMIN_FAQS);
    const updated = faqs.map(f => String(f.id) === String(faqId) ? { ...f, is_active: f.is_active === false ? true : false } : f);
    setStored('ts_admin_faqs', updated);
    return { success: true };
  },

  // Automated Payment Reminder (PDF Ch. 1.5 Future Scope)
  sendPaymentReminder: async (bookingId, customerName, amount) => {
    const notifications = getStored('ts_notifications', []);
    const formattedAmount = formatCurrencyPrice(amount, getStoredCurrency());
    const reminder = {
      id: Date.now(),
      title: `💳 Payment Reminder: Booking #${bookingId}`,
      message: `Dear ${customerName || 'Traveler'}, your booking #${bookingId} for ${formattedAmount} is confirmed. Please complete the remaining payment balance before departure date.`,
      is_read: 0,
      created_at: new Date().toISOString()
    };
    setStored('ts_notifications', [reminder, ...notifications]);
    return { success: true, message: `Payment reminder alert dispatched to ${customerName}!` };
  },

  approveProvider: async (providerOrId, role = 'agent') => {
    if (providerOrId && typeof providerOrId === 'object' && providerOrId.is_partner_application) {
      await api.put(`/admin/provider-applications/${providerOrId.applicationId}`, { status: 'approved' });
      return { success: true };
    }
    const userId = providerOrId && typeof providerOrId === 'object' ? providerOrId.id : providerOrId;
    const providerRole = providerOrId && typeof providerOrId === 'object' ? providerOrId.role : role;
    const users = getStored('ts_admin_users', SEED_USERS);
    const updated = users.map(u => String(u.id) === String(userId) ? { ...u, status: 'ACTIVE', is_active: true } : u);
    setStored('ts_admin_users', updated);
    try {
      await api.put(`/admin/providers/${String(providerRole || 'agent').toLowerCase()}/${userId}/approve`, { action: 'APPROVE' });
    } catch { /* ignore */ }
    return { success: true };
  },

  rejectProvider: async (providerOrId, role = 'agent') => {
    if (providerOrId && typeof providerOrId === 'object' && providerOrId.is_partner_application) {
      await api.put(`/admin/provider-applications/${providerOrId.applicationId}`, { status: 'rejected' });
      return { success: true };
    }
    const userId = providerOrId && typeof providerOrId === 'object' ? providerOrId.id : providerOrId;
    const providerRole = providerOrId && typeof providerOrId === 'object' ? providerOrId.role : role;
    const users = getStored('ts_admin_users', SEED_USERS);
    const updated = users.map(u => String(u.id) === String(userId) ? { ...u, status: 'REJECTED', is_active: false } : u);
    setStored('ts_admin_users', updated);
    try {
      await api.put(`/admin/providers/${String(providerRole || 'agent').toLowerCase()}/${userId}/reject`, { action: 'REJECT' });
    } catch { /* ignore */ }
    return { success: true };
  },

  restoreDefaultFaqs: () => {
    setStored('ts_admin_faqs', SEED_ADMIN_FAQS);
    return SEED_ADMIN_FAQS;
  },

  restoreDefaultReviews: () => {
    setStored('ts_admin_reviews', SEED_ADMIN_REVIEWS);
    return SEED_ADMIN_REVIEWS;
  },

  // Destination Management (Task 6)
  saveDestination: async (dest) => {
    const destinations = getStored('ts_admin_destinations', SEED_ADMIN_DESTINATIONS);
    let updated;
    if (dest.id) {
      if (isServerAuthenticated()) await api.put(`/destinations/${dest.id}`, dest);
      updated = destinations.map(d => String(d.id) === String(dest.id) ? { ...d, ...dest } : d);
    } else {
      let savedId = Date.now();
      if (isServerAuthenticated()) {
        const res = await api.post('/destinations', dest);
        savedId = res.data?.destination?.destination_id || savedId;
      }
      updated = [...destinations, { ...dest, id: savedId }];
    }
    setStored('ts_admin_destinations', updated);
    return { success: true };
  },

  deleteDestination: async (destId) => {
    if (isServerAuthenticated()) await api.delete(`/destinations/${destId}`);
    const destinations = getStored('ts_admin_destinations', SEED_ADMIN_DESTINATIONS);
    const updated = removeRecordById(destinations, destId);
    setStored('ts_admin_destinations', updated);
    return { success: true };
  },

  // Coupon Management (Task 6)
  saveCoupon: async (coupon) => {
    let savedId = Date.now();
    if (isServerAuthenticated()) {
      const res = await api.post('/coupons', coupon);
      savedId = res.data?.coupon?.coupon_id || savedId;
    }
    const coupons = getStored('ts_admin_coupons', SEED_ADMIN_COUPONS);
    const newCoupon = { ...coupon, id: savedId, used_count: 0, is_active: true };
    setStored('ts_admin_coupons', [...coupons, newCoupon]);
    return { success: true };
  },

  deleteCoupon: async (couponId) => {
    if (isServerAuthenticated()) await api.delete(`/coupons/${couponId}`);
    const coupons = getStored('ts_admin_coupons', SEED_ADMIN_COUPONS);
    const updated = removeRecordById(coupons, couponId);
    setStored('ts_admin_coupons', updated);
    return { success: true };
  },

  // FAQ Management (Task 6)
  saveFaq: async (faq) => {
    const faqs = getStored('ts_admin_faqs', SEED_ADMIN_FAQS);
    let updated;
    if (faq.id) {
      if (isServerAuthenticated()) await api.put('/faqs/' + faq.id, faq);
      updated = faqs.map(f => String(f.id) === String(faq.id) ? { ...f, ...faq } : f);
    } else {
      let savedId = Date.now();
      if (isServerAuthenticated()) {
        const res = await api.post('/faqs', faq);
        savedId = res.data?.faq?.faq_id || savedId;
      }
      updated = [...faqs, { ...faq, id: savedId }];
    }
    setStored('ts_admin_faqs', updated);
    return { success: true };
  },

  deleteFaq: async (faqId) => {
    if (isServerAuthenticated()) await api.delete(`/faqs/${faqId}`);
    const faqs = getStored('ts_admin_faqs', SEED_ADMIN_FAQS);
    const updated = removeRecordById(faqs, faqId);
    setStored('ts_admin_faqs', updated);
    return { success: true };
  },

  // Review Management (Task 6)
  deleteReview: async (reviewId) => {
    if (isServerAuthenticated()) await api.delete(`/reviews/${reviewId}`);
    const reviews = getStored('ts_admin_reviews', SEED_ADMIN_REVIEWS);
    const updated = removeRecordById(reviews, reviewId);
    setStored('ts_admin_reviews', updated);
    return { success: true };
  },

  updatePackagePrice: async (pkgId, newPrice) => {
    if (isServerAuthenticated()) await api.put(`/packages/${pkgId}`, { price: parseFloat(newPrice) });
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    const updated = packages.map(p => String(p.id) === String(pkgId) ? { ...p, price: parseFloat(newPrice) } : p);
    setStored('ts_agent_packages', updated);
    return { success: true };
  },

  resolveComplaint: async (complaintId, responseText) => {
    if (isServerAuthenticated()) {
      await api.put('/support/tickets/' + complaintId, {
        status: 'resolved', response: responseText || 'Resolved by Administrator'
      });
    }
    const complaints = getStored('ts_admin_complaints', SEED_COMPLAINTS);
    const updated = complaints.map(c => String(c.id) === String(complaintId) ? {
      ...c,
      status: 'Resolved',
      response: responseText || 'Resolved by Administrator',
      respondedAt: new Date().toLocaleDateString('en-CA')
    } : c);
    setStored('ts_admin_complaints', updated);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_support_tickets_updated'));
    return { success: true };
  },

  submitSupportTicket: async ({ ticket, customerName, email, category, subject, message }) => {
    const complaints = getStored('ts_admin_complaints', SEED_COMPLAINTS);
    const newTicket = {
      id: ticket || `TS-${Date.now().toString().slice(-6)}`,
      customerName: customerName || 'Verified Traveler',
      email: String(email || '').trim().toLowerCase(),
      subject: subject || `${category || 'Support'} Inquiry`,
      category: category || 'General',
      message: message || '',
      status: 'Open',
      response: '',
      createdAt: new Date().toLocaleDateString('en-CA')
    };
    const updated = [newTicket, ...complaints];
    setStored('ts_admin_complaints', updated);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_support_tickets_updated'));
    return { success: true, ticket: newTicket };
  },

  getCustomerSupportTickets: (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) return [];
    const complaints = getStored('ts_admin_complaints', SEED_COMPLAINTS);
    return complaints.filter(c => String(c.email || '').trim().toLowerCase() === cleanEmail);
  },

// ---------------- AGENT DASHBOARD ----------------
  restoreAgentInquiries: () => {
    setStored('ts_agent_inquiries', SEED_AGENT_INQUIRIES);
    return SEED_AGENT_INQUIRIES;
  },

  saveCustomTripPlan: (plan) => {
    const existing = getStored('ts_customer_trip_plans', SEED_CUSTOM_TRIP_PLANS);
    const id = plan.id || plan.tplan_id || `TP-${Date.now().toString().slice(-4)}`;
    const normalized = { ...plan, id, tplan_id: id };
    const found = existing.some(p => String(p.id || p.tplan_id) === String(id));
    const updated = found
      ? existing.map(p => String(p.id || p.tplan_id) === String(id) ? { ...p, ...normalized } : p)
      : [normalized, ...existing];
    setStored('ts_customer_trip_plans', updated);
    return updated;
  },

  updateCustomTripPlanStatus: (planId, status) => {
    const existing = getStored('ts_customer_trip_plans', SEED_CUSTOM_TRIP_PLANS);
    const updated = existing.map(p => String(p.id || p.tplan_id) === String(planId) ? { ...p, status } : p);
    setStored('ts_customer_trip_plans', updated);
    return updated;
  },

  restoreDefaultTripPlans: () => {
    setStored('ts_customer_trip_plans', SEED_CUSTOM_TRIP_PLANS);
    return SEED_CUSTOM_TRIP_PLANS;
  },

  getAgentDataSync: () => {
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    const inquiries = getStored('ts_agent_inquiries', SEED_AGENT_INQUIRIES);
    const tripPlans = getStored('ts_customer_trip_plans', SEED_CUSTOM_TRIP_PLANS);

    // Live customer bookings for travel agent (Task 5)
    const tripRequests = getStored('ts_trip_requests', []);
    const liveAgentBookings = tripRequests.filter(t => !t.booking_type || t.booking_type === 'package');
    const defaultBookings = [
      { id: 'BK-9901', customerName: 'Alice Walker', packageTitle: 'Kyoto Culture & Sakura Blossom Tour', schedule: `${getSeedDate(10)} to ${getSeedDate(17)}`, guests: 2, amount: 1910, status: 'Confirmed' },
      { id: 'BK-9902', customerName: 'Robert Vance', packageTitle: 'Swiss Alps Scenic Glacier Express', schedule: `${getSeedDate(20)} to ${getSeedDate(28)}`, guests: 2, amount: 3970, status: 'Confirmed' },
      { id: 'BK-9903', customerName: 'Sophia Reed', packageTitle: 'Santorini Villa & Yacht Week', schedule: `${getSeedDate(30)} to ${getSeedDate(36)}`, guests: 2, amount: 2484, status: 'Confirmed' },
      { id: 'BK-9904', customerName: 'David Miller', packageTitle: 'Maldives Overwater Luxury Escape', schedule: `${getSeedDate(40)} to ${getSeedDate(45)}`, guests: 2, amount: 2090, status: 'Confirmed' }
    ];

    const bookings = [
      ...liveAgentBookings.map(b => ({
        id: b.display_id || `BK-${b.booking_id || b.id}`,
        customerName: b.passengerName || 'Verified Customer',
        packageTitle: b.package_title || b.packageTitle || 'Curated Tour Package',
        schedule: `${b.start_date || getSeedDate(10)} to ${b.end_date || getSeedDate(17)}`,
        guests: b.guests || 2,
        amount: b.total_amount || b.amount || 1200,
        status: b.status || 'Confirmed'
      })),
      ...defaultBookings
    ];

    return { packages, inquiries, bookings, tripPlans };
  },

  getAgentData: async () => {
    const data = dashboardService.getAgentDataSync();
    if (!isServerAuthenticated()) return data;
    try {
      const [plansRes, inqRes, pkgsRes, bksRes] = await Promise.allSettled([
        api.get('/trip-plans'),
        api.get('/agent/inquiries'),
        api.get('/admin/catalog/packages'),
        api.get('/bookings'),
      ]);
      const plansData = plansRes.status === 'fulfilled' ? plansRes.value?.data : null;
      const inqData = inqRes.status === 'fulfilled' ? inqRes.value?.data : null;
      const pkgsData = pkgsRes.status === 'fulfilled' ? pkgsRes.value?.data : null;
      const bksData = bksRes.status === 'fulfilled' ? bksRes.value?.data : null;

      const livePlans = Array.isArray(plansData?.plans || plansData?.trip_plans)
        ? (plansData.plans || plansData.trip_plans)
        : data.tripPlans;
      if (Array.isArray(plansData?.plans || plansData?.trip_plans)) {
        setStored('ts_customer_trip_plans', livePlans);
      }
      const liveInquiries = Array.isArray(inqData?.inquiries) ? inqData.inquiries : [];
      const livePackages = Array.isArray(pkgsData?.packages)
        ? pkgsData.packages.map(p => ({ ...p, is_active: Boolean(p.is_active), id: p.package_id || p.id, imageUrl: p.image_url || p.imageUrl }))
        : [];
      const liveBookings = Array.isArray(bksData?.bookings)
        ? bksData.bookings.map(b => ({
            id: `BK-${b.booking_id || b.id}`,
            customerName: b.customer_name || 'Verified Traveler',
            packageTitle: b.package_title || 'Curated Package',
            schedule: `${b.start_date || ''} to ${b.end_date || ''}`.trim(),
            guests: Number(b.guests || 2),
            amount: Number(b.total_amount || b.amount || 0),
            status: b.status ? String(b.status).charAt(0).toUpperCase() + String(b.status).slice(1) : 'Confirmed'
          }))
        : data.bookings;

      return { ...data, tripPlans: livePlans, inquiries: liveInquiries, packages: livePackages, bookings: liveBookings };
    } catch {
      return data;
    }
  },

  saveAgentTripPlan: (plan) => {
    const plans = getStored('ts_agent_trip_plans', SEED_CUSTOM_TRIP_PLANS);
    const planId = plan.id || `AGP-${Date.now()}`;
    const savedPlan = { ...plan, id: planId };
    const existingIndex = plans.findIndex(existing => String(existing.id || existing.tplan_id) === String(planId));
    const updated = existingIndex >= 0
      ? plans.map((existing, index) => index === existingIndex ? savedPlan : existing)
      : [savedPlan, ...plans];
    setStored('ts_agent_trip_plans', updated);
    return { success: true, plan: savedPlan };
  },

  updateAgentBookingStatus: async (bookingId, status) => {
    const cleanId = String(bookingId).replace(/\D/g, '') || 1;
    if (isServerAuthenticated()) await api.put(`/agent-bookings/${cleanId}/status`, { action: status });
    const tripRequests = getStored('ts_trip_requests', []);
    const updated = tripRequests.map(b => (b.display_id === bookingId || `BK-${b.booking_id}` === bookingId) ? { ...b, status } : b);
    setStored('ts_trip_requests', updated);
    return { success: true };
  },

  saveAgentPackage: async (pkg) => {
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    let updated;
    let savedPkg;
    if (pkg.id) {
      if (isServerAuthenticated()) await api.put(`/packages/${pkg.id}`, pkg);
      updated = packages.map(p => {
        if (String(p.id) === String(pkg.id)) {
          savedPkg = { ...p, ...pkg };
          return savedPkg;
        }
        return p;
      });
      if (!savedPkg) {
        savedPkg = { ...pkg };
        updated = [...packages, savedPkg];
      }
    } else {
      let newId = Date.now();
      if (isServerAuthenticated()) {
        const res = await api.post('/packages', pkg);
        newId = res.data?.package?.package_id || newId;
      }
      savedPkg = { ...pkg, id: newId, bookedCount: 0, rating: 5.0 };
      updated = [...packages, savedPkg];
    }
    setStored('ts_agent_packages', updated);
    return { success: true, package: savedPkg };
  },

  deleteAgentPackage: async (pkgId) => {
    if (isServerAuthenticated()) await api.delete(`/packages/${pkgId}`);
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    const updated = removeRecordById(packages, pkgId);
    setStored('ts_agent_packages', updated);
    return { success: true };
  },

  replyInquiry: async (inquiryId, replyText) => {
    if (!isServerAuthenticated()) throw new Error('Inquiry replies require a connected agent account.');
    const response = await api.put(`/agent/inquiries/${inquiryId}/reply`, { reply: replyText });
    return response.data;
  },

  sendTripPlanQuote: async (planId, quotePrice, message = '') => {
    if (!isServerAuthenticated()) throw new Error('Sending quotes requires a connected agent account.');
    const response = await api.put(`/trip-plans/${planId}/quote`, { quotePrice, message });
    return response.data?.plan;
  },

  // ---------------- HOTEL DASHBOARD (Task 3 & 14) ----------------
  getHotelDataSync: () => {
    const hotelInfo = getStored('ts_hotel_info', SEED_HOTEL_INFO);
    const rooms = getStored('ts_hotel_rooms', SEED_HOTEL_ROOMS);
    
    // Merge live customer hotel reservations with seed data
    const tripRequests = getStored('ts_trip_requests', []);
    const liveHotelBookings = tripRequests.filter(t => t.booking_type === 'hotel');
    const hotelRequests = getStored('ts_hotel_requests', []);
    const seedReservations = getStored('ts_hotel_reservations', SEED_HOTEL_RESERVATIONS);

    const reservations = [
      ...liveHotelBookings.map(b => ({
        id: b.display_id || `RES-${b.booking_id || b.id}`,
        guestName: b.passengerName || 'Verified Guest',
        roomType: b.package_title || 'Deluxe Pavilion Suite',
        checkIn: b.start_date || getSeedDate(10),
        checkOut: b.end_date || getSeedDate(15),
        guests: b.guests || 2,
        totalAmount: b.total_amount || b.amount || 2800,
        status: b.status || 'Confirmed',
        paymentStatus: 'Paid'
      })),
      ...hotelRequests.map(r => ({
        id: r.id || `RES-${Date.now()}`,
        guestName: r.guestName || 'Guest',
        roomType: r.hotel || 'Reserved Room',
        checkIn: r.checkIn || getSeedDate(10),
        checkOut: r.checkOut || getSeedDate(11),
        guests: Number(r.guests) || 2,
        totalAmount: 1200,
        status: r.status || 'Pending',
        paymentStatus: 'Pending'
      })),
      ...seedReservations
    ];

    return { hotelInfo, rooms, reservations };
  },

  getHotelData: async () => {
    const localData = dashboardService.getHotelDataSync();
    if (!isServerAuthenticated()) return localData;
    const [roomsRes, bksRes, propertiesRes] = await Promise.allSettled([
      api.get('/hotel/room-types'),
      api.get('/bookings'),
      api.get('/hotel/properties'),
    ]);
    const roomsData = roomsRes.status === 'fulfilled' ? roomsRes.value?.data : null;
    const bksData = bksRes.status === 'fulfilled' ? bksRes.value?.data : null;
    const rooms = (roomsData?.roomTypes || []).map((room, index) => {
      const visualFallback = SEED_HOTEL_ROOMS[index % SEED_HOTEL_ROOMS.length] || {};
      const defaultAmenities = [
        'King Bed, Forest Garden View, Private Hinoki Bath, High-Speed Wi-Fi',
        'Private Terrace, Mineral Onsen Tub, Artisan Tea Bar, Concierge Service',
        'Secluded Villa Sanctuary, Living Pavilion, Private Dining, Spa Access',
      ][index % 3];
      return {
        ...room,
        id: room.id || room.room_type_id,
        roomType: room.roomType || room.room_type,
        pricePerNight: Number(room.pricePerNight ?? room.nightly_price),
        capacity: `${room.guestCapacity || room.guest_capacity} Guests`,
        totalRooms: Number(room.totalRooms || room.total_rooms),
        status: room.is_active === 0 || room.is_active === false ? 'Booked' : 'Available',
        amenities: room.amenities || defaultAmenities,
        imageUrl: room.imageUrl || room.image_url || visualFallback.imageUrl || '/hotel-images/aman-kyoto.webp'
      };
    });
    const reservations = Array.isArray(bksData?.bookings)
      ? bksData.bookings.map(b => ({
          id: `RES-${b.booking_id || b.id}`,
          guestName: b.customer_name || 'Verified Guest',
          roomType: b.seat || b.package_title || 'Standard Suite',
          checkIn: String(b.start_date || ''),
          checkOut: String(b.end_date || ''),
          guests: Number(b.guests || 2),
          totalAmount: Number(b.total_amount || b.amount || 0),
          status: b.status ? String(b.status).charAt(0).toUpperCase() + String(b.status).slice(1) : 'Confirmed',
          paymentStatus: 'Paid'
        }))
      : [];
    const properties = propertiesRes.value?.data?.properties || [];
    const options = properties.map(item => {
      const facilities = dashboardService.profileList(item.amenities);
      const fallback = item.hotelId === localData.hotelInfo.hotelId ? localData.hotelInfo : SEED_HOTEL_INFO;
      return {
        ...getStored('ts_hotel_info_' + item.hotelId, fallback), ...item,
        facilities, amenities: facilities.join(', ')
      };
    });
    const property = options.find(h => h.hotelId === localData.hotelInfo.hotelId) || options[0];
    return {
      properties: options,
      hotelInfo: property || { ...localData.hotelInfo, hotelId: roomsData?.hotelId || null },
      rooms,
      reservations
    };
  },

  saveHotelInfo: async (info, create) => {
    let saved = info;
    if (isServerAuthenticated()) {
      const { data } = await api.request({
        method: create ? 'post' : 'put', url: '/hotel/properties',
        data: { hotelId: info.hotelId, name: info.name, address: info.address,
          description: info.description, facilities: info.facilities, imageUrl: info.imageUrl }
      });
      saved = { ...info, hotelId: data.hotelId };
    }
    if (saved.hotelId) setStored('ts_hotel_info_' + saved.hotelId, saved);
    setStored('ts_hotel_info', saved);
    return saved;
  },

  saveHotelRoom: async (room) => {
    if (!isServerAuthenticated()) throw new Error('Sign in with a connected hotel manager account to save inventory.');
    const payload = {
      hotelId: room.hotelId,
      roomType: room.roomType,
      pricePerNight: Number(room.pricePerNight),
      guestCapacity: Number(String(room.capacity || '').match(/\d+/)?.[0] || room.guestCapacity || 2),
      totalRooms: Number(room.totalRooms || 1),
      status: room.status
    };
    const roomId = Number(room.id);
    if (Number.isInteger(roomId) && roomId > 0 && roomId < 1e12) {
      await api.put(`/hotel/room-types/${roomId}`, payload);
      return { success: true, room: { ...room, ...payload } };
    }
    const response = await api.post('/hotel/room-types', payload);
    return { success: true, room: { ...room, ...payload, ...response.data.roomType } };
  },

  deleteHotelRoom: async (roomId) => {
    if (!isServerAuthenticated()) throw new Error('Sign in with a connected hotel manager account to change inventory.');
    await api.delete(`/hotel/room-types/${roomId}`);
    return { success: true };
  },

  updateReservationStatus: async (reservationId, status) => {
    const cleanId = String(reservationId).replace(/\D/g, '') || 1;
    if (isServerAuthenticated()) await api.put(`/hotel-bookings/${cleanId}/status`, { action: status });
    const reservations = getStored('ts_hotel_reservations', SEED_HOTEL_RESERVATIONS);
    const updated = reservations.map(r => r.id === reservationId ? { ...r, status } : r);
    setStored('ts_hotel_reservations', updated);
    return { success: true };
  },

  // ---------------- TRANSPORT DASHBOARD (Task 4 & 14) ----------------
  getTransportDataSync: () => {
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    let tripRequests = [...getStored('ts_trip_requests', [])];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('ts_trip_requests_')) {
          const parsed = JSON.parse(localStorage.getItem(key) || '[]');
          if (Array.isArray(parsed)) tripRequests.push(...parsed);
        }
      }
    } catch { /* ignore */ }
    const liveTransportBookings = tripRequests.filter(t => ['car', 'vehicle', 'flight', 'bus', 'train'].includes(String(t.booking_type || '').toLowerCase()));
    const seedBookings = getStored('ts_transport_bookings', SEED_TRANSPORT_BOOKINGS);

    const bookings = [
      ...liveTransportBookings.map(b => ({
        id: b.display_id || `TRP-${b.booking_id || b.id}`,
        passengerName: b.passengerName || 'Verified Passenger',
        serviceTitle: b.package_title || 'Executive Fleet Chauffeur',
        serviceType: b.booking_type === 'car' ? 'Car' : (b.booking_type === 'bus' ? 'Bus' : (b.booking_type === 'train' ? 'Train' : 'Flight')),
        travelDate: b.start_date || getSeedDate(10),
        seatNumbers: b.seat || `${b.guests || 1} Seat(s)`,
        totalAmount: b.total_amount || b.amount || 240,
        status: b.status || 'Confirmed',
        paymentStatus: 'Paid'
      })),
      ...seedBookings
    ];

    return { services, bookings };
  },

  getTransportData: async () => {
    const localData = dashboardService.getTransportDataSync();
    if (!isServerAuthenticated()) return localData;
    try {
      const [vehRes, bksRes] = await Promise.allSettled([
        api.get('/provider/vehicles'),
        api.get('/bookings'),
      ]);
      const vehData = vehRes.status === 'fulfilled' ? vehRes.value?.data : null;
      const bksData = bksRes.status === 'fulfilled' ? bksRes.value?.data : null;
      const liveServices = Array.isArray(vehData?.vehicles)
        ? vehData.vehicles.map(v => {
            const kind = String(v.type || 'car').toLowerCase();
            const serviceLabel = kind === 'flight' ? 'Scheduled Flight Service' : kind === 'train' ? 'High-Speed Rail Service' : kind === 'bus' ? 'Executive Coach Service' : 'Chauffeur & Self-Drive';
            return {
              id: v.vehicle_id || v.id,
              serviceType: kind.charAt(0).toUpperCase() + kind.slice(1),
              title: v.model || 'Transport Service',
              origin: v.origin || 'Main Hub',
              destination: v.destination || 'City Center',
              departureTime: v.departure_time || '09:00 AM',
              arrivalTime: v.arrival_time || '12:00 PM',
              duration: v.duration || '3h 00m',
              price: Number(v.price_per_day || 0),
              seatsTotal: Number(v.capacity || 4),
              seatsAvailable: Number(v.capacity || 4),
              vehicleName: serviceLabel,
              model: v.model || '',
              imageUrl: v.image_url || '/vehicle-images/mercedes-e-class.webp',
              status: v.status || 'On Schedule',
              travelDate: v.travelDate || '',
              is_active: Boolean(v.is_active)
            };
          })
        : [];
      const liveBookings = Array.isArray(bksData?.bookings)
        ? bksData.bookings.map(b => ({
            id: `TRP-${b.booking_id || b.id}`,
            passengerName: b.customer_name || 'Verified Passenger',
            serviceTitle: b.package_title || 'Executive Fleet Service',
            serviceType: b.booking_type ? String(b.booking_type).charAt(0).toUpperCase() + String(b.booking_type).slice(1) : 'Car',
            travelDate: String(b.start_date || ''),
            seatNumbers: b.seat || `${b.guests || 1} Seat(s)`,
            totalAmount: Number(b.total_amount || b.amount || 0),
            status: b.status ? String(b.status).charAt(0).toUpperCase() + String(b.status).slice(1) : 'Confirmed',
            paymentStatus: 'Paid'
          }))
        : localData.bookings;
      return { services: liveServices, bookings: liveBookings };
    } catch {
      return localData;
    }
  },

  saveTransportService: async (service) => {
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    const payload = {
      type: service.serviceType,
      model: service.title,
      travelDate: service.travelDate,
      status: service.status,
      active: service.is_active,
      capacity: service.seatsTotal || service.seatsAvailable || 4,
      pricePerDay: service.price,
      origin: service.origin,
      destination: service.destination,
      departureTime: service.departureTime,
      arrivalTime: service.arrivalTime,
      duration: service.duration,
      imageUrl: service.imageUrl
    };
    let updated;
    if (service.id) {
      if (isServerAuthenticated()) {
        await api.put(`/vehicles/${service.id}`, payload);
      }
      updated = services.map(s => String(s.id) === String(service.id) ? { ...s, ...service } : s);
    } else {
      let savedId = Date.now();
      if (isServerAuthenticated()) {
        const res = await api.post('/vehicles', payload);
        savedId = res.data?.vehicle?.vehicle_id || savedId;
      }
      updated = [...services, { ...service, id: savedId }];
    }
    setStored('ts_transport_services', updated);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_transport_services_updated'));
    return { success: true };
  },

  deleteTransportService: async (serviceId) => {
    if (isServerAuthenticated()) {
      await api.delete(`/vehicles/${serviceId}`);
    }
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    const updated = removeRecordById(services, serviceId);
    setStored('ts_transport_services', updated);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_transport_services_updated'));
    return { success: true };
  },

  decrementTransportSeats: (serviceId, bookedCount = 1, fallbackTitle = '') => {
    const count = Math.max(1, Number(bookedCount) || 1);
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    let changed = false;
    const updated = services.map((s) => {
      const idMatch = serviceId && String(s.id) === String(serviceId);
      const titleMatch = !serviceId && fallbackTitle && String(s.title || '').toLowerCase() === String(fallbackTitle).toLowerCase();
      if (idMatch || titleMatch) {
        changed = true;
        const currentSeats = Number(s.seatsAvailable ?? s.seatsTotal ?? 0);
        const nextSeats = Math.max(0, currentSeats - count);
        return { ...s, seatsAvailable: nextSeats };
      }
      return s;
    });
    if (changed) {
      setStored('ts_transport_services', updated);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_transport_services_updated'));
    }
    return { success: changed };
  },

  restoreTransportSeats: (serviceId, restoredCount = 1, fallbackTitle = '') => {
    const count = Math.max(1, Number(restoredCount) || 1);
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    let changed = false;
    const updated = services.map((s) => {
      const idMatch = serviceId && String(s.id) === String(serviceId);
      const titleMatch = !serviceId && fallbackTitle && String(s.title || '').toLowerCase() === String(fallbackTitle).toLowerCase();
      if (idMatch || titleMatch) {
        changed = true;
        const total = Number(s.seatsTotal ?? s.seatsAvailable ?? 0);
        const currentSeats = Number(s.seatsAvailable ?? 0);
        const nextSeats = Math.min(total || currentSeats + count, currentSeats + count);
        return { ...s, seatsAvailable: nextSeats };
      }
      return s;
    });
    if (changed) {
      setStored('ts_transport_services', updated);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_transport_services_updated'));
    }
    return { success: changed };
  },

  updateTransportBookingStatus: async (bookingId, status) => {
    const cleanId = String(bookingId).replace(/\D/g, '') || 1;
    if (isServerAuthenticated()) await api.put(`/transport-bookings/${cleanId}/status`, { action: status });
    const bookings = getStored('ts_transport_bookings', SEED_TRANSPORT_BOOKINGS);
    const updated = bookings.map(b => b.id === bookingId ? { ...b, status } : b);
    setStored('ts_transport_bookings', updated);
    return { success: true };
  },

  // ---------------- GUIDE DASHBOARD (Task 10) ----------------
  getGuideDataSync: () => {
    const profile = getStored('ts_guide_profile', SEED_GUIDE_PROFILE);
    const seedRequests = getStored('ts_guide_requests', SEED_GUIDE_REQUESTS);
    
    // Connect to real customer bookings in ts_trip_requests (Task 10)
    const tripRequests = getStored('ts_trip_requests', []);
    const guideBookings = tripRequests.filter(t => t.booking_type === 'guide' || t.guideId || t.guide_id);

    const mergedLiveRequests = guideBookings.map(b => ({
      id: b.display_id || `G-${b.booking_id || b.id}`,
      customerName: b.passengerName || 'Verified Traveler',
      phone: b.phone || '+1-555-0192',
      tourName: b.package_title || 'Private Alpine Heritage Excursion',
      location: b.destination_name || 'Interlaken, Switzerland',
      requestDate: b.start_date || b.travel_date || getSeedDate(10),
      guests: b.guests || 2,
      totalAmount: b.total_amount || b.amount || 650,
      status: b.status === 'confirmed' || b.status === 'Confirmed' ? 'Accepted' : (b.status === 'cancelled' || b.status === 'Cancelled' ? 'Rejected' : 'Pending'),
      specialNotes: b.notes || 'Official customer guided tour booking request.'
    }));

    const requests = [...mergedLiveRequests, ...seedRequests];
    return { profile, requests };
  },

  getGuideData: async () => {
    const localData = dashboardService.getGuideDataSync();
    if (!isServerAuthenticated()) return localData;
    try {
      const [bksRes, guide] = await Promise.all([
        api.get('/bookings'), dashboardService.getProviderProfile().catch(() => null)
      ]);
      const profile = { ...localData.profile };
      if (guide?.guide_id) {
        Object.assign(profile, {
          fullName: guide.name, city: guide.location || '', bio: guide.bio || '',
          languages: dashboardService.profileList(guide.languages),
          dailyRate: Number(guide.price_per_day), avatarUrl: guide.photo_url || guide.image_url || '/guide-avatar.svg',
          completedTours: guide.tours_completed, rating: guide.rating,
          status: guide.is_active ? (profile.status === 'On Tour' ? 'On Tour' : 'Available') : 'Off Duty'
        });
      }
      const liveRequests = Array.isArray(bksRes.data?.bookings)
        ? bksRes.data.bookings.map(b => ({
            id: `G-${b.booking_id || b.id}`,
            customerName: b.customer_name || 'Verified Traveler',
            phone: b.phone || 'On file',
            tourName: b.package_title || 'Private Guided Tour',
            location: b.meeting_point || b.destination_name || 'Meeting point pending',
            requestDate: String(b.tour_date || b.start_date || ''),
            guests: Number(b.guests || 2),
            totalAmount: Number(b.total_amount || b.amount || 0),
            status: String(b.status || '').toLowerCase() === 'completed' ? 'Completed'
              : String(b.status || '').toLowerCase() === 'confirmed' ? 'Accepted'
              : (String(b.status || '').toLowerCase() === 'cancelled' ? 'Rejected' : 'Pending'),
            specialNotes: b.notes || 'Confirmed tour assignment.'
          }))
        : localData.requests;
      return { profile, requests: liveRequests };
    } catch {
      return localData;
    }
  },

  profileList: value => {
    if (typeof value === 'string') {
      try { value = JSON.parse(value); } catch { value = value.split(','); }
    }
    return Array.isArray(value) ? value : [];
  },

  saveAgencyProfile: async (agency, staff) => {
    await api.put('/provider/profile', {
      agencyName: agency.agency_name, licenseNumber: agency.license_number,
      contactEmail: agency.contact_email, contactPhone: agency.contact_phone,
      officeAddress: agency.office_address, destinations: agency.destinations_covered,
      experienceYears: agency.experience_years, fullName: staff.fullName,
      phone: staff.phone, avatarUrl: staff.avatarUrl
    });
  },

  saveGuideProfile: async (profileData, statusOnly = false) => {
    if (isServerAuthenticated()) {
      await api.put('/provider/profile', statusOnly ? { status: profileData.status } : {
        ...profileData, name: profileData.fullName, location: profileData.city
      });
    }
    setStored('ts_guide_profile', profileData);
    return { success: true };
  },

  saveGuideArrangement: async (tourId, changes) => {
    if (!isServerAuthenticated()) return;
    const id = String(tourId).replace(/^G-/, '');
    await api.put('/guide/bookings/' + id + '/arrangement', changes);
  },

  updateGuideRequestStatus: async (requestId, status) => {
    const mappedBookingStatus = status === 'Accepted' ? 'Confirmed' : (status === 'Rejected' ? 'Cancelled' : status);
    const cleanId = String(requestId).replace(/\D/g, '') || 1;
    if (isServerAuthenticated()) await api.put(`/agent-bookings/${cleanId}/status`, { action: mappedBookingStatus });

    const requests = getStored('ts_guide_requests', SEED_GUIDE_REQUESTS);
    const updated = requests.map(r => r.id === requestId ? { ...r, status } : r);
    setStored('ts_guide_requests', updated);

    // Also update any matching booking in ts_trip_requests
    const tripRequests = getStored('ts_trip_requests', []);
    const updatedTrips = tripRequests.map(t => (t.display_id === requestId || `G-${t.booking_id}` === requestId || `G-${t.id}` === requestId) ? { ...t, status: mappedBookingStatus } : t);
    setStored('ts_trip_requests', updatedTrips);
    return { success: true };
  },

  getAdminProfile: async () => {
    return getStored('ts_admin_profile', SEED_ADMIN_PROFILE);
  },

  saveAdminProfile: async (profile) => {
    if (isServerAuthenticated()) {
      await api.put('/provider/profile', { ...profile, avatarUrl: profile.avatar_url ?? profile.photoUrl });
    }
    setStored('ts_admin_profile', profile);
    return { success: true };
  },

  saveTransportProfile: async (profile) => {
    if (isServerAuthenticated()) {
      await api.put('/provider/profile', profile);
    }
    setStored('ts_transport_company', profile);
    return { success: true };
  },

  saveHotelManagerProfile: async (profile) => {
    if (isServerAuthenticated()) {
      await api.put('/provider/profile', profile);
    }
    setStored('ts_hotel_manager_profile', profile);
    return { success: true };
  },

  getProviderProfile: async () => {
    if (!isServerAuthenticated()) return null;
    const res = await api.get('/provider/profile');
    return res.data?.profile || null;
  },

  toggleDestinationActive: async (destId, active) => {
    if (isServerAuthenticated()) return api.put('/admin/catalog/destinations/' + destId + '/visibility', { active });
    const destinations = getStored('ts_admin_destinations', SEED_ADMIN_DESTINATIONS);
    const updated = destinations.map(d => String(d.id) === String(destId) ? { ...d, is_active: d.is_active === false } : d);
    setStored('ts_admin_destinations', updated);
    return { success: true };
  },

  togglePackageActive: async (pkgId, active) => {
    if (isServerAuthenticated()) return api.put('/admin/catalog/packages/' + pkgId + '/visibility', { active });
    const packages = getStored('ts_agent_packages', SEED_AGENT_PACKAGES);
    const updated = packages.map(p => String(p.id) === String(pkgId) ? { ...p, is_active: p.is_active === false, availability: p.is_active === false ? 'Available' : 'Unavailable' } : p);
    setStored('ts_agent_packages', updated);
    return { success: true };
  },

  getTransportCompanySync: () => {
    const storedProfile = getStored('ts_transport_company_profile', null);
    const legacyProfile = getStored('ts_transport_company', null);
    return normalizeTransportCompanyProfile(storedProfile || legacyProfile || SEED_TRANSPORT_COMPANY);
  },

  getTransportCompany: async () => {
    return dashboardService.getTransportCompanySync();
  },

  saveTransportCompany: async (company) => {
    localStorage.setItem('ts_transport_company_profile', JSON.stringify(normalizeTransportCompanyProfile(company)));
    return { success: true };
  },

  updateTransportSchedule: async (serviceId, scheduleUpdate) => {
    if (isServerAuthenticated()) await api.put('/vehicles/' + serviceId, scheduleUpdate);
    const services = getStored('ts_transport_services', SEED_TRANSPORT_SERVICES);
    const updated = services.map(s => String(s.id) === String(serviceId) ? { ...s, ...scheduleUpdate } : s);
    setStored('ts_transport_services', updated);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ts_transport_services_updated'));
    return { success: true };
  }
};

export default dashboardService;
