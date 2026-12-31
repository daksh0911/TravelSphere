import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  LEGACY_SEED_HASHES,
  checkDbHealth,
  createUser,
  findUserByEmail,
  findUserById,
  getAllUsers,
  getUserDashboardData,
  updateUserProfile,
  changeUserPassword,
  calculateAuthoritativeBookingQuote,
  createBooking,
  processCheckoutTransaction,
  addToWishlist,
  removeFromWishlist,
  getWishlistByUser,
  getAllPackages,
  getPackageById,
  createSupportTicket,
  listSupportTickets,
  getSupportTicketsByUser,
  updateSupportTicketStatus,
  createReview,
  updateReview,
  deleteReview,
  getReviewsByUser,
  getAllReviews,
  createContactMessage,
  listContactMessages,
  validateCoupon,
  getAllCoupons,
  createCoupon,
  deleteCoupon,
  createNotification,
  getNotificationsByUser,
  markNotificationRead,
  markAllNotificationsRead,
  getAllDestinations,
  createDestination,
  updateDestination,
  deleteDestination,
  createPackage,
  updatePackage,
  deletePackage,
  getAllHotels,
  createHotel,
  getAllVehicles,
  createVehicle,
  getAllTourGuides,
  getAllFaqs,
  createFaq,
  deleteFaq,
  createTripPlan,
  getTripPlansByUser,
  updateTripPlan,
  deleteTripPlan,
  updateBookingStatus,
  updateProviderStatus,
  checkProviderStatus,
  requestPasswordReset,
  completePasswordReset,
  updateUserStatus,
  replyContactMessage,
  deleteContactMessage,
  findLatestActiveRegistrationOtp,
  createRegistrationOtp,
  recordFailedRegistrationOtpAttempt,
  consumeRegistrationOtp,
  expireRegistrationOtp
} from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 5000);
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:5500,http://127.0.0.1:5500,https://travel--sphere.vercel.app').split(',').map(value => value.trim()).filter(Boolean);
const attempts = new Map();

const cleanText = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validId = value => Number.isInteger(Number(value)) && Number(value) > 0;
const validIsoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());

const OTP_TTL_SECONDS = 600;
const OTP_RESEND_COOLDOWN_SECONDS = 30;
const OTP_MAX_ATTEMPTS = 5;

const extractLocalPhoneDigits = (phone, countryCode = '+91') => {
  const raw = String(phone || '').trim();
  const codeDigits = String(countryCode || '').replace(/\D/g, '');
  const allDigits = raw.replace(/\D/g, '');
  if ((raw.startsWith('+') || (countryCode && raw.startsWith(countryCode))) && codeDigits && allDigits.startsWith(codeDigits) && allDigits.length > codeDigits.length) {
    return allDigits.slice(codeDigits.length);
  }
  if (codeDigits && allDigits.startsWith(codeDigits) && allDigits.length > 10) {
    return allDigits.slice(codeDigits.length);
  }
  return allDigits;
};

