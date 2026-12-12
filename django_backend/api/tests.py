import bcrypt
from django.test import TestCase
from rest_framework.test import APIClient
from .models import User, Package, Coupon, Notification, FAQ, TourGuide
from .views import signed_token


class DjangoApiRuntimeTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        pw_hash = bcrypt.hashpw(b'SphereCustomer@2026', bcrypt.gensalt(10)).decode('utf-8')
        self.user = User.objects.create(
            email='customer@travelsphere.org',
            name='Alice Walker',
            password=pw_hash,
            phone='+91 9876543210',
            role='CUSTOMER',
            is_active=True,
        )
        self.other = User.objects.create(
            email='bob@travelsphere.org',
            name='Bob Traveler',
            password=pw_hash,
            phone='+1 4155550101',
            role='CUSTOMER',
            is_active=True,
        )
        self.pkg = Package.objects.create(
            title='Maldives Overwater Luxury Escape',
            category='Honeymoon Specials',
            location='Maldives',
            days=5,
            nights=4,
            price=1045,
            is_active=True,
        )
        self.coupon = Coupon.objects.create(
            code='TRAVEL20',
            discount_type='percentage',
            discount_value=20,
            min_amount=500,
            max_uses=50,
            used_count=0,
            expires_at='2030-12-31',
            is_active=True,
        )
        self.notif = Notification.objects.create(
            user=self.user,
            title='Welcome',
            message='Booking confirmed',
            is_read=False,
        )
        FAQ.objects.create(
            category='Bookings',
            question='How to cancel?',
            answer='Click cancel on active bookings.',
            is_active=True,
        )
        TourGuide.objects.create(
            name='Marco Rossi',
            bio='Swiss Alps guide',
            price_per_day=380,
            is_active=True,
        )
        self.token = signed_token({'sub': self.user.user_id, 'role': 'CUSTOMER'})
        self.other_token = signed_token({'sub': self.other.user_id, 'role': 'CUSTOMER'})

    def test_auth_security_and_public_catalog(self):
        # Reject privilege escalation on public register
        r_admin = self.client.post('/api/auth/register', {
            'fullName': 'Bad Actor',
            'email': 'bad@example.com',
            'password': 'Password@123',
            'phone': '9876543219',
            'countryCode': '+91',
            'role': 'ADMIN',
        }, format='json')
        self.assertEqual(r_admin.status_code, 403)

        # Login & change password
        r_login = self.client.post('/api/auth/login', {
            'email': 'customer@travelsphere.org',
            'password': 'SphereCustomer@2026',
        }, format='json')
        self.assertEqual(r_login.status_code, 200)
        token = r_login.data['token']

        # Hardcoded RESET123 rejected
        r_reset = self.client.post('/api/auth/reset-password', {
            'email': 'customer@travelsphere.org',
            'resetCode': 'RESET123',
            'newPassword': 'NewPassword@2026',
        }, format='json')
        self.assertEqual(r_reset.status_code, 400)

        r_pw = self.client.post('/api/auth/change-password', {
            'currentPassword': 'SphereCustomer@2026',
            'newPassword': 'UpdatedDjango@2026',
        }, format='json', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(r_pw.status_code, 200)

        # Public catalog endpoints
        self.assertEqual(self.client.get('/api/packages').status_code, 200)
        self.assertEqual(self.client.get('/api/tour-guides').status_code, 200)
        self.assertEqual(self.client.get('/api/faqs').status_code, 200)

    def test_customer_crud_and_idor_boundaries(self):
        auth = {'HTTP_AUTHORIZATION': f'Bearer {self.token}'}
        other_auth = {'HTTP_AUTHORIZATION': f'Bearer {self.other_token}'}

        # Transactional checkout / payment + booking cancel
        pay = self.client.post('/api/payments', {
            'userId': self.user.user_id,
            'packageId': self.pkg.package_id,
            'guests': 2,
            'amount': 1,
            'couponCode': 'TRAVEL20',
            'method': 'card',
            'startDate': '2028-02-01',
            'endDate': '2028-02-06',
        }, format='json', **auth)
        self.assertEqual(pay.status_code, 201)
        booking_id = pay.data['booking_id']

        # Other user cannot cancel
        self.assertEqual(
            self.client.put(f'/api/bookings/{booking_id}/status', {'status': 'cancelled'}, format='json', **other_auth).status_code,
            403,
        )
        self.assertEqual(
            self.client.put(f'/api/bookings/{booking_id}/status', {'status': 'cancelled'}, format='json', **auth).status_code,
            200,
        )

        # Wishlist Add / Get / Delete
        self.assertEqual(self.client.post('/api/wishlist', {'userId': self.user.user_id, 'packageId': self.pkg.package_id}, format='json', **auth).status_code, 200)
        self.assertEqual(len(self.client.get('/api/wishlist', **auth).data['wishlist']), 1)
        self.assertEqual(self.client.delete(f'/api/wishlist/{self.pkg.package_id}', **auth).status_code, 200)

        # Trip Plans Create / Update / IDOR / Delete
        tp = self.client.post('/api/trip-plans', {'userId': self.user.user_id, 'title': 'Kyoto Plan', 'budget': 2000}, format='json', **auth)
        self.assertEqual(tp.status_code, 201)
        pid = tp.data['plan'].get('plan_id') or tp.data['plan']['tplan_id']
        self.assertEqual(self.client.get(f'/api/trip-plans?userId={self.other.user_id}', **auth).status_code, 403)
        self.assertEqual(self.client.put(f'/api/trip-plans/{pid}', {'title': 'Kyoto Updated'}, format='json', **auth).status_code, 200)
        self.assertEqual(self.client.delete(f'/api/trip-plans/{pid}', **auth).status_code, 200)

        # Notification & Support Ticket & Admin Guard
        self.assertEqual(self.client.put(f'/api/notifications/{self.notif.notification_id}/read', **auth).status_code, 200)
        self.assertEqual(
            self.client.post('/api/support/tickets', {'name': 'Alice', 'email': self.user.email, 'message': 'Need seat preference assistance'}, format='json', **auth).status_code,
            201,
        )
        self.assertEqual(len(self.client.get('/api/support/tickets/mine', **auth).data['tickets']), 1)
        self.assertEqual(self.client.get('/api/admins', **auth).status_code, 403)
