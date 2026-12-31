import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';

import { app, signedToken } from '../server/server.js';
import { realMysqlPool, LEGACY_SEED_HASHES, CANONICAL_FALLBACK_PACKAGES } from '../server/db.js';
import { PACKAGE_CATALOG } from '../src/data/packageCatalog.js';
import { COUNTRIES, sanitizePhoneDigits } from '../src/utils/countryPhoneConfig.js';

const createStatefulMysqlState = () => {
  const legacyHash = [...LEGACY_SEED_HASHES][1];
  const customerPassHash = bcrypt.hashSync('SphereCustomer@2026', 10);
  const adminPassHash = bcrypt.hashSync('SphereAdmin@2026', 10);

  return {
    offline: false,
    failNextPaymentCommit: false,
    users: [
      {
        user_id: 10,
        id: 10,
        name: 'Alice Walker',
        email: 'customer@travelsphere.org',
        password: legacyHash,
        phone: '+91 9876543210',
        country: 'India',
        avatar_url: '/destination-images/swiss-alps.webp',
        role: 'CUSTOMER',
        is_active: 1,
        created_at: '2026-01-01'
      },
      {
        user_id: 20,
        id: 20,
        name: 'Bob Traveler',
        email: 'bob@travelsphere.org',
        password: customerPassHash,
        phone: '+1 4155550101',
        country: 'USA',
        avatar_url: '',
        role: 'CUSTOMER',
        is_active: 1,
        created_at: '2026-01-02'
      }
    ],
    admin: [
      {
        admin_id: 1,
        user_id: 1,
        id: 1,
        name: 'Platform Admin',
        email: 'admin@travelsphere.org',
        password: adminPassHash,
        phone: '+91 9000000001',
        avatar_url: '',
        role: 'ADMIN',
        is_active: 1,
        created_at: '2026-01-01'
      }
    ],
    packages: CANONICAL_FALLBACK_PACKAGES.map(p => ({
      package_id: p.package_id,
      title: p.title,
      category: p.category,
      location: p.location,
      days: p.days,
      nights: p.nights,
      price: Number(p.price),
      image_url: p.image_url,
      is_active: 1
    })),
    coupons: [
      {
        coupon_id: 1,
        code: 'TRAVEL20',
        discount_type: 'percentage',
        discount_value: 20,
        min_amount: 500,
        max_uses: 100,
        used_count: 0,
        expires_at: '2030-12-31',
        is_active: 1
      },
      {
        coupon_id: 2,
        code: 'EXPIRED50',
        discount_type: 'percentage',
        discount_value: 50,
        min_amount: 100,
        max_uses: 100,
        used_count: 0,
        expires_at: '2020-01-01',
        is_active: 1
      }
    ],
    bookings: [
      {
        booking_id: 101,
        user_id: 10,
        package_id: 4,
        hotel_id: null,
        vehicle_id: null,
        guide_id: null,
        coupon_id: null,
        booking_type: 'package',
        package_title: 'Swiss Alps Glacier & Scenic Express',
        destination_name: 'Interlaken, Switzerland',
        start_date: '2026-08-01',
        end_date: '2026-08-08',
        guests: 2,
        subtotal: 3970,
        discount: 0,
        total_amount: 3970,
        status: 'completed',
        notes: 'Completed alpine tour'
      },
      {
        booking_id: 202,
        user_id: 20,
        package_id: 1,
        hotel_id: null,
        vehicle_id: null,
        guide_id: null,
        coupon_id: null,
        booking_type: 'package',
        package_title: 'Maldives Overwater Luxury Bungalow',
        destination_name: 'Maldives',
        start_date: '2028-05-01',
        end_date: '2028-05-06',
        guests: 2,
        subtotal: 3700,
        discount: 0,
        total_amount: 3700,
        status: 'confirmed',
        notes: 'Other customer booking'
      }
    ],
    payments: [],
    wishlist: [],
    trip_plans: [],
    reviews: [],
    notifications: [
      { notification_id: 1, user_id: 10, title: 'Welcome', message: 'Trip updates enabled', is_read: 0, created_at: '2026-06-01' },
      { notification_id: 2, user_id: 20, title: 'Private', message: 'Bob only notification', is_read: 0, created_at: '2026-06-01' }
    ],
    support_tickets: [],
    password_resets: [],
    registration_otps: [],
    hotels: [{ hotel_id: 1, name: 'Aman Kyoto', address: 'Kyoto', price_per_night: 420, star_rating: 5 }],
    vehicles: [],
    tour_guides: [{ guide_id: 1, name: 'Marco Rossi', location: 'Swiss Alps', price_per_day: 380, is_active: 1 }],
    destinations: [{ destination_id: 1, name: 'Maldives', country: 'Maldives', is_active: 1 }],
    faqs: [{ faq_id: 1, question: 'How to cancel?', answer: 'Click cancel on active bookings.', category: 'Bookings', is_active: 1 }],
    nextId: 500
  };
};