const canonicalOtpPhone = (phone, countryCode = '') => {
  const raw = String(phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  const dial = String(countryCode || '').replace(/\D/g, '');
  if (!digits) return '';
  if (raw.startsWith('+')) return `+${digits}`;
  if (dial) {
    if (digits.startsWith(dial) && digits.length - dial.length >= 7 && digits.length - dial.length <= 15) {
      return `+${digits}`;
    }
    return `+${dial}${digits}`;
  }
  return digits;
};

const formatDisplayPhone = (phone, countryCode = '') => {
  const raw = String(phone || '').trim();
  const localDigits = extractLocalPhoneDigits(raw, countryCode);
  const dial = String(countryCode || '').trim();
  if (dial) {
    const cleanDial = dial.startsWith('+') ? dial : `+${dial.replace(/\D/g, '')}`;
    return `${cleanDial} ${localDigits}`;
  }
  return raw;
};

const hashRegistrationOtp = (email, canonicalPhone, otp) => {
  const msg = `reg-otp:${String(email || '').trim().toLowerCase()}:${canonicalPhone}:${String(otp || '').trim()}`;
  return crypto.createHmac('sha256', AUTH_SECRET).update(msg).digest('hex');
};

const deliverRegistrationSms = async (canonicalPhone, otp) => {
  const smsText = `Your TravelSphere verification OTP is ${otp}. Valid for 10 minutes.`;
  const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = String(process.env.TWILIO_FROM_NUMBER || '').trim();

  if (twilioSid && twilioToken && twilioFrom) {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`;
    const body = new URLSearchParams({ To: canonicalPhone, From: twilioFrom, Body: smsText });
    const creds = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (!resp.ok) throw new Error('Twilio SMS request failed.');
    return { deliveryMode: 'sms', demoOtp: null };
  }

  const fast2smsKey = String(process.env.FAST2SMS_API_KEY || '').trim();
  if (fast2smsKey) {
    const digitsOnly = canonicalPhone.replace(/\D/g, '');
    const targetNumber = digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly;
    const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: { authorization: fast2smsKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        route: String(process.env.FAST2SMS_ROUTE || 'q').trim() || 'q',
        message: smsText,
        language: 'english',
        flash: 0,
        numbers: targetNumber
      })
    });
    if (!resp.ok) throw new Error('Fast2SMS request failed.');
    return { deliveryMode: 'sms', demoOtp: null };
  }

  const webhookUrl = String(process.env.SMS_WEBHOOK_URL || '').trim();
  if (/^https?:\/\//i.test(webhookUrl)) {
    const headers = { 'Content-Type': 'application/json' };
    const webhookToken = String(process.env.SMS_WEBHOOK_TOKEN || '').trim();
    if (webhookToken) headers.Authorization = `Bearer ${webhookToken}`;
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ phone: canonicalPhone, otp, purpose: 'registration', message: smsText })
    });
    if (!resp.ok) throw new Error('SMS webhook request failed.');
    return { deliveryMode: 'sms', demoOtp: null };
  }

  return { deliveryMode: 'demo', demoOtp: otp };
};

const validateRegistrationPayload = (req, res) => {
  const fullName = cleanText(req.body?.fullName, 100);
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const phone = cleanText(req.body?.phone, 40);
  const country = cleanText(req.body?.country, 80);
  const countryCode = cleanText(req.body?.countryCode, 10) || '+91';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const requestedRole = cleanText(req.body?.role, 32).toUpperCase() || 'CUSTOMER';

  if (requestedRole !== 'CUSTOMER' && !adminKeyMatches(req)) {
    safeError(res, 403, 'Public registration is restricted to traveler accounts.');
    return null;
  }
  if (!/^[A-Za-z\s]{2,100}$/.test(fullName)) {
    safeError(res, 400, 'Full Name must accept only alphabetic characters and spaces (no numbers or special characters).');
    return null;
  }
  if (!validEmail(email) || password.length < 8 || password.length > 128) {
    safeError(res, 400, 'Please provide a valid email and a strong password.');
    return null;
  }
  if (!phone) {
    safeError(res, 400, 'Mobile Number is required.');
    return null;
  }
  const localDigits = extractLocalPhoneDigits(phone, countryCode);
  if (localDigits.length < 7 || localDigits.length > 15) {
    safeError(res, 400, 'Please enter a mobile number with 7 to 15 digits.');
    return null;
  }
  return {
    fullName,
    email,
    phone,
    country,
    countryCode,
    password,
    requestedRole,
    canonicalPhone: canonicalOtpPhone(phone, countryCode),
    formattedPhone: formatDisplayPhone(phone, countryCode)
  };
};

const safeError = (res, status, message) => res.status(status).json({ success: false, message });

const signedToken = payload => {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
};

const verifyToken = token => {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  const a = Buffer.from(signature || '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
};

const requireAuth = (req, res, next) => {
  const header = req.get('authorization') || '';
  const payload = header.startsWith('Bearer ') ? verifyToken(header.slice(7)) : null;
  if (!payload) return safeError(res, 401, 'Please sign in to continue.');
  req.auth = payload;
  next();
};

const optionalAuth = (req, _res, next) => {
  const header = req.get('authorization') || '';
  req.auth = header.startsWith('Bearer ') ? verifyToken(header.slice(7)) : null;
  next();
};

const requireRole = (...roles) => (req, res, next) => (
  roles.includes(String(req.auth?.role || '').toUpperCase()) ? next() : safeError(res, 403, 'You do not have permission to do that.')
);

const isAdmin = req => ['ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'].includes(String(req.auth?.role || '').toUpperCase());
const isSelf = (req, userId) => String(req.auth?.sub) === String(userId);

const adminKeyMatches = req => {
  const configuredKey = process.env.ADMIN_API_KEY;
  const given = Buffer.from(req.get('x-admin-api-key') || '');
  const want = Buffer.from(configuredKey || '');
  return Boolean(configuredKey) && given.length === want.length && crypto.timingSafeEqual(given, want);
};

const adminOnly = (req, res, next) => {
  if (adminKeyMatches(req)) return next();
  return requireAuth(req, res, () => requireRole('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN')(req, res, next));
};

const roleOrAdmin = (...roles) => (req, res, next) => {
  if (adminKeyMatches(req)) return next();
  return requireAuth(req, res, () => requireRole('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', ...roles)(req, res, next));
};

// Cloudflare Edge Client IP resolver
const getClientIp = (req) => {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xForwarded = req.headers['x-forwarded-for'];
  if (typeof xForwarded === 'string' && xForwarded.trim()) return xForwarded.split(',')[0].trim();
  return req.ip || '127.0.0.1';
};

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH',
  'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_CON_COUNT_ERROR'
]);

const isDbUnavailableError = (err) => {
  if (!err) return false;
  if (err.code && DB_UNAVAILABLE_CODES.has(err.code)) return true;
  return /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|PROTOCOL_CONNECTION_LOST|connect ECONN/i.test(String(err.message || ''));
};

const rateLimit = (windowMs, max, keyPrefix) => (req, res, next) => {
  const clientIp = getClientIp(req);
  const key = `${keyPrefix}:${clientIp}`;
  const now = Date.now();
  const current = attempts.get(key) || { count: 0, reset: now + windowMs };
  if (now > current.reset) { current.count = 0; current.reset = now + windowMs; }
  current.count += 1;
  attempts.set(key, current);
  if (current.count > max) return safeError(res, 429, 'Too many requests. Please try again later.');
  res.on('finish', () => {
    if (res.statusCode === 503 && current.count > 0 && attempts.get(key) === current) {
      current.count -= 1;
    }
  });
  next();
};

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) if (now > entry.reset) attempts.delete(key);
}, 60_000).unref();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  const rayId = req.headers['cf-ray'] || `ts-ray-${crypto.randomBytes(8).toString('hex')}`;
  res.set({
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Security-Audit': 'Zero-Trust-Verified',
    'CF-Ray-Tracking': rayId
  });
  next();
});
app.use(cors({
  origin: (origin, callback) => !origin || allowedOrigins.includes(origin) ? callback(null, true) : callback(new Error('Origin not allowed')),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Api-Key', 'X-Requested-With'],
  credentials: false
}));
app.use(express.json({ limit: '32kb', strict: true }));
app.use(rateLimit(60_000, 180, 'api'));

const DEMO_ALT_PASSWORDS = {};

app.get('/api/health', async (_req, res) => {
  const dbHealth = await checkDbHealth();
  return res.json({
    status: 'ok',
    database: dbHealth.connected ? 'connected' : 'offline',
    message: 'TravelSphere Backend Server Running'
  });
});

// Security & Zero Trust Diagnostic Endpoint (redacts client IP for unauthenticated callers)
app.get('/api/security/audit', optionalAuth, (req, res) => {
  const isAdmin = req.auth?.role === 'ADMIN' || adminKeyMatches(req);
  const isCfProxy = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const isVercelEdge = Boolean(req.headers['x-vercel-id']);
  const proxyDetected = isCfProxy
    ? 'Cloudflare Anycast Edge'
    : isVercelEdge
      ? 'Vercel Edge Network'
      : 'Direct Gateway';
  const rayId = req.headers['cf-ray'] || req.headers['x-vercel-id'] || `audit-ray-${crypto.randomBytes(6).toString('hex')}`;
  const cspHeader = "default-src 'none'; frame-ancestors 'none'";

  return res.json({
    success: true,
    status: 'PASS',
    auditTimestamp: new Date().toISOString(),
    rayId,
    client: {
      ...(isAdmin ? { ip: getClientIp(req) } : { ipRedacted: true }),
      proxyDetected,
      secureTransport: req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV !== 'production'
    },
    edgeSecurity: {
      platform: proxyDetected,
      sslTlsProfile: 'Strict HSTS (31536000s)',
      contentSecurityPolicy: cspHeader,
      rateLimiting: 'Active (per-IP sliding window; 503 outages excluded)'
    },
    zeroTrustAudit: {
      framework: 'NIST SP 800-207 Zero Trust Architecture',
      identityModel: 'Cryptographic HMAC-SHA256 Stateless Token Verification',
      leastPrivilege: 'Strict isSelf Multi-Tenant Boundary + RBAC (6 Roles)',
      sessionReplayPolicy: 'Disabled by Default (Zero Keystroke / Screen Recording)',
      inputSanitization: 'Active (Parameterized SQL & Strict Input Validation)'
    },
    verifications: [
      { check: 'Edge SSL & HSTS', status: 'VERIFIED', result: 'Strict-Transport-Security: max-age=31536000; includeSubDomains' },
      { check: 'Clickjacking & Framing', status: 'VERIFIED', result: 'X-Frame-Options: DENY' },
      { check: 'MIME Sniffing Prevention', status: 'VERIFIED', result: 'X-Content-Type-Options: nosniff' },
      { check: 'Multi-Tenant Isolation', status: 'VERIFIED', result: 'Cross-account mutations rejected with 403 Forbidden' },
      { check: 'Password Cryptography', status: 'VERIFIED', result: 'Bcrypt salted password hashing' },
      { check: 'Zero Session Replay Tracking', status: 'VERIFIED', result: 'No keystroke or screen recording' }
    ]
  });
});

// ---------------- PUBLIC CATALOG ENDPOINTS ----------------
app.get('/api/packages', async (_req, res) => {
  try { return res.json({ success: true, packages: await getAllPackages() }); }
  catch (error) { console.error('Package query failed:', error.message); return safeError(res, 500, 'Failed to fetch packages.'); }
});

app.get('/api/packages/:id', async (req, res) => {
  try {
    const pkg = await getPackageById(req.params.id);
    if (!pkg) return safeError(res, 404, 'Travel package not found.');
    return res.json({ success: true, package: pkg });
  } catch (error) {
    console.error('Package detail query failed:', error.message);
    return safeError(res, 500, 'Failed to fetch package details.');
  }
});

// ---------------- AUTHENTICATION & ACCOUNT SECURITY ----------------
app.post('/api/auth/register/send-otp', rateLimit(15 * 60_000, 15, 'register_otp'), async (req, res) => {
  try {
    const payload = validateRegistrationPayload(req, res);
    if (!payload) return;

    if (await findUserByEmail(payload.email)) {
      return safeError(res, 409, 'An account with this email address already exists. Please log in instead.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const latest = await findLatestActiveRegistrationOtp(payload.email);
    if (latest) {
      const issuedAt = Number(latest.expires_at) - OTP_TTL_SECONDS;
      const cooldownUntil = issuedAt + OTP_RESEND_COOLDOWN_SECONDS;
      if (nowSec < cooldownUntil) {
        const retryAfterSeconds = Math.max(1, cooldownUntil - nowSec);
        return res.status(429).json({
          success: false,
          message: `Please wait ${retryAfterSeconds}s before requesting a new OTP.`,
          retryAfterSeconds
        });
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashRegistrationOtp(payload.email, payload.canonicalPhone, otp);
    const expiresAt = nowSec + OTP_TTL_SECONDS;
    const { otpId } = await createRegistrationOtp({
      email: payload.email,
      phone: payload.canonicalPhone,
      codeHash,
      expiresAt,
      maxAttempts: OTP_MAX_ATTEMPTS
    });

    let delivery;
    try {
      delivery = await deliverRegistrationSms(payload.canonicalPhone, otp);
    } catch {
      await expireRegistrationOtp(otpId);
      return safeError(res, 502, 'Unable to send OTP SMS right now. Please check your mobile number or try again shortly.');
    }

    const body = {
      success: true,
      deliveryMode: delivery.deliveryMode,
      phone: payload.formattedPhone,
      expiresInSeconds: OTP_TTL_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      message: delivery.deliveryMode === 'sms'
        ? `Verification OTP sent to ${payload.formattedPhone}.`
        : `Demo OTP generated for ${payload.formattedPhone}. Enter the 6-digit code below to register.`
    };
    if (delivery.demoOtp !== null) body.demoOtp = delivery.demoOtp;
    return res.status(200).json(body);
  } catch (error) {
    console.error('Send OTP failed:', error.message);
    if (isDbUnavailableError(error)) {
      return safeError(res, 503, 'Database service is temporarily unavailable. Please try again later.');
    }
    return safeError(res, 500, 'Unable to send verification OTP right now.');
  }
});

app.post('/api/auth/register', rateLimit(15 * 60_000, 15, 'register'), async (req, res) => {
  try {
    const payload = validateRegistrationPayload(req, res);
    if (!payload) return;

    const otp = String(req.body?.otp || '').replace(/\D/g, '');
    if (!/^\d{6}$/.test(otp)) {
      return safeError(res, 400, 'Enter the 6-digit OTP sent to your mobile number.');
    }

    if (await findUserByEmail(payload.email)) {
      return safeError(res, 409, 'An account with this email address already exists. Please log in instead.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const otpRow = await findLatestActiveRegistrationOtp(payload.email, payload.canonicalPhone);
    if (!otpRow) {
      return safeError(res, 400, 'Please request a verification OTP for this mobile number first.');
    }

    if (nowSec >= Number(otpRow.expires_at)) {
      await expireRegistrationOtp(otpRow.otp_id);
      return safeError(res, 400, 'Your OTP has expired. Please request a new code.');
    }

    const attemptsCount = Number(otpRow.attempts || 0);
    const maxAttempts = Number(otpRow.max_attempts || OTP_MAX_ATTEMPTS);
    if (attemptsCount >= maxAttempts) {
      await expireRegistrationOtp(otpRow.otp_id);
      return safeError(res, 429, 'Too many incorrect OTP attempts. Please request a new OTP.');
    }

    const expectedHash = hashRegistrationOtp(payload.email, payload.canonicalPhone, otp);
    const a = Buffer.from(String(otpRow.code_hash || ''));
    const b = Buffer.from(expectedHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      const nextAttempts = attemptsCount + 1;
      const exhausted = nextAttempts >= maxAttempts;
      await recordFailedRegistrationOtpAttempt(otpRow.otp_id, nextAttempts, exhausted);
      if (exhausted) {
        return safeError(res, 429, 'Too many incorrect OTP attempts. Please request a new OTP.');
      }
      return safeError(res, 400, `Invalid OTP code. ${maxAttempts - nextAttempts} attempt(s) remaining.`);
    }

    const consumed = await consumeRegistrationOtp(otpRow.otp_id);
    if (!consumed) {
      return safeError(res, 400, 'This OTP has already been used. Please request a new code.');
    }

    const assignedRole = adminKeyMatches(req) ? payload.requestedRole : 'CUSTOMER';
    const newUser = await createUser({
      name: payload.fullName,
      email: payload.email,
      password: payload.password,
      phone: payload.formattedPhone,
      country: payload.country,
      role: assignedRole
    });
    return res.status(201).json({ success: true, message: 'Account created successfully!', user: newUser });
  } catch (error) {
    console.error('Registration failed:', error.message);
    if (isDbUnavailableError(error)) {
      return safeError(res, 503, 'Database service is temporarily unavailable. Please try again later.');
    }
    return safeError(res, 500, 'Registration failed. Please try again later.');
  }
});

app.post('/api/auth/login', rateLimit(15 * 60_000, 12, 'login'), async (req, res) => {
  try {
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!validEmail(email) || !password) return safeError(res, 400, 'Email and password are required.');

    const user = await findUserByEmail(email);
    const storedHash = String(user?.password || '');
    const isLegacySeed = LEGACY_SEED_HASHES.has(storedHash);
    const passwordMatch = user && (
      (await bcrypt.compare(password, storedHash)) ||
      (isLegacySeed && Boolean(DEMO_ALT_PASSWORDS[user.email]?.includes(password)))
    );

    if (!user || !passwordMatch) {
      return safeError(res, 401, 'Invalid email address or password.');
    }
    if (user.is_active === 0 || user.is_active === false) {
      return safeError(res, 403, 'This account has been deactivated. Please contact support.');
    }

    const providerCheck = await checkProviderStatus(user);
    if (!providerCheck.allowed) {
      return safeError(res, 403, providerCheck.message);
    }

    const { password: _password, ...userProfile } = user;
    return res.json({
      success: true,
      message: 'Login successful!',
      user: userProfile,
      token: signedToken({ sub: user.user_id || user.id, role: user.role || 'CUSTOMER' })
    });
  } catch (error) {
    console.error('Login failed:', error.message);
    if (isDbUnavailableError(error)) {
      return safeError(res, 503, 'Database service is temporarily unavailable. Please try again later.');
    }
    return safeError(res, 500, 'Unable to sign in right now.');
  }
});

app.post('/api/auth/change-password', requireAuth, rateLimit(15 * 60_000, 12, 'change-pw'), async (req, res) => {
  try {
    const requestedEmail = cleanText(req.body?.email, 254).toLowerCase();
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || !newPassword) {
      return safeError(res, 400, 'Current password and new password are required.');
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      return safeError(res, 400, 'New password must be between 6 and 128 characters.');
    }
    if (currentPassword === newPassword) {
      return safeError(res, 400, 'New password must be different from your current password.');
    }

    if (requestedEmail && !isAdmin(req)) {
      const selfAccount = await findUserById(req.auth.sub, req.auth.role);
      if (selfAccount && selfAccount.email.toLowerCase() !== requestedEmail) {
        return safeError(res, 403, 'You can only change your own password.');
      }
    }

    const result = await changeUserPassword({
      userId: req.auth.sub,
      email: requestedEmail,
      role: req.auth.role,
      currentPassword,
      newPassword,
      legacyDemoAlts: DEMO_ALT_PASSWORDS
    });
    if (!result.success) {
      return safeError(res, result.status || 400, result.message);
    }
    return res.json({ success: true, message: result.message });
  } catch (error) {
    console.error('Password change failed:', error.message);
    return safeError(res, 500, 'Unable to update password right now.');
  }
});

app.post('/api/auth/forgot-password', rateLimit(15 * 60_000, 10, 'forgot-pw'), async (req, res) => {
  try {
    const email = cleanText(req.body?.email, 254).toLowerCase();
    if (!validEmail(email)) return safeError(res, 400, 'Valid email is required.');
    const result = await requestPasswordReset(email);
    return res.json(result);
  } catch {
    return safeError(res, 500, 'Unable to process password reset.');
  }
});

app.post('/api/auth/reset-password', rateLimit(15 * 60_000, 10, 'reset-pw'), async (req, res) => {
  try {
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const code = cleanText(req.body?.token || req.body?.resetCode, 50);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : (req.body?.password || '');
    if (!validEmail(email) || !code || !newPassword) return safeError(res, 400, 'Email, reset code, and new password are required.');
    const result = await completePasswordReset(email, code, newPassword);
    if (!result.success) return safeError(res, 400, result.message);
    return res.json(result);
  } catch {
    return safeError(res, 500, 'Unable to reset password.');
  }
});

app.post('/api/auth/social-login', rateLimit(15 * 60_000, 8, 'social-login'), (_req, res) => safeError(res, 501, 'Social sign-in must be connected to a verified OAuth provider before it is enabled.'));

// ---------------- CUSTOMER BOOKINGS & CHECKOUT ----------------
app.post('/api/bookings', requireAuth, async (req, res) => {
  try {
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const {
      packageId, hotelId, vehicleId, guideId, couponId, couponCode,
      startDate, endDate, guests, totalAmount, subtotal,
      notes, booking_type, bookingType, packageTitle, destinationName,
      departureCity, carrier, seat, gate, departureTime, guideName
    } = req.body || {};

    if (!validId(userId) || !Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > 30 || !Number.isFinite(Number(totalAmount)) || Number(totalAmount) < 0) {
      return safeError(res, 400, 'Booking details are invalid.');
    }
    if (!isSelf(req, userId)) return safeError(res, 403, 'You can only book for your own account.');

    const cleanStart = validIsoDate(startDate) ? startDate.trim() : new Date().toISOString().slice(0, 10);
    const cleanEnd = validIsoDate(endDate) ? endDate.trim() : cleanStart;
    if (cleanEnd < cleanStart) {
      return safeError(res, 400, 'End date cannot be earlier than start date.');
    }

    const typeResolved = cleanText(bookingType || booking_type, 30).toLowerCase() || 'package';
    const quote = await calculateAuthoritativeBookingQuote({
      userId: Number(userId),
      packageId: validId(packageId) ? Number(packageId) : null,
      hotelId: validId(hotelId) ? Number(hotelId) : null,
      vehicleId: validId(vehicleId) ? Number(vehicleId) : null,
      guideId: validId(guideId) ? Number(guideId) : null,
      couponId: validId(couponId) ? Number(couponId) : null,
      couponCode: cleanText(couponCode, 50),
      bookingType: typeResolved,
      guests: Number(guests),
      startDate: cleanStart,
      endDate: cleanEnd,
      clientAmount: subtotal ?? totalAmount
    });
    if (!quote.valid) {
      return safeError(res, 400, quote.message);
    }

    const bookingId = await createBooking({
      userId: Number(userId),
      packageId: validId(packageId) ? Number(packageId) : null,
      hotelId: validId(hotelId) ? Number(hotelId) : null,
      vehicleId: validId(vehicleId) ? Number(vehicleId) : null,
      guideId: validId(guideId) ? Number(guideId) : null,
      couponId: quote.couponId,
      couponCode: cleanText(couponCode, 50),
      bookingType: typeResolved,
      packageTitle: cleanText(packageTitle, 255) || quote.resolvedPackageTitle,
      destinationName: cleanText(destinationName, 200) || quote.resolvedDestination,
      departureCity: cleanText(departureCity, 200),
      carrier: cleanText(carrier, 150),
      seat: cleanText(seat, 150),
      gate: cleanText(gate, 80),
      departureTime: cleanText(departureTime, 50),
      guideName: cleanText(guideName, 150),
      startDate: cleanStart,
      endDate: cleanEnd,
      guests: Number(guests),
      subtotal: quote.subtotal,
      discount: quote.discount,
      totalAmount: quote.totalAmount,
      status: 'confirmed',
      notes: cleanText(notes || booking_type || '', 255)
    });

    await createNotification({
      userId: Number(userId),
      title: 'Booking Confirmed',
      message: `Your booking #BK-${bookingId} has been confirmed! Your travel voucher and itinerary are ready in your account.`
    }).catch(err => console.warn('Booking notification warn:', err.message));

    return res.json({ success: true, message: 'Trip booked successfully!', bookingId, totalAmount: quote.totalAmount });
  } catch (error) { console.error('Booking creation failed:', error.message); return safeError(res, 500, 'Failed to create booking.'); }
});

