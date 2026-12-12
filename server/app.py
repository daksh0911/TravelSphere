import os
import datetime
import hmac
import hashlib
import base64
import secrets
import time
import re
import json
from functools import wraps
from flask import Flask, request, jsonify, g
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash

try:
    import pymysql
    import pymysql.cursors
    PYMYSQL_AVAILABLE = True
except ImportError:
    PYMYSQL_AVAILABLE = False

try:
    import bcrypt
    BCRYPT_AVAILABLE = True
except ImportError:
    BCRYPT_AVAILABLE = False

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 32 * 1024
allowed_origins = [item.strip() for item in os.environ.get(
    'CORS_ORIGINS',
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:5500,http://127.0.0.1:5500,https://travel--sphere.vercel.app'
).split(',') if item.strip()]
CORS(app, origins=allowed_origins, methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allow_headers=['Content-Type', 'Authorization', 'X-Admin-Api-Key', 'X-Requested-With'])
AUTH_SECRET = os.environ.get('AUTH_SECRET') or secrets.token_hex(32)
app.config['SECRET_KEY'] = AUTH_SECRET
RATE_BUCKETS = {}
LEGACY_SEED_HASHES = {
    '$2b$10$TN4NqDfDA0acJ1GwnMLybOPI54V3AzEKSLmpDCfdPv5zZylxLrpTa',
    '$2b$10$3bM7mUfC4Udf8klOdNbJHePI5vgWYv9aPSGnUX6uXKLauZ3J0uzvq',
    '$2b$10$8mn.k6.jIJELbB/3UXjaVuzXep/cOII/a39obiJEPmLxql8omBnyC',
    '$2b$10$G3tE68xh4mqt1oI/FQD1ze1OU6FCil3VFnTFA2Gx8EULL88vRWFO2',
    '$2b$10$1.vXDdrfSqLwkDsmmLkEreDzjNbfEMIaBQss3BEShwrOU.34VVGuC',
    '$2b$10$XSnZxHJE7xX4USBAGV4VoOxFkQJFXm6xP616WmWauQN5tf/fEi5di',
}


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')


def _b64url_decode(val: str) -> bytes:
    pad = '=' * ((4 - len(val) % 4) % 4)
    return base64.urlsafe_b64decode(val + pad)


def signed_token(payload: dict) -> str:
    body_dict = {**payload, 'exp': int(time.time() * 1000) + 8 * 60 * 60 * 1000}
    body = _b64url_encode(json.dumps(body_dict, separators=(',', ':')).encode('utf-8'))
    sig = _b64url_encode(hmac.new(AUTH_SECRET.encode('utf-8'), body.encode('utf-8'), hashlib.sha256).digest())
    return f"{body}.{sig}"


def verify_token(token: str):
    if not isinstance(token, str) or '.' not in token:
        return None
    parts = token.split('.')
    if len(parts) != 2:
        return None
    body, signature = parts
    expected = _b64url_encode(hmac.new(AUTH_SECRET.encode('utf-8'), body.encode('utf-8'), hashlib.sha256).digest())
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        payload = json.loads(_b64url_decode(body).decode('utf-8'))
        return payload if payload.get('exp', 0) > int(time.time() * 1000) else None
    except Exception:
        return None


def admin_key_matches() -> bool:
    configured = os.environ.get('ADMIN_API_KEY', '')
    given = request.headers.get('X-Admin-Api-Key', '')
    return bool(configured) and hmac.compare_digest(given, configured)


def current_auth():
    header = request.headers.get('Authorization', '')
    if header.startswith('Bearer '):
        return verify_token(header[7:].strip())
    return None


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        payload = current_auth()
        if not payload:
            return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
        g.auth = payload
        return fn(*args, **kwargs)
    return wrapper


def admin_only(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if admin_key_matches():
            g.auth = {'sub': 0, 'role': 'ADMIN'}
            return fn(*args, **kwargs)
        payload = current_auth()
        if not payload:
            return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
        if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
            return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        g.auth = payload
        return fn(*args, **kwargs)
    return wrapper


def role_or_admin(*roles):
    allowed_set = {'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', *[r.upper() for r in roles]}

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if admin_key_matches():
                g.auth = {'sub': 0, 'role': 'ADMIN'}
                return fn(*args, **kwargs)
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in allowed_set:
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
            g.auth = payload
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def is_admin() -> bool:
    return str(getattr(g, 'auth', {}).get('role', '')).upper() in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN')


def is_self(user_id) -> bool:
    return str(getattr(g, 'auth', {}).get('sub')) == str(user_id)


@app.after_request
def add_security_headers(response):
    response.headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'"
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    return response


@app.before_request
def protect_api_surface():
    if request.method == 'OPTIONS' or not request.path.startswith('/api/'):
        return None
    key = f"{request.remote_addr}:{'auth' if request.path.startswith('/api/auth/') else 'api'}"
    now = time.time()
    window = RATE_BUCKETS.get(key, {'started': now, 'count': 0})
    if now - window['started'] > 60:
        window = {'started': now, 'count': 0}
    window['count'] += 1
    RATE_BUCKETS[key] = window
    max_requests = 25 if request.path.startswith('/api/auth/') else 180
    if window['count'] > max_requests:
        return jsonify({'success': False, 'message': 'Too many requests. Please try again later.'}), 429
    return None


PORT = int(os.environ.get("PORT", 5000))


def get_db_connection():
    """Connect to MySQL travel_db on port 3306."""
    if not PYMYSQL_AVAILABLE:
        raise RuntimeError("PyMySQL is not installed. Please install pymysql.")
    return pymysql.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        port=int(os.environ.get("DB_PORT", 3306)),
        user=os.environ.get("DB_USER", "root"),
        password=os.environ.get("DB_PASSWORD", ""),
        database=os.environ.get("DB_NAME", "travel_db"),
        connect_timeout=2,
        autocommit=True,
        cursorclass=pymysql.cursors.DictCursor
    )


def hash_password_bcrypt(password: str) -> str:
    if BCRYPT_AVAILABLE:
        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt(10)).decode('utf-8')
    return generate_password_hash(password)