const createSqlExecutor = (state) => {
  const execute = async (rawSql, params = []) => {
    if (state.offline) {
      const err = new Error('connect ECONNREFUSED 127.0.0.1:3306');
      err.code = 'ECONNREFUSED';
      throw err;
    }

    const sql = String(rawSql).replace(/\s+/g, ' ').trim();
    const upper = sql.toUpperCase();

    if (upper === 'SELECT 1 AS OK') return [[{ ok: 1 }]];
    if (upper.startsWith('SHOW COLUMNS')) return [[{ Field: 'ok' }]];
    if (upper.startsWith('CREATE TABLE') || upper.startsWith('ALTER TABLE')) return [{ affectedRows: 0 }];

    // Generic FK check (`SELECT `col` FROM `table` WHERE `col` = ? LIMIT 1`)
    const fkMatch = sql.match(/^SELECT `(\w+)` FROM `(\w+)` WHERE `\w+` = \? LIMIT 1$/i);
    if (fkMatch) {
      const [, col, table] = fkMatch;
      const rows = (state[table] || []).filter(r => String(r[col] ?? r.id) === String(params[0]));
      return [rows.slice(0, 1)];
    }

    // Users & Admin lookups / mutations
    if (upper.includes('FROM USERS WHERE EMAIL = ?')) {
      const [e1, e2] = params;
      return [state.users.filter(u => u.email === e1 || u.email === e2)];
    }
    if (upper.includes('FROM ADMIN WHERE EMAIL = ?')) {
      const [e1, e2] = params;
      return [state.admin.filter(a => a.email === e1 || a.email === e2)];
    }
    if (upper.includes('FROM USERS WHERE USER_ID = ?')) {
      return [state.users.filter(u => String(u.user_id) === String(params[0]))];
    }
    if (upper.includes('FROM ADMIN WHERE ADMIN_ID = ?')) {
      return [state.admin.filter(a => String(a.admin_id) === String(params[0]))];
    }
    if (upper.includes('FROM USERS WHERE PHONE = ?')) {
      return [state.users.filter(u => u.phone === params[0])];
    }
    if (upper.includes('FROM ADMIN WHERE PHONE = ?')) {
      return [state.admin.filter(a => a.phone === params[0])];
    }
    if (upper.startsWith('INSERT INTO USERS')) {
      const id = ++state.nextId;
      const [name, email, password, phone, country, role, avatar_url] = params;
      const user = { user_id: id, id, name, email, password, phone, country, role, avatar_url, is_active: 1, created_at: new Date().toISOString() };
      state.users.push(user);
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.startsWith('UPDATE USERS SET PASSWORD = ? WHERE USER_ID = ?')) {
      const [hash, id] = params;
      const user = state.users.find(u => String(u.user_id) === String(id));
      if (!user) return [{ affectedRows: 0 }];
      user.password = hash;
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('UPDATE USERS SET NAME = ?')) {
      if (params.length === 4) {
        const [name, phone, avatar, id] = params;
        const user = state.users.find(u => String(u.user_id) === String(id));
        if (user) Object.assign(user, { name, phone, avatar_url: avatar });
      } else {
        const [name, phone, id] = params;
        const user = state.users.find(u => String(u.user_id) === String(id));
        if (user) Object.assign(user, { name, phone });
      }
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('SELECT USER_ID, USER_ID AS ID, NAME, EMAIL')) {
      return [state.users];
    }

    // Password resets
    if (upper.startsWith('UPDATE PASSWORD_RESETS SET USED = 1 WHERE EMAIL = ?')) {
      state.password_resets.forEach(r => { if (r.email === params[0] && r.used === 0) r.used = 1; });
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('INSERT INTO PASSWORD_RESETS')) {
      const id = ++state.nextId;
      state.password_resets.push({ reset_id: id, email: params[0], code_hash: params[1], expires_at: params[2], used: 0 });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.includes('FROM PASSWORD_RESETS')) {
      const [e1, e2, codeHash] = params;
      const found = state.password_resets.filter(r => (r.email === e1 || r.email === e2) && r.code_hash === codeHash && r.used === 0);
      return [found.slice(-1)];
    }

    // Registration OTPs
    if (upper.startsWith('UPDATE REGISTRATION_OTPS SET USED = 1 WHERE LOWER')) {
      const email = String(params[0] || '').trim().toLowerCase();
      let affectedRows = 0;
      state.registration_otps.forEach(r => {
        if (r.email === email && r.used === 0) { r.used = 1; affectedRows += 1; }
      });
      return [{ affectedRows }];
    }
    if (upper.startsWith('UPDATE REGISTRATION_OTPS SET USED = 1 WHERE OTP_ID')) {
      const oid = Number(params[0]);
      let affectedRows = 0;
      state.registration_otps.forEach(r => {
        if (r.otp_id === oid && (!upper.includes('AND USED = 0') || r.used === 0)) { r.used = 1; affectedRows = 1; }
      });
      return [{ affectedRows }];
    }
    if (upper.startsWith('UPDATE REGISTRATION_OTPS SET ATTEMPTS')) {
      const [attempts, exhausted, oid] = params;
      const row = state.registration_otps.find(r => r.otp_id === Number(oid));
      if (row) { row.attempts = Number(attempts); row.used = Number(exhausted); }
      return [{ affectedRows: row ? 1 : 0 }];
    }
    if (upper.startsWith('INSERT INTO REGISTRATION_OTPS')) {
      const id = ++state.nextId;
      state.registration_otps.push({
        otp_id: id,
        email: String(params[0] || '').trim().toLowerCase(),
        phone: String(params[1] || ''),
        code_hash: String(params[2] || ''),
        expires_at: Number(params[3]),
        attempts: 0,
        max_attempts: Number(params[4] || 5),
        used: 0
      });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.includes('FROM REGISTRATION_OTPS')) {
      const email = String(params[0] || '').trim().toLowerCase();
      const matches = upper.includes('AND PHONE = ?')
        ? state.registration_otps.filter(r => r.email === email && r.phone === String(params[1]) && r.used === 0)
        : state.registration_otps.filter(r => r.email === email && r.used === 0);
      return [matches.slice(-1)];
    }

    // Packages & Coupons
    if (upper.startsWith('SELECT COUNT(*) AS CNT FROM PACKAGES')) {
      return [[{ cnt: state.packages.length }]];
    }
    if (upper.includes('FROM PACKAGES WHERE PACKAGE_ID = ?')) {
      return [state.packages.filter(p => String(p.package_id) === String(params[0]))];
    }
    if (upper.includes('FROM PACKAGES')) {
      return [state.packages];
    }
    if (upper.includes('FROM COUPONS WHERE')) {
      const val = String(params[0]).toUpperCase();
      return [state.coupons.filter(c => c.is_active && (c.code.toUpperCase() === val || String(c.coupon_id) === val))];
    }
    if (upper.startsWith('UPDATE COUPONS SET USED_COUNT')) {
      const coupon = state.coupons.find(c => String(c.coupon_id) === String(params[0]));
      if (coupon) coupon.used_count += 1;
      return [{ affectedRows: coupon ? 1 : 0 }];
    }

    // Bookings & Payments
    if (upper.includes('FROM BOOKINGS WHERE USER_ID = ? AND COUPON_ID = ?')) {
      return [state.bookings.filter(b => String(b.user_id) === String(params[0]) && String(b.coupon_id) === String(params[1]) && b.status !== 'cancelled')];
    }
    if (upper.includes('FROM BOOKINGS B LEFT JOIN PACKAGES') || upper.includes('FROM BOOKINGS WHERE BOOKING_ID = ?')) {
      const b = state.bookings.find(row => String(row.booking_id) === String(params[0]));
      return [b ? [{ ...b, pkg_title: b.package_title }] : []];
    }
    if (upper.startsWith('INSERT INTO BOOKINGS')) {
      const bookingId = ++state.nextId;
      state.bookings.push({
        booking_id: bookingId,
        user_id: params[0],
        package_id: params[1],
        hotel_id: params[2],
        vehicle_id: params[3],
        guide_id: params[4],
        coupon_id: params[5],
        booking_type: params[6],
        package_title: params[7],
        destination_name: params[8],
        departure_city: params[9],
        carrier: params[10],
        seat: params[11],
        gate: params[12],
        departure_time: params[13],
        payment_method: params[14],
        guide_name: params[15],
        start_date: params[16],
        end_date: params[17],
        guests: params[18],
        subtotal: params[19],
        discount: params[20],
        total_amount: params[21],
        status: params[22],
        notes: params[23]
      });
      return [{ insertId: bookingId, affectedRows: 1 }];
    }
    if (upper.startsWith('UPDATE BOOKINGS SET STATUS = ? WHERE BOOKING_ID = ?')) {
      const [status, bookingId] = params;
      const b = state.bookings.find(row => String(row.booking_id) === String(bookingId));
      if (!b) return [{ affectedRows: 0 }];
      b.status = status;
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('INSERT INTO PAYMENTS')) {
      if (state.failNextPaymentCommit) {
        state.failNextPaymentCommit = false;
        throw new Error('Simulated payment gateway failure');
      }
      const payId = ++state.nextId;
      state.payments.push({ payment_id: payId, booking_id: params[0], user_id: params[1], amount: params[2], method: params[3], transaction_ref: params[4] });
      return [{ insertId: payId, affectedRows: 1 }];
    }

    // Wishlist
    if (upper.startsWith('SELECT WISHLIST_ID FROM WISHLIST')) {
      return [state.wishlist.filter(w => String(w.user_id) === String(params[0]) && String(w.target_id) === String(params[1]))];
    }
    if (upper.startsWith('INSERT INTO WISHLIST')) {
      const id = ++state.nextId;
      state.wishlist.push({ wishlist_id: id, user_id: params[0], target_id: params[1], package_id: params[1] });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.startsWith('DELETE FROM WISHLIST')) {
      const before = state.wishlist.length;
      state.wishlist = state.wishlist.filter(w => !(String(w.user_id) === String(params[0]) && String(w.target_id) === String(params[1])));
      return [{ affectedRows: before - state.wishlist.length }];
    }
    if (upper.includes('FROM WISHLIST W')) {
      const rows = state.wishlist
        .filter(w => String(w.user_id) === String(params[0]))
        .map(w => {
          const pkg = state.packages.find(p => p.package_id === w.target_id) || {};
          return { wishlist_id: w.wishlist_id, id: w.target_id, package_id: w.target_id, title: pkg.title || 'Saved', price: pkg.price || 1000, rating: 4.9, image_url: pkg.image_url || '', destination: pkg.location || '' };
        });
      return [rows];
    }

    // Trip Plans
    if (upper.startsWith('INSERT INTO TRIP_PLANS')) {
      const id = ++state.nextId;
      state.trip_plans.push({ tplan_id: id, user_id: params[0], title: params[1], start_date: params[2], end_date: params[3], budget: params[4], itinerary: params[5], status: params[6] });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.startsWith('DELETE FROM TRIP_PLANS WHERE TPLAN_ID = ? AND USER_ID = ?')) {
      const before = state.trip_plans.length;
      state.trip_plans = state.trip_plans.filter(p => !(String(p.tplan_id) === String(params[0]) && String(p.user_id) === String(params[1])));
      return [{ affectedRows: before - state.trip_plans.length }];
    }
    if (upper.includes('FROM TRIP_PLANS WHERE USER_ID = ?')) {
      return [state.trip_plans.filter(p => String(p.user_id) === String(params[0])).map(p => ({ ...p, plan_id: p.tplan_id, id: p.tplan_id }))];
    }
    if (upper.includes('FROM TRIP_PLANS WHERE TPLAN_ID = ?')) {
      return [state.trip_plans.filter(p => String(p.tplan_id) === String(params[0])).map(p => ({ ...p, plan_id: p.tplan_id, id: p.tplan_id }))];
    }
    if (upper.startsWith('UPDATE TRIP_PLANS SET')) {
      const [title, startDate, endDate, budget, itinerary, status, planId, userId] = params;
      const plan = state.trip_plans.find(p => String(p.tplan_id) === String(planId) && String(p.user_id) === String(userId));
      if (!plan) return [{ affectedRows: 0 }];
      if (title !== null) plan.title = title;
      if (startDate !== null) plan.start_date = startDate;
      if (endDate !== null) plan.end_date = endDate;
      if (budget !== null) plan.budget = budget;
      if (itinerary !== null) plan.itinerary = itinerary;
      if (status !== null) plan.status = status;
      return [{ affectedRows: 1 }];
    }

    // Reviews
    if (upper.startsWith('INSERT INTO REVIEWS')) {
      const id = ++state.nextId;
      state.reviews.push({ review_id: id, user_id: params[0], booking_id: params[1], package_id: params[2], package_title: params[3], rating: params[4], comment: params[5], created_at: new Date().toISOString() });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.startsWith('UPDATE REVIEWS SET')) {
      const review = state.reviews.find(r => String(r.review_id) === String(params[2]) && (params.length === 3 || String(r.user_id) === String(params[3])));
      if (!review) return [{ affectedRows: 0 }];
      review.rating = params[0];
      review.comment = params[1];
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('DELETE FROM REVIEWS WHERE REVIEW_ID = ? AND USER_ID = ?')) {
      const before = state.reviews.length;
      state.reviews = state.reviews.filter(r => !(String(r.review_id) === String(params[0]) && String(r.user_id) === String(params[1])));
      return [{ affectedRows: before - state.reviews.length }];
    }
    if (upper.includes('FROM REVIEWS R') && upper.includes('WHERE R.USER_ID = ?')) {
      return [state.reviews.filter(r => String(r.user_id) === String(params[0]))];
    }
    if (upper.includes('FROM REVIEWS R')) {
      const includeEmail = upper.includes('USER_EMAIL');
      const rows = state.reviews.map(r => {
        const u = state.users.find(usr => usr.user_id === r.user_id) || {};
        const base = { ...r, user_name: u.name || 'Traveler' };
        if (includeEmail) base.user_email = u.email || '';
        return base;
      });
      return [rows];
    }

    // Notifications
    if (upper.startsWith('INSERT INTO NOTIFICATIONS')) {
      const id = ++state.nextId;
      state.notifications.push({ notification_id: id, user_id: params[0], title: params[1], message: params[2], is_read: 0, created_at: new Date().toISOString() });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.startsWith('SELECT NOTIFICATION_ID')) {
      return [state.notifications.filter(n => String(n.user_id) === String(params[0]))];
    }
    if (upper.startsWith('UPDATE NOTIFICATIONS SET IS_READ = 1 WHERE NOTIFICATION_ID = ? AND USER_ID = ?')) {
      const n = state.notifications.find(item => String(item.notification_id) === String(params[0]) && String(item.user_id) === String(params[1]));
      if (!n) return [{ affectedRows: 0 }];
      n.is_read = 1;
      return [{ affectedRows: 1 }];
    }
    if (upper.startsWith('UPDATE NOTIFICATIONS SET IS_READ = 1 WHERE USER_ID = ?')) {
      state.notifications.forEach(item => { if (String(item.user_id) === String(params[0])) item.is_read = 1; });
      return [{ affectedRows: 1 }];
    }

    // Support tickets
    if (upper.startsWith('INSERT INTO SUPPORT_TICKETS')) {
      const id = ++state.nextId;
      state.support_tickets.push({
        ticket_id: id,
        ticket_code: params[0],
        user_id: params[1],
        name: params[2],
        email: params[3],
        category: params[4],
        topic: params[5],
        subject: params[6],
        message: params[7],
        status: 'open',
        created_at: new Date().toISOString()
      });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (upper.includes('FROM SUPPORT_TICKETS') && upper.includes('LOWER(EMAIL) = ?')) {
      const [hasUserId, uid, email] = params;
      return [state.support_tickets.filter(t =>
        (hasUserId != null && String(t.user_id) === String(uid)) ||
        (email && t.email.toLowerCase() === String(email).toLowerCase())
      )];
    }

    // Catalogs fallback queries when online
    if (upper.includes('FROM DESTINATIONS')) return [state.destinations];
    if (upper.includes('FROM HOTELS')) return [state.hotels];
    if (upper.includes('FROM VEHICLES')) return [state.vehicles];
    if (upper.includes('FROM TOUR_GUIDES')) return [state.tour_guides];
    if (upper.includes('FROM FAQS')) return [state.faqs];

    return [[]];
  };

  return { execute };
};

const requestJson = async (baseUrl, path, { method = 'GET', body, token, headers = {} } = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json };
};