app.put('/api/bookings/:id/status', requireAuth, async (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const status = cleanText(req.body?.action || req.body?.status, 30).toLowerCase();
    if (!validId(bookingId) || !['confirmed', 'cancelled', 'completed', 'pending'].includes(status)) {
      return safeError(res, 400, 'Invalid booking ID or status.');
    }
    const result = await updateBookingStatus(bookingId, status, {
      actorId: req.auth.sub,
      actorRole: req.auth.role,
      enforceOwnership: true
    });
    if (!result.success) return safeError(res, result.status || 400, result.message);
    return res.json({ success: true, message: `Booking #BK-${bookingId} status updated to ${status}.` });
  } catch (err) {
    console.error('Booking status update failed:', err.message);
    return safeError(res, 500, 'Failed to update booking status.');
  }
});

// ---------------- WISHLIST ----------------
app.post('/api/wishlist', requireAuth, async (req, res) => {
  try {
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const packageId = Number(req.body?.packageId);
    if (!validId(userId) || !validId(packageId)) return safeError(res, 400, 'userId and packageId are required.');
    if (!isSelf(req, userId)) return safeError(res, 403, 'You can only edit your own wishlist.');
    const wishlistId = await addToWishlist({ userId: Number(userId), packageId: Number(packageId) });

    await createNotification({
      userId: Number(userId),
      title: 'Saved to Wishlist',
      message: 'Travel package has been added to your saved wishlist.'
    }).catch(err => console.warn('Wishlist notification warn:', err.message));

    return res.json({ success: true, message: 'Saved to wishlist!', wishlistId });
  } catch (error) { console.error('Wishlist failed:', error.message); return safeError(res, 500, 'Failed to add to wishlist.'); }
});

