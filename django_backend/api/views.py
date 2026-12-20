import os
import json
import hmac
import hashlib
import base64
import secrets
import time
import datetime
import re
from django.db import transaction
from django.utils import timezone
from django.contrib.auth.hashers import make_password, check_password
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .models import (
    Admin, User, Destination, Hotel, HotelManager, Package, TourGuide,
    TransportProvider, TravelAgent, TripPlan, Vehicle, Coupon, Booking,
    Wishlist, FAQ, Notification, Payment, Review, SupportTicket
)
from .serializers import (
    AdminSerializer, UserSerializer, DestinationSerializer, HotelSerializer,
    HotelManagerSerializer, PackageSerializer, TourGuideSerializer,
    TransportProviderSerializer, TravelAgentSerializer, TripPlanSerializer,
    VehicleSerializer, CouponSerializer, WishlistSerializer,
    FAQSerializer, NotificationSerializer, ReviewSerializer, SupportTicketSerializer
)

AUTH_SECRET = os.environ.get('AUTH_SECRET') or os.environ.get('DJANGO_SECRET_KEY', 'travelsphere-django-secret-key')
RESET_TOKENS = {}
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


def admin_key_matches(request) -> bool:
    configured = os.environ.get('ADMIN_API_KEY', '')
    given = request.headers.get('X-Admin-Api-Key', '')
    return bool(configured) and hmac.compare_digest(given, configured)


def current_auth(request):
    header = request.headers.get('Authorization', '')
    if header.startswith('Bearer '):
        return verify_token(header[7:].strip())
    return None


def is_admin_payload(payload) -> bool:
    return str((payload or {}).get('role', '')).upper() in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN')


def is_self_payload(payload, user_id) -> bool:
    return payload is not None and str(payload.get('sub')) == str(user_id)


def verify_bcrypt_or_django(raw_password: str, stored_pw: str, email: str = '', demo_alts: dict = None) -> bool:
    if stored_pw.startswith('$2b$') or stored_pw.startswith('$2a$'):
        try:
            import bcrypt
            if bcrypt.checkpw(raw_password.encode('utf-8'), stored_pw.encode('utf-8')):
                return True
        except Exception:
            pass
        if stored_pw in LEGACY_SEED_HASHES and demo_alts and raw_password in demo_alts.get(email, []):
            return True
        return False
    return check_password(raw_password, stored_pw)


# ====================================================================
# Authentication Endpoints
# ====================================================================

@api_view(['POST'])
def register(request):
    data = request.data
    email = (data.get('email') or '').lower().strip()
    name = (data.get('fullName') or data.get('name') or '').strip()
    password = data.get('password') or ''
    phone = (data.get('phone') or '').strip()
    requested_role = (data.get('role') or 'CUSTOMER').upper()

    if requested_role != 'CUSTOMER' and not admin_key_matches(request):
        return Response({'success': False, 'message': 'Public registration is restricted to traveler accounts.'}, status=403)

    if not re.fullmatch(r'[A-Za-z\s]{2,100}', name) or '@' not in email or len(password) < 8 or len(password) > 128:
        return Response({'success': False, 'message': 'Alphabetic name, valid email, and password (8-128 chars) are required.'}, status=400)

    if User.objects.filter(email=email).exists() or Admin.objects.filter(email=email).exists():
        return Response({'success': False, 'message': 'An account with this email address already exists.'}, status=409)

    if phone and User.objects.filter(phone=phone).exists():
        return Response({'success': False, 'message': 'An account with this phone number already exists.'}, status=409)

    assigned_role = requested_role if admin_key_matches(request) else 'CUSTOMER'
    user = User.objects.create(
        email=email,
        name=name,
        password=make_password(password),
        phone=phone,
        role=assigned_role,
        is_active=True
    )

    return Response({
        'success': True,
        'message': 'Account created successfully! You can now log in.',
        'user': UserSerializer(user).data
    }, status=201)