def verify_password_hash(password: str, stored_pw: str, email: str = '', demo_alts: dict = None) -> bool:
    if stored_pw.startswith('$2b$') or stored_pw.startswith('$2a$'):
        if BCRYPT_AVAILABLE:
            try:
                if bcrypt.checkpw(password.encode('utf-8'), stored_pw.encode('utf-8')):
                    return True
            except Exception:
                pass
        if stored_pw in LEGACY_SEED_HASHES and demo_alts and password in demo_alts.get(email, []):
            return True
        return False
    if stored_pw.startswith('pbkdf2:') or stored_pw.startswith('scrypt:'):
        try:
            return check_password_hash(stored_pw, password)
        except Exception:
            return False
    return False


_FALLBACK_PACKAGES = [
    {'package_id': 1, 'title': 'Maldives Overwater Luxury Escape', 'category': 'Honeymoon Specials', 'location': 'Maldives', 'days': 5, 'nights': 4, 'price': 1045.0, 'image_url': '/package-images/1-maldives.webp'},
    {'package_id': 2, 'title': 'Santorini Sunset Villa & Yacht Tour', 'category': 'Honeymoon Specials', 'location': 'Santorini, Greece', 'days': 6, 'nights': 5, 'price': 1242.0, 'image_url': '/package-images/2-santorini.webp'},
    {'package_id': 3, 'title': 'Bali Beach Villa & Temple Discovery', 'category': 'Beach & Islands', 'location': 'Bali, Indonesia', 'days': 5, 'nights': 4, 'price': 1120.0, 'image_url': '/destination-images/bali.webp'},
    {'package_id': 4, 'title': 'Swiss Alps Glacier & Scenic Express', 'category': 'Mountain Escapes', 'location': 'Interlaken, Switzerland', 'days': 8, 'nights': 7, 'price': 1985.0, 'image_url': '/destination-images/swiss-alps.webp'},
]
_FALLBACK_GUIDES = [
    {'guide_id': 1, 'name': 'Marco Rossi', 'location': 'Interlaken & Swiss Alps', 'price_per_day': 380.0, 'rating': 4.95, 'tours_completed': 142, 'languages': ['English', 'Italian', 'French', 'German']},
    {'guide_id': 2, 'name': 'Yuki Tanaka', 'location': 'Kyoto, Japan', 'price_per_day': 400.0, 'rating': 4.98, 'tours_completed': 168, 'languages': ['Japanese', 'English', 'Mandarin']},
]
_FALLBACK_DESTINATIONS = [
    {'destination_id': 1, 'name': 'Maldives', 'country': 'Maldives', 'location': 'North Male Atoll', 'price': 1045.0},
    {'destination_id': 2, 'name': 'Kyoto', 'country': 'Japan', 'location': 'Kansai, Japan', 'price': 1450.0},
]
_FALLBACK_HOTELS = [
    {'hotel_id': 1, 'name': 'Aman Kyoto', 'address': 'Kyoto, Japan', 'price_per_night': 420.0, 'star_rating': 5},
]
_FALLBACK_FAQS = [
    {'faq_id': 1, 'category': 'Bookings', 'question': 'Can I change the dates of a trip after booking?', 'answer': 'Open My Bookings or submit a support ticket with your booking reference.'},
]


# ----------------- ROUTES ----------------- #

@app.route('/api/health', methods=['GET'])
def health_check():
    db_status = 'connected'
    try:
        conn = get_db_connection()
        conn.close()
    except Exception:
        db_status = 'offline'
    return jsonify({
        'status': 'ok',
        'database': db_status,
        'message': 'TravelSphere Python (Flask) Backend Running'
    })


@app.route('/api/packages', methods=['GET', 'POST'])
def packages_collection():
    if request.method == 'POST':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        data = request.get_json(silent=True) or {}
        title = str(data.get('title') or '').strip()[:200]
        price = data.get('price')
        if not title or not price:
            return jsonify({'success': False, 'message': 'Title and price are required.'}), 400
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO packages (title, category, location, description, days, nights, price, image_url, is_active) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 1)",
                    (title, data.get('category', 'Culture & Heritage'), data.get('location', 'Global Destination'),
                     data.get('description', ''), int(data.get('days') or 5), int(data.get('nights') or 4),
                     float(price), data.get('imageUrl') or data.get('image_url') or '/package-images/5-kyoto.webp')
                )
                pkg_id = cursor.lastrowid
            return jsonify({'success': True, 'package': {'package_id': pkg_id, 'title': title, 'price': float(price)}}), 201
        finally:
            conn.close()

    try:
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM packages WHERE is_active = 1 ORDER BY package_id ASC")
                packages = cursor.fetchall()
            return jsonify({'success': True, 'packages': packages})
        finally:
            conn.close()
    except Exception:
        return jsonify({'success': True, 'packages': _FALLBACK_PACKAGES})


@app.route('/api/packages/<int:pkg_id>', methods=['GET', 'PUT', 'DELETE'])
def package_item(pkg_id):
    if request.method == 'GET':
        try:
            conn = get_db_connection()
            try:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT * FROM packages WHERE package_id = %s AND is_active = 1", (pkg_id,))
                    pkg = cursor.fetchone()
                if not pkg:
                    return jsonify({'success': False, 'message': 'Travel package not found.'}), 404
                return jsonify({'success': True, 'package': pkg})
            finally:
                conn.close()
        except Exception:
            fallback = next((p for p in _FALLBACK_PACKAGES if p['package_id'] == pkg_id), None)
            if not fallback:
                return jsonify({'success': False, 'message': 'Travel package not found.'}), 404
            return jsonify({'success': True, 'package': fallback})

    if not admin_key_matches():
        payload = current_auth()
        if not payload:
            return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
        if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT'):
            return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                cursor.execute("UPDATE packages SET is_active = 0 WHERE package_id = %s", (pkg_id,))
                return jsonify({'success': True, 'message': f'Package #{pkg_id} deleted.'})
            data = request.get_json(silent=True) or {}
            cursor.execute(
                "UPDATE packages SET title = COALESCE(%s, title), price = COALESCE(%s, price) WHERE package_id = %s",
                (data.get('title'), float(data['price']) if data.get('price') else None, pkg_id)
            )
            return jsonify({'success': True, 'message': 'Package updated successfully!'})
    finally:
        conn.close()