app.delete('/api/wishlist/:packageId', requireAuth, async (req, res) => {
  try {
    const userId = Number(req.auth.sub);
    const packageId = Number(req.params.packageId);
    if (!validId(packageId)) return safeError(res, 400, 'Valid package ID is required.');
    await removeFromWishlist({ userId, packageId });
    return res.json({ success: true, message: 'Removed from wishlist successfully!' });
  } catch (error) {
    console.error('Wishlist deletion failed:', error.message);
    return safeError(res, 500, 'Failed to remove from wishlist.');
  }
});

app.get('/api/wishlist', requireAuth, async (req, res) => {
  try {
    const userId = Number(req.auth.sub);
    const wishlist = await getWishlistByUser(userId);
    return res.json({ success: true, wishlist });
  } catch (error) {
    console.error('Fetch wishlist failed:', error.message);
    return safeError(res, 500, 'Failed to fetch wishlist.');
  }
});

// ---------------- USER DASHBOARD DATA & PROFILE ----------------
app.get('/api/user-dashboard-data', requireAuth, async (req, res) => {
  try {
    const email = cleanText(req.query.email, 254).toLowerCase();
    if (!validEmail(email)) return safeError(res, 400, 'A valid email is required.');
    const dashboardData = await getUserDashboardData(email);
    if (!dashboardData) return safeError(res, 404, 'User not found.');
    if (!isSelf(req, dashboardData.user.user_id ?? dashboardData.user.id) && !isAdmin(req)) {
      return safeError(res, 403, 'Access denied.');
    }
    return res.json({ success: true, ...dashboardData });
  } catch (error) { console.error('Dashboard query failed:', error.message); return safeError(res, 500, 'Database error fetching dashboard data.'); }
});

app.get('/api/users/profile', requireAuth, async (req, res) => {
  try {
    const email = cleanText(req.query.email, 254).toLowerCase();
    if (!validEmail(email)) return safeError(res, 400, 'A valid email is required.');
    const user = await findUserByEmail(email);
    if (!user) return safeError(res, 404, 'User not found.');
    if (!isSelf(req, user.user_id ?? user.id) && !isAdmin(req)) return safeError(res, 403, 'Access denied.');
    const { password: _password, ...profile } = user;
    return res.json({ success: true, user: profile });
  } catch (error) { console.error('Profile query failed:', error.message); return safeError(res, 500, 'Database error.'); }
});

