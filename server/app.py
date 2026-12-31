import os
import datetime
import hmac
import hashlib
import base64
import secrets
import time
import re
import json
import threading
import urllib.request
import urllib.parse
import urllib.error
from functools import wraps
from flask import Flask, request, jsonify, g, abort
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
IS_PRODUCTION = bool(os.environ.get('VERCEL')) or os.environ.get('FLASK_ENV', '').strip().lower() == 'production'
AUTH_SECRET = os.environ.get('AUTH_SECRET', '').strip()
if not AUTH_SECRET:
    if IS_PRODUCTION:
        raise RuntimeError("AUTH_SECRET environment variable must be set in production.")
    AUTH_SECRET = secrets.token_hex(32)
app.config['SECRET_KEY'] = AUTH_SECRET
RATE_BUCKETS = {}
_DB_TLS = threading.local()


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


ACCOUNT_KEYS = {'users': 'user_id', 'admin': 'admin_id'}


def session_version(table, uid, password_hash):
    # The salted hash changes on every password write, even on another server.
    # Only a keyed, account-specific version is included in the signed token.
    data = f'session-v1:{table}:{uid}:{password_hash}'.encode()
    return hmac.digest(AUTH_SECRET.encode(), data, 'sha256').hex()


def session_account(table, uid):
    pk = ACCOUNT_KEYS[table]
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(f"SELECT password, is_active FROM {table} WHERE {pk} = %s", (uid,))
            return cursor.fetchone()
    finally:
        conn.close()


def current_auth():
    header = request.headers.get('Authorization', '')
    payload = verify_token(header[7:].strip()) if header.startswith('Bearer ') else None
    if not payload or payload.get('account') not in ACCOUNT_KEYS or not payload.get('version'):
        return None
    table, uid = payload['account'], payload['sub']
    try:
        account = session_account(table, uid)
    except Exception:
        abort(503)
    if not account or not account['is_active']:
        return None
    expected = session_version(table, uid, account['password'])
    return payload if hmac.compare_digest(payload['version'], expected) else None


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
    if request.path.startswith('/api/'):
        response.headers['X-Request-Id'] = getattr(g, 'request_id', None) or secrets.token_hex(8)
    if request.method == 'GET' and response.status_code == 200 and 'Cache-Control' not in response.headers:
        public_catalog_prefixes = (
            '/api/packages', '/api/destinations', '/api/hotels', '/api/vehicles',
            '/api/transport', '/api/tours', '/api/guides', '/api/tour-guides',
            '/api/reviews', '/api/coupons', '/api/faqs'
        )
        # Never CDN-cache room availability checks or private endpoints
        if (request.path.startswith(public_catalog_prefixes) and not request.path.endswith('/room-types')
                and not (request.path == '/api/reviews' and request.args.get('userId'))):
            response.headers['Cache-Control'] = 'public, max-age=60, s-maxage=120, stale-while-revalidate=300'
        elif request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
    return response


@app.before_request
def protect_api_surface():
    if request.path.startswith('/api/'):
        g.request_id = secrets.token_hex(8)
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


class _PooledConn:
    """Thin wrapper around a thread-local PyMySQL connection so .close() keeps warm TLS sockets open."""
    def __init__(self, raw):
        self._raw = raw
        self._broken = False

    def cursor(self, *args, **kwargs):
        return self._raw.cursor(*args, **kwargs)

    def commit(self):
        return self._raw.commit()

    def rollback(self):
        try:
            return self._raw.rollback()
        except Exception:
            self._broken = True

    def ping(self, reconnect=True):
        return self._raw.ping(reconnect=reconnect)

    def __getattr__(self, name):
        return getattr(self._raw, name)

    def close(self):
        # Keep the connection in thread-local storage unless it looks broken.
        if self._broken or not getattr(self._raw, 'open', False):
            try:
                self._raw.close()
            except Exception:
                pass
            if getattr(_DB_TLS, 'conn', None) is self._raw:
                _DB_TLS.conn = None


def get_db_connection():
    """Connect to MySQL travel_db (reusing a healthy thread-local TLS connection across warm requests)."""
    if not PYMYSQL_AVAILABLE:
        raise RuntimeError("PyMySQL is not installed. Please install pymysql.")
    cached = getattr(_DB_TLS, 'conn', None)
    if cached is not None:
        try:
            cached.ping(reconnect=True)
            return _PooledConn(cached)
        except Exception:
            try:
                cached.close()
            except Exception:
                pass
            _DB_TLS.conn = None

    conn_kwargs = {
        "host": os.environ.get("DB_HOST", "localhost"),
        "port": int(os.environ.get("DB_PORT", 3306)),
        "user": os.environ.get("DB_USER", "root"),
        "password": os.environ.get("DB_PASSWORD", ""),
        "database": os.environ.get("DB_NAME", "travel_db"),
        "connect_timeout": 5,
        "read_timeout": 10,
        "write_timeout": 10,
        "autocommit": True,
        "cursorclass": pymysql.cursors.DictCursor,
    }
    db_ssl_ca = os.environ.get("DB_SSL_CA", "").strip()
    db_ssl = os.environ.get("DB_SSL", "").strip().lower() in ("true", "1", "yes")
    if db_ssl_ca:
        conn_kwargs["ssl"] = {"ca": db_ssl_ca}
    elif db_ssl:
        conn_kwargs["ssl"] = {}
    raw = pymysql.connect(**conn_kwargs)
    _DB_TLS.conn = raw
    return _PooledConn(raw)


def hash_password_bcrypt(password: str) -> str:
    if BCRYPT_AVAILABLE:
        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt(10)).decode('utf-8')
    return generate_password_hash(password)


