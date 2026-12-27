-- ====================================================================
-- Travel Package Management System - Complete Database Seed Data
-- Strictly matches database/schema.sql and Canonical Media Catalog
-- Compatible with MySQL 8.0+ (WampServer / XAMPP / CI / Cloud)
-- ====================================================================

USE travel_db;

-- 1. Table: Admin
INSERT INTO admin (admin_id, email, name, password, phone, avatar_url, is_active) VALUES
(1, 'admin@travelmail.com', 'Chief Travel Administrator', '$2b$10$XyDeU0TnedH2U41wNF6MyONqv0txdzVitnR4V8s7j7YeIL3KDbK/S', '+1 415-555-2671', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80', 1);

-- 2. Table: Users - All Roles with Real Hashed Passwords
INSERT INTO users (user_id, email, name, password, phone, country, avatar_url, role, is_active) VALUES
(1, 'customer@travelmail.com', 'Alice Walker', '$2b$10$xb4Kv7WRCgwOCL21vtDO5uD1KUn.45QeP3KmFIVrIAyBb71pWwCnK', '+91 9876543210', 'India', 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=400&q=80', 'CUSTOMER', 1),
(2, 'traveler@travelsphere.com', 'Rahul Sharma', '$2b$10$xb4Kv7WRCgwOCL21vtDO5uD1KUn.45QeP3KmFIVrIAyBb71pWwCnK', '+91 9876543211', 'India', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80', 'CUSTOMER', 1),
(3, 'agent@travelmail.com', 'Sarah Jenkins', '$2b$10$mpUGV5c7iJmVsCOf8m.oqeUAon82LE740OiFqXlhtyufIBUbVL7FW', '+1 555-0101', 'United States', 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80', 'TRAVEL_AGENT', 1),
(4, 'hotel@travelmail.com', 'Kenji Sato', '$2b$10$YUwFY2lvdzS17gCZ7qYtCOhu/eFFjpAlEMCCu3x1VYw/DzRxAbSXW', '+81 75-498-5000', 'Japan', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80', 'HOTEL_MANAGER', 1),
(5, 'transport@travelmail.com', 'Michael Chang', '$2b$10$wXktZwGizBVJN.Uu5FFFSeHPodYpMu3QAhLkmT2vO6trT4yYpp/Cy', '+1 555-0102', 'United States', 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=400&q=80', 'TRANSPORT_PROVIDER', 1),
(6, 'guide@travelmail.com', 'Marco Rossi', '$2b$10$gJibQqFj7YYfgWDlypF76.YCSkQNtIxVKYGjsOLVi6UwzIPr/4qhG', '+1 555-0199', 'Switzerland', 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=400&q=80', 'TOUR_GUIDE', 1),
(7, 'pending.agent@travelmail.com', 'David Miller', '$2b$10$mpUGV5c7iJmVsCOf8m.oqeUAon82LE740OiFqXlhtyufIBUbVL7FW', '+1 555-0104', 'United States', 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=80', 'TRAVEL_AGENT', 1),
(8, 'pending.hotel@travelmail.com', 'Amira Al-Mansoor', '$2b$10$YUwFY2lvdzS17gCZ7qYtCOhu/eFFjpAlEMCCu3x1VYw/DzRxAbSXW', '+971 4-366-8888', 'United Arab Emirates', 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80', 'HOTEL_MANAGER', 1);

-- 3. Table: Destinations
INSERT INTO destinations (destination_id, name, country, location, description, best_time_to_visit, image_url, price, rating, is_active) VALUES
(1, 'Maldives Atolls', 'Maldives', 'North Male Atoll, Maldives', 'Turquoise lagoons, private overwater villas, and sunset dolphin cruises.', 'Nov - Apr', '/destination-images/maldives.webp', 1045.00, 4.9, 1),
(2, 'Santorini Sunset Caldera', 'Greece', 'Oia, Greece', 'Whitewashed cliffside villas, azure domes, and Aegean Sea sunset views.', 'May - Oct', '/destination-images/santorini.webp', 1242.00, 4.8, 1),
(3, 'Bali Tropical Escapes', 'Indonesia', 'Ubud & Seminyak, Indonesia', 'Lush rice terraces, spiritual wellness spas, and sacred Hindu water temples.', 'Apr - Oct', '/destination-images/bali.webp', 636.00, 4.7, 1),
(4, 'Swiss Alps Glacier Peaks', 'Switzerland', 'Interlaken, Switzerland', 'Snow-capped Alpine summits, glacier trains, and high-altitude hiking.', 'Jun - Sep / Dec - Mar', '/destination-images/swiss-alps.webp', 1985.00, 5.0, 1),
(5, 'Kyoto Ancient Temples', 'Japan', 'Kyoto, Japan', 'Historic UNESCO shrines, bamboo groves, and traditional tea houses in Kyoto.', 'Mar - May / Oct - Nov', '/destination-images/kyoto.webp', 955.00, 4.9, 1),
(6, 'Dubai Luxury Skyline', 'UAE', 'Dubai, UAE', 'Burj Khalifa views, Arabian dune safaris, and luxury marina yachting.', 'Oct - Apr', '/destination-images/dubai.webp', 450.00, 4.9, 1),
(7, 'Paris VIP Art & Culture', 'France', 'Paris, France', 'The Eiffel Tower, Louvre masterpieces, and Seine river gourmet cruises.', 'Apr - Oct', '/destination-images/paris.webp', 1650.00, 4.8, 1),
(8, 'Rajasthan Royal Palaces', 'India', 'Jaipur & Udaipur, India', 'Heritage palace hotels, Amber Fort views, and Lake Pichola cruises.', 'Oct - Mar', '/destination-images/rajasthan.webp', 1280.00, 4.8, 1);

-- 4. Table: Hotels
INSERT INTO hotels (hotel_id, destination_id, name, description, address, image_url, price_per_unit, price_per_night, star_rating, rating, amenities, is_active) VALUES
(1, 5, 'Aman Kyoto Luxury Ryokan', 'Secluded forest retreat near Kinkaku-ji temple with natural hot spring onsens.', '1 Okitayama Washimine-cho, Kita-ku, Kyoto, Japan', '/hotel-images/aman-kyoto.jpg', 450.00, 450.00, 5, 4.9, '["Free WiFi", "Private Onsen", "Fine Dining", "Tea Pavilion", "Concierge"]', 1),
(2, 2, 'Canaves Oia Suites Santorini', 'Exclusive cliffside sanctuary in Oia with infinity pool facing the caldera.', 'Oia, Santorini 84702, Greece', '/hotel-images/canaves-oia.webp', 520.00, 520.00, 5, 4.9, '["Caldera View", "Infinity Pool", "Champagne Lounge", "Spa Suites", "Free WiFi"]', 1),
(3, 3, 'Capella Ubud Rainforest Reserve', 'Luxury reserve nestled amidst Ubud lush rainforests and rice terraces.', 'Ubud, Gianyar, Bali, Indonesia', '/hotel-images/capella-ubud.webp', 380.00, 380.00, 5, 4.8, '["Private Pool", "Holistic Spa", "Organic Dining", "Butler Service"]', 1),
(4, 4, 'Victoria-Jungfrau Grand Hotel & Spa', 'Historic Swiss palace hotel with panoramic mountain views of the Jungfrau.', 'Hoheweg 41, 3800 Interlaken, Switzerland', '/hotel-images/victoria-jungfrau.jpg', 490.00, 490.00, 5, 4.9, '["5500m2 Spa", "Alpine Sauna", "Tennis Courts", "Gourmet Restaurant", "Ski Valet"]', 1),
(5, 7, 'Hotel Lutetia Paris Palace', 'Legendary Left Bank palace hotel in Saint-Germain-des-Pres.', '45 Boulevard Raspail, 75006 Paris, France', '/hotel-images/lutetia-paris.webp', 650.00, 650.00, 5, 4.9, '["Michelin Dining", "Akasha Spa", "Butler", "Luxury Suites"]', 1);

-- 4a. Extended Catalog Hotels (IDs 6 and 10..20 aligned with frontend Hotels catalog)
INSERT IGNORE INTO hotels (hotel_id, destination_id, name, description, address, image_url, price_per_unit, price_per_night, star_rating, rating, amenities, is_active) VALUES
(6, NULL, 'Hotel Lutetia Paris', 'Legendary Left Bank palace hotel in Saint-Germain-des-Prés with Akasha Holistic Spa.', '45 Boulevard Raspail, Saint-Germain-des-Prés, Paris, France', '/hotel-images/lutetia-paris.webp', 1650.00, 1650.00, 5, 4.7, '["Saint-Germain location", "Akasha Holistic Spa", "Brasserie Lutetia"]', 1),
(10, NULL, 'Al Maha, a Luxury Collection Desert Resort & Spa', 'Exclusive desert reserve sanctuary with private pool suites and guided conservation excursions.', 'Dubai Desert Conservation Reserve, Dubai, United Arab Emirates', '/hotel-images/al-maha.webp', 1200.00, 1200.00, 5, 4.9, '["Desert reserve setting", "Al Maha Spa", "Desert excursions"]', 1),
(11, NULL, 'Rambagh Palace, Jaipur', 'Former residence of the Maharaja of Jaipur surrounded by Mughal gardens and royal heritage.', 'Jaipur, Rajasthan, India', '/hotel-images/rambagh-palace.webp', 500.00, 500.00, 5, 4.9, '["Mughal gardens", "J Wellness Circle", "Palace heritage"]', 1),
(12, NULL, 'Patina Maldives, Fari Islands', 'Private island sanctuary with overwater villas, ocean decks, and marine conservation excursions.', 'Fari Islands, Maldives', '/hotel-images/maldives-stay.webp', 950.00, 950.00, 5, 4.8, '["Private island", "Ocean villas", "Marine excursions"]', 1),
(13, NULL, 'Hotel de la Ville Rome', 'Vibrant 5-star landmark overlooking the Spanish Steps with rooftop dining and panoramic views.', 'Spanish Steps, Rome, Italy', '/hotel-images/rome-stay.webp', 780.00, 780.00, 5, 4.7, '["Historic centre", "Rooftop dining", "Walkable landmarks"]', 1),
(14, NULL, 'Marriott Mena House, Cairo', 'Historic palatial retreat nestled in lush gardens with direct views of the Great Pyramids.', 'Giza, Cairo, Egypt', '/hotel-images/cairo-stay.webp', 320.00, 320.00, 5, 4.6, '["Pyramid views", "Garden setting", "Nile excursions"]', 1),
(15, NULL, 'Park Hyatt Sydney', 'Intimate harbourfront luxury hotel between the Opera House and Sydney Harbour Bridge.', 'The Rocks, Sydney, Australia', '/hotel-images/sydney-stay.webp', 650.00, 650.00, 5, 4.8, '["Opera House views", "Harbour pool", "The Rocks location"]', 1),
(16, NULL, 'Mount Nelson, A Belmond Hotel', 'Iconic pink-hued heritage sanctuary framed by Table Mountain and manicured estate gardens.', 'Gardens, Cape Town, South Africa', '/hotel-images/capetown-stay.webp', 420.00, 420.00, 5, 4.7, '["Table Mountain setting", "Colonial gardens", "Spa and dining"]', 1),
(17, NULL, 'The Beekman, A Thompson Hotel', 'Restored 19th-century landmark featuring a dramatic nine-story atrium in Lower Manhattan.', 'Lower Manhattan, New York, United States', '/hotel-images/new-york-stay.webp', 520.00, 520.00, 5, 4.6, '["Landmark atrium", "Downtown location", "Arts and dining"]', 1),
(18, NULL, 'Fairmont Banff Springs', 'Iconic Castle in the Rockies offering alpine spa rituals and Banff National Park access.', 'Banff, Alberta, Canada', '/hotel-images/banff-stay.webp', 410.00, 410.00, 5, 4.6, '["Mountain views", "Spa and pools", "National park access"]', 1),
(19, NULL, 'Anantara Siam Bangkok Hotel', 'Serene downtown retreat blending classic Thai architecture with lush garden courtyards.', 'Ratchaprasong, Bangkok, Thailand', '/hotel-images/bangkok-stay.webp', 180.00, 180.00, 5, 4.7, '["Central location", "Thai design", "Garden courtyard"]', 1),
(20, NULL, 'Pulitzer Amsterdam', 'Refined boutique stay spanning 25 restored 17th-century canal houses in central Amsterdam.', 'Prinsengracht, Amsterdam, Netherlands', '/hotel-images/amsterdam-stay.webp', 290.00, 290.00, 5, 4.6, '["Canal houses", "Central location", "Courtyard gardens"]', 1);

-- 4b. Table: Hotel Room Types (idempotent seed, 3 room types per hotel across all 17 hotels)
INSERT IGNORE INTO hotel_room_types (room_type_id, hotel_id, room_type, nightly_price, guest_capacity, total_rooms, is_active) VALUES
(1, 1, 'Standard Forest Pavilion', 450.00, 2, 8, 1),
(2, 1, 'Deluxe Onsen Suite', 680.00, 3, 5, 1),
(3, 1, 'Imperial Garden Villa', 980.00, 4, 2, 1),
(4, 2, 'Classic Caldera Room', 520.00, 2, 6, 1),
(5, 2, 'Deluxe Infinity Pool Suite', 790.00, 3, 4, 1),
(6, 2, 'Honeymoon Cliffside Villa', 1150.00, 2, 2, 1),
(7, 3, 'Rainforest Tent Suite', 380.00, 2, 8, 1),
(8, 3, 'Deluxe Terrace Pavilion', 540.00, 3, 5, 1),
(9, 3, 'Royal Two-Bedroom Lodge', 890.00, 4, 2, 1),
(10, 4, 'Alpine Classic Room', 490.00, 2, 10, 1),
(11, 4, 'Deluxe Jungfrau View Suite', 720.00, 3, 6, 1),
(12, 4, 'Belvedere Penthouse Suite', 1120.00, 4, 2, 1),
(13, 5, 'Superior Left Bank Room', 650.00, 2, 10, 1),
(14, 5, 'Deluxe Eiffel View Suite', 960.00, 3, 6, 1),
(15, 5, 'Signature Palace Suite', 1480.00, 4, 2, 1),
(16, 6, 'Superior Left Bank Room', 1650.00, 2, 10, 1),
(17, 6, 'Deluxe Courtyard Suite', 2150.00, 3, 6, 1),
(18, 6, 'Signature Palace Suite', 2950.00, 4, 2, 1),
(19, 10, 'Bedouin Pool Villa', 1200.00, 2, 10, 1),
(20, 10, 'Royal Conservation Villa', 1850.00, 3, 5, 1),
(21, 10, 'Presidential Desert Villa', 2900.00, 4, 2, 1),
(22, 11, 'Palace Luxury Room', 500.00, 2, 10, 1),
(23, 11, 'Historical Royal Suite', 980.00, 3, 5, 1),
(24, 11, 'Grand Presidential Suite', 1950.00, 4, 2, 1),
(25, 12, 'Fari Studio Villa', 950.00, 2, 10, 1),
(26, 12, 'Water Pool Villa', 1480.00, 3, 6, 1),
(27, 12, 'Two-Bedroom Sunset Villa', 2400.00, 4, 2, 1),
(28, 13, 'Superior City Room', 780.00, 2, 10, 1),
(29, 13, 'Deluxe Spanish Steps Suite', 1220.00, 3, 6, 1),
(30, 13, 'Panoramic Terrace Suite', 1780.00, 4, 2, 1),
(31, 14, 'Deluxe Garden Room', 320.00, 2, 12, 1),
(32, 14, 'Pyramid View Suite', 580.00, 3, 6, 1),
(33, 14, 'Royal Heritage Suite', 960.00, 4, 2, 1),
(34, 15, 'City Harbour Room', 650.00, 2, 10, 1),
(35, 15, 'Opera View Deluxe Room', 990.00, 3, 6, 1),
(36, 15, 'Sydney Harbour Suite', 1590.00, 4, 2, 1),
(37, 16, 'Superior Garden Room', 420.00, 2, 10, 1),
(38, 16, 'Deluxe Cottage Suite', 690.00, 3, 6, 1),
(39, 16, 'Table Mountain Villa Suite', 1120.00, 4, 2, 1),
(40, 17, 'King Historic Room', 520.00, 2, 12, 1),
(41, 17, 'Atrium One-Bedroom Suite', 880.00, 3, 6, 1),
(42, 17, 'Penthouse Turret Suite', 1450.00, 4, 2, 1),
(43, 18, 'Fairmont Mountain Room', 410.00, 2, 14, 1),
(44, 18, 'Deluxe Bow Valley Suite', 690.00, 3, 8, 1),
(45, 18, 'Royal Alpine Terrace Suite', 1290.00, 4, 2, 1),
(46, 19, 'Deluxe Garden Room', 180.00, 2, 14, 1),
(47, 19, 'Premier Corner Suite', 310.00, 3, 8, 1),
(48, 19, 'Anantara Presidential Suite', 590.00, 4, 2, 1),
(49, 20, 'Classic Canal Room', 290.00, 2, 12, 1),
(50, 20, 'Canal View Junior Suite', 480.00, 3, 6, 1),
(51, 20, 'Grand Collector Suite', 790.00, 4, 2, 1);

-- 5. Table: Hotel_managers
INSERT INTO hotel_managers (manager_id, user_id, hotel_name, hotel_license, property_type, total_rooms, city, hotel_address, rating, contact_email, contact_phone, status) VALUES
(1, 4, 'Aman Kyoto Luxury Ryokan', 'HTL-JPN-7740', 'Luxury Ryokan', 26, 'Kyoto', '1 Okitayama Washimine-cho, Kita-ku, Kyoto, Japan', 4.92, 'hotel@travelmail.com', '+81 75-498-5000', 'ACTIVE'),
(2, 8, 'Desert Oasis Luxury Resort', 'HTL-UAE-3398', 'Resort & Spa', 120, 'Dubai', '100 Palm Jumeirah Avenue, Dubai, UAE', 4.88, 'pending.hotel@travelmail.com', '+971 4-366-8888', 'PENDING');
UPDATE hotels SET manager_id = 1 WHERE hotel_id = 1 AND manager_id IS NULL;

-- 6. Table: Packages (Canonical IDs 1..8 aligned with Frontend Package Catalog)
INSERT INTO packages (package_id, destination_id, title, category, location, description, days, nights, price, rating, image_url, features, is_active) VALUES
(1, 1, 'Maldives Overwater Luxury Escape', 'Beach & Islands', 'Maldives', 'Bask in turquoise crystal waters, private overwater lagoon villas, sunrise yoga, and dolphin catamaran cruises.', 5, 4, 1045.00, 4.9, '/package-images/1-maldives.webp', '["Private Water Villa", "Seaplane Transfers", "Dolphin Cruise", "All Meals"]', 1),
(2, 2, 'Santorini Villa & Yacht Week', 'Honeymoon Specials', 'Santorini, Greece', 'Caldera rim suite stays, private catamaran sunset cruise, and volcanic wine tasting.', 6, 5, 1242.00, 4.8, '/package-images/2-santorini.webp', '["Cliffside Villa", "Private Catamaran Cruise", "Wine Tasting"]', 1),
(3, 3, 'Bali Wellness & Temple Trails', 'Luxury & Wellness', 'Bali, Indonesia', 'Ubud jungle suites, Tirta Empul water purification, and Ayurvedic holistic wellness.', 5, 4, 636.00, 4.7, '/package-images/3-bali.webp', '["Rainforest Pool Villa", "Yoga & Spa Sessions", "Private Chauffeur"]', 1),
(4, 4, 'Swiss Alps Scenic Glacier Express', 'Mountain Escapes', 'Interlaken, Switzerland', 'Matterhorn glacier excursions, First Cliff Walk, and panoramic First Class trains.', 8, 7, 1985.00, 5.0, '/package-images/4-swiss-alps.webp', '["Glacier Express 1st Class", "Alpine Chalet Hotel", "Mountain Excursions"]', 1),
(5, 5, 'Kyoto Culture & Sakura Blossom Tour', 'Culture & Heritage', 'Kyoto, Japan', 'Historic UNESCO temples, blooming sakura gardens, tea ceremonies, and bamboo groves.', 7, 6, 955.00, 4.9, '/package-images/5-kyoto.webp', '["Bullet Train Pass", "Traditional Ryokan", "Tea Ceremony"]', 1),
(6, 6, 'Dubai Desert & Skyline Escape', 'Luxury & Wellness', 'Dubai, UAE', 'Futuristic architectural wonders, private desert resort, and Marina dinner yacht cruises.', 4, 3, 450.00, 4.9, '/package-images/6-dubai.webp', '["Desert Safari", "Burj Khalifa VIP", "Yacht Cruise"]', 1),
(7, 7, 'Paris VIP Art & Seine Gastronomy', 'International Getaways', 'Paris, France', 'Louvre VIP entry, Montmartre walks, Versailles tour, and champagne Seine river cruise.', 5, 4, 1650.00, 4.8, '/package-images/7-paris.webp', '["Palace Hotel Stay", "Louvre VIP Pass", "Seine Dinner Cruise"]', 1),
(8, 8, 'Rajasthan Royal Palaces & Desert Safari', 'Culture & Heritage', 'Jaipur & Udaipur, India', 'Heritage palace stays, Amber Fort guided tour, and Lake Pichola sunset boat cruise.', 6, 5, 1280.00, 4.8, '/destination-images/rajasthan.webp', '["Palace Hotel Stay", "Amber Fort Tour", "Lake Pichola Cruise"]', 1);

-- 6b. Extended Curated Packages (IDs 10..17 matching Frontend Catalog)
INSERT IGNORE INTO packages (package_id, destination_id, title, category, location, description, days, nights, price, rating, image_url, features, is_active) VALUES
(10, NULL, 'Bangkok Temple & Riverside Escape', 'Culture', 'Bangkok, Thailand', 'Grand Palace and Wat Pho tour, Chao Phraya river cruise, and riverside hotel stay in vibrant Bangkok.', 4, 3, 490.00, 4.8, '/destination-images/bangkok.webp', '["Grand Palace and Wat Pho tour", "Chao Phraya river cruise", "Riverside hotel stay"]', 1),
(11, NULL, 'Amsterdam Historic Canals & Keukenhof', 'Culture', 'Amsterdam, Netherlands', 'Canal-side boutique hotel, Van Gogh Museum skip-the-line access, and seasonal Keukenhof tulip entry.', 5, 4, 1550.00, 4.7, '/package-images/10-amsterdam.webp', '["Canal-side boutique hotel", "Van Gogh Museum skip-the-line", "Keukenhof tulip entry"]', 1),
(12, NULL, 'Rome Antiquity & Trattoria Trails', 'Culture', 'Rome, Italy', 'Historic-centre stay, Colosseum guided visit, and neighbourhood Roman food walk.', 5, 4, 1180.00, 4.8, '/package-images/11-rome.webp', '["Historic-centre stay", "Colosseum guided visit", "Neighbourhood food walk"]', 1),
(13, NULL, 'Cairo Pyramids & Nile Evenings', 'Culture', 'Cairo, Egypt', 'Nile-side hotel, Giza pyramid visit, and curated Old Cairo historical guide.', 5, 4, 780.00, 4.7, '/destination-images/cairo.webp', '["Nile-side hotel", "Giza pyramid visit", "Old Cairo guide"]', 1),
(14, NULL, 'Sydney Harbour & Coastal Walks', 'Adventure', 'Sydney, Australia', 'Harbour-side stay, Bondi to Coogee coastal walk, and Blue Mountains day trip.', 6, 5, 1490.00, 4.8, '/package-images/13-sydney.webp', '["Harbour-side stay", "Bondi to Coogee walk", "Blue Mountains day trip"]', 1),
(15, NULL, 'Cape Town Mountain & Winelands', 'Adventure', 'Cape Town, South Africa', 'City boutique hotel, Table Mountain visit, and Stellenbosch wine route excursion.', 6, 5, 1320.00, 4.8, '/package-images/14-capetown.webp', '["City boutique hotel", "Table Mountain visit", "Stellenbosch wine route"]', 1),
(16, NULL, 'New York Neighbourhoods & Museums', 'Culture', 'New York, United States', 'Manhattan hotel, Museum Mile pass, and guided Brooklyn waterfront walk.', 5, 4, 1690.00, 4.7, '/package-images/15-new-york.webp', '["Manhattan hotel", "Museum Mile pass", "Brooklyn waterfront walk"]', 1),
(17, NULL, 'Banff Lakes & Rocky Mountain Roads', 'Adventure', 'Banff, Canada', 'Mountain lodge, Lake Louise visit, and scenic Icefields Parkway drive.', 7, 6, 1890.00, 4.9, '/package-images/16-banff.webp', '["Mountain lodge", "Lake Louise visit", "Scenic parkway drive"]', 1);

-- 7. Table: Tour_guides (Canonical IDs 1..4 aligned with Dashboard CERTIFIED_GUIDES)
INSERT INTO tour_guides (guide_id, user_id, name, bio, photo_url, image_url, location, languages, rating, price_per_day, tours_completed, is_active) VALUES
(1, 6, 'Marco Rossi', 'Certified Alpine Explorer & Cultural Historian with over 9 years of guided mountain treks in Western Europe.', '/destination-images/swiss-alps.webp', '/destination-images/swiss-alps.webp', 'Interlaken & Swiss Alps', '["English", "Italian", "French", "German"]', 4.95, 380.00, 142, 1),
(2, NULL, 'Yuki Tanaka', 'Licensed national guide-interpreter specializing in Kansai ancient temples, Zen gardens, and Gion culture.', '/destination-images/kyoto.webp', '/destination-images/kyoto.webp', 'Kyoto, Japan', '["Japanese", "English", "Mandarin"]', 4.98, 400.00, 168, 1),
(3, NULL, 'Elena Rostova', 'Maritime history scholar and Santorini caldera tour specialist covering Akrotiri excavations and Aegean islands.', '/destination-images/santorini.webp', '/destination-images/santorini.webp', 'Santorini & Aegean Islands', '["Greek", "English", "Spanish"]', 4.92, 350.00, 115, 1),
(4, NULL, 'Ibrahim Rasheed', 'PADI Master Diver and certified marine biologist with 12 years of coral conservation leadership in the Maldives.', '/destination-images/maldives.webp', '/destination-images/maldives.webp', 'North Male Atoll, Maldives', '["English", "Dhivehi", "French"]', 4.95, 320.00, 130, 1);

-- 8. Table: Transport_providers
INSERT INTO transport_providers (tprovider_id, user_id, company_name, business_license, fleet_size, vehicle_types, service_regions, rating, contact_email, contact_phone, office_address, status) VALUES
(1, 5, 'Apex Luxury Transports & Logistics', 'TPR-2026-4410', 45, '["Executive Sedan", "SUV 7-Seater", "Luxury Coach", "Express Jet"]', '["Global Hubs", "Europe", "Asia", "Americas"]', 4.90, 'transport@travelmail.com', '+1 555-0102', '78 Fleet Way, Newark, NJ', 'ACTIVE');

-- 9. Table: Travel_agents
INSERT INTO travel_agents (tagent_id, user_id, agency_name, license_number, commission_rate, experience_years, destinations_covered, rating, contact_email, contact_phone, office_address, status) VALUES
(1, 3, 'Horizon Escapes & Expeditions', 'TAG-2026-9901', 12.50, 8, '["Paris", "Kyoto", "Santorini", "Bali", "Swiss Alps"]', 4.85, 'agent@travelmail.com', '+1 555-0101', '101 Horizon Boulevard, Suite 400, San Francisco, CA', 'ACTIVE'),
(2, 7, 'Wanderlust Global Tours', 'TAG-2026-8812', 10.00, 4, '["Swiss Alps", "Havana", "Reykjavik"]', 4.50, 'pending.agent@travelmail.com', '+1 555-0104', '450 Ocean Drive, Miami, FL', 'PENDING');

-- 10. Table: Trip_plans
INSERT INTO trip_plans (tplan_id, user_id, destination_id, title, start_date, end_date, budget, itinerary, status) VALUES
(1, 1, 5, 'Autumn in Kyoto & Hakone Onsen', '2027-03-20', '2027-03-27', 1950.00, '{"destinationName": "Kyoto, Japan", "notes": "Arashiyama bamboo grove, traditional kaiseki dinners, and tea ceremony.", "status": "Planning"}', 'Planning'),
(2, 1, 4, 'Swiss Glacier Panorama & Ski Expedition', '2027-04-15', '2027-04-23', 2850.00, '{"destinationName": "Interlaken & Zermatt, Switzerland", "notes": "First-class Glacier Express scenic train and luxury alpine chalets.", "status": "Confirmed"}', 'Confirmed'),
(3, 2, 4, 'Swiss Alps Winter Ski & Rail Expedition', '2027-02-05', '2027-02-12', 3100.00, '{"destinationName": "Interlaken, Switzerland", "days": [{"day": 1, "title": "Zurich arrival and scenic transfer to Interlaken"}]}', 'Planning');

-- 11. Table: Vehicles
INSERT INTO vehicles (vehicle_id, tprovider_id, type, model, capacity, price_per_day, origin, destination, departure_time, arrival_time, duration, image_url, is_active) VALUES
(1, 1, 'flight', 'Air France AF-104 Transatlantic Jet', 280, 420.00, 'New York (JFK)', 'Paris (CDG)', '09:30 PM', '10:45 AM (+1)', '7h 15m', '/destination-images/paris.webp', 1),
(2, 1, 'train', 'JR Central Nozomi Shinkansen', 350, 148.00, 'Tokyo Central', 'Kyoto Station', '08:00 AM', '10:15 AM', '2h 15m', '/destination-images/kyoto.webp', 1),
(3, 1, 'bus', 'Alpine Panorama Luxury Coach', 45, 68.00, 'Geneva Airport', 'Interlaken Chalets', '09:30 AM', '12:30 PM', '3h 00m', '/destination-images/swiss-alps.webp', 1),
(4, 1, 'car', 'Mercedes-Benz E-Class Executive Sedan', 4, 120.00, 'Zurich Airport Hub', 'Interlaken Central', 'Flexible Pickup', 'On-Demand Drop', '2h 00m', '/vehicle-images/mercedes-e-class.webp', 1),
(5, 1, 'car', 'Range Rover Sport Luxury SUV', 7, 185.00, 'Geneva City Hub', 'Zermatt Alpine Base', 'Flexible Pickup', 'On-Demand Drop', '3h 15m', '/vehicle-images/bmw-5-series.webp', 1);

-- 12. Table: Coupons
INSERT INTO coupons (coupon_id, code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active) VALUES
(1, 'TRAVEL20', 'percentage', 20.00, 100.00, 500, 0, '2028-12-31', 1),
(2, 'EXPLORE50', 'fixed', 50.00, 200.00, 200, 0, '2028-12-31', 1),
(3, 'WELCOME10', 'percentage', 10.00, 100.00, 500, 12, '2028-12-31', 1),
(4, 'SPIRAL25', 'percentage', 25.00, 500.00, 150, 5, '2028-12-31', 1);

-- 13. Table: Bookings
INSERT INTO bookings (booking_id, user_id, package_id, hotel_id, vehicle_id, guide_id, coupon_id, booking_type, package_title, destination_name, departure_city, carrier, seat, gate, payment_method, start_date, end_date, guests, subtotal, discount, total_amount, status, notes) VALUES
(1, 1, 5, 1, 2, 2, 1, 'package', 'Kyoto Culture & Sakura Blossom Tour', 'Kyoto, Japan', 'Tokyo Central Station', 'TravelSphere Signature Journeys', 'Ryokan Pavilion + Green Car', 'Central Concierge', 'card', '2027-03-10', '2027-03-17', 2, 1910.00, 382.00, 1528.00, 'confirmed', 'VIP Cultural Tour · Aman Kyoto Ryokan'),
(2, 1, NULL, 2, NULL, NULL, NULL, 'hotel', 'Canaves Oia Suites Santorini', 'Oia, Santorini, Greece', 'Athens Intl', 'Aegean Luxury Escapes', 'Caldera Rim Suite', 'Port Gate 1', 'upi', '2027-04-12', '2027-04-18', 2, 2600.00, 0.00, 2600.00, 'confirmed', 'Canaves Oia Cliffside Caldera Suite'),
(3, 1, NULL, NULL, 4, NULL, NULL, 'car', 'Mercedes-Benz E-Class Executive Car', 'Interlaken Chalets Delivery', 'Zurich Airport Hub', 'TravelSphere Luxury Fleet', 'Self-Drive Sedan', 'VIP Counter A', 'netbanking', '2027-02-18', '2027-02-22', 2, 480.00, 0.00, 480.00, 'confirmed', 'Car Rental · Automatic · 4-Day Reservation'),
(4, 1, 2, 2, NULL, 3, NULL, 'package', 'Santorini Sunset Caldera Villa & Cruise', 'Oia, Santorini, Greece', 'Athens Intl', 'Aegean Luxury Escapes', 'Villa Suite', 'Port Gate 1', 'card', '2026-09-10', '2026-09-17', 2, 2484.00, 0.00, 2484.00, 'completed', 'Completed Vacation · Tour Finished'),
(5, 2, 4, 4, 2, NULL, 2, 'package', 'Swiss Alps Scenic Glacier Express', 'Interlaken, Switzerland', 'Zurich Intl', 'TravelSphere Signature Journeys', 'First Class Pass', 'Platform 1', 'wallet', '2026-09-10', '2026-09-17', 2, 3970.00, 50.00, 3920.00, 'completed', 'Finished Journey · Swiss Alps Glacier Tour');

-- 14. Table: Wishlist
INSERT INTO wishlist (wishlist_id, user_id, target_type, target_id) VALUES
(1, 1, 'package', 1),
(2, 1, 'package', 2),
(3, 2, 'package', 4);

-- 15. Table: Contact_messages
INSERT INTO contact_messages (contact_id, name, email, subject, message, reply, is_read) VALUES
(1, 'Johnathan Doe', 'jdoe@example.com', 'Custom Group Tour Inquiry', 'We are planning a corporate retreat for 20 travelers in the Swiss Alps.', NULL, 0),
(2, 'Maria Garcia', 'mgarcia@example.com', 'Visa Guidance for Japan', 'Do Indian passport holders receive expedited visas through your partner program?', 'Yes, our concierge provides official invitation documentation after booking confirmation.', 1);

-- 16. Table: Faqs
INSERT INTO faqs (faq_id, question, answer, category, sort_order, is_active) VALUES
(1, 'How do I book a tour package?', 'Select your preferred destination or package from the Explore Packages section, click Book Trip, and proceed to secure checkout.', 'Bookings', 1, 1),
(2, 'What payment methods do you accept?', 'TravelSphere accepts all major Credit/Debit Cards, UPI payments, Net Banking, and digital Wallets.', 'Payments', 2, 1),
(3, 'What is your cancellation and refund policy?', 'Upcoming bookings can be cancelled directly from your Dashboard up to departure date.', 'Cancellations', 3, 1),
(4, 'Can I book flights, trains, and cars separately?', 'Yes! Open Flights, Trains, Buses, or Cars in My Bookings to search live schedules and book directly.', 'Transport', 4, 1),
(5, 'How are tour guides assigned?', 'Licensed local guides can be added during Checkout or hired standalone from the Tour Guides tab.', 'Guides', 5, 1);

-- 17. Table: Notifications
INSERT INTO notifications (notification_id, user_id, title, message, is_read) VALUES
(1, 1, 'Booking Confirmed!', 'Your reservation for Kyoto Culture & Sakura Blossom Tour (BK-1) has been confirmed.', 1),
(2, 1, 'Voucher Ready', 'Your official PDF voucher and boarding pass are ready for download in your dashboard.', 0),
(3, 2, 'Welcome to TravelSphere', 'Welcome to the Premier Travel Package Management System!', 1);

-- 18. Table: Payments
INSERT INTO payments (payment_id, booking_id, user_id, amount, method, status, transaction_ref) VALUES
(1, 1, 1, 1528.00, 'card', 'completed', 'TXN_CARD_99214710'),
(2, 2, 1, 2600.00, 'upi', 'completed', 'TXN_UPI_88201944'),
(3, 3, 1, 480.00, 'netbanking', 'completed', 'TXN_NET_55219011'),
(4, 4, 1, 2484.00, 'card', 'completed', 'TXN_CARD_77412990'),
(5, 5, 2, 3920.00, 'wallet', 'completed', 'TXN_WLT_11029481');

-- 19. Table: Reviews
INSERT INTO reviews (review_id, user_id, booking_id, package_id, package_title, rating, comment) VALUES
(1, 2, 5, 4, 'Swiss Alps Scenic Glacier Express', 5, 'Unbelievable experience! The Swiss Alps glacier tour was seamless from train connections to chalet accommodations.'),
(2, 1, 4, 2, 'Santorini Villa & Yacht Week', 5, 'The Santorini caldera villa views and private catamaran sunset sail exceeded all expectations.');

-- 20. Table: Support_tickets
INSERT INTO support_tickets (ticket_id, ticket_code, user_id, name, email, category, topic, subject, message, status, response, responded_at) VALUES
(1, 'TS-880101', 1, 'Alice Walker', 'customer@travelmail.com', 'Hotel Stay', 'hotel', 'Early Check-In Request', 'Can we request an early check-in for our Santorini Caldera suite arrival?', 'resolved', 'Early check-in has been noted and confirmed with Canaves Oia concierge.', NOW());