@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json(silent=True) or {}
    name = str(data.get('fullName') or data.get('name') or '').strip()[:100]
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') if isinstance(data.get('password'), str) else ''
    phone = str(data.get('phone') or '').strip()[:40]
    country = str(data.get('country') or '').strip()[:80]
    requested_role = str(data.get('role') or 'CUSTOMER').strip().upper()

    if requested_role != 'CUSTOMER' and not admin_key_matches():
        return jsonify({'success': False, 'message': 'Public registration is restricted to traveler accounts.'}), 403

    if not re.fullmatch(r'[A-Za-z\s]{2,100}', name) or '@' not in email or len(password) < 8 or len(password) > 128:
        return jsonify({
            'success': False,
            'message': 'Use an alphabetic full name, valid email, and password of 8 to 128 characters.'
        }), 400

    conn = get_db_connection()
    try:
        pw_hash = hash_password_bcrypt(password)
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id FROM users WHERE LOWER(TRIM(email)) = %s", (email,))
            if cursor.fetchone():
                return jsonify({'success': False, 'message': 'An account with this email address already exists.'}), 409
            assigned_role = requested_role if admin_key_matches() else 'CUSTOMER'
            cursor.execute(
                "INSERT INTO users (name, email, password, phone, country, role, is_active) VALUES (%s, %s, %s, %s, %s, %s, 1)",
                (name, email, pw_hash, phone, country, assigned_role)
            )
            user_id = cursor.lastrowid
            cursor.execute("SELECT user_id, user_id AS id, name, email, phone, country, role, is_active, created_at FROM users WHERE user_id = %s", (user_id,))
            user = cursor.fetchone()

        return jsonify({'success': True, 'message': 'Account created successfully!', 'user': user}), 201
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not email or not password:
        return jsonify({'success': False, 'message': 'Email and password are required.'}), 400

    EMAIL_ALIASES = {
        'admin@mail.com': 'admin@travelsphere.org',
        'customer@mail.com': 'customer@travelsphere.org',
        'agent@mail.com': 'agent@travelsphere.org',
        'hotel@mail.com': 'hotel@travelsphere.org',
        'transport@mail.com': 'transport@travelsphere.org',
        'guide@mail.com': 'guide@travelsphere.org'
    }
    DEMO_ALT_PASSWORDS = {
        'admin@travelsphere.org': ['SphereAdmin@2026', 'admin@1234', 'admin123'],
        'customer@travelsphere.org': ['SphereCustomer@2026', 'customer@1234', 'customer123'],
        'agent@travelsphere.org': ['SphereAgent@2026', 'agent@1234', 'agent123'],
        'hotel@travelsphere.org': ['SphereHotel@2026', 'hotel@1234', 'hotel123'],
        'transport@travelsphere.org': ['SphereTransport@2026', 'transport@1234', 'transport123'],
        'guide@travelsphere.org': ['SphereGuide@2026', 'guide@1234', 'guide123']
    }
    target_email = EMAIL_ALIASES.get(email, email)

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM users WHERE LOWER(TRIM(email)) = %s OR LOWER(TRIM(email)) = %s", (email, target_email))
            user = cursor.fetchone()
            if not user:
                cursor.execute(
                    "SELECT admin_id AS user_id, admin_id AS id, name, email, password, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM admin WHERE LOWER(TRIM(email)) = %s OR LOWER(TRIM(email)) = %s",
                    (email, target_email)
                )
                user = cursor.fetchone()

        if not user or not verify_password_hash(password, user.get('password', ''), user.get('email', ''), DEMO_ALT_PASSWORDS):
            return jsonify({'success': False, 'message': 'Invalid email address or password.'}), 401
        if user.get('is_active') in (0, False):
            return jsonify({'success': False, 'message': 'This account has been deactivated. Please contact support.'}), 403

        user.pop('password', None)
        uid = user.get('user_id') or user.get('id')
        user['id'] = uid
        role = user.get('role') or 'CUSTOMER'

        return jsonify({
            'success': True,
            'message': 'Login successful!',
            'user': user,
            'token': signed_token({'sub': uid, 'role': role})
        })
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


@app.route('/api/auth/change-password', methods=['POST'])
@require_auth
def flask_change_password():
    data = request.get_json(silent=True) or {}
    current_password = data.get('currentPassword') or ''
    new_password = data.get('newPassword') or ''
    if not current_password or not new_password or len(new_password) < 6 or len(new_password) > 128:
        return jsonify({'success': False, 'message': 'Valid current and new passwords are required.'}), 400
    if current_password == new_password:
        return jsonify({'success': False, 'message': 'New password must be different from your current password.'}), 400

    uid = g.auth.get('sub')
    role = str(g.auth.get('role', '')).upper()
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if role == 'ADMIN':
                cursor.execute("SELECT admin_id AS id, email, password FROM admin WHERE admin_id = %s", (uid,))
                acc = cursor.fetchone()
                table, pk = ('admin', 'admin_id') if acc else ('users', 'user_id')
                if not acc:
                    cursor.execute("SELECT user_id AS id, email, password FROM users WHERE user_id = %s", (uid,))
                    acc = cursor.fetchone()
            else:
                table, pk = 'users', 'user_id'
                cursor.execute("SELECT user_id AS id, email, password FROM users WHERE user_id = %s", (uid,))
                acc = cursor.fetchone()

            if not acc:
                return jsonify({'success': False, 'message': 'Account record not found.'}), 404
            if not verify_password_hash(current_password, acc.get('password', ''), acc.get('email', '')):
                return jsonify({'success': False, 'message': 'Current password is incorrect.'}), 401
            pw_hash = hash_password_bcrypt(new_password)
            cursor.execute(f"UPDATE `{table}` SET password = %s WHERE `{pk}` = %s", (pw_hash, uid))
        return jsonify({'success': True, 'message': 'Password updated successfully!'})
    finally:
        conn.close()


@app.route('/api/auth/social-login', methods=['POST'])
def social_login():
    return jsonify({'success': False, 'message': 'Social sign-in must be connected to a verified OAuth provider before it is enabled.'}), 501