def verify_password_hash(password: str, stored_pw: str) -> bool:
    if not stored_pw or not isinstance(stored_pw, str):
        return False
    if stored_pw.startswith('$2b$') or stored_pw.startswith('$2a$'):
        if BCRYPT_AVAILABLE:
            try:
                return bool(bcrypt.checkpw(password.encode('utf-8'), stored_pw.encode('utf-8')))
            except Exception:
                return False
        return False
    if stored_pw.startswith('pbkdf2:') or stored_pw.startswith('scrypt:'):
        try:
            return check_password_hash(stored_pw, password)
        except Exception:
            return False
    return False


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
@app.route('/api/tours', methods=['GET'])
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
    except Exception:
        return jsonify({'success': True, 'packages': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            where = ["is_active = 1"]
            params = []
            q = (request.args.get('q') or '').strip()[:100]
            if q:
                like = f"%{q}%"
                where.append("(title LIKE %s OR location LIKE %s OR description LIKE %s)")
                params.extend([like, like, like])
            category = (request.args.get('category') or '').strip()[:100]
            if category and category.lower() not in ('all', 'all packages'):
                where.append("LOWER(category) LIKE %s")
                params.append(f"%{category.lower()}%")
            max_price = request.args.get('maxPrice')
            if max_price:
                try:
                    where.append("price <= %s")
                    params.append(float(max_price))
                except (TypeError, ValueError):
                    pass
            sort_key = (request.args.get('sort') or '').strip().lower()
            order_by = "package_id ASC"
            if sort_key == 'price':
                order_by = "price ASC, package_id ASC"
            elif sort_key == 'price_desc':
                order_by = "price DESC, package_id ASC"
            elif sort_key == 'rating':
                order_by = "rating DESC, package_id ASC"
            cursor.execute(f"SELECT * FROM packages WHERE {' AND '.join(where)} ORDER BY {order_by}", tuple(params))
            packages = cursor.fetchall()
        return jsonify({'success': True, 'packages': packages})
    except Exception:
        return jsonify({'success': True, 'packages': [], 'offline': True})
    finally:
        conn.close()


@app.route('/api/packages/<int:pkg_id>', methods=['GET', 'PUT', 'DELETE'])
def package_item(pkg_id):
    if request.method == 'GET':
        try:
            conn = get_db_connection()
        except Exception:
            if 1 <= pkg_id <= 17 and pkg_id != 9:
                return jsonify({'success': True, 'package': None, 'offline': True})
            return jsonify({'success': False, 'message': 'Travel package not found.'}), 404
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM packages WHERE package_id = %s AND is_active = 1", (pkg_id,))
                pkg = cursor.fetchone()
            if not pkg:
                return jsonify({'success': False, 'message': 'Travel package not found.'}), 404
            return jsonify({'success': True, 'package': pkg})
        except Exception:
            if 1 <= pkg_id <= 17 and pkg_id != 9:
                return jsonify({'success': True, 'package': None, 'offline': True})
            return jsonify({'success': False, 'message': 'Travel package not found.'}), 404
        finally:
            conn.close()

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
                """UPDATE packages
                   SET title = COALESCE(%s, title),
                       category = COALESCE(%s, category),
                       location = COALESCE(%s, location),
                       description = COALESCE(%s, description),
                       days = COALESCE(%s, days),
                       nights = COALESCE(%s, nights),
                       price = COALESCE(%s, price),
                       image_url = COALESCE(%s, image_url)
                   WHERE package_id = %s""",
                (
                    data.get('title'),
                    data.get('category'),
                    data.get('location'),
                    data.get('description'),
                    int(data['days']) if data.get('days') is not None and str(data['days']) != '' else None,
                    int(data['nights']) if data.get('nights') is not None and str(data['nights']) != '' else None,
                    float(data['price']) if data.get('price') is not None and str(data['price']) != '' else None,
                    data.get('imageUrl') or data.get('image_url'),
                    pkg_id,
                )
            )
            return jsonify({'success': True, 'message': 'Package updated successfully!'})
    finally:
        conn.close()


OTP_TTL_SECONDS = 600
OTP_RESEND_COOLDOWN_SECONDS = 30
OTP_MAX_ATTEMPTS = 5


def _extract_local_phone_digits(value: str, country_code: str = '') -> str:
    digits = re.sub(r'\D', '', str(value or ''))
    dial = re.sub(r'\D', '', str(country_code or ''))
    if dial and digits.startswith(dial) and len(digits) > len(dial):
        return digits[len(dial):]
    return digits


def _canonical_otp_phone(phone: str, country_code: str = '') -> str:
    raw = str(phone or '').strip()
    digits = re.sub(r'\D', '', raw)
    dial = re.sub(r'\D', '', str(country_code or ''))
    if not digits:
        return ''
    if raw.startswith('+'):
        return f'+{digits}'
    if dial:
        if digits.startswith(dial) and 7 <= (len(digits) - len(dial)) <= 15:
            return f'+{digits}'
        return f'+{dial}{digits}'
    return digits


def _format_display_phone(phone: str, country_code: str = '') -> str:
    raw = str(phone or '').strip()
    local_digits = _extract_local_phone_digits(raw, country_code)
    dial = str(country_code or '').strip()
    if dial:
        dial_digits = re.sub(r'\D', '', dial)
        clean_dial = dial if dial.startswith('+') else f'+{dial_digits}'
        return f"{clean_dial} {local_digits}"
    return raw


def _validate_registration_phone(phone: str, country_code: str = '') -> bool:
    raw = str(phone or '').strip()
    if not raw or not re.fullmatch(r'[+\d()\s-]{7,40}', raw):
        return False
    local_digits = _extract_local_phone_digits(raw, country_code)
    return 7 <= len(local_digits) <= 15


def _hash_registration_otp(email: str, canonical_phone: str, otp: str) -> str:
    msg = f"reg-otp:{email.strip().lower()}:{canonical_phone}:{str(otp).strip()}".encode('utf-8')
    return hmac.new(AUTH_SECRET.encode('utf-8'), msg, hashlib.sha256).hexdigest()


def _ensure_registration_otps_table(cursor):
    cursor.execute("""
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
        )
    """)


def _deliver_registration_sms(canonical_phone: str, otp: str):
    """Send SMS OTP when a gateway is configured; otherwise return ('demo', otp)."""
    sms_text = f"Your TravelSphere verification OTP is {otp}. Valid for 10 minutes."

    twilio_sid = os.environ.get('TWILIO_ACCOUNT_SID', '').strip()
    twilio_token = os.environ.get('TWILIO_AUTH_TOKEN', '').strip()
    twilio_from = os.environ.get('TWILIO_FROM_NUMBER', '').strip()
    if twilio_sid and twilio_token and twilio_from:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{urllib.parse.quote(twilio_sid, safe='')}/Messages.json"
        payload = urllib.parse.urlencode({
            'To': canonical_phone,
            'From': twilio_from,
            'Body': sms_text,
        }).encode('utf-8')
        creds = base64.b64encode(f"{twilio_sid}:{twilio_token}".encode('utf-8')).decode('ascii')
        req = urllib.request.Request(
            url,
            data=payload,
            method='POST',
            headers={
                'Authorization': f'Basic {creds}',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status < 200 or resp.status >= 300:
                raise RuntimeError('Twilio SMS request failed.')
        return ('sms', None)

    fast2sms_key = os.environ.get('FAST2SMS_API_KEY', '').strip()
    if fast2sms_key:
        digits_only = re.sub(r'\D', '', canonical_phone)
        target_number = digits_only[-10:] if len(digits_only) > 10 else digits_only
        body = json.dumps({
            'route': os.environ.get('FAST2SMS_ROUTE', 'q').strip() or 'q',
            'message': sms_text,
            'language': 'english',
            'flash': 0,
            'numbers': target_number,
        }).encode('utf-8')
        req = urllib.request.Request(
            'https://www.fast2sms.com/dev/bulkV2',
            data=body,
            method='POST',
            headers={
                'authorization': fast2sms_key,
                'Content-Type': 'application/json',
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status < 200 or resp.status >= 300:
                raise RuntimeError('Fast2SMS request failed.')
        return ('sms', None)

    webhook_url = os.environ.get('SMS_WEBHOOK_URL', '').strip()
    if webhook_url.startswith(('https://', 'http://')):
        headers = {'Content-Type': 'application/json'}
        webhook_token = os.environ.get('SMS_WEBHOOK_TOKEN', '').strip()
        if webhook_token:
            headers['Authorization'] = f'Bearer {webhook_token}'
        body = json.dumps({
            'phone': canonical_phone,
            'otp': otp,
            'purpose': 'registration',
            'message': sms_text,
        }).encode('utf-8')
        req = urllib.request.Request(webhook_url, data=body, method='POST', headers=headers)
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status < 200 or resp.status >= 300:
                raise RuntimeError('SMS webhook request failed.')
        return ('sms', None)

    return ('demo', otp)


def _validate_registration_payload(data: dict):
    name = str(data.get('fullName') or data.get('name') or '').strip()[:100]
    email = (data.get('email') or '').strip().lower()[:254]
    password = data.get('password') if isinstance(data.get('password'), str) else ''
    phone = str(data.get('phone') or '').strip()[:40]
    country_code = str(data.get('countryCode') or '').strip()[:10]
    country = str(data.get('country') or '').strip()[:80]
    requested_role = str(data.get('role') or 'CUSTOMER').strip().upper()

    if requested_role != 'CUSTOMER' and not admin_key_matches():
        return None, (jsonify({'success': False, 'message': 'Public registration is restricted to traveler accounts.'}), 403)

    if not re.fullmatch(r'[A-Za-z\s]{2,100}', name) or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email) or len(password) < 8 or len(password) > 128:
        return None, (jsonify({
            'success': False,
            'message': 'Use an alphabetic full name, valid email, and password of 8 to 128 characters.'
        }), 400)
    if not _validate_registration_phone(phone, country_code):
        return None, (jsonify({
            'success': False,
            'message': 'Enter a phone number with 7 to 15 digits (e.g. 1234567890).'
        }), 400)

    return {
        'name': name,
        'email': email,
        'password': password,
        'phone_raw': phone,
        'country_code': country_code,
        'canonical_phone': _canonical_otp_phone(phone, country_code),
        'formatted_phone': _format_display_phone(phone, country_code),
        'country': country,
        'requested_role': requested_role,
    }, None


def _account_exists_by_email(cursor, email: str) -> bool:
    cursor.execute("SELECT user_id FROM users WHERE LOWER(TRIM(email)) = %s", (email,))
    if cursor.fetchone():
        return True
    cursor.execute("SELECT admin_id FROM admin WHERE LOWER(TRIM(email)) = %s", (email,))
    return bool(cursor.fetchone())


@app.route('/api/auth/register/send-otp', methods=['POST'])
def send_register_otp():
    data = request.get_json(silent=True) or {}
    payload, err_response = _validate_registration_payload(data)
    if err_response:
        return err_response

    email = payload['email']
    canonical_phone = payload['canonical_phone']
    formatted_phone = payload['formatted_phone']

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if _account_exists_by_email(cursor, email):
                return jsonify({'success': False, 'message': 'An account with this email address already exists.'}), 409

            _ensure_registration_otps_table(cursor)
            now_ts = int(time.time())
            cursor.execute(
                "SELECT otp_id, expires_at FROM registration_otps WHERE LOWER(TRIM(email)) = %s AND used = 0 ORDER BY otp_id DESC LIMIT 1",
                (email,)
            )
            latest = cursor.fetchone()
            if latest:
                issued_at = int(latest['expires_at']) - OTP_TTL_SECONDS
                cooldown_until = issued_at + OTP_RESEND_COOLDOWN_SECONDS
                if now_ts < cooldown_until:
                    wait_seconds = max(1, cooldown_until - now_ts)
                    return jsonify({
                        'success': False,
                        'message': f'Please wait {wait_seconds}s before requesting a new OTP.',
                        'retryAfterSeconds': wait_seconds
                    }), 429

            otp = f"{secrets.randbelow(900000) + 100000}"
            code_hash = _hash_registration_otp(email, canonical_phone, otp)
            expires_at = now_ts + OTP_TTL_SECONDS

            cursor.execute("UPDATE registration_otps SET used = 1 WHERE LOWER(TRIM(email)) = %s AND used = 0", (email,))
            cursor.execute(
                "INSERT INTO registration_otps (email, phone, code_hash, expires_at, attempts, max_attempts, used) VALUES (%s, %s, %s, %s, 0, %s, 0)",
                (email, canonical_phone, code_hash, expires_at, OTP_MAX_ATTEMPTS)
            )
            otp_id = cursor.lastrowid

            try:
                delivery_mode, demo_otp = _deliver_registration_sms(canonical_phone, otp)
            except Exception:
                cursor.execute("UPDATE registration_otps SET used = 1 WHERE otp_id = %s", (otp_id,))
                return jsonify({
                    'success': False,
                    'message': 'Unable to send OTP SMS right now. Please check your mobile number or try again shortly.'
                }), 502

        response_body = {
            'success': True,
            'deliveryMode': delivery_mode,
            'phone': formatted_phone,
            'expiresInSeconds': OTP_TTL_SECONDS,
            'resendCooldownSeconds': OTP_RESEND_COOLDOWN_SECONDS,
            'message': (
                f'Verification OTP sent to {formatted_phone}.'
                if delivery_mode == 'sms'
                else f'Demo OTP generated for {formatted_phone}. Enter the 6-digit code below to register.'
            )
        }
        if demo_otp is not None:
            response_body['demoOtp'] = demo_otp
        return jsonify(response_body), 200
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json(silent=True) or {}
    payload, err_response = _validate_registration_payload(data)
    if err_response:
        return err_response

    otp = re.sub(r'\D', '', str(data.get('otp') or ''))
    if not re.fullmatch(r'\d{6}', otp):
        return jsonify({'success': False, 'message': 'Enter the 6-digit OTP sent to your mobile number.'}), 400

    email = payload['email']
    canonical_phone = payload['canonical_phone']

    conn = get_db_connection()
    try:
        pw_hash = hash_password_bcrypt(payload['password'])
        with conn.cursor() as cursor:
            if _account_exists_by_email(cursor, email):
                return jsonify({'success': False, 'message': 'An account with this email address already exists.'}), 409

            _ensure_registration_otps_table(cursor)
            now_ts = int(time.time())
            cursor.execute(
                "SELECT otp_id, code_hash, expires_at, attempts, max_attempts FROM registration_otps "
                "WHERE LOWER(TRIM(email)) = %s AND phone = %s AND used = 0 ORDER BY otp_id DESC LIMIT 1",
                (email, canonical_phone)
            )
            otp_row = cursor.fetchone()
            if not otp_row:
                return jsonify({'success': False, 'message': 'Please request a verification OTP for this mobile number first.'}), 400

            if now_ts >= int(otp_row['expires_at']):
                cursor.execute("UPDATE registration_otps SET used = 1 WHERE otp_id = %s", (otp_row['otp_id'],))
                return jsonify({'success': False, 'message': 'Your OTP has expired. Please request a new code.'}), 400

            attempts = int(otp_row.get('attempts') or 0)
            max_attempts = int(otp_row.get('max_attempts') or OTP_MAX_ATTEMPTS)
            if attempts >= max_attempts:
                cursor.execute("UPDATE registration_otps SET used = 1 WHERE otp_id = %s", (otp_row['otp_id'],))
                return jsonify({'success': False, 'message': 'Too many incorrect OTP attempts. Please request a new OTP.'}), 429

            expected_hash = _hash_registration_otp(email, canonical_phone, otp)
            if not hmac.compare_digest(str(otp_row['code_hash']), expected_hash):
                next_attempts = attempts + 1
                exhausted = 1 if next_attempts >= max_attempts else 0
                cursor.execute(
                    "UPDATE registration_otps SET attempts = %s, used = %s WHERE otp_id = %s",
                    (next_attempts, exhausted, otp_row['otp_id'])
                )
                if exhausted:
                    return jsonify({'success': False, 'message': 'Too many incorrect OTP attempts. Please request a new OTP.'}), 429
                remaining = max_attempts - next_attempts
                return jsonify({'success': False, 'message': f'Invalid OTP code. {remaining} attempt(s) remaining.'}), 400

            cursor.execute("UPDATE registration_otps SET used = 1 WHERE otp_id = %s AND used = 0", (otp_row['otp_id'],))
            if cursor.rowcount != 1:
                return jsonify({'success': False, 'message': 'This OTP has already been used. Please request a new code.'}), 400

            assigned_role = payload['requested_role'] if admin_key_matches() else 'CUSTOMER'
            cursor.execute(
                "INSERT INTO users (name, email, password, phone, country, role, is_active) VALUES (%s, %s, %s, %s, %s, %s, 1)",
                (payload['name'], email, pw_hash, payload['formatted_phone'], payload['country'], assigned_role)
            )
            user_id = cursor.lastrowid
            cursor.execute("SELECT user_id, user_id AS id, name, email, phone, country, role, is_active, created_at FROM users WHERE user_id = %s", (user_id,))
            user = cursor.fetchone()

        return jsonify({'success': True, 'message': 'Account created successfully!', 'user': user}), 201
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


def _is_valid_phone(value: str) -> bool:
    raw = str(value or '').strip()
    if not raw or not re.fullmatch(r'[+\d()\s-]{7,40}', raw):
        return False
    digits = re.sub(r'\D', '', raw)
    return 7 <= len(digits) <= 15


@app.route('/api/partner-applications', methods=['POST'])
def create_partner_application():
    data = request.get_json(silent=True) or {}
    name = str(data.get('name') or '').strip()[:100]
    email = str(data.get('email') or '').strip().lower()[:254]
    phone = str(data.get('phone') or '').strip()[:40]
    role = str(data.get('role') or '').strip().upper()
    business_name = str(data.get('businessName') or '').strip()[:150]
    license_number = str(data.get('licenseNumber') or '').strip()[:100]
    message = str(data.get('message') or '').strip()[:2000]
    allowed_roles = {'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE', 'TRAVEL_AGENT'}
    if role not in allowed_roles:
        return jsonify({'success': False, 'message': 'Choose an eligible partner role.'}), 400
    if not re.fullmatch(r'[A-Za-z\s]{2,100}', name) or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        return jsonify({'success': False, 'message': 'Enter a valid name and email address.'}), 400
    if not _is_valid_phone(phone) or not business_name:
        return jsonify({'success': False, 'message': 'Enter a phone number (7 to 15 digits) and business name.'}), 400
    if role == 'TRAVEL_AGENT' and not license_number:
        return jsonify({'success': False, 'message': 'Travel agents must provide a license number.'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "INSERT INTO partner_applications (applicant_name, email, phone, requested_role, business_name, license_number, message, status) VALUES (%s, %s, %s, %s, %s, %s, %s, 'pending')",
                (name, email, phone, role, business_name, license_number or None, message or None)
            )
            application_id = cursor.lastrowid
        return jsonify({
            'success': True,
            'message': 'Application submitted for review. No account access has been created.',
            'application': {'application_id': application_id, 'status': 'pending'}
        }), 201
    except Exception as error:
        if 'Duplicate' in str(error):
            return jsonify({'success': False, 'message': 'A pending application already exists for this email and role.'}), 409
        return jsonify({'success': False, 'message': 'Unable to save the application. Please try again later.'}), 500
    finally:
        conn.close()


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not email or not password:
        return jsonify({'success': False, 'message': 'Email and password are required.'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            table = 'users'
            cursor.execute("SELECT * FROM users WHERE LOWER(TRIM(email)) = %s", (email,))
            user = cursor.fetchone()
            if not user:
                table = 'admin'
                cursor.execute(
                    "SELECT admin_id AS user_id, admin_id AS id, name, email, password, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM admin WHERE LOWER(TRIM(email)) = %s",
                    (email,)
                )
                user = cursor.fetchone()

        if not user or not verify_password_hash(password, user.get('password', '')):
            return jsonify({'success': False, 'message': 'Invalid email address or password.'}), 401
        if user.get('is_active') in (0, False):
            return jsonify({'success': False, 'message': 'This account has been deactivated. Please contact support.'}), 403

        password_hash = user.pop('password')
        uid = user.get('user_id') or user.get('id')
        user['id'] = uid
        role = user.get('role') or 'CUSTOMER'

        return jsonify({
            'success': True,
            'message': 'Login successful!',
            'user': user,
            'token': signed_token({
                'sub': uid, 'role': role, 'account': table, 'jti': secrets.token_urlsafe(16),
                'version': session_version(table, uid, password_hash)
            })
        })
    except Exception:
        return jsonify({'success': False, 'message': 'Request could not be processed.'}), 500
    finally:
        conn.close()


@app.get('/api/session')
@require_auth
def session_status():
    return jsonify({'success': True, 'id': g.auth['sub'], 'role': g.auth['role']}), 200, {'Cache-Control': 'no-store'}


@app.get('/api/auth/me')
@require_auth
def auth_me():
    table = g.auth['account']
    pk = ACCOUNT_KEYS[table]
    uid = g.auth['sub']
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if table == 'admin':
                cursor.execute(
                    f"SELECT {pk} AS id, {pk} AS user_id, name, email, phone, avatar_url, 'ADMIN' AS role, is_active, created_at FROM {table} WHERE {pk} = %s",
                    (uid,)
                )
            else:
                cursor.execute(
                    f"SELECT {pk} AS id, {pk} AS user_id, name, email, phone, country, avatar_url, role, is_active, created_at FROM {table} WHERE {pk} = %s",
                    (uid,)
                )
            user = cursor.fetchone()
        if not user:
            return jsonify({'success': False, 'message': 'Account not found.'}), 404
        return jsonify({'success': True, 'user': user}), 200, {'Cache-Control': 'no-store'}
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
    table = g.auth['account']
    pk = ACCOUNT_KEYS[table]
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(f"SELECT email, password FROM {table} WHERE {pk} = %s", (uid,))
            acc = cursor.fetchone()
            if not acc or not hmac.compare_digest(g.auth['version'], session_version(table, uid, acc['password'])):
                return jsonify({'success': False, 'message': 'Please sign in again.'}), 401
            if not verify_password_hash(current_password, acc.get('password', '')):
                return jsonify({'success': False, 'message': 'Current password is incorrect.'}), 400
            pw_hash = hash_password_bcrypt(new_password)
            cursor.execute(f"UPDATE `{table}` SET password = %s WHERE `{pk}` = %s AND password = %s",
                           (pw_hash, uid, acc['password']))
            if cursor.rowcount != 1:
                return jsonify({'success': False, 'message': 'Please sign in again.'}), 401
        return jsonify({'success': True, 'message': 'Password updated successfully!'})
    finally:
        conn.close()


@app.route('/api/auth/social-login', methods=['POST'])
def social_login():
    return jsonify({'success': False, 'message': 'Social sign-in must be connected to a verified OAuth provider before it is enabled.'}), 501


# ----------------- FORGOT PASSWORD & RESET (DB-BACKED, NO HARDCODED BACKDOOR) -----------------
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
            if not user:
                cursor.execute("SELECT admin_id, email FROM admin WHERE LOWER(TRIM(email)) = %s", (email,))
                user = cursor.fetchone()
            if user:
                code = f"RST-{secrets.token_hex(3).upper()}"
                code_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()
                expires_at = int(time.time()) + 900
                cursor.execute("UPDATE password_resets SET used = 1 WHERE LOWER(TRIM(email)) = %s AND used = 0", (email,))
                cursor.execute(
                    "INSERT INTO password_resets (email, code_hash, expires_at, used) VALUES (%s, %s, %s, 0)",
                    (email, code_hash, expires_at)
                )
                if os.environ.get('FLASK_ENV') == 'development':
                    print(f"[DEV PASSWORD RESET] Email: {email} Code: {code}")
        return jsonify({
            'success': True,
            'message': 'If an account matches this email address, a password reset code has been generated. Contact an administrator for assistance if needed.'
        })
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

    code_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()
    now_ts = int(time.time())
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT reset_id, code_hash, expires_at FROM password_resets WHERE LOWER(TRIM(email)) = %s AND used = 0 ORDER BY reset_id DESC LIMIT 1",
                (email,)
            )
            stored = cursor.fetchone()
            valid_code = bool(stored and hmac.compare_digest(str(stored['code_hash']), code_hash) and now_ts < int(stored['expires_at']))
            if not valid_code:
                return jsonify({'success': False, 'message': 'Invalid or expired verification reset code.'}), 400

            pw_hash = hash_password_bcrypt(new_password)
            cursor.execute("UPDATE users SET password = %s WHERE LOWER(TRIM(email)) = %s", (pw_hash, email))
            cursor.execute("UPDATE admin SET password = %s WHERE LOWER(TRIM(email)) = %s", (pw_hash, email))
            cursor.execute("UPDATE password_resets SET used = 1 WHERE LOWER(TRIM(email)) = %s", (email,))
        return jsonify({'success': True, 'message': 'Password has been reset successfully! You can now log in.'})
    finally:
        conn.close()


# ----------------- BOOKINGS & CHECKOUT -----------------
def include_guide_arrangements(cursor, bookings):
    ids = tuple(b['booking_id'] for b in bookings if b.get('guide_id'))
    if not ids:
        return
    placeholders = ','.join(['%s'] * len(ids))
    try:
        cursor.execute(f"SELECT * FROM guide_arrangements WHERE booking_id IN ({placeholders})", ids)
    except Exception as error:
        if error.args[:1] == (1146,):
            return  # No guide has scheduled a meeting yet.
        raise
    details = {row['booking_id']: row for row in cursor.fetchall()}
    for booking in bookings:
        arrangement = details.get(booking['booking_id'])
        if arrangement:
            booking['meeting_point'] = arrangement['meeting_point']
            booking['tour_date'] = str(arrangement['tour_date'] or '')


@app.put('/api/guide/bookings/<int:booking_id>/arrangement')
@role_or_admin('TOUR_GUIDE')
def guide_arrangement(booking_id):
    data = request.get_json(silent=True) or {}
    place = str(data.get('meetingPoint') or '').strip()
    date = data.get('tourDate') or None
    if len(place) > 200 or not (place or date):
        return jsonify({'success': False, 'message': 'Enter a meeting point or tour date.'}), 400
    if date:
        try:
            if datetime.date.fromisoformat(str(date)) < datetime.date.today():
                raise ValueError
        except ValueError:
            return jsonify({'success': False, 'message': 'Choose a current or future date (YYYY-MM-DD).'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""SELECT b.booking_id FROM bookings b JOIN tour_guides g ON g.guide_id=b.guide_id
                              WHERE b.booking_id=%s AND g.user_id=%s AND b.status='confirmed'""",
                           (booking_id, g.auth['sub']))
            if not cursor.fetchone():
                return jsonify({'success': False, 'message': 'No confirmed tour assigned to this guide.'}), 404
            # A guided activity may be part of a longer package. Keep trip dates intact.
            cursor.execute("""CREATE TABLE IF NOT EXISTS guide_arrangements (
                booking_id INT PRIMARY KEY, meeting_point VARCHAR(200), tour_date DATE
            )""")
            cursor.execute("""
                INSERT INTO guide_arrangements (booking_id, meeting_point, tour_date)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    meeting_point = COALESCE(VALUES(meeting_point), meeting_point),
                    tour_date = COALESCE(VALUES(tour_date), tour_date)
            """, (booking_id, place or None, date))
        return jsonify({'success': True})
    finally:
        conn.close()


def _resolve_guide_id(cursor, explicit_guide_id=None):
    if is_admin() and explicit_guide_id:
        try:
            gid = int(explicit_guide_id)
        except (TypeError, ValueError):
            return None
        cursor.execute("SELECT guide_id FROM tour_guides WHERE guide_id = %s LIMIT 1", (gid,))
        row = cursor.fetchone()
        return row['guide_id'] if row else None
    cursor.execute("SELECT guide_id FROM tour_guides WHERE user_id = %s LIMIT 1", (int(g.auth['sub']),))
    row = cursor.fetchone()
    if row:
        return row['guide_id']
    if is_admin():
        cursor.execute("SELECT guide_id FROM tour_guides ORDER BY guide_id ASC LIMIT 1")
        fallback = cursor.fetchone()
        return fallback['guide_id'] if fallback else None
    return None


@app.route('/api/guide/availability', methods=['GET', 'PUT', 'POST'])
@role_or_admin('TOUR_GUIDE')
def flask_guide_availability():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'GET':
                guide_id = _resolve_guide_id(cursor, request.args.get('guideId'))
                if not guide_id:
                    return jsonify({'success': False, 'message': 'Tour guide profile not found.'}), 404
                cursor.execute(
                    """SELECT avail_date, status FROM guide_date_availability
                       WHERE guide_id = %s AND avail_date >= CURDATE()
                       ORDER BY avail_date ASC""",
                    (guide_id,)
                )
                dates = {str(r['avail_date']): r['status'] for r in cursor.fetchall()}
                return jsonify({'success': True, 'guideId': guide_id, 'dates': dates})

            data = request.get_json(silent=True) or {}
            guide_id = _resolve_guide_id(cursor, data.get('guideId'))
            if not guide_id:
                return jsonify({'success': False, 'message': 'Tour guide profile not found.'}), 404

            entries = []
            if isinstance(data.get('dates'), dict) and data['dates']:
                entries = list(data['dates'].items())
            elif data.get('date') and data.get('status'):
                entries = [(data['date'], data['status'])]
            else:
                return jsonify({'success': False, 'message': 'Provide date availability updates.'}), 400

            normalized = []
            for date_str, st in entries:
                try:
                    parsed_date = datetime.date.fromisoformat(str(date_str).strip())
                except ValueError:
                    return jsonify({'success': False, 'message': f'Invalid date format: {date_str}. Use YYYY-MM-DD.'}), 400
                status_val = 'Blocked' if str(st).strip().lower() == 'blocked' else ('Available' if str(st).strip().lower() == 'available' else '')
                if not status_val:
                    return jsonify({'success': False, 'message': f'Invalid availability status: {st}.'}), 400
                normalized.append((guide_id, parsed_date.isoformat(), status_val))

            conn.begin()
            for gid, d_iso, st_val in normalized:
                cursor.execute(
                    """INSERT INTO guide_date_availability (guide_id, avail_date, status)
                       VALUES (%s, %s, %s)
                       ON DUPLICATE KEY UPDATE status = VALUES(status)""",
                    (gid, d_iso, st_val)
                )
            conn.commit()
            cursor.execute(
                """SELECT avail_date, status FROM guide_date_availability
                   WHERE guide_id = %s AND avail_date >= CURDATE()
                   ORDER BY avail_date ASC""",
                (guide_id,)
            )
            dates = {str(r['avail_date']): r['status'] for r in cursor.fetchall()}
            return jsonify({'success': True, 'guideId': guide_id, 'dates': dates})
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


@app.route('/api/bookings', methods=['GET', 'POST'])
@require_auth
def create_booking():
    if request.method == 'GET':
        role = str(g.auth.get('role', '')).upper()
        uid = int(g.auth.get('sub') or 0)
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                if role in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                    cursor.execute("SELECT * FROM bookings ORDER BY booking_id DESC")
                elif role == 'TRAVEL_AGENT':
                    cursor.execute("SELECT * FROM bookings WHERE booking_type IN ('package', 'tour') OR user_id = %s ORDER BY booking_id DESC", (uid,))
                elif role == 'HOTEL_MANAGER':
                    cursor.execute("""
                        SELECT b.* FROM bookings b
                        LEFT JOIN hotels h ON h.hotel_id = b.hotel_id
                        LEFT JOIN hotel_managers hm ON hm.manager_id = h.manager_id
                        WHERE hm.user_id = %s OR b.user_id = %s
                        ORDER BY b.booking_id DESC
                    """, (uid, uid))
                elif role == 'TRANSPORT_PROVIDER':
                    cursor.execute("""
                        SELECT b.* FROM bookings b
                        LEFT JOIN vehicles v ON v.vehicle_id = b.vehicle_id
                        LEFT JOIN transport_providers tp ON tp.tprovider_id = v.tprovider_id
                        WHERE tp.user_id = %s OR b.user_id = %s
                        ORDER BY b.booking_id DESC
                    """, (uid, uid))
                elif role == 'TOUR_GUIDE':
                    cursor.execute("""
                        SELECT b.* FROM bookings b
                        LEFT JOIN tour_guides tg ON tg.guide_id = b.guide_id
                        WHERE tg.user_id = %s OR b.user_id = %s
                        ORDER BY b.booking_id DESC
                    """, (uid, uid))
                else:
                    cursor.execute("SELECT * FROM bookings WHERE user_id = %s ORDER BY booking_id DESC", (uid,))
                bookings = cursor.fetchall()
                if role in ('TOUR_GUIDE', 'CUSTOMER', 'USER'):
                    include_guide_arrangements(cursor, bookings)
                return jsonify({'success': True, 'bookings': bookings})
        finally:
            conn.close()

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
            cursor.execute("SELECT booking_id, user_id, status, end_date, vehicle_id, guests FROM bookings WHERE booking_id = %s", (booking_id,))
            bk = cursor.fetchone()
            if not bk:
                return jsonify({'success': False, 'message': 'Booking not found.'}), 404
            if not staff:
                if not is_self(bk['user_id']):
                    return jsonify({'success': False, 'message': 'You can only update your own bookings.'}), 403
                if action != 'cancelled':
                    return jsonify({'success': False, 'message': 'Customers can only cancel bookings.'}), 403
            prev_status = str(bk.get('status', '')).lower()
            if action == 'cancelled':
                if prev_status == 'completed' or (bk.get('end_date') and str(bk['end_date']) < datetime.date.today().isoformat()):
                    return jsonify({'success': False, 'message': 'Completed trips cannot be cancelled.'}), 400
            restore_seats = (action == 'cancelled' and prev_status != 'cancelled' and bk.get('vehicle_id'))
            if restore_seats:
                conn.begin()
            cursor.execute("UPDATE bookings SET status = %s WHERE booking_id = %s", (action, booking_id))
            if restore_seats:
                seat_count = max(1, int(bk.get('guests') or 1))
                cursor.execute(
                    """UPDATE vehicles
                       SET available_seats = LEAST(capacity, COALESCE(available_seats, capacity) + %s)
                       WHERE vehicle_id = %s""",
                    (seat_count, int(bk['vehicle_id']))
                )
                conn.commit()
        return jsonify({'success': True, 'message': f"Booking #{booking_id} status updated to {action}."})
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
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
            include_guide_arrangements(cursor, bookings)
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
            cursor.execute("""SELECT *, COALESCE(ticket_code, CONCAT('TS-',ticket_id)) AS id,
                              created_at AS createdAt, responded_at AS respondedAt
                              FROM support_tickets WHERE user_id = %s ORDER BY ticket_id DESC""", (user_id,))
            tickets = cursor.fetchall()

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
            'supportTickets': tickets,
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
        if phone and not _is_valid_phone(phone):
            return jsonify({'success': False, 'message': 'Enter a phone number with 7 to 15 digits (e.g. 1234567890).'}), 400
        with conn.cursor() as cursor:
            avatar = data.get('avatar_url')
            if avatar and (not isinstance(avatar, str) or len(avatar) > 500 or not avatar.startswith(('/', 'https://', 'http://'))):
                return jsonify({'success': False, 'message': 'Use an image URL of up to 500 characters.'}), 400
            cursor.execute("UPDATE users SET name = %s, phone = %s, avatar_url = COALESCE(%s, avatar_url) WHERE user_id = %s",
                           (name, phone, avatar, user_id))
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


@app.route('/api/admin/provider-applications', methods=['GET'])
@admin_only
def list_partner_applications():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT application_id, applicant_name, email, phone, requested_role, business_name, license_number, message, status, created_at FROM partner_applications WHERE status = 'pending' ORDER BY created_at ASC"
            )
            applications = cursor.fetchall()
        return jsonify({'success': True, 'applications': applications})
    finally:
        conn.close()


@app.route('/api/admin/provider-applications/<int:application_id>', methods=['PUT'])
@admin_only
def review_partner_application(application_id):
    status = str((request.get_json(silent=True) or {}).get('status') or '').strip().lower()
    if status not in ('approved', 'rejected'):
        return jsonify({'success': False, 'message': 'Application status must be approved or rejected.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id FROM users WHERE user_id = %s", (int(g.auth.get('sub')),))
            reviewer = cursor.fetchone()
            cursor.execute(
                "UPDATE partner_applications SET status = %s, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = %s WHERE application_id = %s AND status = 'pending'",
                (status, int(g.auth.get('sub')) if reviewer else None, application_id)
            )
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Pending application not found.'}), 404
        return jsonify({'success': True, 'message': f'Application {status}. Account access was not automatically granted.'})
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
    role = str(g.auth.get('role') or '').upper()
    conn = get_db_connection()
    try:
        if request.method == 'POST':
            if role not in ('CUSTOMER', 'USER', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'Only travelers can submit trip plans.'}), 403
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

        if role in ('TRAVEL_AGENT',):
            with conn.cursor() as cursor:
                cursor.execute("""
                    SELECT tp.*, u.name AS customerName,
                           tp.quote_price AS quotePrice, tp.quote_status AS quoteStatus,
                           tp.assigned_agent_id AS assignedAgentId
                    FROM trip_plans tp
                    JOIN users u ON u.user_id = tp.user_id
                    WHERE tp.assigned_agent_id IS NULL OR tp.assigned_agent_id = %s
                    ORDER BY tp.tplan_id DESC
                """, (uid,))
                plans = cursor.fetchall()
            return jsonify({'success': True, 'plans': plans})
        if role not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'CUSTOMER', 'USER'):
            return jsonify({'success': False, 'message': 'You do not have permission to view trip plans.'}), 403
        req_uid = int(request.args.get('userId') or uid)
        if not is_self(req_uid) and not is_admin():
            return jsonify({'success': False, 'message': 'Access denied.'}), 403
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT tp.*, tp.quote_price AS quotePrice, tp.quote_status AS quoteStatus
                FROM trip_plans tp WHERE tp.user_id = %s ORDER BY tp.tplan_id DESC
            """, (req_uid,))
            plans = cursor.fetchall()
        return jsonify({'success': True, 'plans': plans})
    finally:
        conn.close()


@app.route('/api/trip-plans/<int:plan_id>/quote', methods=['PUT'])
@require_auth
def send_trip_plan_quote(plan_id):
    if str(g.auth.get('role') or '').upper() != 'TRAVEL_AGENT':
        return jsonify({'success': False, 'message': 'Only travel agents can send trip quotes.'}), 403
    data = request.get_json(silent=True) or {}
    try:
        price = float(data.get('quotePrice'))
    except (TypeError, ValueError):
        price = 0
    message = str(data.get('message') or '').strip()[:1000]
    if not 0 < price <= 1000000:
        return jsonify({'success': False, 'message': 'Enter a quote price greater than zero.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                UPDATE trip_plans
                SET assigned_agent_id = %s, quote_price = %s, quote_status = 'Sent to Traveler', quote_message = %s
                WHERE tplan_id = %s AND (assigned_agent_id IS NULL OR assigned_agent_id = %s)
            """, (int(g.auth.get('sub')), price, message or None, plan_id, int(g.auth.get('sub'))))
            if cursor.rowcount == 0:
                cursor.execute(
                    "SELECT tplan_id FROM trip_plans WHERE tplan_id = %s AND assigned_agent_id = %s",
                    (plan_id, int(g.auth.get('sub')))
                )
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Trip plan not found or assigned to another agent.'}), 404
            cursor.execute("""
                SELECT tp.*, tp.quote_price AS quotePrice, tp.quote_status AS quoteStatus,
                       u.name AS customerName
                FROM trip_plans tp JOIN users u ON u.user_id = tp.user_id
                WHERE tp.tplan_id = %s
            """, (plan_id,))
            plan = cursor.fetchone()
        return jsonify({'success': True, 'plan': plan})
    finally:
        conn.close()


@app.route('/api/trip-plans/<int:plan_id>/quote-status', methods=['PUT'])
@require_auth
def update_trip_plan_quote_status(plan_id):
    if str(g.auth.get('role') or '').upper() not in ('CUSTOMER', 'USER'):
        return jsonify({'success': False, 'message': 'Only the traveler can respond to this quote.'}), 403
    status = str((request.get_json(silent=True) or {}).get('status') or '').strip()
    if status not in ('Approved', 'Declined'):
        return jsonify({'success': False, 'message': 'Choose Approved or Declined.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "UPDATE trip_plans SET quote_status = %s WHERE tplan_id = %s AND user_id = %s AND quote_status = 'Sent to Traveler'",
                (status, plan_id, int(g.auth.get('sub')))
            )
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Sent quote not found for this traveler.'}), 404
        return jsonify({'success': True, 'quoteStatus': status})
    finally:
        conn.close()


@app.route('/api/agents', methods=['GET'])
@require_auth
def list_active_agents():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT user_id AS id, name FROM users WHERE role = 'TRAVEL_AGENT' AND is_active = 1 ORDER BY name")
            return jsonify({'success': True, 'agents': cursor.fetchall()})
    finally:
        conn.close()


@app.route('/api/customer/inquiries', methods=['GET', 'POST'])
@require_auth
def customer_agent_inquiries():
    if str(g.auth.get('role') or '').upper() not in ('CUSTOMER', 'USER'):
        return jsonify({'success': False, 'message': 'Only travelers can manage these inquiries.'}), 403
    traveler_id = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'GET':
                cursor.execute("""
                    SELECT i.inquiry_id AS id, i.agent_id AS agentId, i.subject, i.message, i.reply, i.status,
                           i.created_at AS date, i.replied_at AS repliedAt, a.name AS agentName
                    FROM agent_inquiries i JOIN users a ON a.user_id = i.agent_id
                    WHERE i.traveler_id = %s ORDER BY i.inquiry_id DESC
                """, (traveler_id,))
                return jsonify({'success': True, 'inquiries': cursor.fetchall()})
            data = request.get_json(silent=True) or {}
            try:
                agent_id = int(data.get('agentId'))
            except (TypeError, ValueError):
                return jsonify({'success': False, 'message': 'Choose a travel agent.'}), 400
            subject = str(data.get('subject') or '').strip()[:200]
            message = str(data.get('message') or '').strip()[:4000]
            if len(subject) < 3 or len(message) < 5:
                return jsonify({'success': False, 'message': 'Add a subject and a message of at least five characters.'}), 400
            cursor.execute("SELECT user_id FROM users WHERE user_id = %s AND role = 'TRAVEL_AGENT' AND is_active = 1", (agent_id,))
            if not cursor.fetchone():
                return jsonify({'success': False, 'message': 'The selected travel agent is unavailable.'}), 404
            cursor.execute(
                "INSERT INTO agent_inquiries (traveler_id, agent_id, subject, message) VALUES (%s, %s, %s, %s)",
                (traveler_id, agent_id, subject, message)
            )
            inquiry_id = cursor.lastrowid
            cursor.execute("SELECT name FROM users WHERE user_id = %s", (agent_id,))
            agent = cursor.fetchone()
        return jsonify({'success': True, 'inquiry': {
            'id': inquiry_id, 'agentId': agent_id, 'agentName': agent['name'],
            'subject': subject, 'message': message, 'status': 'Pending'
        }}), 201
    finally:
        conn.close()


@app.route('/api/agent/inquiries', methods=['GET'])
@require_auth
def list_agent_inquiries():
    if str(g.auth.get('role') or '').upper() != 'TRAVEL_AGENT':
        return jsonify({'success': False, 'message': 'Only travel agents can view assigned inquiries.'}), 403
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT i.inquiry_id AS id, i.traveler_id AS travelerId, i.subject AS packageTitle,
                       i.subject, i.message, i.reply, i.status, i.created_at AS date,
                       i.created_at AS travelDates, 1 AS groupSize, 0 AS budget,
                       u.name AS customerName
                FROM agent_inquiries i JOIN users u ON u.user_id = i.traveler_id
                WHERE i.agent_id = %s ORDER BY i.inquiry_id DESC
            """, (int(g.auth.get('sub')),))
            return jsonify({'success': True, 'inquiries': cursor.fetchall()})
    finally:
        conn.close()


@app.route('/api/agent/inquiries/<int:inquiry_id>/reply', methods=['PUT'])
@require_auth
def reply_to_agent_inquiry(inquiry_id):
    if str(g.auth.get('role') or '').upper() != 'TRAVEL_AGENT':
        return jsonify({'success': False, 'message': 'Only travel agents can reply to inquiries.'}), 403
    reply = str((request.get_json(silent=True) or {}).get('reply') or '').strip()[:4000]
    if len(reply) < 2:
        return jsonify({'success': False, 'message': 'Reply must contain at least two characters.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                UPDATE agent_inquiries SET reply = %s, status = 'Replied', replied_at = CURRENT_TIMESTAMP
                WHERE inquiry_id = %s AND agent_id = %s
            """, (reply, inquiry_id, int(g.auth.get('sub'))))
            if cursor.rowcount == 0:
                cursor.execute(
                    "SELECT inquiry_id FROM agent_inquiries WHERE inquiry_id = %s AND agent_id = %s",
                    (inquiry_id, int(g.auth.get('sub')))
                )
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Inquiry not found or assigned to another agent.'}), 404
        return jsonify({'success': True, 'inquiry': {'id': inquiry_id, 'reply': reply, 'status': 'Replied'}})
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
@app.route('/api/notifications', methods=['GET', 'POST'])
@require_auth
def flask_notifications():
    uid = int(g.auth.get('sub'))
    conn = get_db_connection()
    try:
        if request.method == 'POST':
            role = str(g.auth.get('role', '')).upper()
            if not (admin_key_matches() or role in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER')):
                return jsonify({'success': False, 'message': 'Only authorized staff or administrators can send notifications.'}), 403
            return _create_payment_reminder_row(conn, request.get_json(silent=True) or {})
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM notifications WHERE user_id = %s ORDER BY notification_id DESC", (uid,))
            notifications = cursor.fetchall()
        return jsonify({'success': True, 'notifications': notifications})
    finally:
        conn.close()


def _create_payment_reminder_row(conn, data):
    raw_booking_id = data.get('bookingId') or data.get('booking_id')
    numeric_booking_id = None
    if raw_booking_id is not None and str(raw_booking_id).strip() != '':
        digits = re.sub(r'\D', '', str(raw_booking_id))
        if digits:
            numeric_booking_id = int(digits)
    target_uid = data.get('userId') or data.get('user_id')
    customer_name = str(data.get('customerName') or '').strip()[:100]
    amount = data.get('amount')
    with conn.cursor() as cursor:
        booking_row = None
        if numeric_booking_id:
            cursor.execute("SELECT booking_id, user_id, package_title, total_amount FROM bookings WHERE booking_id = %s LIMIT 1", (numeric_booking_id,))
            booking_row = cursor.fetchone()
            if booking_row and not target_uid:
                target_uid = booking_row['user_id']
        if not target_uid:
            return jsonify({'success': False, 'message': 'Matching traveler booking was not found for this payment reminder.'}), 404
        try:
            target_uid = int(target_uid)
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'Invalid recipient user ID.'}), 400
        cursor.execute("SELECT user_id, name FROM users WHERE user_id = %s LIMIT 1", (target_uid,))
        recipient = cursor.fetchone()
        if not recipient:
            return jsonify({'success': False, 'message': 'Recipient user account not found.'}), 404
        display_name = customer_name or recipient.get('name') or 'Traveler'
        ref_label = f"#{raw_booking_id or booking_row['booking_id']}" if (raw_booking_id or booking_row) else ''
        amt_val = amount if amount is not None else (float(booking_row['total_amount']) if booking_row else 0)
        try:
            amt_text = f" (${float(amt_val):.2f})" if float(amt_val) > 0 else ''
        except (TypeError, ValueError):
            amt_text = ''
        title = str(data.get('title') or f"Payment Reminder: Booking {ref_label}".strip())[:200]
        message = str(data.get('message') or f"Dear {display_name}, please review your remaining balance{amt_text} for booking {ref_label} before departure.").strip()[:2000]
        cursor.execute(
            "INSERT INTO notifications (user_id, title, message, is_read) VALUES (%s, %s, %s, 0)",
            (target_uid, title, message)
        )
        nid = cursor.lastrowid
        cursor.execute("SELECT * FROM notifications WHERE notification_id = %s", (nid,))
        created = cursor.fetchone()
    return jsonify({
        'success': True,
        'notification': created,
        'message': f"Payment reminder sent to {display_name}!"
    }), 201


@app.route('/api/notifications/payment-reminder', methods=['POST'])
@role_or_admin('TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER')
def flask_payment_reminder():
    data = request.get_json(silent=True) or {}
    conn = get_db_connection()
    try:
        return _create_payment_reminder_row(conn, data)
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
    room_type_id = data.get('roomTypeId')
    if room_type_id is not None:
        try:
            room_type_id = int(room_type_id)
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'Selected room type is invalid.'}), 400
    raw_vehicle_id = data.get('vehicleId')
    vehicle_id = None
    if raw_vehicle_id is not None and str(raw_vehicle_id).strip() != '':
        try:
            parsed_vid = int(raw_vehicle_id)
            if parsed_vid > 0:
                vehicle_id = parsed_vid
        except (TypeError, ValueError):
            vehicle_id = None
    conn = get_db_connection()
    needs_tx = (not booking_id) and bool(room_type_id or vehicle_id)
    try:
        if needs_tx:
            conn.begin()
        with conn.cursor() as cursor:
            if not booking_id:
                if room_type_id:
                    hotel_id = data.get('hotelId')
                    check_in = str(data.get('startDate') or '')
                    check_out = str(data.get('endDate') or '')
                    guests = int(data.get('guests') or 1)
                    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', check_in) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', check_out) or check_out <= check_in:
                        return jsonify({'success': False, 'message': 'Choose valid hotel stay dates.'}), 400
                    cursor.execute(
                        "SELECT guest_capacity, total_rooms, nightly_price FROM hotel_room_types WHERE room_type_id = %s AND hotel_id = %s AND is_active = 1 FOR UPDATE",
                        (room_type_id, hotel_id)
                    )
                    room_type = cursor.fetchone()
                    if not room_type or guests > int(room_type['guest_capacity']):
                        return jsonify({'success': False, 'message': 'Selected room type is unavailable for this party.'}), 409
                    cursor.execute("""
                        SELECT COUNT(*) AS booked_rooms FROM bookings
                        WHERE room_type_id = %s AND status IN ('pending', 'confirmed')
                          AND start_date < %s AND end_date > %s
                    """, (room_type_id, check_out, check_in))
                    booked = int(cursor.fetchone()['booked_rooms'])
                    if booked >= int(room_type['total_rooms']):
                        return jsonify({'success': False, 'message': 'No rooms of this type remain for the selected dates.'}), 409
                    nights = (datetime.date.fromisoformat(check_out) - datetime.date.fromisoformat(check_in)).days
                    subtotal = float(room_type['nightly_price']) * nights
                    try:
                        discount = min(subtotal, max(0, float(data.get('discount') or 0)))
                    except (TypeError, ValueError):
                        discount = 0
                    amount = subtotal - discount
                    if amount <= 0:
                        return jsonify({'success': False, 'message': 'The final hotel price is invalid.'}), 400
                if vehicle_id:
                    seat_count = max(1, min(100, int(data.get('guests') or 1)))
                    cursor.execute(
                        """SELECT vehicle_id, capacity, COALESCE(available_seats, capacity) AS available_seats
                           FROM vehicles WHERE vehicle_id = %s AND is_active = 1 FOR UPDATE""",
                        (vehicle_id,)
                    )
                    veh_row = cursor.fetchone()
                    if veh_row:
                        if int(veh_row['available_seats']) < seat_count:
                            conn.rollback()
                            return jsonify({'success': False, 'message': 'Not enough seats remaining for this transport service.'}), 409
                        cursor.execute(
                            """UPDATE vehicles
                               SET available_seats = COALESCE(available_seats, capacity) - %s
                               WHERE vehicle_id = %s AND is_active = 1 AND COALESCE(available_seats, capacity) >= %s""",
                            (seat_count, vehicle_id, seat_count)
                        )
                        if cursor.rowcount == 0:
                            conn.rollback()
                            return jsonify({'success': False, 'message': 'Not enough seats remaining for this transport service.'}), 409
                    else:
                        vehicle_id = None
                cursor.execute(
                    "INSERT INTO bookings (user_id, package_id, hotel_id, room_type_id, vehicle_id, guide_id, coupon_id, booking_type, package_title, destination_name, start_date, end_date, guests, subtotal, discount, total_amount, status) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'confirmed')",
                    (user_id, data.get('packageId'), data.get('hotelId'), room_type_id, vehicle_id, data.get('guideId'), data.get('couponId'),
                     data.get('bookingType') or data.get('booking_type') or 'package', data.get('packageTitle') or data.get('title'),
                     data.get('destinationName') or data.get('destination'), data.get('startDate') or datetime.date.today().isoformat(),
                     data.get('endDate') or (datetime.date.today() + datetime.timedelta(days=5)).isoformat(),
                     int(data.get('guests') or 2), (subtotal if room_type_id else float(data.get('subtotal') or amount)),
                     (discount if room_type_id else float(data.get('discount') or 0)), amount)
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
        if needs_tx:
            conn.commit()
        return jsonify({'success': True, 'message': 'Payment confirmed!', 'booking_id': booking_id, 'bookingId': booking_id, 'transactionRef': txn_ref, 'amount': amount}), 201
    except Exception:
        if needs_tx:
            try:
                conn.rollback()
            except Exception:
                pass
        raise
    finally:
        conn.close()


@app.route('/api/tour-guides', methods=['GET'])
@app.route('/api/guides', methods=['GET'])
def flask_tour_guides():
    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'guides': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM tour_guides WHERE is_active = 1 ORDER BY guide_id ASC")
            return jsonify({'success': True, 'guides': cursor.fetchall()})
    except Exception:
        return jsonify({'success': True, 'guides': [], 'offline': True})
    finally:
        conn.close()


@app.route('/api/destinations', methods=['GET', 'POST'])
def flask_destinations():
    if request.method == 'POST':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        data = request.get_json(silent=True) or {}
        name = str(data.get('name') or '').strip()[:150]
        country = str(data.get('country') or '').strip()[:100]
        location = str(data.get('location') or f"{name}, {country}".strip(', ')).strip()[:200]
        if not name or not country:
            return jsonify({'success': False, 'message': 'Destination name and country are required.'}), 400
        try:
            price = max(0.0, min(1000000.0, float(data.get('price') or 0)))
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'Starting budget must be a valid number.'}), 400
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    """INSERT INTO destinations (name, country, location, description, best_time_to_visit, image_url, price, rating, is_active)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (
                        name, country, location,
                        str(data.get('description') or '').strip()[:2000],
                        str(data.get('best_time_to_visit') or '').strip()[:100],
                        str(data.get('image_url') or data.get('imageUrl') or '/destination-images/kyoto.webp').strip()[:500],
                        price,
                        float(data.get('rating') or 4.8),
                        1 if data.get('is_active', True) else 0,
                    )
                )
                dest_id = cursor.lastrowid
                cursor.execute("SELECT * FROM destinations WHERE destination_id = %s", (dest_id,))
                return jsonify({'success': True, 'destination': cursor.fetchone()}), 201
        finally:
            conn.close()

    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'destinations': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM destinations WHERE is_active = 1 ORDER BY destination_id ASC")
            return jsonify({'success': True, 'destinations': cursor.fetchall()})
    except Exception:
        return jsonify({'success': True, 'destinations': [], 'offline': True})
    finally:
        conn.close()


@app.route('/api/destinations/<int:dest_id>', methods=['PUT', 'DELETE'])
@admin_only
def flask_destination_item(dest_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                cursor.execute("UPDATE destinations SET is_active = 0 WHERE destination_id = %s", (dest_id,))
                return jsonify({'success': True, 'message': f'Destination #{dest_id} removed.'})
            data = request.get_json(silent=True) or {}
            price_val = None
            if data.get('price') is not None and str(data.get('price')) != '':
                try:
                    price_val = max(0.0, min(1000000.0, float(data.get('price'))))
                except (TypeError, ValueError):
                    return jsonify({'success': False, 'message': 'Starting budget must be a valid number.'}), 400
            cursor.execute(
                """UPDATE destinations
                   SET name = COALESCE(%s, name),
                       country = COALESCE(%s, country),
                       location = COALESCE(%s, location),
                       description = COALESCE(%s, description),
                       best_time_to_visit = COALESCE(%s, best_time_to_visit),
                       image_url = COALESCE(%s, image_url),
                       price = COALESCE(%s, price),
                       is_active = COALESCE(%s, is_active)
                   WHERE destination_id = %s""",
                (
                    data.get('name'), data.get('country'), data.get('location'),
                    data.get('description'), data.get('best_time_to_visit'),
                    data.get('image_url') or data.get('imageUrl'),
                    price_val,
                    None if 'is_active' not in data else (1 if data.get('is_active') else 0),
                    dest_id,
                )
            )
            cursor.execute("SELECT * FROM destinations WHERE destination_id = %s", (dest_id,))
            row = cursor.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Destination not found.'}), 404
            return jsonify({'success': True, 'destination': row})
    finally:
        conn.close()


@app.route('/api/hotels', methods=['GET'])
def flask_hotels():
    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'hotels': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM hotels WHERE is_active = 1 ORDER BY hotel_id ASC")
            return jsonify({'success': True, 'hotels': cursor.fetchall()})
    except Exception:
        return jsonify({'success': True, 'hotels': [], 'offline': True})
    finally:
        conn.close()


@app.route('/api/hotels/<int:hotel_id>/room-types', methods=['GET'])
def flask_hotel_room_types(hotel_id):
    check_in = request.args.get('checkIn', '')
    check_out = request.args.get('checkOut', '')
    guests = request.args.get('guests', '1')
    if (check_in or check_out) and (
        not re.fullmatch(r'\d{4}-\d{2}-\d{2}', check_in) or
        not re.fullmatch(r'\d{4}-\d{2}-\d{2}', check_out) or
        check_out <= check_in
    ):
        return jsonify({'success': False, 'message': 'Choose valid check-in and check-out dates.'}), 400
    try:
        guest_count = max(1, min(30, int(guests)))
    except (TypeError, ValueError):
        return jsonify({'success': False, 'message': 'Guest count is invalid.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT r.room_type_id, r.hotel_id, r.room_type, r.nightly_price,
                       r.guest_capacity, r.total_rooms,
                       GREATEST(r.total_rooms - COUNT(b.booking_id), 0) AS available_rooms
                FROM hotel_room_types r
                LEFT JOIN bookings b ON b.room_type_id = r.room_type_id
                    AND b.status IN ('pending', 'confirmed')
                    AND (%s = 0 OR (b.start_date < %s AND b.end_date > %s))
                WHERE r.hotel_id = %s AND r.is_active = 1
                GROUP BY r.room_type_id
                ORDER BY r.nightly_price, r.room_type_id
            """, (int(bool(check_in and check_out)), check_out, check_in, hotel_id))
            room_types = cursor.fetchall()
        for room in room_types:
            room['available'] = int(room['available_rooms']) > 0 and int(room['guest_capacity']) >= guest_count
        return jsonify({'success': True, 'roomTypes': room_types})
    finally:
        conn.close()


@app.route('/api/hotel/properties', methods=['GET', 'POST', 'PUT'])
@role_or_admin('HOTEL_MANAGER')
def manager_properties():
    if is_admin():
        return jsonify({'success': False, 'message': 'Use a hotel manager account.'}), 403
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT manager_id FROM hotel_managers WHERE user_id=%s AND status='ACTIVE' LIMIT 1", (g.auth['sub'],))
            manager = cursor.fetchone()
            if not manager:
                return jsonify({'success': False, 'message': 'No active manager profile found.'}), 404
            manager_id = manager['manager_id']
            if request.method == 'GET':
                cursor.execute("""SELECT hotel_id AS hotelId, name, description, address, image_url AS imageUrl,
                                  amenities, rating FROM hotels WHERE manager_id=%s ORDER BY hotel_id""", (manager_id,))
                return jsonify({'success': True, 'properties': cursor.fetchall()})
            data = request.get_json(silent=True) or {}
            name = str(data.get('name') or '').strip()[:200]
            facilities = data.get('facilities', [])
            if not name or not isinstance(facilities, list) or not all(isinstance(s, str) for s in facilities):
                return jsonify({'success': False, 'message': 'Enter a property name and valid amenities.'}), 400
            fields = (name, str(data.get('description') or ''), str(data.get('address') or '')[:300],
                      str(data.get('imageUrl') or '')[:500], json.dumps(facilities), manager_id)
            if request.method == 'POST':
                cursor.execute("""INSERT INTO hotels (name, description, address, image_url, amenities, manager_id)
                                  VALUES (%s,%s,%s,%s,%s,%s)""", fields)
                hotel_id = cursor.lastrowid
            else:
                hotel_id = data.get('hotelId')
                cursor.execute('SELECT hotel_id FROM hotels WHERE manager_id=%s AND hotel_id=%s', (manager_id, hotel_id))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Property not found.'}), 404
                cursor.execute("""UPDATE hotels SET name=%s, description=%s, address=%s, image_url=%s, amenities=%s
                                  WHERE manager_id=%s AND hotel_id=%s""", (*fields, hotel_id))
            return jsonify({'success': True, 'hotelId': hotel_id}), 201 if request.method == 'POST' else 200
    finally:
        conn.close()


@app.route('/api/hotel/room-types', methods=['GET', 'POST'])
@require_auth
def manage_hotel_room_types():
    if str(g.auth.get('role') or '').upper() != 'HOTEL_MANAGER':
        return jsonify({'success': False, 'message': 'Only hotel managers can manage room inventory.'}), 403
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT hotel_id FROM hotels WHERE manager_id IN (SELECT manager_id FROM hotel_managers WHERE user_id = %s AND status = 'ACTIVE') ORDER BY hotel_id",
                (int(g.auth.get('sub')),)
            )
            owned_hotel_rows = cursor.fetchall()
            owned_hotels = {int(row['hotel_id']) for row in owned_hotel_rows}
            if request.method == 'GET':
                if not owned_hotels:
                    return jsonify({'success': True, 'hotelId': None, 'roomTypes': []})
                ids = tuple(owned_hotels)
                placeholders = ','.join(['%s'] * len(ids))
                cursor.execute(
                    f"SELECT room_type_id AS id, hotel_id AS hotelId, room_type AS roomType, nightly_price AS pricePerNight, guest_capacity AS guestCapacity, total_rooms AS totalRooms, is_active FROM hotel_room_types WHERE hotel_id IN ({placeholders}) ORDER BY room_type_id",
                    ids
                )
                return jsonify({'success': True, 'hotelId': owned_hotel_rows[0]['hotel_id'], 'roomTypes': cursor.fetchall()})

            data = request.get_json(silent=True) or {}
            try:
                price = float(data.get('pricePerNight'))
                capacity = int(data.get('guestCapacity'))
                total_rooms = int(data.get('totalRooms'))
            except (TypeError, ValueError):
                return jsonify({'success': False, 'message': 'Hotel, nightly price, guest capacity, and room count are required.'}), 400
            try:
                hotel_id = int(data.get('hotelId') or owned_hotel_rows[0]['hotel_id'])
            except (TypeError, ValueError, IndexError):
                return jsonify({'success': False, 'message': 'No active hotel is assigned to this account.'}), 400
            room_type = str(data.get('roomType') or '').strip()[:150]
            if hotel_id not in owned_hotels or len(room_type) < 2 or not (0 < price <= 1000000) or not (1 <= capacity <= 30) or not (1 <= total_rooms <= 10000):
                return jsonify({'success': False, 'message': 'Room details are invalid or the hotel is not assigned to this account.'}), 400
            active = 0 if str(data.get('status') or '').lower() in ('booked', 'unavailable') else 1
            cursor.execute(
                "INSERT INTO hotel_room_types (hotel_id, room_type, nightly_price, guest_capacity, total_rooms, is_active) VALUES (%s, %s, %s, %s, %s, %s)",
                (hotel_id, room_type, price, capacity, total_rooms, active)
            )
            return jsonify({'success': True, 'roomType': {
                'id': cursor.lastrowid, 'hotelId': hotel_id, 'roomType': room_type,
                'pricePerNight': price, 'guestCapacity': capacity, 'totalRooms': total_rooms,
                'is_active': active
            }}), 201
    finally:
        conn.close()


@app.route('/api/hotel/room-types/<int:room_type_id>', methods=['PUT', 'DELETE'])
@require_auth
def update_hotel_room_type(room_type_id):
    if str(g.auth.get('role') or '').upper() != 'HOTEL_MANAGER':
        return jsonify({'success': False, 'message': 'Only hotel managers can manage room inventory.'}), 403
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                cursor.execute("""
                    DELETE r FROM hotel_room_types r
                    JOIN hotels h ON h.hotel_id = r.hotel_id
                    JOIN hotel_managers hm ON hm.manager_id = h.manager_id
                    WHERE r.room_type_id = %s AND hm.user_id = %s AND hm.status = 'ACTIVE'
                """, (room_type_id, int(g.auth.get('sub'))))
                if cursor.rowcount == 0:
                    return jsonify({'success': False, 'message': 'Room type not found or not owned by this hotel.'}), 404
                return jsonify({'success': True})

            data = request.get_json(silent=True) or {}
            try:
                price = float(data.get('pricePerNight'))
                capacity = int(data.get('guestCapacity'))
                total_rooms = int(data.get('totalRooms'))
            except (TypeError, ValueError):
                return jsonify({'success': False, 'message': 'Nightly price, guest capacity, and room count are required.'}), 400
            room_type = str(data.get('roomType') or '').strip()[:150]
            active = 0 if str(data.get('status') or '').lower() in ('booked', 'unavailable') else 1
            if len(room_type) < 2 or not (0 < price <= 1000000) or not (1 <= capacity <= 30) or not (1 <= total_rooms <= 10000):
                return jsonify({'success': False, 'message': 'Room details are invalid.'}), 400
            cursor.execute("""
                UPDATE hotel_room_types r
                JOIN hotels h ON h.hotel_id = r.hotel_id
                JOIN hotel_managers hm ON hm.manager_id = h.manager_id
                SET r.room_type = %s, r.nightly_price = %s, r.guest_capacity = %s,
                    r.total_rooms = %s, r.is_active = %s
                WHERE r.room_type_id = %s AND hm.user_id = %s AND hm.status = 'ACTIVE'
            """, (room_type, price, capacity, total_rooms, active, room_type_id, int(g.auth.get('sub'))))
            if cursor.rowcount == 0:
                cursor.execute("""
                    SELECT r.room_type_id FROM hotel_room_types r
                    JOIN hotels h ON h.hotel_id = r.hotel_id
                    JOIN hotel_managers hm ON hm.manager_id = h.manager_id
                    WHERE r.room_type_id = %s AND hm.user_id = %s AND hm.status = 'ACTIVE'
                """, (room_type_id, int(g.auth.get('sub'))))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Room type not found or not owned by this hotel.'}), 404
        return jsonify({'success': True})
    finally:
        conn.close()


def prepare_vehicle_schedule(cursor, data):
    if 'status' not in data and 'travelDate' not in data:
        return
    status = data.get('status')
    travel_date = data.get('travelDate') or None
    if status is not None and status not in ('On Schedule', 'Delayed', 'Departed', 'Cancelled'):
        raise ValueError('Invalid schedule status.')
    if travel_date:
        datetime.date.fromisoformat(str(travel_date))
    # Additive storage for existing installations. Never alter existing vehicle rows.
    cursor.execute("""CREATE TABLE IF NOT EXISTS vehicle_schedules (
        vehicle_id INT PRIMARY KEY, travel_date DATE, schedule_status VARCHAR(30)
    )""")
    return travel_date, status


def save_vehicle_schedule(cursor, vehicle_id, schedule):
    if not schedule:
        return
    travel_date, status = schedule
    cursor.execute("""INSERT INTO vehicle_schedules (vehicle_id, travel_date, schedule_status)
                      VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE
                      travel_date = COALESCE(%s, travel_date),
                      schedule_status = COALESCE(%s, schedule_status)""",
                   (vehicle_id, travel_date, status, travel_date, status))


@app.route('/api/vehicles', methods=['GET', 'POST'])
@app.route('/api/transport', methods=['GET'])
def flask_vehicles():
    if request.method == 'POST':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRANSPORT_PROVIDER'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
            g.auth = payload
        else:
            g.auth = {'sub': 0, 'role': 'ADMIN'}
        data = request.get_json(silent=True) or {}
        model = str(data.get('model') or data.get('title') or '').strip()[:150]
        vtype = str(data.get('type') or data.get('serviceType') or 'car').strip().lower()[:100]
        if not model:
            return jsonify({'success': False, 'message': 'Vehicle or service name is required.'}), 400
        try:
            price = max(1.0, min(100000.0, float(data.get('pricePerDay') or data.get('price_per_day') or data.get('price') or 0)))
            capacity = max(1, min(1000, int(data.get('capacity') or 4)))
            raw_avail = data.get('seatsAvailable') if data.get('seatsAvailable') is not None else data.get('available_seats')
            avail_seats = max(0, min(capacity, int(raw_avail))) if raw_avail is not None else capacity
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'Price and capacity must be valid numbers.'}), 400
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                tprovider_id = None
                if not is_admin():
                    cursor.execute("SELECT tprovider_id FROM transport_providers WHERE user_id = %s LIMIT 1", (int(g.auth['sub']),))
                    tp = cursor.fetchone()
                    if not tp:
                        return jsonify({'success': False, 'message': 'Transport profile not found.'}), 404
                    tprovider_id = tp['tprovider_id']
                try:
                    schedule = prepare_vehicle_schedule(cursor, data)
                except ValueError:
                    return jsonify({'success': False, 'message': 'Invalid schedule status or date.'}), 400
                conn.begin()
                cursor.execute(
                    """INSERT INTO vehicles
                       (tprovider_id, type, model, capacity, available_seats, price_per_day, origin, destination, departure_time, arrival_time, duration, image_url, is_active)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 1)""",
                    (
                        tprovider_id, vtype, model, capacity, avail_seats, price,
                        str(data.get('origin') or '').strip()[:150] or None,
                        str(data.get('destination') or '').strip()[:150] or None,
                        str(data.get('departureTime') or data.get('departure_time') or '').strip()[:40] or None,
                        str(data.get('arrivalTime') or data.get('arrival_time') or '').strip()[:40] or None,
                        str(data.get('duration') or '').strip()[:40] or None,
                        str(data.get('imageUrl') or data.get('image_url') or '/vehicle-images/mercedes-e-class.webp').strip()[:500]
                    )
                )
                vid = cursor.lastrowid
                save_vehicle_schedule(cursor, vid, schedule)
                conn.commit()
                cursor.execute("SELECT *, COALESCE(available_seats, capacity) AS available_seats FROM vehicles WHERE vehicle_id = %s", (vid,))
                return jsonify({'success': True, 'vehicle': cursor.fetchone()}), 201
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'vehicles': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT *, COALESCE(available_seats, capacity) AS available_seats FROM vehicles WHERE is_active = 1 ORDER BY vehicle_id ASC")
            return jsonify({'success': True, 'vehicles': cursor.fetchall()})
    except Exception:
        return jsonify({'success': True, 'vehicles': [], 'offline': True})
    finally:
        conn.close()


@app.get('/api/provider/vehicles')
@role_or_admin('TRANSPORT_PROVIDER')
def provider_vehicles():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if is_admin():
                cursor.execute('SELECT *, COALESCE(available_seats, capacity) AS available_seats FROM vehicles ORDER BY vehicle_id')
            else:
                cursor.execute("""SELECT v.*, COALESCE(v.available_seats, v.capacity) AS available_seats FROM vehicles v JOIN transport_providers p
                                  ON p.tprovider_id = v.tprovider_id
                                  WHERE p.user_id = %s ORDER BY v.vehicle_id""", (g.auth['sub'],))
            vehicles = cursor.fetchall()
            if vehicles:
                try:
                    ids = tuple(v['vehicle_id'] for v in vehicles)
                    placeholders = ','.join(['%s'] * len(ids))
                    cursor.execute(f"SELECT * FROM vehicle_schedules WHERE vehicle_id IN ({placeholders})", ids)
                    schedules = {row['vehicle_id']: row for row in cursor.fetchall()}
                except Exception as error:
                    if error.args[:1] != (1146,):  # No schedules have been saved yet.
                        raise
                    schedules = {}
                for vehicle in vehicles:
                    schedule = schedules.get(vehicle['vehicle_id'], {})
                    vehicle['travelDate'] = str(schedule.get('travel_date') or '')
                    vehicle['status'] = schedule.get('schedule_status') or 'On Schedule'
            return jsonify({'success': True, 'vehicles': vehicles})
    finally:
        conn.close()


@app.route('/api/vehicles/<int:vehicle_id>', methods=['PUT', 'DELETE'])
@role_or_admin('TRANSPORT_PROVIDER')
def flask_vehicle_item(vehicle_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if request.method == 'DELETE':
                cursor.execute("UPDATE vehicles SET is_active = 0 WHERE vehicle_id = %s", (vehicle_id,))
                if cursor.rowcount == 0:
                    return jsonify({'success': False, 'message': 'Vehicle not found.'}), 404
                return jsonify({'success': True, 'message': f'Vehicle #{vehicle_id} removed.'})
            data = request.get_json(silent=True) or {}
            if not is_admin():
                cursor.execute("""SELECT v.vehicle_id FROM vehicles v JOIN transport_providers p
                                  ON p.tprovider_id = v.tprovider_id
                                  WHERE v.vehicle_id = %s AND p.user_id = %s""", (vehicle_id, g.auth['sub']))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Route not found.'}), 404
            schedule = None
            if 'status' in data or 'travelDate' in data:
                cursor.execute('SELECT vehicle_id FROM vehicles WHERE vehicle_id = %s', (vehicle_id,))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Route not found.'}), 404
                try:
                    schedule = prepare_vehicle_schedule(cursor, data)
                except ValueError:
                    return jsonify({'success': False, 'message': 'Invalid schedule status or date.'}), 400
            price_val = None
            if data.get('pricePerDay') is not None or data.get('price_per_day') is not None or data.get('price') is not None:
                try:
                    price_val = max(1.0, min(100000.0, float(data.get('pricePerDay') or data.get('price_per_day') or data.get('price'))))
                except (TypeError, ValueError):
                    return jsonify({'success': False, 'message': 'Price must be a valid number.'}), 400
            cap_val = None
            if data.get('capacity') is not None and str(data.get('capacity')) != '':
                try:
                    cap_val = max(1, min(1000, int(data.get('capacity'))))
                except (TypeError, ValueError):
                    return jsonify({'success': False, 'message': 'Capacity must be a valid integer.'}), 400
            avail_val = None
            raw_avail = data.get('seatsAvailable') if 'seatsAvailable' in data else data.get('available_seats')
            if raw_avail is not None and str(raw_avail) != '':
                try:
                    avail_val = max(0, min(1000, int(raw_avail)))
                except (TypeError, ValueError):
                    return jsonify({'success': False, 'message': 'Available seats must be a valid integer.'}), 400
            conn.begin()
            cursor.execute(
                """UPDATE vehicles
                   SET type = COALESCE(%s, type),
                       model = COALESCE(%s, model),
                       capacity = COALESCE(%s, capacity),
                       available_seats = LEAST(COALESCE(%s, capacity), COALESCE(%s, available_seats, COALESCE(%s, capacity))),
                       price_per_day = COALESCE(%s, price_per_day),
                       origin = COALESCE(%s, origin),
                       destination = COALESCE(%s, destination),
                       departure_time = COALESCE(%s, departure_time),
                       arrival_time = COALESCE(%s, arrival_time),
                       duration = COALESCE(%s, duration),
                       image_url = COALESCE(%s, image_url),
                       is_active = COALESCE(%s, is_active)
                   WHERE vehicle_id = %s""",
                (
                    str(data.get('type') or data.get('serviceType')).strip().lower()[:100] if (data.get('type') or data.get('serviceType')) else None,
                    str(data.get('model') or data.get('title')).strip()[:150] if (data.get('model') or data.get('title')) else None,
                    cap_val,
                    cap_val,
                    avail_val,
                    cap_val,
                    price_val,
                    str(data['origin']).strip()[:150] if 'origin' in data else None,
                    str(data['destination']).strip()[:150] if 'destination' in data else None,
                    str(data.get('departureTime') or data.get('departure_time')).strip()[:40] if ('departureTime' in data or 'departure_time' in data) else None,
                    str(data.get('arrivalTime') or data.get('arrival_time')).strip()[:40] if ('arrivalTime' in data or 'arrival_time' in data) else None,
                    str(data['duration']).strip()[:40] if 'duration' in data else None,
                    str(data.get('imageUrl') or data.get('image_url')).strip()[:500] if (data.get('imageUrl') or data.get('image_url')) else None,
                    int(data['active']) if isinstance(data.get('active'), bool) else None,
                    vehicle_id,
                )
            )
            save_vehicle_schedule(cursor, vehicle_id, schedule)
            conn.commit()
            cursor.execute("SELECT *, COALESCE(available_seats, capacity) AS available_seats FROM vehicles WHERE vehicle_id = %s", (vehicle_id,))
            row = cursor.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Vehicle not found.'}), 404
            return jsonify({'success': True, 'vehicle': row})
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.route('/api/vehicles/<int:vehicle_id>/seats', methods=['POST'])
@require_auth
def flask_vehicle_seats(vehicle_id):
    data = request.get_json(silent=True) or {}
    action = str(data.get('action') or 'decrement').strip().lower()
    if action not in ('decrement', 'restore'):
        return jsonify({'success': False, 'message': 'Seat action must be decrement or restore.'}), 400
    try:
        count = int(data.get('count') or 1)
    except (TypeError, ValueError):
        return jsonify({'success': False, 'message': 'Seat count must be an integer.'}), 400
    if count < 1 or count > 100:
        return jsonify({'success': False, 'message': 'Seat count must be between 1 and 100.'}), 400
    conn = get_db_connection()
    try:
        conn.begin()
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT vehicle_id, capacity, COALESCE(available_seats, capacity) AS available_seats FROM vehicles WHERE vehicle_id = %s FOR UPDATE",
                (vehicle_id,)
            )
            row = cursor.fetchone()
            if not row:
                conn.rollback()
                return jsonify({'success': False, 'message': 'Transport service not found.'}), 404
            if action == 'decrement':
                cursor.execute(
                    """UPDATE vehicles
                       SET available_seats = COALESCE(available_seats, capacity) - %s
                       WHERE vehicle_id = %s AND COALESCE(available_seats, capacity) >= %s""",
                    (count, vehicle_id, count)
                )
                if cursor.rowcount == 0:
                    conn.rollback()
                    return jsonify({'success': False, 'message': 'Not enough seats remaining on this transport service.'}), 409
            else:
                cursor.execute(
                    """UPDATE vehicles
                       SET available_seats = LEAST(capacity, COALESCE(available_seats, capacity) + %s)
                       WHERE vehicle_id = %s""",
                    (count, vehicle_id)
                )
            cursor.execute("SELECT COALESCE(available_seats, capacity) AS available_seats FROM vehicles WHERE vehicle_id = %s", (vehicle_id,))
            updated = cursor.fetchone()
        conn.commit()
        return jsonify({'success': True, 'vehicleId': vehicle_id, 'availableSeats': int(updated['available_seats'])})
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


@app.route('/api/faqs', methods=['GET', 'POST'])
def flask_faqs():
    if request.method == 'POST':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        data = request.get_json(silent=True) or {}
        question = str(data.get('question') or '').strip()[:500]
        answer = str(data.get('answer') or '').strip()[:4000]
        if len(question) < 5 or len(answer) < 5:
            return jsonify({'success': False, 'message': 'Question and answer are required.'}), 400
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO faqs (question, answer, category, sort_order, is_active) VALUES (%s, %s, %s, %s, 1)",
                    (question, answer, str(data.get('category') or 'General').strip()[:100], int(data.get('sort_order') or 1))
                )
                fid = cursor.lastrowid
                cursor.execute("SELECT * FROM faqs WHERE faq_id = %s", (fid,))
                return jsonify({'success': True, 'faq': cursor.fetchone()}), 201
        finally:
            conn.close()

    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'faqs': [], 'offline': True})
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, faq_id ASC")
            return jsonify({'success': True, 'faqs': cursor.fetchall()})
    except Exception:
        return jsonify({'success': True, 'faqs': [], 'offline': True})
    finally:
        conn.close()


@app.get('/api/admin/catalog/<kind>')
@role_or_admin('TRAVEL_AGENT')
def admin_catalog(kind):
    if not is_admin() and kind != 'packages':
        return jsonify({'success': False, 'message': 'Administrator access required.'}), 403
    # Inactive records must remain reachable for reactivation, outside CDN-cached public lists.
    queries = {
        'packages': 'SELECT * FROM packages ORDER BY package_id',
        'destinations': 'SELECT * FROM destinations ORDER BY destination_id',
        'faqs': 'SELECT * FROM faqs ORDER BY sort_order, faq_id',
    }
    if kind not in queries:
        return jsonify({'success': False, 'message': 'Unknown catalogue.'}), 404
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(queries[kind])
            return jsonify({'success': True, kind: cursor.fetchall()})
    finally:
        conn.close()


@app.put('/api/admin/catalog/<kind>/<int:item_id>/visibility')
@role_or_admin('TRAVEL_AGENT')
def admin_visibility(kind, item_id):
    if not is_admin() and kind != 'packages':
        return jsonify({'success': False, 'message': 'Administrator access required.'}), 403
    keys = {'packages': 'package_id', 'destinations': 'destination_id', 'faqs': 'faq_id'}
    value = (request.get_json(silent=True) or {}).get('active')
    if kind not in keys or not isinstance(value, bool):
        return jsonify({'success': False, 'message': 'Invalid visibility setting.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(f"UPDATE {kind} SET is_active = %s WHERE {keys[kind]} = %s", (int(value), item_id))
            if not cursor.rowcount:
                cursor.execute(f"SELECT 1 FROM {kind} WHERE {keys[kind]} = %s", (item_id,))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Record not found.'}), 404
            return jsonify({'success': True})
    finally:
        conn.close()


@app.put('/api/faqs/<int:faq_id>')
@admin_only
def edit_faq(faq_id):
    data = request.get_json(silent=True) or {}
    question = str(data.get('question') or '').strip()
    answer = str(data.get('answer') or '').strip()
    try:
        order = int(data.get('sort_order') or 1)
    except (ValueError, TypeError):
        return jsonify({'success': False, 'message': 'Invalid sort order.'}), 400
    if not question or not answer:
        return jsonify({'success': False, 'message': 'Question and answer are required.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute('SELECT faq_id FROM faqs WHERE faq_id = %s', (faq_id,))
            if not cursor.fetchone():
                return jsonify({'success': False, 'message': 'FAQ not found.'}), 404
            cursor.execute('UPDATE faqs SET question=%s, answer=%s, category=%s, sort_order=%s WHERE faq_id=%s',
                           (question, answer, str(data.get('category') or 'General')[:100], order, faq_id))
        return jsonify({'success': True})
    finally:
        conn.close()


@app.route('/api/faqs/<int:faq_id>', methods=['DELETE'])
@admin_only
def flask_delete_faq(faq_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM faqs WHERE faq_id = %s", (faq_id,))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'FAQ not found.'}), 404
        return jsonify({'success': True, 'message': f'FAQ #{faq_id} deleted.'})
    finally:
        conn.close()


@app.route('/api/coupons', methods=['GET', 'POST'])
def flask_list_coupons():
    """Return active promo coupons (GET public) or create a new coupon (POST admin)."""
    if request.method == 'POST':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        data = request.get_json(silent=True) or {}
        code = str(data.get('code') or '').strip().upper()[:50]
        dtype = str(data.get('discount_type') or 'percentage').strip().lower()
        if not re.fullmatch(r'[A-Z0-9_-]{3,50}', code) or dtype not in ('percentage', 'fixed'):
            return jsonify({'success': False, 'message': 'Enter a valid alphanumeric coupon code and discount type.'}), 400
        try:
            dval = float(data.get('discount_value') or 0)
            min_amt = max(0.0, float(data.get('min_amount') or 0))
            max_uses = int(data.get('max_uses') or 100)
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'Discount value, min amount, and max uses must be numeric.'}), 400
        if dval <= 0 or (dtype == 'percentage' and dval > 90):
            return jsonify({'success': False, 'message': 'Discount value is out of allowed range.'}), 400
        expires_at = str(data.get('expires_at') or '').strip() or None
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT coupon_id FROM coupons WHERE UPPER(code) = %s", (code,))
                if cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Coupon code already exists.'}), 409
                cursor.execute(
                    "INSERT INTO coupons (code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active) VALUES (%s, %s, %s, %s, %s, 0, %s, 1)",
                    (code, dtype, dval, min_amt, max_uses, expires_at)
                )
                cid = cursor.lastrowid
                cursor.execute("SELECT coupon_id, code, discount_type, discount_value, min_amount, max_uses, used_count, expires_at, is_active FROM coupons WHERE coupon_id = %s", (cid,))
                return jsonify({'success': True, 'coupon': cursor.fetchone()}), 201
        finally:
            conn.close()

    try:
        conn = get_db_connection()
    except Exception:
        return jsonify({'success': True, 'coupons': []})
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT coupon_id, code, discount_type, discount_value, min_amount, expires_at, is_active
                FROM coupons
                WHERE is_active = 1
                  AND (expires_at IS NULL OR expires_at >= CURDATE())
                ORDER BY coupon_id ASC
                """
            )
            rows = cursor.fetchall() or []
        coupons = []
        for r in rows:
            coupons.append({
                'coupon_id': r['coupon_id'],
                'code': r['code'],
                'discount_type': r['discount_type'],
                'discount_value': float(r['discount_value'] or 0),
                'min_amount': float(r['min_amount'] or 0),
                'expires_at': str(r['expires_at']) if r.get('expires_at') else None,
                'is_active': bool(r.get('is_active')),
            })
        return jsonify({'success': True, 'coupons': coupons})
    except Exception:
        return jsonify({'success': True, 'coupons': []})
    finally:
        conn.close()


@app.route('/api/coupons/<int:coupon_id>', methods=['DELETE'])
@admin_only
def flask_delete_coupon(coupon_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM coupons WHERE coupon_id = %s", (coupon_id,))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Coupon not found.'}), 404
        return jsonify({'success': True, 'message': f'Coupon #{coupon_id} deleted.'})
    finally:
        conn.close()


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


@app.route('/api/contact', methods=['GET', 'POST'])
def flask_contact():
    if request.method == 'GET':
        if not admin_key_matches():
            payload = current_auth()
            if not payload:
                return jsonify({'success': False, 'message': 'Please sign in to continue.'}), 401
            if str(payload.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                return jsonify({'success': False, 'message': 'You do not have permission to do that.'}), 403
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT * FROM contact_messages ORDER BY contact_id DESC")
                return jsonify({'success': True, 'messages': cursor.fetchall()})
        finally:
            conn.close()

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
@app.route('/api/admin/contacts', methods=['GET'])
@admin_only
def flask_contact_messages():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM contact_messages ORDER BY contact_id DESC")
            return jsonify({'success': True, 'messages': cursor.fetchall()})
    finally:
        conn.close()


@app.put('/api/contact/messages/<int:contact_id>/read')
@admin_only
def mark_contact_read(contact_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute('SELECT contact_id FROM contact_messages WHERE contact_id = %s', (contact_id,))
            if not cursor.fetchone():
                return jsonify({'success': False, 'message': 'Message not found.'}), 404
            cursor.execute('UPDATE contact_messages SET is_read = 1 WHERE contact_id = %s', (contact_id,))
        return jsonify({'success': True})
    finally:
        conn.close()


@app.route('/api/contact/messages/<int:contact_id>/reply', methods=['POST'])
@admin_only
def flask_reply_contact_message(contact_id):
    data = request.get_json(silent=True) or {}
    reply = str(data.get('reply') or '').strip()[:4000]
    if len(reply) < 2:
        return jsonify({'success': False, 'message': 'Reply text is required.'}), 400
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "UPDATE contact_messages SET reply = %s, is_read = 1, replied_at = NOW() WHERE contact_id = %s",
                (reply, contact_id)
            )
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Contact message not found.'}), 404
        return jsonify({'success': True, 'message': 'Reply saved successfully.'})
    finally:
        conn.close()


@app.route('/api/contact/messages/<int:contact_id>', methods=['DELETE'])
@admin_only
def flask_delete_contact_message(contact_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("DELETE FROM contact_messages WHERE contact_id = %s", (contact_id,))
            if cursor.rowcount == 0:
                return jsonify({'success': False, 'message': 'Contact message not found.'}), 404
        return jsonify({'success': True, 'message': f'Message #{contact_id} deleted.'})
    finally:
        conn.close()


@app.route('/api/partner-applications', methods=['GET'])
@admin_only
def list_partner_applications_alias():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT * FROM partner_applications ORDER BY application_id DESC")
            return jsonify({'success': True, 'applications': cursor.fetchall()})
    finally:
        conn.close()


@app.route('/api/admin/stats', methods=['GET'])
@admin_only
def flask_admin_stats():
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT
                    (SELECT COUNT(*) FROM users) AS users_count,
                    (SELECT COUNT(*) FROM bookings WHERE status != 'cancelled') AS bookings_count,
                    (SELECT COALESCE(SUM(total_amount), 0) FROM bookings WHERE status != 'cancelled') AS revenue,
                    (SELECT COUNT(*) FROM packages WHERE is_active = 1) AS packages_count,
                    (SELECT COUNT(*) FROM destinations WHERE is_active = 1) AS destinations_count,
                    (SELECT COUNT(*) FROM hotels WHERE is_active = 1) AS hotels_count,
                    (SELECT COUNT(*) FROM partner_applications WHERE LOWER(status) = 'pending') AS pending_apps,
                    (SELECT COUNT(*) FROM support_tickets WHERE LOWER(status) != 'resolved') AS open_tickets,
                    (SELECT COUNT(*) FROM contact_messages WHERE is_read = 0) AS unread_contacts
            """)
            row = cursor.fetchone() or {}
        return jsonify({
            'success': True,
            'stats': {
                'users': int(row.get('users_count') or 0),
                'bookings': int(row.get('bookings_count') or 0),
                'revenue': float(row.get('revenue') or 0),
                'packages': int(row.get('packages_count') or 0),
                'destinations': int(row.get('destinations_count') or 0),
                'hotels': int(row.get('hotels_count') or 0),
                'pendingApplications': int(row.get('pending_apps') or 0),
                'openTickets': int(row.get('open_tickets') or 0),
                'unreadMessages': int(row.get('unread_contacts') or 0),
            }
        })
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


# ----------------- UNIFIED PARTNER & ADMIN PROFILE PERSISTENCE -----------------
@app.route('/api/provider/profile', methods=['GET', 'PUT'])
@require_auth
def flask_provider_profile():
    uid = int(g.auth['sub'])
    role = str(g.auth.get('role') or '').upper()
    conn = get_db_connection()
    try:
        with conn.cursor() as cursor:
            if role in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN'):
                if request.method == 'GET':
                    cursor.execute("SELECT admin_id AS id, name, email, phone, avatar_url FROM admin WHERE admin_id = %s", (uid,))
                    return jsonify({'success': True, 'profile': cursor.fetchone() or {}})
                data = request.get_json(silent=True) or {}
                cursor.execute(
                    "UPDATE admin SET name = COALESCE(%s, name), phone = COALESCE(%s, phone), avatar_url = COALESCE(%s, avatar_url) WHERE admin_id = %s",
                    (
                        str(data['name']).strip()[:100] if data.get('name') else None,
                        str(data['phone']).strip()[:40] if 'phone' in data else None,
                        str(data['avatarUrl'] if 'avatarUrl' in data else data.get('photoUrl')).strip()[:500] if ('avatarUrl' in data or 'photoUrl' in data) else None,
                        uid
                    )
                )
                cursor.execute("SELECT admin_id AS id, name, email, phone, avatar_url FROM admin WHERE admin_id = %s", (uid,))
                return jsonify({'success': True, 'profile': cursor.fetchone() or {}, 'message': 'Admin profile saved to database.'})

            if role == 'TRANSPORT_PROVIDER':
                if request.method == 'GET':
                    cursor.execute("SELECT * FROM transport_providers WHERE user_id = %s LIMIT 1", (uid,))
                    return jsonify({'success': True, 'profile': cursor.fetchone() or {}})
                data = request.get_json(silent=True) or {}
                vtypes = data.get('vehicleTypes')
                vregions = data.get('operatingRegions')
                vtypes_json = json.dumps([s.strip() for s in str(vtypes).split(',') if s.strip()]) if isinstance(vtypes, str) else (json.dumps(vtypes) if isinstance(vtypes, list) else None)
                vreg_json = json.dumps([s.strip() for s in str(vregions).split(',') if s.strip()]) if isinstance(vregions, str) else (json.dumps(vregions) if isinstance(vregions, list) else None)
                fleet_val = None
                if data.get('fleetSize') is not None and str(data.get('fleetSize')) != '':
                    try:
                        fleet_val = max(1, min(10000, int(data['fleetSize'])))
                    except (TypeError, ValueError):
                        fleet_val = None
                cursor.execute(
                    """UPDATE transport_providers
                       SET company_name = COALESCE(%s, company_name),
                           business_license = COALESCE(%s, business_license),
                           fleet_size = COALESCE(%s, fleet_size),
                           vehicle_types = COALESCE(%s, vehicle_types),
                           service_regions = COALESCE(%s, service_regions),
                           contact_email = COALESCE(%s, contact_email),
                           contact_phone = COALESCE(%s, contact_phone),
                           office_address = COALESCE(%s, office_address)
                       WHERE user_id = %s""",
                    (
                        str(data['companyName']).strip()[:150] if data.get('companyName') else None,
                        str(data['licenseNumber']).strip()[:100] if 'licenseNumber' in data else None,
                        fleet_val,
                        vtypes_json,
                        vreg_json,
                        str(data['contactEmail']).strip()[:150] if 'contactEmail' in data else None,
                        str(data['contactPhone']).strip()[:30] if 'contactPhone' in data else None,
                        str(data['registeredAddress']).strip()[:500] if 'registeredAddress' in data else None,
                        uid
                    )
                )
                cursor.execute("SELECT * FROM transport_providers WHERE user_id = %s LIMIT 1", (uid,))
                return jsonify({'success': True, 'profile': cursor.fetchone() or {}, 'message': 'Transport profile saved to database.'})

            if role == 'HOTEL_MANAGER':
                if request.method == 'GET':
                    cursor.execute("SELECT hm.*, u.name AS manager_name, u.phone AS manager_phone FROM hotel_managers hm JOIN users u ON u.user_id = hm.user_id WHERE hm.user_id = %s LIMIT 1", (uid,))
                    return jsonify({'success': True, 'profile': cursor.fetchone() or {}})
                data = request.get_json(silent=True) or {}
                if data.get('fullName') or data.get('phone'):
                    cursor.execute(
                        "UPDATE users SET name = COALESCE(%s, name), phone = COALESCE(%s, phone) WHERE user_id = %s",
                        (str(data['fullName']).strip()[:100] if data.get('fullName') else None, str(data['phone']).strip()[:40] if 'phone' in data else None, uid)
                    )
                cursor.execute(
                    "UPDATE hotel_managers SET hotel_name = COALESCE(%s, hotel_name), contact_phone = COALESCE(%s, contact_phone), contact_email = COALESCE(%s, contact_email) WHERE user_id = %s",
                    (
                        str(data['propertyAssigned']).strip()[:150] if data.get('propertyAssigned') else None,
                        str(data['phone']).strip()[:30] if 'phone' in data else None,
                        str(data['email']).strip()[:150] if 'email' in data else None,
                        uid
                    )
                )
                cursor.execute("SELECT * FROM hotel_managers WHERE user_id = %s LIMIT 1", (uid,))
                return jsonify({'success': True, 'profile': cursor.fetchone() or {}, 'message': 'Hotel manager profile saved to database.'})

            if role == 'TOUR_GUIDE':
                if request.method == 'PUT':
                    cursor.execute("SELECT guide_id FROM tour_guides WHERE user_id = %s", (uid,))
                    if not cursor.fetchone():
                        return jsonify({'success': False, 'message': 'Tour guide profile not found.'}), 404
                if request.method == 'GET':
                    cursor.execute("SELECT * FROM tour_guides WHERE user_id = %s LIMIT 1", (uid,))
                    return jsonify({'success': True, 'profile': cursor.fetchone() or {}})
                data = request.get_json(silent=True) or {}
                langs = data.get('languages')
                langs_json = json.dumps([s.strip() for s in str(langs).split(',') if s.strip()]) if isinstance(langs, str) else (json.dumps(langs) if isinstance(langs, list) else None)
                rate_val = None
                if data.get('dailyRate') is not None and str(data.get('dailyRate')) != '':
                    try:
                        rate_val = max(1.0, min(100000.0, float(data['dailyRate'])))
                    except (TypeError, ValueError):
                        rate_val = None
                active_val = None
                if 'status' in data:
                    active_val = 0 if str(data['status']).lower() in ('unavailable', 'offline', 'paused', 'off duty') else 1
                cursor.execute(
                    """UPDATE tour_guides
                       SET name = COALESCE(%s, name),
                           bio = COALESCE(%s, bio),
                           location = COALESCE(%s, location),
                           languages = COALESCE(%s, languages),
                           price_per_day = COALESCE(%s, price_per_day),
                           photo_url = COALESCE(%s, photo_url),
                           is_active = COALESCE(%s, is_active)
                       WHERE user_id = %s""",
                    (
                        str(data['name']).strip()[:100] if data.get('name') else None,
                        str(data['bio']).strip()[:2000] if 'bio' in data else None,
                        str(data['location']).strip()[:200] if 'location' in data else None,
                        langs_json,
                        rate_val,
                        str(data['avatarUrl']).strip()[:500] if data.get('avatarUrl') else None,
                        active_val,
                        uid
                    )
                )
                cursor.execute("SELECT * FROM tour_guides WHERE user_id = %s LIMIT 1", (uid,))
                return jsonify({'success': True, 'profile': cursor.fetchone() or {}, 'message': 'Tour guide profile saved to database.'})

            if role == 'TRAVEL_AGENT':
                if request.method == 'GET':
                    cursor.execute("SELECT a.*, u.name AS staff_name, u.phone AS staff_phone, u.avatar_url AS staff_avatar FROM travel_agents a JOIN users u ON u.user_id = a.user_id WHERE a.user_id = %s LIMIT 1", (uid,))
                    return jsonify({'success': True, 'profile': cursor.fetchone() or {}})
                data = request.get_json(silent=True) or {}
                cursor.execute("SELECT tagent_id FROM travel_agents WHERE user_id = %s", (uid,))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Agency profile not found.'}), 404
                try:
                    years = int(data['experienceYears']) if 'experienceYears' in data else None
                except (ValueError, TypeError):
                    return jsonify({'success': False, 'message': 'Invalid experience.'}), 400
                destinations = json.dumps([s.strip() for s in str(data['destinations']).split(',') if s.strip()]) if 'destinations' in data else None
                cursor.execute(
                    """UPDATE travel_agents
                       SET agency_name = COALESCE(%s, agency_name),
                           experience_years = COALESCE(%s, experience_years),
                           destinations_covered = COALESCE(%s, destinations_covered),
                           license_number = COALESCE(%s, license_number),
                           contact_email = COALESCE(%s, contact_email),
                           contact_phone = COALESCE(%s, contact_phone),
                           office_address = COALESCE(%s, office_address)
                       WHERE user_id = %s""",
                    (
                        str(data['agencyName']).strip()[:150] if data.get('agencyName') else None, years, destinations,
                        str(data['licenseNumber']).strip()[:100] if 'licenseNumber' in data else None,
                        str(data['contactEmail']).strip()[:150] if 'contactEmail' in data else None,
                        str(data['contactPhone']).strip()[:30] if 'contactPhone' in data else None,
                        str(data['officeAddress']).strip()[:500] if 'officeAddress' in data else None,
                        uid
                    )
                )
                if data.get('fullName'):
                    cursor.execute("UPDATE users SET name=%s, phone=COALESCE(%s, phone), avatar_url=COALESCE(%s, avatar_url) WHERE user_id=%s",
                                   (str(data['fullName']).strip()[:100], str(data['phone'])[:30] if 'phone' in data else None,
                                    str(data['avatarUrl'])[:500] if 'avatarUrl' in data else None, uid))
                cursor.execute("SELECT * FROM travel_agents WHERE user_id = %s LIMIT 1", (uid,))
                return jsonify({'success': True, 'profile': cursor.fetchone() or {}, 'message': 'Agency profile saved to database.'})

            return jsonify({'success': False, 'message': 'Profile endpoint is restricted to staff and partner roles.'}), 403
    finally:
        conn.close()


# ----------------- STRUCTURED JSON API ERROR HANDLERS -----------------
@app.errorhandler(404)
def api_not_found(_err):
    return jsonify({'success': False, 'message': 'Endpoint not found.', 'requestId': getattr(g, 'request_id', '')}), 404


@app.errorhandler(405)
def api_method_not_allowed(_err):
    return jsonify({'success': False, 'message': 'HTTP method not allowed for this endpoint.', 'requestId': getattr(g, 'request_id', '')}), 405


@app.errorhandler(413)
def api_payload_too_large(_err):
    return jsonify({'success': False, 'message': 'Request payload is too large.', 'requestId': getattr(g, 'request_id', '')}), 413


@app.errorhandler(500)
def api_server_error(_err):
    return jsonify({'success': False, 'message': 'An unexpected server error occurred.', 'requestId': getattr(g, 'request_id', '')}), 500


if __name__ == '__main__':
    print(f"TravelSphere Python Flask Backend running on http://localhost:{PORT}")
    app.run(host='0.0.0.0', port=PORT, debug=False)
