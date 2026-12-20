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

ALTER TABLE bookings
    ADD COLUMN room_type_id INT(11) NULL AFTER hotel_id,
    ADD INDEX idx_bookings_room_dates_status (room_type_id, start_date, end_date, status),
    ADD CONSTRAINT fk_bookings_room_type
        FOREIGN KEY (room_type_id) REFERENCES hotel_room_types(room_type_id) ON DELETE SET NULL;

ALTER TABLE trip_plans
    ADD COLUMN assigned_agent_id INT(11) NULL AFTER status,
    ADD COLUMN quote_price DECIMAL(10,2) NULL AFTER assigned_agent_id,
    ADD COLUMN quote_status ENUM('Draft', 'Sent to Traveler', 'Approved', 'Declined') NOT NULL DEFAULT 'Draft' AFTER quote_price,
    ADD COLUMN quote_message VARCHAR(1000) NULL AFTER quote_status,
    ADD INDEX idx_trip_plans_user (user_id, tplan_id),
    ADD INDEX idx_trip_plans_agent_quote (assigned_agent_id, quote_status),
    ADD CONSTRAINT fk_trip_plans_assigned_agent
        FOREIGN KEY (assigned_agent_id) REFERENCES users(user_id) ON DELETE SET NULL;