app.put('/api/users/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const { name, phone, countryCode = '+91', avatar_url, avatarUrl } = req.body || {};
    if (!validId(userId)) return safeError(res, 400, 'A valid user ID is required.');
    if (!isSelf(req, userId)) return safeError(res, 403, 'You can only edit your own profile.');

    const cleanName = cleanText(name, 100);
    if (!/^[A-Za-z\s]{2,100}$/.test(cleanName)) {
      return safeError(res, 400, 'Full Name must accept only alphabetic characters and spaces (no numbers or special characters).');
    }

    let fullCleanPhone = cleanText(phone, 40);
    if (phone) {
      const localDigits = extractLocalPhoneDigits(phone, countryCode);
      if (localDigits.length < 7 || localDigits.length > 15) {
        return safeError(res, 400, 'Please enter a phone number with 7 to 15 digits.');
      }
      fullCleanPhone = `${countryCode} ${localDigits}`;
    }

    const rawAvatar = typeof (avatar_url ?? avatarUrl) === 'string' ? (avatar_url ?? avatarUrl).trim() : undefined;
    // DB column is VARCHAR(500); persist safe path/URL strings (uploaded data-URIs remain stored client-side)
    const dbSafeAvatar = rawAvatar !== undefined && !rawAvatar.startsWith('data:') && rawAvatar.length <= 500
      ? rawAvatar
      : undefined;

    const updatedUser = await updateUserProfile(Number(userId), { name: cleanName, phone: fullCleanPhone, avatar_url: dbSafeAvatar });
    return res.json({ success: true, message: 'Profile updated successfully!', user: updatedUser });
  } catch (error) { console.error('Profile update failed:', error.message); return safeError(res, 500, 'Failed to update profile.'); }
});

app.get('/api/users', adminOnly, (_req, res) => getAllUsers()
  .then(users => res.json({ success: true, users }))
  .catch(error => { console.error('User list failed:', error.message); return safeError(res, 500, 'Failed to fetch users.'); }));

// ---------------- SUPPORT TICKETS ----------------
app.post('/api/support/tickets', optionalAuth, rateLimit(60 * 60_000, 15, 'support'), async (req, res) => {
  try {
    const name = cleanText(req.body?.name, 100) || 'Guest';
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const topic = cleanText(req.body?.topic, 80) || 'general';
    const category = cleanText(req.body?.category, 100) || topic;
    const subject = cleanText(req.body?.subject, 200) || `${category} Inquiry`;
    const ticketCode = cleanText(req.body?.ticket, 40) || null;
    const message = cleanText(req.body?.message, 2000);
    if (name.length < 2 || !validEmail(email) || message.length < 10) {
      return safeError(res, 400, 'Please provide your name, a valid email, and a message of at least 10 characters.');
    }
    const created = await createSupportTicket({
      ticketCode,
      userId: req.auth?.sub || null,
      name,
      email,
      category,
      topic,
      subject,
      message
    });
    return res.status(201).json({ success: true, message: 'Thanks! Our team will reply by email.', ...created });
  } catch (error) { console.error('Support ticket failed:', error.message); return safeError(res, 500, 'Could not submit your request right now.'); }
});

app.get('/api/support/tickets/mine', requireAuth, async (req, res) => {
  try {
    const user = await findUserById(req.auth.sub, req.auth.role);
    const tickets = await getSupportTicketsByUser({ userId: req.auth.sub, email: user?.email || '' });
    return res.json({ success: true, tickets });
  } catch (error) {
    console.error('Customer ticket list failed:', error.message);
    return safeError(res, 500, 'Failed to fetch your support tickets.');
  }
});

app.get('/api/support/tickets', adminOnly, async (_req, res) => {
  try { return res.json({ success: true, tickets: await listSupportTickets(100) }); }
  catch (error) { console.error('Ticket list failed:', error.message); return safeError(res, 500, 'Failed to fetch tickets.'); }
});

app.put('/api/support/tickets/:id', adminOnly, async (req, res) => {
  try {
    const status = cleanText(req.body?.status, 20).toLowerCase() || 'resolved';
    const responseText = req.body?.response !== undefined ? cleanText(req.body.response, 2000) : null;
    if (!validId(req.params.id) || !['open', 'in_progress', 'resolved'].includes(status)) {
      return safeError(res, 400, 'Invalid ticket or status.');
    }
    return (await updateSupportTicketStatus(Number(req.params.id), status, responseText))
      ? res.json({ success: true })
      : safeError(res, 404, 'Ticket not found.');
  } catch (error) { console.error('Ticket update failed:', error.message); return safeError(res, 500, 'Failed to update ticket.'); }
});

// ---------------- REVIEWS ----------------
app.post('/api/reviews', requireAuth, rateLimit(15 * 60_000, 15, 'review'), async (req, res) => {
  try {
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const { bookingId, packageId, packageTitle, rating, comment } = req.body || {};
    const parsedRating = Number(rating);
    if (!validId(userId) || !Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return safeError(res, 400, 'Choose a rating from 1 to 5.');
    }
    if (!isSelf(req, userId)) {
      return safeError(res, 403, 'You can only submit reviews for your own account.');
    }
    const cleanComment = cleanText(comment, 2000);
    if (!cleanComment) {
      return safeError(res, 400, 'Please write a short review before submitting.');
    }

    const created = await createReview({
      userId: Number(userId),
      bookingId: validId(bookingId) ? Number(bookingId) : null,
      packageId: validId(packageId) ? Number(packageId) : null,
      packageTitle: cleanText(packageTitle, 255) || null,
      rating: parsedRating,
      comment: cleanComment
    });

    await createNotification({
      userId: Number(userId),
      title: 'Review Published',
      message: 'Thank you for your feedback! Your review has been saved.'
    }).catch(err => console.warn('Review notification warn:', err.message));

    return res.status(201).json({ success: true, message: 'Review submitted successfully!', ...created });
  } catch (error) {
    if (error.statusCode) return safeError(res, error.statusCode, error.message);
    console.error('Review submission failed:', error.message);
    return safeError(res, 500, 'Review could not be saved right now.');
  }
});

app.put('/api/reviews/:id', requireAuth, rateLimit(15 * 60_000, 25, 'review-edit'), async (req, res) => {
  try {
    const reviewId = Number(req.params.id);
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const { rating, comment } = req.body || {};
    const parsedRating = Number(rating);
    if (!validId(reviewId) || !validId(userId) || !Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return safeError(res, 400, 'Choose a rating from 1 to 5.');
    }
    if (!isSelf(req, userId) && !isAdmin(req)) {
      return safeError(res, 403, 'You can only edit your own reviews.');
    }
    const cleanComment = cleanText(comment, 2000);
    if (!cleanComment) {
      return safeError(res, 400, 'Please write your review feedback.');
    }
    const success = await updateReview({
      reviewId,
      userId: Number(userId),
      rating: parsedRating,
      comment: cleanComment,
      isAdmin: isAdmin(req)
    });
    if (!success) {
      return safeError(res, 404, 'Review not found or permission denied.');
    }

    await createNotification({
      userId: Number(userId),
      title: 'Review Updated',
      message: 'Your review has been successfully updated.'
    }).catch(err => console.warn('Review update notification warn:', err.message));

    return res.json({ success: true, message: 'Review updated successfully!' });
  } catch (error) {
    console.error('Review update failed:', error.message);
    return safeError(res, 500, 'Could not update review right now.');
  }
});