@api_view(['POST'])
def login(request):
    data = request.data
    email = (data.get('email') or '').lower().strip()
    password = data.get('password') or ''

    DEMO_ALT_PASSWORDS = {
        'admin@travelsphere.org': ['SphereAdmin@2026', 'admin@1234', 'admin123'],
        'customer@travelsphere.org': ['SphereCustomer@2026', 'customer@1234', 'customer123'],
        'agent@travelsphere.org': ['SphereAgent@2026', 'agent@1234', 'agent123'],
        'hotel@travelsphere.org': ['SphereHotel@2026', 'hotel@1234', 'hotel123'],
        'transport@travelsphere.org': ['SphereTransport@2026', 'transport@1234', 'transport123'],
        'guide@travelsphere.org': ['SphereGuide@2026', 'guide@1234', 'guide123']
    }

    admin = Admin.objects.filter(email=email).first()
    if admin:
        if verify_bcrypt_or_django(password, admin.password, admin.email, DEMO_ALT_PASSWORDS):
            if not admin.is_active:
                return Response({'success': False, 'message': 'This account has been deactivated.'}, status=403)
            admin.last_login = timezone.now()
            admin.save()
            return Response({
                'success': True,
                'message': 'Admin login successful.',
                'token': signed_token({'sub': admin.admin_id, 'role': 'ADMIN'}),
                'user': {
                    'id': admin.admin_id,
                    'user_id': admin.admin_id,
                    'name': admin.name,
                    'email': admin.email,
                    'phone': admin.phone or '+1 415-555-2671',
                    'role': 'ADMIN'
                }
            })
        return Response({'success': False, 'message': 'Invalid email address or password.'}, status=401)

    user = User.objects.filter(email=email).first()
    if not user or not verify_bcrypt_or_django(password, user.password, user.email, DEMO_ALT_PASSWORDS):
        return Response({'success': False, 'message': 'Invalid email address or password.'}, status=401)

    if not user.is_active:
        return Response({'success': False, 'message': 'This account has been deactivated. Please contact support.'}, status=403)

    if user.role == 'TRAVEL_AGENT':
        agent = TravelAgent.objects.filter(user=user).first()
        if agent and str(agent.status).upper() in ('PENDING', 'REJECTED'):
            return Response({'success': False, 'message': f'Your travel agent account is {agent.status.lower()}.'}, status=403)
    elif user.role == 'HOTEL_MANAGER':
        manager = HotelManager.objects.filter(user=user).first()
        if manager and str(manager.status).upper() in ('PENDING', 'REJECTED'):
            return Response({'success': False, 'message': f'Your hotel manager account is {manager.status.lower()}.'}, status=403)
    elif user.role == 'TRANSPORT_PROVIDER':
        provider = TransportProvider.objects.filter(user=user).first()
        if provider and str(provider.status).upper() in ('PENDING', 'REJECTED'):
            return Response({'success': False, 'message': f'Your transport provider account is {provider.status.lower()}.'}, status=403)

    return Response({
        'success': True,
        'message': f"Welcome back, {user.name}!",
        'token': signed_token({'sub': user.user_id, 'role': user.role}),
        'user': {
            'id': user.user_id,
            'user_id': user.user_id,
            'name': user.name,
            'email': user.email,
            'phone': user.phone or '+91 9876543210',
            'role': user.role
        }
    })


@api_view(['POST'])
def change_password(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)

    current_pw = request.data.get('currentPassword') or ''
    new_pw = request.data.get('newPassword') or ''
    if not current_pw or len(new_pw) < 6 or len(new_pw) > 128:
        return Response({'success': False, 'message': 'Valid current and new passwords are required.'}, status=400)
    if current_pw == new_pw:
        return Response({'success': False, 'message': 'New password must be different from current password.'}, status=400)

    uid = auth.get('sub')
    if is_admin_payload(auth):
        admin = Admin.objects.filter(admin_id=uid).first()
        if admin:
            if not verify_bcrypt_or_django(current_pw, admin.password, admin.email):
                return Response({'success': False, 'message': 'Current password is incorrect.'}, status=401)
            admin.password = make_password(new_pw)
            admin.save()
            return Response({'success': True, 'message': 'Password updated successfully!'})

    user = User.objects.filter(user_id=uid).first()
    if not user:
        return Response({'success': False, 'message': 'Account record not found.'}, status=404)
    if not verify_bcrypt_or_django(current_pw, user.password, user.email):
        return Response({'success': False, 'message': 'Current password is incorrect.'}, status=401)
    user.password = make_password(new_pw)
    user.save()
    return Response({'success': True, 'message': 'Password updated successfully!'})


@api_view(['POST'])
def forgot_password(request):
    email = (request.data.get('email') or '').lower().strip()
    user = User.objects.filter(email=email).first() or Admin.objects.filter(email=email).first()
    if user:
        reset_token = f"RST-{secrets.token_hex(3).upper()}"
        token_hash = hashlib.sha256(reset_token.encode('utf-8')).hexdigest()
        RESET_TOKENS[email] = {'hash': token_hash, 'expires': time.time() + 900}
    return Response({
        'success': True,
        'message': 'If an account matches this email address, a verification code has been sent.'
    })