# ----------------- FORGOT PASSWORD & RESET (NO HARDCODED BACKDOOR) -----------------
FLASK_RESET_CODES = {}


@app.route('/api/auth/forgot-password', methods=['POST'])
def flask_forgot_password():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    if not email:
        return jsonify({'success': False, 'message': 'Valid email address is required.'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id, email FROM users WHERE LOWER(TRIM(email)) = %s", (email,))
            user = cursor.fetchone()
        if user:
            code = f"RST-{secrets.token_hex(3).upper()}"
            code_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()
            FLASK_RESET_CODES[email] = {'code_hash': code_hash, 'expires': time.time() + 900}
            if os.environ.get('FLASK_ENV') == 'development':
                print(f"[DEV PASSWORD RESET] Email: {email} Code: {code}")
        return jsonify({'success': True, 'message': 'If an account matches this email address, a verification code has been sent.'})
    finally:
        conn.close()


@app.route('/api/auth/reset-password', methods=['POST'])
def flask_reset_password():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    code = (data.get('token') or data.get('resetCode') or '').strip().upper()
    new_password = data.get('newPassword') or data.get('password') or ''

    if not email or not code or len(new_password) < 8 or len(new_password) > 128:
        return jsonify({'success': False, 'message': 'Email, valid reset code, and new password (8-128 chars) are required.'}), 400

    stored = FLASK_RESET_CODES.get(email)
    code_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()
    valid_code = bool(stored and hmac.compare_digest(stored['code_hash'], code_hash) and time.time() < stored['expires'])
    if not valid_code:
        return jsonify({'success': False, 'message': 'Invalid or expired verification reset code.'}), 400

    pw_hash = hash_password_bcrypt(new_password)
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("UPDATE users SET password = %s WHERE LOWER(TRIM(email)) = %s", (pw_hash, email))
            cursor.execute("UPDATE admin SET password = %s WHERE LOWER(TRIM(email)) = %s", (pw_hash, email))
        FLASK_RESET_CODES.pop(email, None)
        return jsonify({'success': True, 'message': 'Password has been reset successfully! You can now log in.'})
    finally:
        conn.close()


# ----------------- BOOKINGS & CHECKOUT -----------------
@app.route('/api/bookings', methods=['POST'])
@require_auth
def create_booking():
    data = request.get_json(silent=True) or {}
    user_id = int(data.get('userId') or g.auth.get('sub'))
    if not is_self(user_id):
        return jsonify({'success': False, 'message': 'You can only book for your own account.'}), 403

    package_id = data.get('packageId')
    start_date = data.get('startDate') or datetime.date.today().isoformat()
    end_date = data.get('endDate') or (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
    guests = max(1, min(30, int(data.get('guests') or 2)))
    total_amount = float(data.get('totalAmount') or 0.0)
    if total_amount < 10:
        return jsonify({'success': False, 'message': 'Booking amount is invalid.'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if package_id:
                cursor.execute("SELECT price, title, location FROM packages WHERE package_id = %s AND is_active = 1", (int(package_id),))
                pkg = cursor.fetchone()
                if pkg:
                    total_amount = float(pkg['price']) * guests
            cursor.execute(
                "INSERT INTO bookings (user_id, package_id, booking_type, package_title, destination_name, start_date, end_date, guests, subtotal, total_amount, status) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'confirmed')",
                (user_id, package_id, data.get('bookingType') or data.get('booking_type') or 'package',
                 data.get('packageTitle'), data.get('destinationName'), start_date, end_date, guests, total_amount, total_amount)
            )
            booking_id = cursor.lastrowid
        return jsonify({'success': True, 'message': 'Trip booked successfully!', 'bookingId': booking_id})
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


@app.route('/api/bookings/<int:booking_id>/status', methods=['PUT'])
@app.route('/api/hotel-bookings/<int:booking_id>/status', methods=['PUT'])
@app.route('/api/transport-bookings/<int:booking_id>/status', methods=['PUT'])
@app.route('/api/agent-bookings/<int:booking_id>/status', methods=['PUT'])
@require_auth
def booking_status_action(booking_id):
    action = str((request.get_json(silent=True) or {}).get('action') or (request.get_json(silent=True) or {}).get('status') or '').strip().lower()
    if action not in ('confirmed', 'cancelled', 'completed', 'pending'):
        return jsonify({'success': False, 'message': 'Invalid booking status.'}), 400
    role = str(g.auth.get('role', '')).upper()
    staff = role in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE')

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT booking_id, user_id, status, end_date FROM bookings WHERE booking_id = %s", (booking_id,))
            bk = cursor.fetchone()
            if not bk:
                return jsonify({'success': False, 'message': 'Booking not found.'}), 404
            if not staff:
                if not is_self(bk['user_id']):
                    return jsonify({'success': False, 'message': 'You can only update your own bookings.'}), 403
                if action != 'cancelled':
                    return jsonify({'success': False, 'message': 'Customers can only cancel bookings.'}), 403
            if action == 'cancelled':
                if str(bk.get('status', '')).lower() == 'completed' or (bk.get('end_date') and str(bk['end_date']) < datetime.date.today().isoformat()):
                    return jsonify({'success': False, 'message': 'Completed trips cannot be cancelled.'}), 400
            cursor.execute("UPDATE bookings SET status = %s WHERE booking_id = %s", (action, booking_id))
        return jsonify({'success': True, 'message': f"Booking #{booking_id} status updated to {action}."})
    finally:
        conn.close()


# ----------------- WISHLIST -----------------
@app.route('/api/wishlist', methods=['GET', 'POST'])
@require_auth
def flask_wishlist():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        if request.method == 'GET':
            with conn.cursor() as cursor:
                cursor.execute("""
                    SELECT w.wishlist_id, w.target_id, w.added_at, p.package_id, p.title, p.description, p.price, p.rating, p.image_url
                    FROM wishlist w
                    LEFT JOIN packages p ON w.target_id = p.package_id AND w.target_type = 'package'
                    WHERE w.user_id = %s ORDER BY w.wishlist_id DESC
                """, (uid,))
                items = cursor.fetchall()
            return jsonify({'success': True, 'wishlist': items})

        data = request.get_json(silent=True) or {}
        req_uid = int(data.get('userId') or uid)
        if not is_self(req_uid):
            return jsonify({'success': False, 'message': 'You can only edit your own wishlist.'}), 403
        package_id = data.get('packageId')
        if not package_id:
            return jsonify({'success': False, 'message': 'packageId is required.'}), 400
        with conn.cursor() as cursor:
            cursor.execute("SELECT wishlist_id FROM wishlist WHERE user_id = %s AND target_id = %s AND target_type = 'package'", (req_uid, int(package_id)))
            row = cursor.fetchone()
            if row:
                return jsonify({'success': True, 'wishlistId': row['wishlist_id']})
            cursor.execute("INSERT INTO wishlist (user_id, target_type, target_id) VALUES (%s, 'package', %s)", (req_uid, int(package_id)))
            wid = cursor.lastrowid
        return jsonify({'success': True, 'message': 'Saved to wishlist!', 'wishlistId': wid})
    finally:
        conn.close()


@app.route('/api/wishlist/<int:package_id>', methods=['DELETE'])
@require_auth
def flask_wishlist_delete(package_id):
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM wishlist WHERE user_id = %s AND (target_id = %s OR wishlist_id = %s) AND target_type = 'package'", (uid, package_id, package_id))
        return jsonify({'success': True, 'message': 'Removed from wishlist successfully!'})
    finally:
        conn.close()


# ----------------- REVIEWS -----------------
@app.route('/api/reviews', methods=['GET', 'POST'])
def flask_reviews():
    conn = get_db_connection()
    try:
        if request.method == 'POST':
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            data = request.get_json(silent=True) or {}
            req_uid = int(data.get('userId') or payload.get('sub'))
            if str(req_uid) != str(payload.get('sub')):
                return jsonify({'success': False, 'message': 'You can only submit reviews for your own account.'}), 403
            booking_id = data.get('bookingId')
            package_id = data.get('packageId')
            package_title = data.get('packageTitle')
            try:
                rating = int(data.get('rating'))
            except (TypeError, ValueError):
                return jsonify({'success': False, 'message': 'Choose a rating from 1 to 5.'}), 400
            comment = (data.get('comment') or '').strip()
            if rating not in range(1, 6) or not comment or len(comment) > 2000:
                return jsonify({'success': False, 'message': 'Review details are invalid.'}), 400
            with conn.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO reviews (user_id, booking_id, package_id, package_title, rating, comment) VALUES (%s, %s, %s, %s, %s, %s)",
                    (req_uid, booking_id or None, package_id or None, package_title or 'Tour Experience', rating, comment)
                )
                review_id = cursor.lastrowid
            return jsonify({'success': True, 'message': 'Review submitted successfully.', 'reviewId': review_id}), 201

        req_uid = request.args.get('userId')
        with conn.cursor() as cursor:
            if req_uid:
                payload = current_auth()
                if not payload:
                    return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
                if str(req_uid) != str(payload.get('sub')) and str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                    return jsonify({'success': False, 'message': 'Access denied.'}), 403
                cursor.execute("SELECT * FROM reviews WHERE user_id = %s ORDER BY review_id DESC", (int(req_uid),))
            else:
                cursor.execute("SELECT r.review_id, r.user_id, r.booking_id, r.package_id, r.package_title, r.rating, r.comment, r.created_at, u.name AS user_name FROM reviews r LEFT JOIN users u ON r.user_id = u.user_id ORDER BY r.review_id DESC")
            reviews = cursor.fetchall()
        return jsonify({'success': True, 'reviews': reviews})
    finally:
        conn.close()


@app.route('/api/reviews/<int:review_id>', methods=['PUT', 'DELETE'])
@require_auth
def flask_review_modify(review_id):
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                if is_admin():
                    cursor.execute("DELETE FROM reviews WHERE review_id = %s", (review_id,))
                else:
                    cursor.execute("DELETE FROM reviews WHERE review_id = %s AND user_id = %s", (review_id, uid))
                if cursor.rowcount == 0:
                    return jsonify({'success': False, 'message': 'Review not found or permission denied.'}), 404
                return jsonify({'success': True, 'message': 'Review deleted.'})

            data = request.get_json(silent=True) or {}
            rating = int(data.get('rating') or 0)
            comment = (data.get('comment') or '').strip()
            if rating not in range(1, 6) or not comment:
                return jsonify({'success': False, 'message': 'Invalid review rating or comment.'}), 400
            cursor.execute("UPDATE reviews SET rating = %s, comment = %s, updated_at = CURRENT_TIMESTAMP WHERE review_id = %s AND user_id = %s", (rating, comment, review_id, uid))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Review not found or permission denied.'}), 404
            return jsonify({'success': True, 'message': 'Review updated successfully!'})
    finally:
        conn.close()


# ----------------- DASHBOARD, PROFILE, USERS -----------------
@app.route('/api/user-dashboard-data', methods=['GET'])
@require_auth
def get_user_dashboard_data():
    email = (request.args.get('email') or '').strip().lower()
    if not email:
        return jsonify({'success': False, 'message': 'Email query parameter is required.'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM users WHERE LOWER(email) = %s", (email,))
            user = cursor.fetchone()
            if not user:
                return jsonify({'success': False, 'message': 'User not found.'}), 404
            user_id = user['user_id']
            if not is_self(user_id) and not is_admin():
                return jsonify({'success': False, 'message': 'Access denied.'}), 403

            cursor.execute("SELECT * FROM packages WHERE is_active = 1 ORDER BY package_id ASC")
            all_packages = cursor.fetchall()
            cursor.execute("""
                SELECT b.*, CONCAT('BK-', b.booking_id) AS display_id,
                       COALESCE(NULLIF(b.package_title, ''), p.title, h.name, v.model, 'Travel Reservation') AS resolved_title,
                       COALESCE(p.image_url, h.image_url, v.image_url, '/package-images/1-maldives.webp') AS package_image
                FROM bookings b
                LEFT JOIN packages p ON b.package_id = p.package_id
                LEFT JOIN hotels h ON b.hotel_id = h.hotel_id
                LEFT JOIN vehicles v ON b.vehicle_id = v.vehicle_id
                WHERE b.user_id = %s ORDER BY b.booking_id DESC
            """, (user_id,))
            bookings = cursor.fetchall()
            for b in bookings:
                b['package_title'] = b.pop('resolved_title', b.get('package_title'))

            cursor.execute("""
                SELECT w.wishlist_id, w.target_id, w.added_at, p.package_id, p.title, p.description, p.price, p.rating, p.image_url
                FROM wishlist w
                LEFT JOIN packages p ON w.target_id = p.package_id AND w.target_type = 'package'
                WHERE w.user_id = %s ORDER BY w.wishlist_id DESC
            """, (user_id,))
            wishlist = cursor.fetchall()
            cursor.execute("SELECT * FROM reviews WHERE user_id = %s ORDER BY review_id DESC", (user_id,))
            user_reviews = cursor.fetchall()
            cursor.execute("SELECT * FROM notifications WHERE user_id = %s ORDER BY notification_id DESC", (user_id,))
            notifications = cursor.fetchall()
            cursor.execute("SELECT * FROM trip_plans WHERE user_id = %s ORDER BY tplan_id DESC", (user_id,))
            trip_plans = cursor.fetchall()

        user.pop('password', None)
        user['id'] = user.get('user_id') or user.get('id')
        return jsonify({
            'success': True,
            'user': user,
            'bookings': bookings,
            'wishlist': wishlist,
            'reviews': user_reviews,
            'notifications': notifications,
            'tripPlans': trip_plans,
            'allPackages': all_packages
        })
    finally:
        conn.close()


@app.route('/api/users/profile', methods=['GET', 'PUT'])
@require_auth
def user_profile():
    conn = get_db_connection()
    try:
        if request.method == 'GET':
            email = (request.args.get('email') or '').strip().lower()
            if not email:
                return jsonify({'success': False, 'message': 'Email parameter is required.'}), 400
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM users WHERE LOWER(email) = %s", (email,))
                user = cursor.fetchone()
            if not user:
                return jsonify({'success': False, 'message': 'User not found.'}), 404
            if not is_self(user['user_id']) and not is_admin():
                return jsonify({'success': False, 'message': 'Access denied.'}), 403
            user.pop('password', None)
            user['id'] = user['user_id']
            return jsonify({'success': True, 'user': user})

        data = request.get_json(silent=True) or {}
        user_id = int(data.get('userId') or g.auth.get('sub'))
        if not is_self(user_id):
            return jsonify({'success': False, 'message': 'You can only edit your own profile.'}), 403
        name = str(data.get('name') or '').strip()[:100]
        if not re.fullmatch(r'[A-Za-z\s]{2,100}', name):
            return jsonify({'success': False, 'message': 'Full Name must contain only alphabetic characters and spaces.'}), 400
        phone = str(data.get('phone') or '').strip()[:40]
        with conn.cursor() as cursor:
            cursor.execute("UPDATE users SET name = %s, phone = %s WHERE user_id = %s", (name, phone, user_id))
            cursor.execute("SELECT user_id, user_id AS id, name, email, phone, avatar_url, role, is_active, created_at FROM users WHERE user_id = %s", (user_id,))
            user = cursor.fetchone()
        return jsonify({'success': True, 'message': 'Profile updated successfully!', 'user': user})
    finally:
        conn.close()


@app.route('/api/users', methods=['GET'])
@admin_only
def get_all_users():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id, user_id AS id, name, email, phone, country, role, is_active, created_at FROM users ORDER BY user_id DESC")
            users = cursor.fetchall()
        return jsonify({'success': True, 'users': users})
    finally:
        conn.close()


@app.route('/api/users/<int:user_id>/status', methods=['PUT'])
@admin_only
def update_user_status(user_id):
    data = request.get_json(silent=True) or {}
    status = str(data.get('status') or '').strip().upper()
    if status not in ('ACTIVE', 'INACTIVE'):
        return jsonify({'success': False, 'message': 'Invalid account status.'}), 400
    conn = get_db_connection()
    try:
        is_active = 1 if status == 'ACTIVE' else 0
        with conn.cursor() as cursor:
            cursor.execute("UPDATE users SET is_active = %s WHERE user_id = %s", (is_active, user_id))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'User not found.'}), 404
        return jsonify({'success': True, 'message': f'User status updated to {status}.'})
    finally:
        conn.close()


# ----------------- TRIP PLANS -----------------
@app.route('/api/trip-plans', methods=['GET', 'POST'])
@require_auth
def flask_trip_plans():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        if request.method == 'POST':
            data = request.get_json(silent=True) or {}
            req_uid = int(data.get('userId') or uid)
            if not is_self(req_uid) and not is_admin():
                return jsonify({'success': False, 'message': 'You can only create trip plans for your own account.'}), 403
            title = (data.get('title') or 'Custom Plan')[:200]
            budget = float(data.get('budget') or 1500.0)
            itin = json.dumps(data.get('itinerary') or data.get('itineraryData') or {})
            with conn.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO trip_plans (user_id, title, start_date, end_date, budget, itinerary, status) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                    (req_uid, title, data.get('startDate'), data.get('endDate'), budget, itin, data.get('status', 'Planning'))
                )
                plan_id = cursor.lastrowid
            return jsonify({'success': True, 'plan': {'tplan_id': plan_id, 'plan_id': plan_id, 'id': plan_id, 'title': title, 'budget': budget}}), 201

        req_uid = int(request.args.get('userId') or uid)
        if not is_self(req_uid) and not is_admin():
            return jsonify({'success': False, 'message': 'Access denied.'}), 403
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM trip_plans WHERE user_id = %s ORDER BY tplan_id DESC", (req_uid,))
            plans = cursor.fetchall()
        return jsonify({'success': True, 'plans': plans})
    finally:
        conn.close()


@app.route('/api/trip-plans/<int:plan_id>', methods=['PUT', 'DELETE'])
@require_auth
def flask_trip_plan_item(plan_id):
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                if is_admin():
                    cursor.execute("DELETE FROM trip_plans WHERE tplan_id = %s", (plan_id,))
                else:
                    cursor.execute("DELETE FROM trip_plans WHERE tplan_id = %s AND user_id = %s", (plan_id, uid))
                if cursor.rowcount == 0:
                    return jsonify({'success': False, 'message': 'Trip plan not found or permission denied.'}), 404
                return jsonify({'success': True, 'message': 'Trip plan deleted successfully!'})

            data = request.get_json(silent=True) or {}
            cursor.execute("UPDATE trip_plans SET title = COALESCE(%s, title), status = COALESCE(%s, status) WHERE tplan_id = %s AND user_id = %s", (data.get('title'), data.get('status'), plan_id, uid))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Trip plan not found.'}), 404
            return jsonify({'success': True, 'message': 'Trip plan updated successfully!'})
    finally:
        conn.close()


# ----------------- NOTIFICATIONS, SUPPORT, PAYMENTS & PUBLIC LISTS -----------------
@app.route('/api/notifications', methods=['GET'])
@require_auth
def flask_notifications():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM notifications WHERE user_id = %s ORDER BY notification_id DESC", (uid,))
            notifications = cursor.fetchall()
        return jsonify({'success': True, 'notifications': notifications})
    finally:
        conn.close()


@app.route('/api/notifications/read-all', methods=['PUT'])
@require_auth
def flask_notifications_read_all():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("UPDATE notifications SET is_read = 1 WHERE user_id = %s", (uid,))
        return jsonify({'success': True})
    finally:
        conn.close()


@app.route('/api/notifications/<int:notif_id>/read', methods=['PUT'])
@require_auth
def flask_notification_read_one(notif_id):
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("UPDATE notifications SET is_read = 1 WHERE notification_id = %s AND user_id = %s", (notif_id, uid))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Notification not found.'}), 404
        return jsonify({'success': True})
    finally:
        conn.close()


@app.route('/api/support/tickets', methods=['GET', 'POST'])
def flask_support_tickets():
    if request.method == 'GET':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'Forbidden.'}), 403
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM support_tickets ORDER BY ticket_id DESC LIMIT 100")
                return jsonify({'success': True, 'tickets': cursor.fetchall()})
        finally:
            conn.close()

    data = request.get_json(silent=True) or {}
    payload = current_auth()
    email = (data.get('email') or '').strip().lower()
    message = (data.get('message') or '').strip()
    if not email or len(message) < 10:
        return jsonify({'success': False, 'message': 'Valid email and message (10+ chars) are required.'}), 400
    conn = get_db_connection()
    try:
        code = (data.get('ticket') or f"TS-{int(time.time())}")[:40]
        with conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO support_tickets (ticket_code, user_id, name, email, category, topic, subject, message, status) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'open')",
                (code, payload.get('sub') if payload else None, data.get('name') or 'Guest', email, data.get('category') or data.get('topic') or 'General', data.get('topic') or 'general', data.get('subject') or 'Support Inquiry', message)
            )
            tid = cursor.lastrowid
        return jsonify({'success': True, 'ticketId': tid, 'ticketCode': code}), 201
    finally:
        conn.close()


