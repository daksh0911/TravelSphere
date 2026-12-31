-- ====================================================================
-- Travel Package Management System - Complete Database Schema (DDL)
-- Compatible with MySQL 8.0+ (CI, Docker, WampServer / XAMPP phpMyAdmin)
-- ====================================================================

CREATE DATABASE IF NOT EXISTS travel_db;
USE travel_db;

-- 1. Table: Admin
CREATE TABLE IF NOT EXISTS admin (
    admin_id INT(10) AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(150) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NULL,
    avatar_url VARCHAR(500) NULL,
    is_active BOOLEAN DEFAULT TRUE,
    last_login TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Table: Users
CREATE TABLE IF NOT EXISTS users (
    user_id INT(10) AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(150) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NULL,
    country VARCHAR(100) NULL DEFAULT '',
    provider VARCHAR(50) NULL DEFAULT 'email',
    avatar_url VARCHAR(500) NULL,
    role VARCHAR(50) DEFAULT 'CUSTOMER',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Table: Destinations
CREATE TABLE IF NOT EXISTS destinations (
    destination_id INT(11) AUTO_INCREMENT PRIMARY KEY,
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
);

-- 4. Table: Hotels
CREATE TABLE IF NOT EXISTS hotels (
    hotel_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    destination_id INT(11) NULL,
    manager_id INT(11) NULL,
    name VARCHAR(200) NOT NULL,
    description TEXT NULL,
    address VARCHAR(300) NULL,
    image_url VARCHAR(500) NULL,
    price_per_unit DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    price_per_night DECIMAL(10,2) NOT NULL DEFAULT 250.00,
    star_rating INT(11) DEFAULT 5,
    rating DECIMAL(3,1) NULL DEFAULT 4.8,
    amenities JSON NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (destination_id) REFERENCES destinations(destination_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS hotel_room_types (
    room_type_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    hotel_id INT(11) NOT NULL,
    room_type VARCHAR(150) NOT NULL,
    nightly_price DECIMAL(10,2) NOT NULL,
    guest_capacity INT(11) NOT NULL,
    total_rooms INT(11) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_hotel_room_types_hotel_active (hotel_id, is_active),
    FOREIGN KEY (hotel_id) REFERENCES hotels(hotel_id) ON DELETE CASCADE
);

-- 5. Table: Hotel_managers
CREATE TABLE IF NOT EXISTS hotel_managers (
    manager_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    hotel_name VARCHAR(150) NOT NULL,
    hotel_license VARCHAR(100) NULL,
    property_type VARCHAR(100) NULL,
    total_rooms INT(10) NULL DEFAULT 10,
    city VARCHAR(100) NULL,
    hotel_address VARCHAR(500) NULL,
    rating DECIMAL(3,2) NULL DEFAULT 4.80,
    contact_email VARCHAR(150) NULL,
    contact_phone VARCHAR(30) NULL,
    status VARCHAR(30) DEFAULT 'ACTIVE',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 6. Table: Packages
CREATE TABLE IF NOT EXISTS packages (
    package_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    destination_id INT(11) NULL,
    title VARCHAR(200) NOT NULL,
    category VARCHAR(100) NULL DEFAULT 'Culture & Heritage',
    location VARCHAR(200) NULL,
    description TEXT NULL,
    days INT(11) NOT NULL DEFAULT 5,
    nights INT(11) NOT NULL DEFAULT 4,
    price DECIMAL(10,2) NOT NULL DEFAULT 999.00,
    rating DECIMAL(3,1) NULL DEFAULT 4.8,
    image_url VARCHAR(500) NULL,
    features JSON NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (destination_id) REFERENCES destinations(destination_id) ON DELETE SET NULL
);

-- 7. Table: Tour_guides
CREATE TABLE IF NOT EXISTS tour_guides (
    guide_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NULL,
    name VARCHAR(100) NOT NULL,
    bio TEXT NULL,
    photo_url VARCHAR(500) NULL,
    image_url VARCHAR(500) NULL,
    location VARCHAR(200) NULL,
    languages JSON NULL,
    rating DECIMAL(3,2) NULL DEFAULT 4.90,
    price_per_day DECIMAL(10,2) NOT NULL DEFAULT 150.00,
    tours_completed INT(11) DEFAULT 120,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS guide_date_availability (
    avail_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    guide_id INT(11) NOT NULL,
    avail_date DATE NOT NULL,
    status ENUM('Available', 'Blocked') NOT NULL DEFAULT 'Available',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_guide_avail_date (guide_id, avail_date),
    FOREIGN KEY (guide_id) REFERENCES tour_guides(guide_id) ON DELETE CASCADE
);

-- 8. Table: Transport_providers
CREATE TABLE IF NOT EXISTS transport_providers (
    tprovider_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    company_name VARCHAR(150) NOT NULL,
    business_license VARCHAR(100) NULL,
    fleet_size INT(11) NULL DEFAULT 5,
    vehicle_types JSON NULL,
    service_regions JSON NULL,
    rating DECIMAL(3,2) NULL DEFAULT 4.85,
    contact_email VARCHAR(150) NULL,
    contact_phone VARCHAR(30) NULL,
    office_address VARCHAR(500) NULL,
    status VARCHAR(30) DEFAULT 'ACTIVE',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 9. Table: Travel_agents
CREATE TABLE IF NOT EXISTS travel_agents (
    tagent_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    agency_name VARCHAR(150) NOT NULL,
    license_number VARCHAR(100) NOT NULL,
    commission_rate DECIMAL(5,2) NULL DEFAULT 10.00,
    experience_years INT(11) NULL DEFAULT 5,
    destinations_covered JSON NULL,
    rating DECIMAL(3,2) NULL DEFAULT 4.80,
    contact_email VARCHAR(150) NULL,
    contact_phone VARCHAR(30) NULL,
    office_address VARCHAR(500) NULL,
    status VARCHAR(30) DEFAULT 'ACTIVE',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 10. Table: Trip_plans
CREATE TABLE IF NOT EXISTS trip_plans (
    tplan_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    destination_id INT(11) NULL,
    title VARCHAR(200) NOT NULL,
    start_date DATE NULL,
    end_date DATE NULL,
    budget DECIMAL(10,2) NULL,
    itinerary JSON NULL,
    status VARCHAR(50) DEFAULT 'planned',
    assigned_agent_id INT(11) NULL,
    quote_price DECIMAL(10,2) NULL,
    quote_status ENUM('Draft', 'Sent to Traveler', 'Approved', 'Declined') NOT NULL DEFAULT 'Draft',
    quote_message VARCHAR(1000) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_trip_plans_user (user_id, tplan_id),
    INDEX idx_trip_plans_agent_quote (assigned_agent_id, quote_status),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (destination_id) REFERENCES destinations(destination_id) ON DELETE SET NULL,
    FOREIGN KEY (assigned_agent_id) REFERENCES users(user_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS agent_inquiries (
    inquiry_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    traveler_id INT(11) NOT NULL,
    agent_id INT(11) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    reply TEXT NULL,
    status ENUM('Pending', 'Replied') NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    replied_at TIMESTAMP NULL,
    INDEX idx_agent_inquiries_agent_status (agent_id, status, inquiry_id),
    INDEX idx_agent_inquiries_traveler (traveler_id, inquiry_id),
    FOREIGN KEY (traveler_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (agent_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS partner_applications (
    application_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    applicant_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    requested_role ENUM('HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE', 'TRAVEL_AGENT') NOT NULL,
    business_name VARCHAR(150) NOT NULL,
    license_number VARCHAR(100) NULL,
    message TEXT NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP NULL,
    reviewed_by INT(11) NULL,
    UNIQUE KEY uk_partner_application_email_role_status (email, requested_role, status),
    INDEX idx_partner_applications_status_created (status, created_at)
);

-- 11. Table: Vehicles
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    tprovider_id INT(11) NULL,
    type VARCHAR(100) NOT NULL,
    model VARCHAR(150) NOT NULL,
    capacity INT(11) NOT NULL DEFAULT 4,
    available_seats INT(11) NULL,
    price_per_day DECIMAL(10,2) NOT NULL DEFAULT 85.00,
    origin VARCHAR(150) NULL,
    destination VARCHAR(150) NULL,
    departure_time VARCHAR(40) NULL,
    arrival_time VARCHAR(40) NULL,
    duration VARCHAR(40) NULL,
    image_url VARCHAR(500) NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tprovider_id) REFERENCES transport_providers(tprovider_id) ON DELETE SET NULL
);

-- 12. Table: Coupons
CREATE TABLE IF NOT EXISTS coupons (
    coupon_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    discount_type ENUM('percentage', 'fixed') NOT NULL,
    discount_value DECIMAL(10,2) NOT NULL,
    min_amount DECIMAL(10,2) NULL DEFAULT 0.00,
    max_uses INT(11) NULL DEFAULT 100,
    used_count INT(11) NULL DEFAULT 0,
    expires_at DATE NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 13. Table: Bookings
CREATE TABLE IF NOT EXISTS bookings (
    booking_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    package_id INT(11) NULL,
    hotel_id INT(11) NULL,
    room_type_id INT(11) NULL,
    vehicle_id INT(11) NULL,
    guide_id INT(11) NULL,
    coupon_id INT(11) NULL,
    booking_type VARCHAR(30) DEFAULT 'package',
    package_title VARCHAR(255) NULL,
    destination_name VARCHAR(200) NULL,
    departure_city VARCHAR(200) NULL,
    carrier VARCHAR(150) NULL,
    seat VARCHAR(150) NULL,
    gate VARCHAR(80) NULL,
    departure_time VARCHAR(50) NULL,
    payment_method VARCHAR(50) NULL,
    guide_name VARCHAR(150) NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    guests INT(11) DEFAULT 2,
    subtotal DECIMAL(10,2) NOT NULL,
    discount DECIMAL(10,2) DEFAULT 0.00,
    total_amount DECIMAL(10,2) NOT NULL,
    status ENUM('pending', 'confirmed', 'cancelled', 'completed') DEFAULT 'confirmed',
    notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bookings_room_dates_status (room_type_id, start_date, end_date, status),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (package_id) REFERENCES packages(package_id) ON DELETE SET NULL,
    FOREIGN KEY (hotel_id) REFERENCES hotels(hotel_id) ON DELETE SET NULL,
    FOREIGN KEY (room_type_id) REFERENCES hotel_room_types(room_type_id) ON DELETE SET NULL,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id) ON DELETE SET NULL,
    FOREIGN KEY (guide_id) REFERENCES tour_guides(guide_id) ON DELETE SET NULL,
    FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS guide_arrangements (
    booking_id INT PRIMARY KEY,
    meeting_point VARCHAR(200),
    tour_date DATE
);

-- 14. Table: Wishlist
CREATE TABLE IF NOT EXISTS wishlist (
    wishlist_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(10) NOT NULL,
    target_type VARCHAR(50) DEFAULT 'package',
    target_id INT(11) NULL,
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_wishlist_user_target (user_id, target_type, target_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 15. Table: Contact_messages
CREATE TABLE IF NOT EXISTS contact_messages (
    contact_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    subject VARCHAR(200) NULL,
    message TEXT NOT NULL,
    reply TEXT NULL,
    is_read TINYINT(1) DEFAULT 0,
    replied_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 16. Table: Faqs
CREATE TABLE IF NOT EXISTS faqs (
    faq_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    category VARCHAR(100) NULL,
    sort_order INT(11) NULL DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 17. Table: Notifications
CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NULL,
    is_read TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 18. Table: Payments
CREATE TABLE IF NOT EXISTS payments (
    payment_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    booking_id INT(11) NOT NULL,
    user_id INT(11) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    method ENUM('card', 'upi', 'netbanking', 'wallet') NOT NULL DEFAULT 'card',
    status ENUM('pending', 'completed', 'failed', 'refunded') DEFAULT 'completed',
    transaction_ref VARCHAR(200) NULL,
    paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 19. Table: Reviews
CREATE TABLE IF NOT EXISTS reviews (
    review_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    user_id INT(11) NOT NULL,
    booking_id INT(11) NULL,
    package_id INT(11) NULL,
    package_title VARCHAR(255) NULL,
    rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NULL,
    updated_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE SET NULL
);

-- 20. Table: Support_tickets
CREATE TABLE IF NOT EXISTS support_tickets (
    ticket_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    ticket_code VARCHAR(40) NULL,
    user_id INT(11) NULL,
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
);

-- 21. Table: Password_resets
CREATE TABLE IF NOT EXISTS password_resets (
    reset_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL,
    code_hash VARCHAR(128) NOT NULL,
    expires_at BIGINT NOT NULL,
    used TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_password_resets_email (email)
);

-- 22. Table: Registration_otps
CREATE TABLE IF NOT EXISTS registration_otps (
    otp_id INT(11) AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    code_hash VARCHAR(128) NOT NULL,
    expires_at BIGINT NOT NULL,
    attempts INT(11) NOT NULL DEFAULT 0,
    max_attempts INT(11) NOT NULL DEFAULT 5,
    used TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_reg_otps_email_phone (email, phone)
);