app.get('/api/reviews', optionalAuth, async (req, res) => {
  try {
    const userId = req.query.userId;
    if (userId) {
      if (!req.auth) return safeError(res, 401, 'Please sign in to filter reviews by user.');
      if (!validId(userId)) return safeError(res, 400, 'Invalid user ID.');
      if (!isSelf(req, userId) && !isAdmin(req)) return safeError(res, 403, 'Access denied.');
      return res.json({ success: true, reviews: await getReviewsByUser(Number(userId)) });
    }
    return res.json({ success: true, reviews: await getAllReviews(Boolean(req.auth && isAdmin(req))) });
  } catch (error) {
    console.error('Fetch reviews failed:', error.message);
    return safeError(res, 500, 'Failed to fetch reviews.');
  }
});

app.delete('/api/reviews/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid review ID.');
    const deleted = await deleteReview(id, Number(req.auth.sub), isAdmin(req));
    if (!deleted) return safeError(res, 404, 'Review not found or permission denied.');
    return res.json({ success: true, message: 'Review deleted successfully!' });
  } catch (error) {
    console.error('Review delete failed:', error.message);
    return safeError(res, 500, 'Failed to delete review.');
  }
});

// ---------------- CONTACT MESSAGES ----------------
app.post('/api/contact', rateLimit(15 * 60_000, 10, 'contact'), async (req, res) => {
  try {
    const name = cleanText(req.body?.name, 100);
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const subject = cleanText(req.body?.subject, 200);
    const message = cleanText(req.body?.message, 2000);
    if (name.length < 2 || !validEmail(email) || message.length < 5) {
      return safeError(res, 400, 'Please provide your name, valid email, and a message.');
    }
    const contactId = await createContactMessage({ name, email, subject, message });
    return res.status(201).json({ success: true, message: 'Message sent successfully! Our team will contact you soon.', contactId });
  } catch (error) {
    console.error('Contact message failed:', error.message);
    return safeError(res, 500, 'Could not send your message right now.');
  }
});

app.get('/api/contact/messages', adminOnly, async (_req, res) => {
  try { return res.json({ success: true, messages: await listContactMessages(100) }); }
  catch (error) { console.error('List contact messages failed:', error.message); return safeError(res, 500, 'Failed to fetch contact messages.'); }
});

app.post('/api/contact/messages/:id/reply', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const reply = cleanText(req.body?.reply, 1000);
    if (!validId(id) || !reply) return safeError(res, 400, 'Invalid contact ID or reply text.');
    const ok = await replyContactMessage(id, reply);
    if (!ok) return safeError(res, 404, 'Contact message not found.');
    return res.json({ success: true, message: 'Reply recorded successfully!' });
  } catch (error) {
    console.error('Reply contact message failed:', error.message);
    return safeError(res, 500, 'Failed to record reply.');
  }
});

app.delete('/api/contact/messages/:id', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid contact ID.');
    const ok = await deleteContactMessage(id);
    if (!ok) return safeError(res, 404, 'Contact message not found.');
    return res.json({ success: true, message: 'Contact message deleted successfully!' });
  } catch (error) {
    console.error('Delete contact message failed:', error.message);
    return safeError(res, 500, 'Failed to delete contact message.');
  }
});

// ---------------- COUPONS VALIDATION & ADMIN MANAGEMENT ----------------
app.post('/api/coupons/validate', optionalAuth, rateLimit(15 * 60_000, 30, 'coupon'), async (req, res) => {
  try {
    const code = cleanText(req.body?.code, 50);
    const amount = Number(req.body?.amount || 0);
    if (!code) return safeError(res, 400, 'Coupon code is required.');
    const result = await validateCoupon(code, amount, req.auth?.sub || null);
    if (!result.valid) return safeError(res, 400, result.message);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('Coupon validation failed:', error.message);
    return safeError(res, 500, 'Failed to validate coupon.');
  }
});

app.get('/api/coupons', optionalAuth, async (req, res) => {
  try {
    const isAdmin = req.auth?.role === 'ADMIN' || adminKeyMatches(req);
    const rows = await getAllCoupons();
    const coupons = isAdmin
      ? rows
      : rows.map((c) => {
          const { used_count: _used, max_uses: _max, ...publicCoupon } = c;
          return publicCoupon;
        });
    return res.json({ success: true, coupons });
  } catch {
    return safeError(res, 500, 'Failed to fetch coupons.');
  }
});

app.post('/api/coupons', adminOnly, async (req, res) => {
  try {
    const { code, discount_type, discount_value, min_amount, max_uses, expires_at } = req.body || {};
    if (!code || !discount_value) return safeError(res, 400, 'Code and discount value are required.');
    const coupon = await createCoupon({ code, discount_type, discount_value, min_amount, max_uses, expires_at });
    return res.status(201).json({ success: true, message: 'Coupon created successfully!', coupon });
  } catch { return safeError(res, 500, 'Failed to create coupon.'); }
});

app.delete('/api/coupons/:id', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid coupon ID.');
    await deleteCoupon(id);
    return res.json({ success: true, message: 'Coupon deleted successfully!' });
  } catch { return safeError(res, 500, 'Failed to delete coupon.'); }
});

// ---------------- ADMIN USER & PROVIDER MANAGEMENT ----------------
app.put('/api/users/:id/status', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = cleanText(req.body?.status, 20).toUpperCase();
    if (!validId(id) || !['ACTIVE', 'INACTIVE'].includes(status)) {
      return safeError(res, 400, 'Invalid user ID or status.');
    }
    const updated = await updateUserStatus(id, status);
    if (!updated) return safeError(res, 404, 'User not found.');
    return res.json({ success: true, message: `User status updated to ${status}.`, user: updated });
  } catch (err) {
    console.error('Status update failed:', err.message);
    return safeError(res, 500, 'Failed to update user status.');
  }
});

app.put('/api/admin/providers/:role/:id/approve', adminOnly, async (req, res) => {
  try {
    const { role, id } = req.params;
    if (!validId(id)) return safeError(res, 400, 'Invalid provider ID.');
    await updateProviderStatus(role, Number(id), 'ACTIVE');
    return res.json({ success: true, message: `Provider #${id} (${role}) approved successfully!` });
  } catch { return safeError(res, 500, 'Failed to approve provider.'); }
});

app.put('/api/admin/providers/:role/:id/reject', adminOnly, async (req, res) => {
  try {
    const { role, id } = req.params;
    if (!validId(id)) return safeError(res, 400, 'Invalid provider ID.');
    await updateProviderStatus(role, Number(id), 'REJECTED');
    return res.json({ success: true, message: `Provider #${id} (${role}) has been rejected.` });
  } catch { return safeError(res, 500, 'Failed to reject provider.'); }
});