test('Customer Dashboard E2E Backend API, Transactions, CRUD & Security Suite', async (t) => {
  const originalExecute = realMysqlPool.execute;
  const originalGetConnection = realMysqlPool.getConnection;
  const state = createStatefulMysqlState();
  const sqlExec = createSqlExecutor(state);

  let rollbackCount = 0;
  let commitCount = 0;

  realMysqlPool.execute = sqlExec.execute;
  realMysqlPool.getConnection = async () => {
    const snapshotBookings = structuredClone(state.bookings);
    const snapshotPayments = structuredClone(state.payments);
    const snapshotCoupons = structuredClone(state.coupons);
    return {
      execute: sqlExec.execute,
      beginTransaction: async () => {},
      commit: async () => { commitCount += 1; },
      rollback: async () => {
        rollbackCount += 1;
        state.bookings = snapshotBookings;
        state.payments = snapshotPayments;
        state.coupons = snapshotCoupons;
      },
      release: () => {}
    };
  };

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    realMysqlPool.execute = originalExecute;
    realMysqlPool.getConnection = originalGetConnection;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await realMysqlPool.end();
  });

  const customerToken = signedToken({ sub: 10, role: 'CUSTOMER', name: 'Alice Walker' });
  const otherCustomerToken = signedToken({ sub: 20, role: 'CUSTOMER', name: 'Bob Traveler' });
  const adminToken = signedToken({ sub: 1, role: 'ADMIN', name: 'Platform Admin' });

  await t.test('CORS preflight explicitly permits DELETE and PATCH methods', async () => {
    const res = await fetch(`${baseUrl}/api/wishlist/1`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'DELETE'
      }
    });
    assert.ok(res.status === 200 || res.status === 204);
    const allowMethods = (res.headers.get('access-control-allow-methods') || '').toUpperCase();
    assert.ok(allowMethods.includes('DELETE'), `Expected DELETE in ${allowMethods}`);
    assert.ok(allowMethods.includes('PATCH'), `Expected PATCH in ${allowMethods}`);
  });

  await t.test('Public registration restricts role to CUSTOMER and password change invalidates legacy bypass', async () => {
    const elevatedReg = await requestJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Sarah Connor',
        email: 'sarah@example.com',
        password: 'Password@123',
        role: 'ADMIN',
        phone: '9876543219',
        countryCode: '+91'
      }
    });
    assert.equal(elevatedReg.status, 403);
    assert.equal(state.users.some(user => user.email === 'sarah@example.com'), false);

    const regWithoutOtp = await requestJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Sarah Connor',
        email: 'sarah@example.com',
        password: 'Password@123',
        role: 'CUSTOMER',
        phone: '9876543219',
        countryCode: '+91'
      }
    });
    assert.equal(regWithoutOtp.status, 400);

    const otpReq = await requestJson(baseUrl, '/api/auth/register/send-otp', {
      method: 'POST',
      body: {
        fullName: 'Sarah Connor',
        email: 'sarah@example.com',
        password: 'Password@123',
        role: 'CUSTOMER',
        phone: '9876543219',
        countryCode: '+91'
      }
    });
    assert.equal(otpReq.status, 200);
    assert.match(otpReq.json.demoOtp, /^\d{6}$/);

    const badOtp = otpReq.json.demoOtp === '000000' ? '999999' : '000000';
    const regBadOtp = await requestJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Sarah Connor',
        email: 'sarah@example.com',
        password: 'Password@123',
        role: 'CUSTOMER',
        phone: '9876543219',
        countryCode: '+91',
        otp: badOtp
      }
    });
    assert.equal(regBadOtp.status, 400);

    const reg = await requestJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Sarah Connor',
        email: 'sarah@example.com',
        password: 'Password@123',
        role: 'CUSTOMER',
        phone: '9876543219',
        countryCode: '+91',
        otp: otpReq.json.demoOtp
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.user.role, 'CUSTOMER');

    const sarahLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'sarah@example.com', password: 'Password@123' }
    });
    assert.equal(sarahLogin.status, 200);
    const sarahToken = sarahLogin.json.token;

    // 2. Same password rejected, then valid password change works
    const samePw = await requestJson(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: sarahToken,
      body: { currentPassword: 'Password@123', newPassword: 'Password@123' }
    });
    assert.equal(samePw.status, 400);

    const changed = await requestJson(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: sarahToken,
      body: { currentPassword: 'Password@123', newPassword: 'UpdatedPass@456' }
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.json.success, true);

    // 3. Old password fails, new password succeeds
    const oldLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'sarah@example.com', password: 'Password@123' }
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'sarah@example.com', password: 'UpdatedPass@456' }
    });
    assert.equal(newLogin.status, 200);

    // 4. Legacy alternate login stops working as soon as the password changes
    const legacyLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@travelsphere.org', password: 'SphereCustomer@2026' }
    });
    assert.equal(legacyLogin.status, 200);

    const customerChange = await requestJson(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: customerToken,
      body: { currentPassword: 'SphereCustomer@2026', newPassword: 'RealNewPassword@2026' }
    });
    assert.equal(customerChange.status, 200);

    const legacyAfterChange = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@travelsphere.org', password: 'SphereCustomer@2026' }
    });
    assert.equal(legacyAfterChange.status, 401);
  });

  await t.test('Forgot/Reset password rejects hardcoded RESET123 and does not leak secret code', async () => {
    const forgot = await requestJson(baseUrl, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'customer@travelsphere.org' }
    });
    assert.equal(forgot.status, 200);
    assert.equal(forgot.json.resetCode, undefined);
    assert.equal(forgot.json.token, undefined);

    const badReset = await requestJson(baseUrl, '/api/auth/reset-password', {
      method: 'POST',
      body: { email: 'customer@travelsphere.org', resetCode: 'RESET123', newPassword: 'NewStrongPassword1' }
    });
    assert.equal(badReset.status, 400);
  });

  await t.test('Transactional checkout enforces server-side price, validates coupons, and rolls back on failure', async () => {
    // 1. Tampered $1 price for Package #1 ($1045 x 2 = $2090) + 20% TRAVEL20 -> compute $1672 server-side
    const paid = await requestJson(baseUrl, '/api/payments', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 10,
        packageId: 1,
        guests: 2,
        amount: 1,
        subtotal: 1,
        couponCode: 'TRAVEL20',
        method: 'card',
        startDate: '2028-02-01',
        endDate: '2028-02-06',
        packageTitle: 'Maldives Overwater Luxury Bungalow'
      }
    });
    assert.equal(paid.status, 201);
    assert.equal(paid.json.amount, 1672);
    assert.equal(commitCount, 1);
    assert.equal(state.coupons[0].used_count, 1);

    // 2. Single-user coupon re-use rejected
    const reused = await requestJson(baseUrl, '/api/payments', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 10,
        packageId: 2,
        guests: 2,
        amount: 3000,
        couponCode: 'TRAVEL20',
        method: 'card',
        startDate: '2028-03-01',
        endDate: '2028-03-06'
      }
    });
    assert.equal(reused.status, 400);

    // 3. Expired coupon rejected
    const expired = await requestJson(baseUrl, '/api/payments', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 10,
        packageId: 2,
        guests: 1,
        amount: 1980,
        couponCode: 'EXPIRED50',
        method: 'upi',
        startDate: '2028-03-01',
        endDate: '2028-03-06'
      }
    });
    assert.equal(expired.status, 400);

    // 4. Failure mid-transaction rolls back booking so no orphan row remains
    const bookingsBefore = state.bookings.length;
    const rollbacksBeforeFailedTx = rollbackCount;
    state.failNextPaymentCommit = true;
    const failedTx = await requestJson(baseUrl, '/api/payments', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 10,
        packageId: 2,
        guests: 1,
        amount: 1980,
        method: 'card',
        startDate: '2028-04-01',
        endDate: '2028-04-06'
      }
    });
    assert.equal(failedTx.status, 500);
    assert.equal(rollbackCount, rollbacksBeforeFailedTx + 1);
    assert.equal(state.bookings.length, bookingsBefore);
  });

  await t.test('Bookings cancellation & Trip Plans / Wishlist / Reviews / Notifications / Support CRUD & IDOR boundaries', async () => {
    // Bookings ownership & cancel rule
    const cancelPast = await requestJson(baseUrl, '/api/bookings/101/status', {
      method: 'PUT',
      token: customerToken,
      body: { status: 'cancelled' }
    });
    assert.equal(cancelPast.status, 400);

    const activeBooking = state.bookings.find(b => b.user_id === 10 && b.status === 'confirmed');
    assert.ok(activeBooking, 'Expected confirmed future booking created by checkout');

    const crossCancel = await requestJson(baseUrl, `/api/bookings/${activeBooking.booking_id}/status`, {
      method: 'PUT',
      token: otherCustomerToken,
      body: { status: 'cancelled' }
    });
    assert.equal(crossCancel.status, 403);

    const ownerCancel = await requestJson(baseUrl, `/api/bookings/${activeBooking.booking_id}/status`, {
      method: 'PUT',
      token: customerToken,
      body: { status: 'cancelled' }
    });
    assert.equal(ownerCancel.status, 200);
    assert.equal(activeBooking.status, 'cancelled');

    // Wishlist Add -> Get -> Delete
    const wAdd = await requestJson(baseUrl, '/api/wishlist', {
      method: 'POST',
      token: customerToken,
      body: { userId: 10, packageId: 3 }
    });
    assert.equal(wAdd.status, 200);

    const wList = await requestJson(baseUrl, '/api/wishlist', { token: customerToken });
    assert.equal(wList.status, 200);
    assert.equal(wList.json.wishlist.some(w => w.package_id === 3), true);

    const wDel = await requestJson(baseUrl, '/api/wishlist/3', {
      method: 'DELETE',
      token: customerToken
    });
    assert.equal(wDel.status, 200);

    const wAfter = await requestJson(baseUrl, '/api/wishlist', { token: customerToken });
    assert.equal(wAfter.json.wishlist.length, 0);

    // Trip Plans Create -> Get -> IDOR blocked -> Put -> Delete
    const tpCreate = await requestJson(baseUrl, '/api/trip-plans', {
      method: 'POST',
      token: customerToken,
      body: { userId: 10, title: 'Kyoto Spring Plan', budget: 2400, startDate: '2027-04-01', endDate: '2027-04-08' }
    });
    assert.equal(tpCreate.status, 201);
    const planId = tpCreate.json.plan.plan_id;

    const tpCrossGet = await requestJson(baseUrl, '/api/trip-plans?userId=20', { token: customerToken });
    assert.equal(tpCrossGet.status, 403);

    const tpCrossDel = await requestJson(baseUrl, `/api/trip-plans/${planId}`, {
      method: 'DELETE',
      token: otherCustomerToken
    });
    assert.equal(tpCrossDel.status, 404);

    const tpUpd = await requestJson(baseUrl, `/api/trip-plans/${planId}`, {
      method: 'PUT',
      token: customerToken,
      body: { title: 'Kyoto & Osaka Updated', budget: 2800 }
    });
    assert.equal(tpUpd.status, 200);

    const tpDel = await requestJson(baseUrl, `/api/trip-plans/${planId}`, {
      method: 'DELETE',
      token: customerToken
    });
    assert.equal(tpDel.status, 200);

    // Reviews Create (completed OK, active rejected) -> Edit -> Public PII omitted -> Delete
    const revCreate = await requestJson(baseUrl, '/api/reviews', {
      method: 'POST',
      token: customerToken,
      body: { userId: 10, bookingId: 101, rating: 5, comment: 'Scenic alpine views!' }
    });
    assert.equal(revCreate.status, 201);
    const revId = revCreate.json.reviewId;

    const revActiveReject = await requestJson(baseUrl, '/api/reviews', {
      method: 'POST',
      token: otherCustomerToken,
      body: { userId: 20, bookingId: 202, rating: 5, comment: 'Not finished yet' }
    });
    assert.equal(revActiveReject.status, 400);

    const revEdit = await requestJson(baseUrl, `/api/reviews/${revId}`, {
      method: 'PUT',
      token: customerToken,
      body: { userId: 10, rating: 4, comment: 'Updated alpine review' }
    });
    assert.equal(revEdit.status, 200);

    const pubReviews = await requestJson(baseUrl, '/api/reviews');
    assert.equal(pubReviews.status, 200);
    assert.equal(pubReviews.json.reviews[0].user_email, undefined);

    const admReviews = await requestJson(baseUrl, '/api/reviews', { token: adminToken });
    assert.equal(admReviews.status, 200);
    assert.equal(admReviews.json.reviews[0].user_email, 'customer@travelsphere.org');

    const crossDelRev = await requestJson(baseUrl, `/api/reviews/${revId}`, {
      method: 'DELETE',
      token: otherCustomerToken
    });
    assert.equal(crossDelRev.status, 404);

    const ownDelRev = await requestJson(baseUrl, `/api/reviews/${revId}`, {
      method: 'DELETE',
      token: customerToken
    });
    assert.equal(ownDelRev.status, 200);

    // Notifications ownership check
    const crossNotif = await requestJson(baseUrl, '/api/notifications/2/read', {
      method: 'PUT',
      token: customerToken
    });
    assert.equal(crossNotif.status, 404);

    const ownNotif = await requestJson(baseUrl, '/api/notifications/1/read', {
      method: 'PUT',
      token: customerToken
    });
    assert.equal(ownNotif.status, 200);

    // Support Tickets submit & mine fetch
    const ticketPost = await requestJson(baseUrl, '/api/support/tickets', {
      method: 'POST',
      token: customerToken,
      body: { name: 'Alice Walker', email: 'customer@travelsphere.org', topic: 'Booking', message: 'Need seat preference help' }
    });
    assert.equal(ticketPost.status, 201);

    const myTickets = await requestJson(baseUrl, '/api/support/tickets/mine', { token: customerToken });
    assert.equal(myTickets.status, 200);
    assert.equal(myTickets.json.tickets.length, 1);

    // Profile Update phone validation
    const badPhone = await requestJson(baseUrl, '/api/users/profile', {
      method: 'PUT',
      token: customerToken,
      body: { userId: 10, name: 'Alice Walker', countryCode: '+91', phone: '12345' }
    });
    assert.equal(badPhone.status, 400);

    const goodProfile = await requestJson(baseUrl, '/api/users/profile', {
      method: 'PUT',
      token: customerToken,
      body: { userId: 10, name: 'Alice Walker', countryCode: '+91', phone: '9876543211' }
    });
    assert.equal(goodProfile.status, 200);
    assert.equal(goodProfile.json.user.phone, '+91 9876543211');
  });

  await t.test('Admin-only endpoints enforce 403 for customers and catalog GETs degrade gracefully without 500 when MySQL is offline', async () => {
    for (const [method, path] of [
      ['PUT', '/api/users/20/status'],
      ['PUT', '/api/admin/providers/agent/1/approve'],
      ['POST', '/api/destinations'],
      ['POST', '/api/faqs'],
      ['POST', '/api/coupons'],
      ['DELETE', '/api/contact/messages/1']
    ]) {
      const res = await requestJson(baseUrl, path, { method, token: customerToken, body: {} });
      assert.equal(res.status, 403, `Expected 403 for customer calling ${method} ${path}`);
    }

    state.offline = true;
    for (const endpoint of ['/api/packages', '/api/packages/1', '/api/destinations', '/api/hotels', '/api/vehicles', '/api/tour-guides', '/api/faqs']) {
      const res = await requestJson(baseUrl, endpoint);
      assert.equal(res.status, 200, `Expected 200 canonical fallback for offline ${endpoint}`);
    }
    const missingPkg = await requestJson(baseUrl, '/api/packages/999999');
    assert.equal(missingPkg.status, 404);
    state.offline = false;
  });

  await t.test('Frontend phone dialCode configuration & canonical packages integrity', () => {
    const india = COUNTRIES.find(c => c.code === 'IN');
    assert.equal(india.dialCode, '+91');
    assert.equal(sanitizePhoneDigits('98765-43210', india.digits), '9876543210');
    const catalogList = Object.values(PACKAGE_CATALOG);
    assert.equal(catalogList.length, 8);
    assert.equal(PACKAGE_CATALOG[1].title, 'Maldives Overwater Luxury Escape');
  });
});
