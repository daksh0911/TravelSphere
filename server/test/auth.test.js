import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AUTH_SECRET = 'test-secret-test-secret-test-secret-123';
const { app, verifyToken, signedToken } = await import('../server.js');

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(async () => {
  server.close();
  try {
    const { closeDb } = await import('../db.js');
    if (closeDb) await closeDb();
  } catch (e) {
    void e;
  }
});

const call = (path, { token, ...opts } = {}) => fetch(base + path, {
  ...opts,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
});

test('valid token round-trips', () => {
  assert.equal(verifyToken(signedToken({ sub: 7, role: 'CUSTOMER' })).sub, 7);
});

test('tampered or malformed tokens are rejected', () => {
  const t = signedToken({ sub: 7, role: 'CUSTOMER' });
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 1, role: 'ADMIN', exp: Date.now() + 1e6 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${sig}`), null);
  assert.equal(verifyToken(`${body}.x`), null);
  assert.equal(verifyToken('garbage'), null);
  assert.equal(verifyToken(undefined), null);
});

test('protected routes require a token', async () => {
  for (const [method, path] of [['POST', '/api/bookings'], ['POST', '/api/wishlist'], ['PUT', '/api/users/profile'],
    ['GET', '/api/user-dashboard-data?email=a@b.co'], ['GET', '/api/users/profile?email=a@b.co']]) {
    const res = await call(path, { method, body: method === 'GET' ? undefined : '{}' });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('CORS allows local frontend origins and the API request headers', async () => {
  for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5500', 'http://127.0.0.1:5500']) {
    const res = await fetch(base + '/api/packages', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'content-type,x-requested-with'
      }
    });

    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.match(res.headers.get('access-control-allow-headers') || '', /x-requested-with/i);
  }
});

test("a user cannot act on someone else's account", async () => {
  const token = signedToken({ sub: 7, role: 'CUSTOMER' });
  const body = JSON.stringify({ userId: 8, packageId: 1, guests: 2, totalAmount: 100 });
  assert.equal((await call('/api/bookings', { method: 'POST', token, body })).status, 403);
  assert.equal((await call('/api/wishlist', { method: 'POST', token, body })).status, 403);
  assert.equal((await call('/api/users/profile', { method: 'PUT', token, body: JSON.stringify({ userId: 8, name: 'Eve' }) })).status, 403);
});

test('admin list rejects missing and wrong keys', async () => {
  assert.equal((await call('/api/users')).status, 401);
  assert.equal((await fetch(base + '/api/users', { headers: { 'x-admin-api-key': 'nope' } })).status, 401);
});

test('admin list: customer token is forbidden, admin token passes the guard', async () => {
  const customer = signedToken({ sub: 7, role: 'CUSTOMER' });
  assert.equal((await call('/api/users', { token: customer })).status, 403);
  const admin = signedToken({ sub: 1, role: 'ADMIN' });
  assert.notEqual((await call('/api/users', { token: admin })).status, 403);
  assert.notEqual((await call('/api/users', { token: admin })).status, 401);
});

test('support tickets validate input', async () => {
  const bad = await call('/api/support/tickets', { method: 'POST', body: JSON.stringify({ email: 'nope', message: 'hi' }) });
  assert.equal(bad.status, 400);
});

test('ticket admin routes are protected and validated', async () => {
  assert.equal((await call('/api/support/tickets')).status, 401);
  assert.equal((await call('/api/support/tickets', { token: signedToken({ sub: 7, role: 'CUSTOMER' }) })).status, 403);
  const admin = signedToken({ sub: 1, role: 'ADMIN' });
  assert.equal((await call('/api/support/tickets/abc', { method: 'PUT', token: admin, body: JSON.stringify({ status: 'resolved' }) })).status, 400);
  assert.equal((await call('/api/support/tickets/3', { method: 'PUT', token: admin, body: JSON.stringify({ status: 'bogus' }) })).status, 400);
});

test('registration validates full name letters only and country phone digits', async () => {
  const badName = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ fullName: 'John123', email: 'valid@example.com', password: 'Password123!', phone: '9876543210' })
  });
  assert.equal(badName.status, 400);

  const badSpecialName = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ fullName: 'Rahul@Sharma', email: 'valid@example.com', password: 'Password123!', phone: '9876543210' })
  });
  assert.equal(badSpecialName.status, 400);

  const badPhoneShort = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'John Doe',
      email: 'valid2@example.com',
      password: 'Password123!',
      countryCode: '+91',
      phone: '12345' // fewer than 7 digits
    })
  });
  assert.equal(badPhoneShort.status, 400);

  const badPhoneLong = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'John Doe',
      email: 'valid2@example.com',
      password: 'Password123!',
      countryCode: '+91',
      phone: '1234567890123456' // 16 digits
    })
  });
  assert.equal(badPhoneLong.status, 400);

  const missingPhone = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'John Doe',
      email: 'valid2@example.com',
      password: 'Password123!',
      countryCode: '+91',
      phone: ''
    })
  });
  assert.equal(missingPhone.status, 400);

  const { realMysqlPool } = await import('../db.js');
  const originalExecute = realMysqlPool.execute;
  const createdUsers = [];
  const otpRows = [];
  realMysqlPool.execute = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, ' ').trim().toUpperCase();
    if (q.startsWith('UPDATE REGISTRATION_OTPS SET USED = 1 WHERE LOWER')) {
      const email = String(params[0] || '').trim().toLowerCase();
      let count = 0;
      otpRows.forEach(r => {
        if (r.email === email && r.used === 0) { r.used = 1; count += 1; }
      });
      return [{ affectedRows: count }];
    }
    if (q.startsWith('UPDATE REGISTRATION_OTPS SET USED = 1 WHERE OTP_ID')) {
      const oid = Number(params[0]);
      let count = 0;
      otpRows.forEach(r => {
        if (r.otp_id === oid && (!q.includes('AND USED = 0') || r.used === 0)) {
          r.used = 1;
          count = 1;
        }
      });
      return [{ affectedRows: count }];
    }
    if (q.startsWith('UPDATE REGISTRATION_OTPS SET ATTEMPTS')) {
      const [attempts, exhausted, oid] = params;
      const row = otpRows.find(r => r.otp_id === Number(oid));
      if (row) { row.attempts = Number(attempts); row.used = Number(exhausted); }
      return [{ affectedRows: row ? 1 : 0 }];
    }
    if (q.startsWith('INSERT INTO REGISTRATION_OTPS')) {
      const oid = otpRows.length + 1;
      otpRows.push({
        otp_id: oid,
        email: String(params[0] || '').trim().toLowerCase(),
        phone: String(params[1] || ''),
        code_hash: String(params[2] || ''),
        expires_at: Number(params[3]),
        attempts: 0,
        max_attempts: Number(params[4] || 5),
        used: 0
      });
      return [{ insertId: oid, affectedRows: 1 }];
    }
    if (q.includes('FROM REGISTRATION_OTPS')) {
      const email = String(params[0] || '').trim().toLowerCase();
      const matches = q.includes('AND PHONE = ?')
        ? otpRows.filter(r => r.email === email && r.phone === String(params[1]) && r.used === 0)
        : otpRows.filter(r => r.email === email && r.used === 0);
      return [matches.slice(-1)];
    }
    if (q.includes('INSERT INTO USERS')) {
      const id = 50 + createdUsers.length;
      createdUsers.push({
        user_id: id,
        id,
        name: params[0],
        email: params[1],
        phone: params[3],
        country: params[4],
        role: params[5],
        is_active: 1,
        created_at: new Date().toISOString()
      });
      return [{ insertId: id }];
    }
    if (q.includes('WHERE USER_ID =')) {
      return [createdUsers.filter(u => u.user_id === Number(params[0]))];
    }
    if (q.includes('FROM USERS')) {
      return [createdUsers.filter(u => u.email === params[0])];
    }
    return [[]];
  };
  try {
    // Missing OTP rejected even with valid details
    const withoutOtp = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'John Doe',
        email: 'random-phone1@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890'
      })
    });
    assert.equal(withoutOtp.status, 400);

    // Send OTP, confirm cooldown & wrong OTP handling, then verify and register
    const otpReq1 = await call('/api/auth/register/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'John Doe',
        email: 'random-phone1@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890'
      })
    });
    assert.equal(otpReq1.status, 200);
    const otpJson1 = await otpReq1.json();
    assert.equal(otpJson1.deliveryMode, 'demo');
    assert.match(otpJson1.demoOtp, /^\d{6}$/);

    const cooldownHit = await call('/api/auth/register/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'John Doe',
        email: 'random-phone1@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890'
      })
    });
    assert.equal(cooldownHit.status, 429);

    const wrongOtp = otpJson1.demoOtp === '000000' ? '999999' : '000000';
    const badOtpTry = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'John Doe',
        email: 'random-phone1@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890',
        otp: wrongOtp
      })
    });
    assert.equal(badOtpTry.status, 400);

    const randomPhoneOk = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'John Doe',
        email: 'random-phone1@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890',
        otp: otpJson1.demoOtp
      })
    });
    assert.equal(randomPhoneOk.status, 201);

    const otpReq2 = await call('/api/auth/register/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Jane Doe',
        email: 'random-phone2@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890'
      })
    });
    assert.equal(otpReq2.status, 200);
    const otpJson2 = await otpReq2.json();

    const reusedRandomPhoneOk = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Jane Doe',
        email: 'random-phone2@example.com',
        password: 'Password123!',
        countryCode: '+65',
        phone: '1234567890',
        otp: otpJson2.demoOtp
      })
    });
    assert.equal(reusedRandomPhoneOk.status, 201);
  } finally {
    realMysqlPool.execute = originalExecute;
  }
});

test('registration reports backend failures as server errors for offline fallback', async () => {
  const { realMysqlPool } = await import('../db.js');
  const originalExecute = realMysqlPool.execute;
  realMysqlPool.execute = async () => { throw new Error('Simulated database failure'); };
  try {
    const res = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Browser Check',
        email: 'offline-fallback@example.com',
        password: 'Password123!',
        countryCode: '+91',
        phone: '+91 9876543210',
        otp: '123456'
      })
    });
    assert.equal(res.status, 500);
  } finally {
    realMysqlPool.execute = originalExecute;
  }
});

test('packages endpoint returns complete package details with itinerary and hotel', async () => {
  const res = await call('/api/packages/1');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.package);
  assert.ok(data.package.hotel);
  assert.ok(data.package.itinerary);
  assert.ok(Array.isArray(data.package.itinerary));
});

test('notification and review endpoints are protected with authentication', async () => {
  assert.equal((await call('/api/notifications')).status, 401);
  assert.equal((await call('/api/notifications/read-all', { method: 'PUT' })).status, 401);
  assert.equal((await call('/api/reviews/1', { method: 'PUT', body: JSON.stringify({ rating: 5 }) })).status, 401);
});