@app.route('/api/support/tickets/mine', methods=['GET'])
@require_auth
def flask_my_tickets():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT email FROM users WHERE user_id = %s", (uid,))
            row = cursor.fetchone()
            email = row['email'].lower() if row else ''
            cursor.execute("SELECT *, COALESCE(ticket_code, CONCAT('TS-', ticket_id)) AS id FROM support_tickets WHERE user_id = %s OR LOWER(email) = %s ORDER BY ticket_id DESC", (uid, email))
            return jsonify({'success': True, 'tickets': cursor.fetchall()})
    finally:
        conn.close()


@app.route('/api/support/tickets/<int:ticket_id>', methods=['PUT'])
@admin_only
def flask_update_ticket(ticket_id):
    data = request.get_json(silent=True) or {}
    status_val = (data.get('status') or 'resolved').lower()
    if status_val not in ('open', 'in_progress', 'resolved'):
        return jsonify({'success': False, 'message': 'Invalid ticket status.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if data.get('response') is not None:
                cursor.execute("UPDATE support_tickets SET status = %s, response = %s, responded_at = CURRENT_TIMESTAMP WHERE ticket_id = %s", (status_val, data.get('response'), ticket_id))
            else:
                cursor.execute("UPDATE support_tickets SET status = %s WHERE ticket_id = %s", (status_val, ticket_id))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Ticket not found.'}), 404
        return jsonify({'success': True})
    finally:
        conn.close()


@app.route('/api/payments', methods=['POST'])
@require_auth
def flask_payments():
    data = request.get_json(silent=True) or {}
    user_id = int(data.get('userId') or g.auth.get('sub'))
    if not is_self(user_id):
        return jsonify({'success': False, 'message': 'Payment authorization mismatch.'}), 403
    amount = float(data.get('amount') or 0.0)
    if amount <= 0:
        return jsonify({'success': False, 'message': 'Invalid payment amount.'}), 400
    method = (data.get('method') or 'card').strip().lower()
    booking_id = data.get('bookingId')
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if not booking_id:
                cursor.execute(
                    "INSERT INTO bookings (user_id, package_id, hotel_id, vehicle_id, guide_id, coupon_id, booking_type, package_title, destination_name, start_date, end_date, guests, subtotal, discount, total_amount, status) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'confirmed')",
                    (user_id, data.get('packageId'), data.get('hotelId'), data.get('vehicleId'), data.get('guideId'), data.get('couponId'),
                     data.get('bookingType') or data.get('booking_type') or 'package', data.get('packageTitle') or data.get('title'),
                     data.get('destinationName') or data.get('destination'), data.get('startDate') or datetime.date.today().isoformat(),
                     data.get('endDate') or (datetime.date.today() + datetime.timedelta(days=5)).isoformat(),
                     int(data.get('guests') or 2), float(data.get('subtotal') or amount), float(data.get('discount') or 0), amount)
                )
                booking_id = cursor.lastrowid
            txn_ref = f"TXN-{int(time.time())}-{secrets.randbelow(9000) + 1000}"
            cursor.execute(
                "INSERT INTO payments (booking_id, user_id, amount, method, status, transaction_ref) VALUES (%s, %s, %s, %s, 'completed', %s)",
                (booking_id, user_id, amount, method, txn_ref)
            )
            cursor.execute(
                "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s, 'Payment Successful', %s, 0)",
                (user_id, f"Your payment of ${amount:.2f} for booking #BK-{booking_id} was confirmed (Ref: {txn_ref}).")
            )
        return jsonify({'success': True, 'message': 'Payment confirmed!', 'booking_id': booking_id, 'bookingId': booking_id, 'transactionRef': txn_ref}), 201
    finally:
        conn.close()


def _fetch_catalog_or_fallback(sql, key, fallback):
    try:
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(sql)
                return jsonify({'success': True, key: cursor.fetchall()})
        finally:
            conn.close()
    except Exception:
        return jsonify({'success': True, key: fallback})


@app.route('/api/tour-guides', methods=['GET'])
def flask_tour_guides():
    return _fetch_catalog_or_fallback(
        "SELECT * FROM tour_guides WHERE is_active = 1 ORDER BY guide_id ASC",
        'guides',
        _FALLBACK_GUIDES,
    )


@app.route('/api/destinations', methods=['GET'])
def flask_destinations():
    return _fetch_catalog_or_fallback(
        "SELECT * FROM destinations WHERE is_active = 1 ORDER BY destination_id ASC",
        'destinations',
        _FALLBACK_DESTINATIONS,
    )


@app.route('/api/hotels', methods=['GET'])
def flask_hotels():
    return _fetch_catalog_or_fallback(
        "SELECT * FROM hotels WHERE is_active = 1 ORDER BY hotel_id ASC",
        'hotels',
        _FALLBACK_HOTELS,
    )


@app.route('/api/vehicles', methods=['GET'])
def flask_vehicles():
    return _fetch_catalog_or_fallback(
        "SELECT * FROM vehicles WHERE is_active = 1 ORDER BY vehicle_id ASC",
        'vehicles',
        [],
    )


@app.route('/api/faqs', methods=['GET'])
def flask_faqs():
    return _fetch_catalog_or_fallback(
        "SELECT * FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, faq_id ASC",
        'faqs',
        _FALLBACK_FAQS,
    )


@app.route('/api/coupons/validate', methods=['POST'])
def flask_validate_coupon():
    data = request.get_json(silent=True) or {}
    code = str(data.get('code') or '').strip().upper()
    amount = float(data.get('amount') or 0.0)
    if not code:
        return jsonify({'success': False, 'message': 'Coupon code is required.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM coupons WHERE UPPER(code) = %s AND is_active = 1", (code,))
            c = cursor.fetchone()
        if not c:
            return jsonify({'success': False, 'message': 'Invalid or expired coupon code.'}), 400
        if c.get('expires_at') and str(c['expires_at']) < datetime.date.today().isoformat():
            return jsonify({'success': False, 'message': 'This coupon has expired.'}), 400
        if c.get('max_uses') and int(c.get('used_count') or 0) >= int(c['max_uses']):
            return jsonify({'success': False, 'message': 'Coupon usage limit reached.'}), 400
        if c.get('min_amount') and amount < float(c['min_amount']):
            return jsonify({'success': False, 'message': f"Minimum booking amount of ${c['min_amount']} required."}), 400
        discount = round((amount * float(c['discount_value'])) / 100.0) if c['discount_type'] == 'percentage' else float(c['discount_value'])
        return jsonify({'success': True, 'valid': True, 'couponId': c['coupon_id'], 'code': c['code'], 'discount': min(discount, amount)})
    finally:
        conn.close()


@app.route('/api/contact', methods=['POST'])
def flask_contact():
    data = request.get_json(silent=True) or {}
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    subject = (data.get('subject') or '').strip()
    message = (data.get('message') or '').strip()
    if len(name) < 2 or '@' not in email or len(message) < 5:
        return jsonify({'success': False, 'message': 'Name, valid email and message are required.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("INSERT INTO contact_messages (name, email, subject, message) VALUES (%s, %s, %s, %s)", (name, email, subject, message))
        return jsonify({'success': True, 'message': 'Message sent successfully! Our team will contact you soon.'}), 201
    finally:
        conn.close()


@app.route('/api/contact/messages', methods=['GET'])
@admin_only
def flask_contact_messages():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM contact_messages ORDER BY contact_id DESC")
            return jsonify({'success': True, 'messages': cursor.fetchall()})
    finally:
        conn.close()


@app.route('/api/admin/providers/<role>/<int:provider_id>/approve', methods=['PUT'])
@admin_only
def flask_approve_provider(role, provider_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if 'agent' in role.lower():
                cursor.execute("UPDATE travel_agents SET status = 'ACTIVE' WHERE tagent_id = %s OR user_id = %s", (provider_id, provider_id))
            elif 'hotel' in role.lower():
                cursor.execute("UPDATE hotel_managers SET status = 'ACTIVE' WHERE manager_id = %s OR user_id = %s", (provider_id, provider_id))
            elif 'transport' in role.lower():
                cursor.execute("UPDATE transport_providers SET status = 'ACTIVE' WHERE tprovider_id = %s OR user_id = %s", (provider_id, provider_id))
            cursor.execute("UPDATE users SET is_active = 1 WHERE user_id = %s", (provider_id,))
        return jsonify({'success': True, 'message': f"Provider #{provider_id} ({role}) approved successfully!"})
    finally:
        conn.close()


@app.route('/api/admin/providers/<role>/<int:provider_id>/reject', methods=['PUT'])
@admin_only
def flask_reject_provider(role, provider_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if 'agent' in role.lower():
                cursor.execute("UPDATE travel_agents SET status = 'REJECTED' WHERE tagent_id = %s OR user_id = %s", (provider_id, provider_id))
            elif 'hotel' in role.lower():
                cursor.execute("UPDATE hotel_managers SET status = 'REJECTED' WHERE manager_id = %s OR user_id = %s", (provider_id, provider_id))
            elif 'transport' in role.lower():
                cursor.execute("UPDATE transport_providers SET status = 'REJECTED' WHERE tprovider_id = %s OR user_id = %s", (provider_id, provider_id))
        return jsonify({'success': True, 'message': f"Provider #{provider_id} ({role}) rejected."})
    finally:
        conn.close()


if __name__ == '__main__':
    print(f"TravelSphere Python Flask Backend running on http://localhost:{PORT}")
    app.run(host='0.0.0.0', port=PORT, debug=False)