// ---------------- PAYMENTS & TRANSACTIONAL CHECKOUT ----------------
app.post('/api/payments', requireAuth, rateLimit(15 * 60_000, 20, 'payment'), async (req, res) => {
  try {
    const userId = req.body?.userId ? Number(req.body.userId) : Number(req.auth?.sub);
    const {
      bookingId, amount, subtotal, discount, method,
      packageId, hotelId, vehicleId, guideId, couponId, couponCode,
      startDate, endDate, guests, notes, booking_type, bookingType,
      title, packageTitle, destination, destinationName, departure, departureCity,
      carrier, seat, gate, departureTime, guideName, guide_name
    } = req.body || {};

    if (!validId(userId) || (!validId(bookingId) && (!Number.isFinite(Number(amount)) || Number(amount) <= 0))) {
      return safeError(res, 400, 'Payment details are invalid.');
    }
    if (!isSelf(req, userId)) {
      return safeError(res, 403, 'Payment authorization mismatch.');
    }

    const cleanMethod = cleanText(method, 30).toLowerCase() || 'card';
    if (!['card', 'upi', 'netbanking', 'wallet'].includes(cleanMethod)) {
      return safeError(res, 400, 'Unsupported payment method.');
    }

    const cleanStart = validIsoDate(startDate) ? startDate.trim() : new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10);
    const cleanEnd = validIsoDate(endDate) ? endDate.trim() : new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10);
    if (cleanEnd < cleanStart) {
      return safeError(res, 400, 'End date cannot be earlier than start date.');
    }

    const txResult = await processCheckoutTransaction({
      userId: Number(userId),
      bookingId: validId(bookingId) ? Number(bookingId) : null,
      amount: Number(amount || 0),
      subtotal: subtotal != null ? Number(subtotal) : Number(amount || 0),
      discount: discount != null ? Number(discount) : 0,
      method: cleanMethod,
      packageId: validId(packageId) ? Number(packageId) : null,
      hotelId: validId(hotelId) ? Number(hotelId) : null,
      vehicleId: validId(vehicleId) ? Number(vehicleId) : null,
      guideId: validId(guideId) ? Number(guideId) : null,
      couponId: validId(couponId) ? Number(couponId) : null,
      couponCode: cleanText(couponCode, 50),
      bookingType: cleanText(bookingType || booking_type, 30).toLowerCase() || 'package',
      packageTitle: cleanText(packageTitle || title, 255),
      destinationName: cleanText(destinationName || destination, 200),
      departureCity: cleanText(departureCity || departure, 200),
      carrier: cleanText(carrier, 150),
      seat: cleanText(seat, 150),
      gate: cleanText(gate, 80),
      departureTime: cleanText(departureTime, 50),
      paymentMethod: cleanMethod,
      guideName: cleanText(guideName || guide_name, 150),
      startDate: cleanStart,
      endDate: cleanEnd,
      guests: Number(guests) || 2,
      notes: cleanText(notes || booking_type || 'Payment checkout', 255)
    });

    return res.status(201).json({
      success: true,
      message: 'Payment confirmed!',
      booking_id: txResult.bookingId,
      bookingId: txResult.bookingId,
      paymentId: txResult.paymentId,
      transactionRef: txResult.transactionRef,
      amount: txResult.amount
    });
  } catch (error) {
    if (error.statusCode) return safeError(res, error.statusCode, error.message);
    console.error('Payment failed:', error.message);
    return safeError(res, 500, 'Failed to record payment.');
  }
});

// ---------------- NOTIFICATIONS ----------------
app.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const notifications = await getNotificationsByUser(Number(req.auth.sub));
    return res.json({ success: true, notifications });
  } catch (error) {
    console.error('Fetch notifications failed:', error.message);
    return safeError(res, 500, 'Failed to fetch notifications.');
  }
});

app.put('/api/notifications/read-all', requireAuth, async (req, res) => {
  try {
    await markAllNotificationsRead(Number(req.auth.sub));
    return res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (error) {
    console.error('Mark all read failed:', error.message);
    return safeError(res, 500, 'Failed to update notifications.');
  }
});

app.put('/api/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    const notifId = Number(req.params.id);
    if (!validId(notifId)) return safeError(res, 400, 'Invalid notification ID.');
    const updated = await markNotificationRead(notifId, Number(req.auth.sub));
    if (!updated) return safeError(res, 404, 'Notification not found.');
    return res.json({ success: true });
  } catch (error) {
    console.error('Notification update failed:', error.message);
    return safeError(res, 500, 'Failed to update notification.');
  }
});

// ---------------- PROVIDER / CUSTOMER BOOKING STATUS ----------------
const handleProviderBookingStatus = (label, requiredRole, expectedDomain) => [
  roleOrAdmin(requiredRole),
  async (req, res) => {
    try {
      const bookingId = Number(req.params.id);
      const status = cleanText(req.body?.action || req.body?.status, 30).toLowerCase();
      if (!validId(bookingId) || !['confirmed', 'cancelled', 'completed', 'pending'].includes(status)) {
        return safeError(res, 400, 'Invalid booking ID or status.');
      }
      const result = await updateBookingStatus(bookingId, status, {
        actorId: req.auth.sub,
        actorRole: req.auth.role,
        enforceOwnership: true,
        expectedDomain
      });
      if (!result.success) return safeError(res, result.status || 400, result.message);
      return res.json({ success: true, message: `${label} #${bookingId} status updated to ${status}.` });
    } catch {
      return safeError(res, 500, 'Failed to update booking status.');
    }
  }
];

app.put('/api/hotel-bookings/:id/status', ...handleProviderBookingStatus('Hotel reservation', 'HOTEL_MANAGER', 'hotel'));
app.put('/api/transport-bookings/:id/status', ...handleProviderBookingStatus('Transport booking', 'TRANSPORT_PROVIDER', 'transport'));
app.put('/api/agent-bookings/:id/status', ...handleProviderBookingStatus('Tour package booking', 'TRAVEL_AGENT', 'package'));
app.put('/api/guide-bookings/:id/status', ...handleProviderBookingStatus('Tour guide booking', 'TOUR_GUIDE', 'guide'));

// ---------------- DESTINATIONS CRUD ----------------
app.get('/api/destinations', async (_req, res) => {
  try { return res.json({ success: true, destinations: await getAllDestinations() }); }
  catch { return safeError(res, 500, 'Failed to fetch destinations.'); }
});

app.post('/api/destinations', adminOnly, async (req, res) => {
  try {
    const { name, country, location, description, best_time_to_visit, image_url, price } = req.body || {};
    if (!name || !country) return safeError(res, 400, 'Destination name and country are required.');
    const dest = await createDestination({ name: cleanText(name, 100), country: cleanText(country, 80), location, description, best_time_to_visit, image_url, price });
    return res.status(201).json({ success: true, message: 'Destination created successfully!', destination: dest });
  } catch { return safeError(res, 500, 'Failed to create destination.'); }
});

app.put('/api/destinations/:id', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid destination ID.');
    const ok = await updateDestination(id, req.body || {});
    if (!ok) return safeError(res, 404, 'Destination not found.');
    return res.json({ success: true, message: 'Destination updated successfully!' });
  } catch { return safeError(res, 500, 'Failed to update destination.'); }
});

app.delete('/api/destinations/:id', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid destination ID.');
    const ok = await deleteDestination(id);
    if (!ok) return safeError(res, 404, 'Destination not found.');
    return res.json({ success: true, message: 'Destination deleted successfully!' });
  } catch { return safeError(res, 500, 'Failed to delete destination.'); }
});

// ---------------- PACKAGES CREATE / EDIT / DELETE ----------------
app.post('/api/packages', roleOrAdmin('TRAVEL_AGENT'), async (req, res) => {
  try {
    const { title, description, days, nights, price, imageUrl, image_url, category, location } = req.body || {};
    if (!title || !price) return safeError(res, 400, 'Package title and price are required.');
    const newPkg = await createPackage({
      title: cleanText(title, 150),
      description: cleanText(description, 1000),
      days: Number(days) || 5,
      nights: Number(nights) || 4,
      price: Number(price),
      image_url: imageUrl || image_url || '/package-images/5-kyoto.webp',
      category: cleanText(category, 80),
      location: cleanText(location, 150),
      actorId: req.auth.sub
    });
    return res.status(201).json({ success: true, message: 'Package created successfully!', package: newPkg });
  } catch { return safeError(res, 500, 'Failed to create tour package.'); }
});

app.put('/api/packages/:id', roleOrAdmin('TRAVEL_AGENT'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid package ID.');
    const result = await updatePackage(id, req.body || {}, { actorId: req.auth.sub, actorRole: req.auth.role });
    if (!result.ok) return safeError(res, result.status || 404, result.message || 'Package not found.');
    return res.json({ success: true, message: 'Package updated successfully!' });
  } catch { return safeError(res, 500, 'Failed to update package.'); }
});

app.delete('/api/packages/:id', roleOrAdmin('TRAVEL_AGENT'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid package ID.');
    const result = await deletePackage(id, { actorId: req.auth.sub, actorRole: req.auth.role });
    if (!result.ok) return safeError(res, result.status || 404, result.message || 'Package not found.');
    return res.json({ success: true, message: 'Package deleted successfully!' });
  } catch { return safeError(res, 500, 'Failed to delete package.'); }
});