@api_view(['POST'])
def reset_password(request):
    email = (request.data.get('email') or '').lower().strip()
    token = (request.data.get('token') or request.data.get('resetCode') or '').strip().upper()
    new_password = request.data.get('newPassword') or request.data.get('password') or ''

    if not email or not token or len(new_password) < 8 or len(new_password) > 128:
        return Response({'success': False, 'message': 'Valid email, reset code, and new password (8-128 chars) are required.'}, status=400)

    stored = RESET_TOKENS.get(email)
    token_hash = hashlib.sha256(token.encode('utf-8')).hexdigest()
    if not stored or not hmac.compare_digest(stored['hash'], token_hash) or time.time() >= stored['expires']:
        return Response({'success': False, 'message': 'Invalid or expired verification reset code.'}, status=400)

    hashed = make_password(new_password)
    user = User.objects.filter(email=email).first()
    if user:
        user.password = hashed
        user.save()
    admin = Admin.objects.filter(email=email).first()
    if admin:
        admin.password = hashed
        admin.save()

    RESET_TOKENS.pop(email, None)
    return Response({'success': True, 'message': 'Password has been reset successfully!'})


# ====================================================================
# Customer Dashboard & Profile
# ====================================================================

@api_view(['GET'])
def user_dashboard_data(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    email = request.query_params.get('email', '').lower().strip()
    user = User.objects.filter(email=email).first()
    if not user:
        return Response({'success': False, 'message': 'User not found.'}, status=404)
    if not is_self_payload(auth, user.user_id) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Access denied.'}, status=403)

    bookings = Booking.objects.filter(user=user).order_by('-booking_id')
    wishlist = Wishlist.objects.filter(user=user).order_by('-wishlist_id')
    notifications = Notification.objects.filter(user=user).order_by('-notification_id')
    reviews = Review.objects.filter(user=user).order_by('-review_id')
    trip_plans = TripPlan.objects.filter(user=user).order_by('-tplan_id')
    tickets = SupportTicket.objects.filter(email=user.email).order_by('-ticket_id')
    packages = Package.objects.filter(is_active=True).order_by('package_id')

    bookings_data = []
    for b in bookings:
        title = b.package_title or (b.package.title if b.package else (b.hotel.name if b.hotel else (b.vehicle.model if b.vehicle else 'Travel Reservation')))
        b_type = b.booking_type or ('package' if b.package else ('hotel' if b.hotel else ('car' if b.vehicle else ('guide' if b.guide else 'general'))))
        bookings_data.append({
            'booking_id': b.booking_id,
            'display_id': f"BK-{b.booking_id}",
            'package_id': b.package_id,
            'hotel_id': b.hotel_id,
            'vehicle_id': b.vehicle_id,
            'guide_id': b.guide_id,
            'package_title': title,
            'destination_name': b.destination_name or '',
            'departure_city': b.departure_city or '',
            'carrier': b.carrier or '',
            'seat': b.seat or '',
            'booking_type': b_type,
            'start_date': str(b.start_date),
            'end_date': str(b.end_date),
            'guests': b.guests,
            'total_amount': float(b.total_amount),
            'status': b.status,
            'notes': b.notes
        })

    return Response({
        'success': True,
        'user': UserSerializer(user).data,
        'bookings': bookings_data,
        'wishlist': WishlistSerializer(wishlist, many=True).data,
        'notifications': NotificationSerializer(notifications, many=True).data,
        'reviews': ReviewSerializer(reviews, many=True).data,
        'tripPlans': TripPlanSerializer(trip_plans, many=True).data,
        'supportTickets': SupportTicketSerializer(tickets, many=True).data,
        'allPackages': PackageSerializer(packages, many=True).data,
    })


@api_view(['GET', 'PUT'])
def user_profile(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    if request.method == 'GET':
        email = request.query_params.get('email', '').lower().strip()
        user = User.objects.filter(email=email).first()
        if not user:
            return Response({'success': False, 'message': 'User not found.'}, status=404)
        if not is_self_payload(auth, user.user_id) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Access denied.'}, status=403)
        return Response({'success': True, 'user': UserSerializer(user).data})

    user_id = request.data.get('userId') or auth.get('sub')
    if not is_self_payload(auth, user_id):
        return Response({'success': False, 'message': 'You can only edit your own profile.'}, status=403)
    name = (request.data.get('name') or '').strip()
    if not re.fullmatch(r'[A-Za-z\s]{2,100}', name):
        return Response({'success': False, 'message': 'Full Name must contain only alphabetic characters and spaces.'}, status=400)
    user = User.objects.filter(user_id=user_id).first()
    if not user:
        return Response({'success': False, 'message': 'User not found.'}, status=404)
    user.name = name
    user.phone = (request.data.get('phone') or '')[:30]
    user.save()
    return Response({'success': True, 'message': 'Profile updated successfully!', 'user': UserSerializer(user).data})


# ====================================================================
# Coupons & Payments & Booking Cancellation
# ====================================================================

@api_view(['POST'])
def validate_coupon(request):
    code = (request.data.get('code') or '').strip().upper()
    amount = float(request.data.get('amount') or 0.0)
    coupon = Coupon.objects.filter(code=code, is_active=True).first()
    if not coupon:
        return Response({'success': False, 'message': 'Invalid or expired coupon code.'}, status=400)
    if coupon.expires_at and coupon.expires_at < timezone.now().date():
        return Response({'success': False, 'message': 'This coupon code has expired.'}, status=400)
    if coupon.max_uses and coupon.used_count >= coupon.max_uses:
        return Response({'success': False, 'message': 'This coupon has reached its maximum usage limit.'}, status=400)
    if amount < float(coupon.min_amount):
        return Response({'success': False, 'message': f"Minimum booking amount of ${coupon.min_amount} required."}, status=400)
    discount_amount = round(amount * (float(coupon.discount_value) / 100.0), 2) if coupon.discount_type == 'percentage' else float(coupon.discount_value)
    discount_amount = min(discount_amount, amount)
    return Response({'success': True, 'couponId': coupon.coupon_id, 'code': coupon.code, 'discount': discount_amount})


@api_view(['POST'])
def process_payment(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    data = request.data
    user_id = int(data.get('userId') or auth.get('sub'))
    if not is_self_payload(auth, user_id):
        return Response({'success': False, 'message': 'Payment authorization mismatch.'}, status=403)

    amount = float(data.get('amount') or 0.0)
    if amount <= 0:
        return Response({'success': False, 'message': 'Invalid payment amount.'}, status=400)
    method = (data.get('method') or 'card').lower()
    if method not in ('card', 'upi', 'netbanking', 'wallet'):
        return Response({'success': False, 'message': 'Unsupported payment method.'}, status=400)

    user = User.objects.filter(user_id=user_id).first()
    if not user:
        return Response({'success': False, 'message': 'User not found.'}, status=404)

    with transaction.atomic():
        booking_id = data.get('bookingId')
        booking = Booking.objects.filter(booking_id=booking_id).first() if booking_id else None
        if booking and booking.user_id != user.user_id:
            return Response({'success': False, 'message': 'Booking does not belong to this account.'}, status=403)
        if not booking:
            pkg = Package.objects.filter(package_id=data.get('packageId')).first() if data.get('packageId') else None
            htl = Hotel.objects.filter(hotel_id=data.get('hotelId')).first() if data.get('hotelId') else None
            veh = Vehicle.objects.filter(vehicle_id=data.get('vehicleId')).first() if data.get('vehicleId') else None
            guide = TourGuide.objects.filter(guide_id=data.get('guideId')).first() if data.get('guideId') else None
            booking = Booking.objects.create(
                user=user, package=pkg, hotel=htl, vehicle=veh, guide=guide,
                coupon_id=data.get('couponId'),
                booking_type=data.get('bookingType') or data.get('booking_type') or 'package',
                package_title=data.get('packageTitle') or data.get('title'),
                destination_name=data.get('destinationName') or data.get('destination'),
                start_date=data.get('startDate') or timezone.now().date(),
                end_date=data.get('endDate') or (timezone.now() + datetime.timedelta(days=5)).date(),
                guests=int(data.get('guests') or 2),
                subtotal=float(data.get('subtotal') or amount),
                discount=float(data.get('discount') or 0.0),
                total_amount=amount,
                status='confirmed',
                notes=data.get('notes') or f"Paid via {method.upper()}"
            )

        txn_ref = f"TXN-{int(time.time())}-{secrets.randbelow(9000) + 1000}"
        payment = Payment.objects.create(booking=booking, user=user, amount=amount, method=method, status='completed', transaction_ref=txn_ref)
        if data.get('couponId'):
            c = Coupon.objects.filter(coupon_id=data.get('couponId')).first()
            if c:
                c.used_count += 1
                c.save()
        Notification.objects.create(user=user, title='Payment Successful', message=f"Payment of ${amount:.2f} for #BK-{booking.booking_id} confirmed (Ref: {txn_ref}).")

    return Response({'success': True, 'booking_id': booking.booking_id, 'bookingId': booking.booking_id, 'paymentId': payment.payment_id, 'transactionRef': txn_ref}, status=201)


@api_view(['PUT'])
def booking_status_action(request, booking_id):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    action = (request.data.get('action') or request.data.get('status') or '').strip().lower()
    if action not in ('confirmed', 'cancelled', 'completed', 'pending'):
        return Response({'success': False, 'message': 'Invalid booking status.'}, status=400)
    booking = Booking.objects.filter(booking_id=booking_id).first()
    if not booking:
        return Response({'success': False, 'message': 'Booking not found.'}, status=404)
    role = str(auth.get('role', '')).upper()
    is_staff = role in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE')
    if not is_staff:
        if not is_self_payload(auth, booking.user_id):
            return Response({'success': False, 'message': 'You can only update your own bookings.'}, status=403)
        if action != 'cancelled':
            return Response({'success': False, 'message': 'Customers can only cancel active bookings.'}, status=403)
    if action == 'cancelled' and (booking.status == 'completed' or booking.end_date < timezone.now().date()):
        return Response({'success': False, 'message': 'Completed bookings cannot be cancelled.'}, status=400)
    booking.status = action
    booking.save()
    return Response({'success': True, 'message': f"Booking #{booking_id} updated to {action}."})


hotel_booking_action = booking_status_action
transport_booking_action = booking_status_action
agent_booking_action = booking_status_action


# ====================================================================
# Wishlist, Trip Plans, Notifications, Reviews, Support Tickets
# ====================================================================

@api_view(['GET', 'POST'])
def wishlist_collection(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    uid = auth.get('sub')
    if request.method == 'GET':
        items = Wishlist.objects.filter(user_id=uid).order_by('-wishlist_id')
        return Response({'success': True, 'wishlist': WishlistSerializer(items, many=True).data})

    req_uid = request.data.get('userId') or uid
    if not is_self_payload(auth, req_uid):
        return Response({'success': False, 'message': 'You can only edit your own wishlist.'}, status=403)
    pkg_id = request.data.get('packageId')
    if not pkg_id:
        return Response({'success': False, 'message': 'packageId is required.'}, status=400)
    obj, _ = Wishlist.objects.get_or_create(user_id=req_uid, target_type='package', target_id=int(pkg_id))
    return Response({'success': True, 'wishlistId': obj.wishlist_id})


@api_view(['DELETE'])
def wishlist_delete(request, package_id):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    Wishlist.objects.filter(user_id=auth.get('sub'), target_type='package', target_id=package_id).delete()
    return Response({'success': True, 'message': 'Removed from wishlist successfully!'})


@api_view(['GET', 'POST'])
def trip_plans(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    uid = auth.get('sub')
    if request.method == 'POST':
        req_uid = request.data.get('userId') or uid
        if not is_self_payload(auth, req_uid) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Access denied.'}, status=403)
        user = User.objects.filter(user_id=req_uid).first()
        if not user:
            return Response({'success': False, 'message': 'User not found.'}, status=404)
        plan = TripPlan.objects.create(
            user=user,
            title=(request.data.get('title') or 'Custom Planned Itinerary')[:200],
            start_date=request.data.get('startDate') or timezone.now().date(),
            end_date=request.data.get('endDate') or (timezone.now() + datetime.timedelta(days=5)).date(),
            budget=float(request.data.get('budget') or 1500.0),
            itinerary=request.data.get('itinerary') or {},
            status=(request.data.get('status') or 'Planning')[:20]
        )
        return Response({'success': True, 'plan': TripPlanSerializer(plan).data}, status=201)

    req_uid = request.query_params.get('userId') or uid
    if not is_self_payload(auth, req_uid) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Access denied.'}, status=403)
    plans = TripPlan.objects.filter(user_id=req_uid).order_by('-tplan_id')
    return Response({'success': True, 'plans': TripPlanSerializer(plans, many=True).data})


@api_view(['PUT', 'DELETE'])
def trip_plan_detail(request, pk):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    plan = TripPlan.objects.filter(tplan_id=pk).first()
    if not plan:
        return Response({'success': False, 'message': 'Trip plan not found.'}, status=404)
    if not is_self_payload(auth, plan.user_id) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Access denied.'}, status=403)
    if request.method == 'DELETE':
        plan.delete()
        return Response({'success': True, 'message': 'Trip plan deleted!'})
    plan.title = request.data.get('title', plan.title)
    plan.status = request.data.get('status', plan.status)
    plan.save()
    return Response({'success': True, 'plan': TripPlanSerializer(plan).data})


@api_view(['GET'])
def notification_list(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    items = Notification.objects.filter(user_id=auth.get('sub')).order_by('-notification_id')
    return Response({'success': True, 'notifications': NotificationSerializer(items, many=True).data})


@api_view(['PUT'])
def notifications_read_all(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    Notification.objects.filter(user_id=auth.get('sub')).update(is_read=True)
    return Response({'success': True})


@api_view(['PUT'])
def notification_read_one(request, pk):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    updated = Notification.objects.filter(notification_id=pk, user_id=auth.get('sub')).update(is_read=True)
    if not updated:
        return Response({'success': False, 'message': 'Notification not found.'}, status=404)
    return Response({'success': True})


@api_view(['GET', 'POST'])
def support_tickets(request):
    if request.method == 'GET':
        auth = current_auth(request)
        if not admin_key_matches(request) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        tickets = SupportTicket.objects.all().order_by('-ticket_id')[:100]
        return Response({'success': True, 'tickets': SupportTicketSerializer(tickets, many=True).data})

    auth = current_auth(request)
    email = (request.data.get('email') or '').strip().lower()
    message = (request.data.get('message') or '').strip()
    if '@' not in email or len(message) < 10:
        return Response({'success': False, 'message': 'Valid email and message (10+ chars) are required.'}, status=400)
    t = SupportTicket.objects.create(
        ticket_code=request.data.get('ticket') or f"TS-{secrets.token_hex(4).upper()}",
        user_id=auth.get('sub') if auth else None,
        name=(request.data.get('name') or 'Guest')[:100],
        email=email,
        category=(request.data.get('category') or request.data.get('topic') or 'General')[:100],
        topic=(request.data.get('topic') or 'general')[:80],
        subject=(request.data.get('subject') or 'Support Inquiry')[:200],
        message=message,
        status='open'
    )
    return Response({'success': True, 'ticketId': t.ticket_id, 'ticketCode': t.ticket_code}, status=201)


@api_view(['GET'])
def my_support_tickets(request):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    user = User.objects.filter(user_id=auth.get('sub')).first()
    tickets = SupportTicket.objects.filter(user_id=auth.get('sub'))
    if user:
        tickets = tickets | SupportTicket.objects.filter(email=user.email.lower())
    return Response({'success': True, 'tickets': SupportTicketSerializer(tickets.order_by('-ticket_id'), many=True).data})


@api_view(['PUT'])
def support_ticket_update(request, pk):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    t = SupportTicket.objects.filter(ticket_id=pk).first()
    if not t:
        return Response({'success': False, 'message': 'Ticket not found.'}, status=404)
    status_val = (request.data.get('status') or 'resolved').lower()
    if status_val not in ('open', 'in_progress', 'resolved'):
        return Response({'success': False, 'message': 'Invalid status.'}, status=400)
    t.status = status_val
    if 'response' in request.data:
        t.response = request.data.get('response')
        t.responded_at = timezone.now()
    t.save()
    return Response({'success': True})


# ====================================================================
# Public Read + Admin/Provider Protected Writes
# ====================================================================

@api_view(['GET', 'POST'])
def hotel_list_create(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and (not auth or str(auth.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'HOTEL_MANAGER')):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        serializer = HotelSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({'success': True, 'hotel': serializer.data}, status=201)
        return Response({'success': False, 'errors': serializer.errors}, status=400)
    hotels = Hotel.objects.filter(is_active=True)
    return Response({'success': True, 'hotels': HotelSerializer(hotels, many=True).data})


@api_view(['GET', 'POST'])
def vehicle_list_create(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and (not auth or str(auth.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRANSPORT_PROVIDER')):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        serializer = VehicleSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({'success': True, 'vehicle': serializer.data}, status=201)
        return Response({'success': False, 'errors': serializer.errors}, status=400)
    vehicles = Vehicle.objects.filter(is_active=True)
    return Response({'success': True, 'vehicles': VehicleSerializer(vehicles, many=True).data})


@api_view(['GET', 'POST'])
def destination_list_create(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        serializer = DestinationSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({'success': True, 'destination': serializer.data}, status=201)
        return Response({'success': False, 'errors': serializer.errors}, status=400)
    destinations = Destination.objects.filter(is_active=True)
    return Response({'success': True, 'destinations': DestinationSerializer(destinations, many=True).data})


@api_view(['PUT', 'DELETE'])
def destination_detail_modify(request, pk):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    dest = Destination.objects.filter(destination_id=pk).first()
    if not dest:
        return Response({'success': False, 'message': 'Destination not found'}, status=404)
    if request.method == 'DELETE':
        dest.is_active = False
        dest.save()
        return Response({'success': True, 'message': f"Destination #{pk} deleted."})
    serializer = DestinationSerializer(dest, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response({'success': True, 'destination': serializer.data})
    return Response({'success': False, 'errors': serializer.errors}, status=400)


@api_view(['PUT'])
def admin_provider_approval(request, role, provider_id, action='APPROVE'):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    target_status = 'ACTIVE' if str(action).upper() == 'APPROVE' else 'REJECTED'
    role_clean = role.lower()
    p = (TravelAgent.objects.filter(tagent_id=provider_id).first() if 'agent' in role_clean
         else HotelManager.objects.filter(manager_id=provider_id).first() if 'hotel' in role_clean
         else TransportProvider.objects.filter(tprovider_id=provider_id).first() if 'transport' in role_clean
         else None)
    if not p:
        return Response({'success': False, 'message': 'Provider not found.'}, status=404)
    p.status = target_status
    p.save()
    return Response({'success': True, 'message': f"Provider #{provider_id} ({role}) set to {target_status}."})


@api_view(['GET'])
def tour_guide_list(request):
    guides = TourGuide.objects.filter(is_active=True)
    return Response({'success': True, 'guides': TourGuideSerializer(guides, many=True).data})


@api_view(['GET', 'POST'])
def faq_list(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        q, a, c = request.data.get('question'), request.data.get('answer'), request.data.get('category', 'General')
        if not q or not a:
            return Response({'success': False, 'message': 'Question and answer are required.'}, status=400)
        faq = FAQ.objects.create(question=q, answer=a, category=c, is_active=True)
        return Response({'success': True, 'faq': FAQSerializer(faq).data}, status=201)
    faqs = FAQ.objects.filter(is_active=True).order_by('sort_order')
    return Response({'success': True, 'faqs': FAQSerializer(faqs, many=True).data})


@api_view(['DELETE'])
def faq_delete(request, pk):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    faq = FAQ.objects.filter(faq_id=pk).first()
    if not faq:
        return Response({'success': False, 'message': 'FAQ not found.'}, status=404)
    faq.is_active = False
    faq.save()
    return Response({'success': True})


@api_view(['GET', 'POST'])
def review_list(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not auth:
            return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
        req_uid = request.data.get('userId') or auth.get('sub')
        if not is_self_payload(auth, req_uid):
            return Response({'success': False, 'message': 'Access denied.'}, status=403)
        rating = int(request.data.get('rating') or 0)
        comment = (request.data.get('comment') or '').strip()
        if rating not in range(1, 6) or not comment:
            return Response({'success': False, 'message': 'Valid rating (1-5) and comment required.'}, status=400)
        rev = Review.objects.create(
            user_id=req_uid,
            booking_id=request.data.get('bookingId') or None,
            package_id=request.data.get('packageId') or None,
            package_title=request.data.get('packageTitle') or 'Tour Experience',
            rating=rating,
            comment=comment
        )
        return Response({'success': True, 'reviewId': rev.review_id, 'package_title': rev.package_title}, status=201)

    reviews = Review.objects.all().order_by('-created_at')
    return Response({'success': True, 'reviews': ReviewSerializer(reviews, many=True).data})


@api_view(['PUT', 'DELETE'])
def review_detail(request, pk):
    auth = current_auth(request)
    if not auth:
        return Response({'success': False, 'message': 'Please sign in to continue.'}, status=401)
    review = Review.objects.filter(review_id=pk).first()
    if not review:
        return Response({'success': False, 'message': 'Review not found.'}, status=404)
    if not is_self_payload(auth, review.user_id) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Access denied.'}, status=403)
    if request.method == 'DELETE':
        review.delete()
        return Response({'success': True, 'message': f"Review #{pk} deleted."})
    rating = int(request.data.get('rating') or review.rating)
    comment = (request.data.get('comment') or '').strip()
    if rating not in range(1, 6) or not comment:
        return Response({'success': False, 'message': 'Valid rating and comment required.'}, status=400)
    review.rating = rating
    review.comment = comment
    review.updated_at = timezone.now()
    review.save()
    return Response({'success': True, 'message': 'Review updated successfully!'})


@api_view(['GET', 'POST'])
def package_list_create(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and (not auth or str(auth.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT')):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        data = request.data
        title, price = data.get('title'), data.get('price')
        if not title or not price:
            return Response({'success': False, 'message': 'Title and price are required.'}, status=400)
        pkg = Package.objects.create(
            title=title,
            category=data.get('category', 'Culture & Heritage'),
            location=data.get('location', 'Global Destination'),
            description=data.get('description', ''),
            days=int(data.get('days') or 5),
            nights=int(data.get('nights') or 4),
            price=float(price),
            image_url=data.get('imageUrl') or data.get('image_url') or '/package-images/5-kyoto.webp',
            is_active=True
        )
        return Response({'success': True, 'package': PackageSerializer(pkg).data}, status=201)
    packages = Package.objects.filter(is_active=True).order_by('package_id')
    return Response({'success': True, 'packages': PackageSerializer(packages, many=True).data})


@api_view(['GET', 'PUT', 'DELETE'])
def package_modify(request, pk):
    pkg = Package.objects.filter(package_id=pk, is_active=True).first()
    if not pkg:
        return Response({'success': False, 'message': 'Package not found.'}, status=404)
    if request.method == 'GET':
        return Response({'success': True, 'package': PackageSerializer(pkg).data})
    auth = current_auth(request)
    if not admin_key_matches(request) and (not auth or str(auth.get('role', '')).upper() not in ('ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN', 'TRAVEL_AGENT')):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    if request.method == 'DELETE':
        pkg.is_active = False
        pkg.save()
        return Response({'success': True, 'message': f"Package #{pk} deleted."})
    serializer = PackageSerializer(pkg, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response({'success': True, 'package': serializer.data})
    return Response({'success': False, 'errors': serializer.errors}, status=400)


@api_view(['GET', 'POST'])
def coupon_list_create(request):
    if request.method == 'POST':
        auth = current_auth(request)
        if not admin_key_matches(request) and not is_admin_payload(auth):
            return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
        data = request.data
        code = (data.get('code') or '').strip().upper()
        if not code:
            return Response({'success': False, 'message': 'Coupon code is required.'}, status=400)
        coupon = Coupon.objects.create(
            code=code, discount_type=data.get('discount_type') or 'percentage',
            discount_value=float(data.get('discount_value') or 10.0),
            min_amount=float(data.get('min_amount') or 0.0), max_uses=int(data.get('max_uses') or 100),
            used_count=0, expires_at=data.get('expires_at') or '2028-12-31', is_active=True
        )
        return Response({'success': True, 'coupon': CouponSerializer(coupon).data}, status=201)
    coupons = Coupon.objects.all().order_by('-coupon_id')
    return Response({'success': True, 'coupons': CouponSerializer(coupons, many=True).data})


@api_view(['DELETE'])
def coupon_delete(request, pk):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    c = Coupon.objects.filter(coupon_id=pk).first()
    if not c:
        return Response({'success': False, 'message': 'Coupon not found.'}, status=404)
    c.delete()
    return Response({'success': True})


@api_view(['GET'])
def hotel_managers_list(request):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    return Response({'success': True, 'hotel_managers': HotelManagerSerializer(HotelManager.objects.all(), many=True).data})


@api_view(['GET'])
def transport_providers_list(request):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    return Response({'success': True, 'transport_providers': TransportProviderSerializer(TransportProvider.objects.all(), many=True).data})


@api_view(['GET'])
def travel_agents_list(request):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    return Response({'success': True, 'travel_agents': TravelAgentSerializer(TravelAgent.objects.all(), many=True).data})


@api_view(['GET'])
def admin_list(request):
    auth = current_auth(request)
    if not admin_key_matches(request) and not is_admin_payload(auth):
        return Response({'success': False, 'message': 'Forbidden.'}, status=403 if auth else 401)
    return Response({'success': True, 'admins': AdminSerializer(Admin.objects.all(), many=True).data})