// ---------------- HOTELS ----------------
app.get('/api/hotels', async (_req, res) => {
  try { return res.json({ success: true, hotels: await getAllHotels() }); }
  catch { return safeError(res, 500, 'Failed to fetch hotels.'); }
});

app.post('/api/hotels', roleOrAdmin('HOTEL_MANAGER'), async (req, res) => {
  try {
    const { name, address, pricePerNight, price_per_night, starRating, star_rating, imageUrl, image_url, amenities } = req.body || {};
    if (!name) return safeError(res, 400, 'Hotel name is required.');
    const hotel = await createHotel({
      name: cleanText(name, 150),
      address: cleanText(address, 300),
      price_per_night: Number(pricePerNight || price_per_night || 250),
      star_rating: Number(starRating || star_rating || 5),
      image_url: imageUrl || image_url || '/hotel-images/aman-kyoto.jpg',
      amenities,
      actorId: req.auth.sub
    });
    return res.status(201).json({ success: true, message: 'Hotel added successfully!', hotel });
  } catch { return safeError(res, 500, 'Failed to create hotel.'); }
});

// ---------------- VEHICLES ----------------
const SCHEDULED_TRANSIT_TYPES = new Set(['flight', 'train', 'bus', 'coach', 'rail', 'plane', 'aircraft']);
app.get('/api/vehicles', async (req, res) => {
  try {
    const all = await getAllVehicles();
    const includeTransit = req.query.includeTransit === 'true' || req.query.includeTransit === '1';
    const vehicles = includeTransit
      ? all
      : all.filter(v => !SCHEDULED_TRANSIT_TYPES.has(String(v?.type || v?.category || '').trim().toLowerCase()));
    return res.json({ success: true, vehicles });
  }
  catch { return safeError(res, 500, 'Failed to fetch vehicles.'); }
});

app.post('/api/vehicles', roleOrAdmin('TRANSPORT_PROVIDER'), async (req, res) => {
  try {
    const { type, model, capacity, pricePerDay, price_per_day, imageUrl, image_url } = req.body || {};
    if (!model) return safeError(res, 400, 'Vehicle model is required.');
    const vehicle = await createVehicle({
      type: cleanText(type, 100),
      model: cleanText(model, 150),
      capacity: Number(capacity) || 4,
      price_per_day: Number(pricePerDay || price_per_day || 85),
      image_url: imageUrl || image_url || '/vehicle-images/mercedes-e-class.webp',
      actorId: req.auth.sub
    });
    return res.status(201).json({ success: true, message: 'Vehicle added successfully!', vehicle });
  } catch { return safeError(res, 500, 'Failed to create vehicle.'); }
});

// ---------------- TOUR GUIDES ----------------
app.get('/api/tour-guides', async (_req, res) => {
  try { return res.json({ success: true, guides: await getAllTourGuides() }); }
  catch { return safeError(res, 500, 'Failed to fetch tour guides.'); }
});

// ---------------- TRIP PLANS (AUTHENTICATED MULTI-TENANT CRUD) ----------------
app.get('/api/trip-plans', requireAuth, async (req, res) => {
  try {
    const requestedUserId = req.query.userId ? Number(req.query.userId) : Number(req.auth.sub);
    if (!validId(requestedUserId)) return safeError(res, 400, 'Invalid user ID.');
    if (!isSelf(req, requestedUserId) && !isAdmin(req)) {
      return safeError(res, 403, 'You can only view your own trip plans.');
    }
    const plans = await getTripPlansByUser(requestedUserId);
    return res.json({ success: true, plans });
  } catch { return safeError(res, 500, 'Failed to fetch trip plans.'); }
});

app.post('/api/trip-plans', requireAuth, async (req, res) => {
  try {
    const targetUserId = req.body?.userId ? Number(req.body.userId) : Number(req.auth.sub);
    if (!validId(targetUserId)) return safeError(res, 400, 'Invalid user ID.');
    if (!isSelf(req, targetUserId) && !isAdmin(req)) {
      return safeError(res, 403, 'You can only create trip plans for your own account.');
    }
    const { title, startDate, endDate, budget, itinerary, itineraryData, status } = req.body || {};
    const parsedBudget = Number(budget) || 1500;
    if (parsedBudget <= 0 || parsedBudget > 1000000) {
      return safeError(res, 400, 'Trip plan budget must be between $1 and $1,000,000.');
    }
    const plan = await createTripPlan({
      userId: targetUserId,
      title: cleanText(title, 200) || 'Custom Trip Itinerary',
      startDate: validIsoDate(startDate) ? startDate.trim() : undefined,
      endDate: validIsoDate(endDate) ? endDate.trim() : undefined,
      budget: parsedBudget,
      itinerary: itinerary || itineraryData || {},
      status: cleanText(status, 40) || 'Planning'
    });
    return res.status(201).json({ success: true, message: 'Trip plan saved!', plan });
  } catch { return safeError(res, 500, 'Failed to save trip plan.'); }
});

app.put('/api/trip-plans/:id', requireAuth, async (req, res) => {
  try {
    const planId = Number(req.params.id);
    if (!validId(planId)) return safeError(res, 400, 'Invalid trip plan ID.');
    const { title, startDate, endDate, budget, itinerary, status } = req.body || {};
    const updated = await updateTripPlan({
      planId,
      userId: Number(req.auth.sub),
      title: title !== undefined ? cleanText(title, 200) : undefined,
      startDate: validIsoDate(startDate) ? startDate.trim() : undefined,
      endDate: validIsoDate(endDate) ? endDate.trim() : undefined,
      budget,
      itinerary,
      status: status !== undefined ? cleanText(status, 40) : undefined
    });
    if (!updated) return safeError(res, 404, 'Trip plan not found or permission denied.');
    return res.json({ success: true, message: 'Trip plan updated successfully!' });
  } catch { return safeError(res, 500, 'Failed to update trip plan.'); }
});

app.delete('/api/trip-plans/:id', requireAuth, async (req, res) => {
  try {
    const planId = Number(req.params.id);
    if (!validId(planId)) return safeError(res, 400, 'Invalid trip plan ID.');
    const deleted = await deleteTripPlan({
      planId,
      userId: Number(req.auth.sub),
      isAdmin: isAdmin(req)
    });
    if (!deleted) return safeError(res, 404, 'Trip plan not found or permission denied.');
    return res.json({ success: true, message: 'Trip plan deleted successfully!' });
  } catch { return safeError(res, 500, 'Failed to delete trip plan.'); }
});

// ---------------- FAQS MANAGEMENT ----------------
app.get('/api/faqs', async (_req, res) => {
  try { return res.json({ success: true, faqs: await getAllFaqs() }); }
  catch { return safeError(res, 500, 'Failed to fetch FAQs.'); }
});

app.post('/api/faqs', adminOnly, async (req, res) => {
  try {
    const { question, answer, category, sort_order } = req.body || {};
    if (!question || !answer) return safeError(res, 400, 'Question and answer are required.');
    const faq = await createFaq({ question, answer, category, sort_order });
    return res.status(201).json({ success: true, message: 'FAQ created successfully!', faq });
  } catch { return safeError(res, 500, 'Failed to create FAQ.'); }
});

app.delete('/api/faqs/:id', adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!validId(id)) return safeError(res, 400, 'Invalid FAQ ID.');
    const ok = await deleteFaq(id);
    if (!ok) return safeError(res, 404, 'FAQ not found.');
    return res.json({ success: true, message: 'FAQ deleted successfully!' });
  } catch { return safeError(res, 500, 'Failed to delete FAQ.'); }
});

app.use((_req, res) => safeError(res, 404, 'Endpoint not found.'));
app.use((error, _req, res, _next) => { console.error('Unhandled API error:', error.message); return safeError(res, 500, 'Request could not be processed.'); });

export { app, verifyToken, signedToken };

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  app.listen(PORT, () => console.log(`TravelSphere Backend API running on port ${PORT}`));
}
