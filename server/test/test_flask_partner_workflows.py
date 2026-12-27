import os
import sys
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as backend


class PartnerWorkflowAuthorizationTests(unittest.TestCase):
    def setUp(self):
        self.client = backend.app.test_client()
        self.enterContext(patch.object(backend, 'session_account', return_value={'password': 'fixture', 'is_active': 1}))

    def authorization(self, user_id, role):
        token = backend.signed_token({'sub': user_id, 'role': role, 'account': 'users',
                                      'version': backend.session_version('users', user_id, 'fixture')})
        return {'Authorization': f"Bearer {token}"}

    def test_public_registration_rejects_partner_roles(self):
        response = self.client.post('/api/auth/register', json={
            'fullName': 'Partner Applicant',
            'email': 'partner@example.com',
            'password': 'StrongPass123',
            'role': 'TRAVEL_AGENT'
        })
        self.assertEqual(response.status_code, 403)

    def test_partner_application_role_allowlist_excludes_admin_and_customer(self):
        for role in ('ADMIN', 'CUSTOMER', 'STAFF'):
            with self.subTest(role=role):
                response = self.client.post('/api/partner-applications', json={
                    'name': 'Partner Applicant',
                    'email': 'partner@example.com',
                    'phone': '1234567890',
                    'role': role,
                    'businessName': 'Example Travel'
                })
                self.assertEqual(response.status_code, 400)

    def test_customer_cannot_read_agent_inbox_or_reply(self):
        headers = self.authorization(42, 'CUSTOMER')
        inbox = self.client.get('/api/agent/inquiries', headers=headers)
        reply = self.client.put('/api/agent/inquiries/5/reply', headers=headers, json={'reply': 'Reply'})
        self.assertEqual(inbox.status_code, 403)
        self.assertEqual(reply.status_code, 403)

    def test_customer_cannot_send_agent_quote(self):
        response = self.client.put(
            '/api/trip-plans/5/quote',
            headers=self.authorization(42, 'CUSTOMER'),
            json={'quotePrice': 100}
        )
        self.assertEqual(response.status_code, 403)



@unittest.skipUnless(os.environ.get('GITHUB_ACTIONS') == 'true', 'Needs the disposable CI MySQL service')
class DashboardPersistenceTests(unittest.TestCase):
    """Run against a fresh database on the workflow's loopback MySQL service only."""

    def setUp(self):
        db = backend.pymysql.connect(host='127.0.0.1', port=3306, user='root', autocommit=True,
                                     cursorclass=backend.pymysql.cursors.DictCursor)
        self.addCleanup(db.close)
        with db.cursor() as cursor:
            cursor.execute("CREATE DATABASE dashboard_fixture")
            db.select_db("dashboard_fixture")
            schema = (Path(__file__).resolve().parents[2] / 'database' / 'schema.sql').read_text(encoding='utf8')
            for statement in schema.split('USE travel_db;')[1].split(';'):
                if 'CREATE TABLE' in statement:
                    cursor.execute(statement)
            for uid, role in enumerate(('CUSTOMER', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE'), 1):
                cursor.execute("INSERT INTO users(user_id,name,email,password,role) VALUES(%s,%s,%s,'fixture',%s)",
                               (uid, role, role.lower() + '@example.test', role))
            cursor.execute("INSERT INTO admin(admin_id,name,email,password) VALUES(6,'Admin','admin@example.test','fixture')")
            cursor.execute("INSERT INTO travel_agents(user_id,agency_name,license_number) VALUES(2,'Agency','Test')")
            cursor.execute("INSERT INTO hotel_managers(user_id,hotel_name) VALUES(3,'Hotel')")
            cursor.execute("INSERT INTO transport_providers(user_id,company_name) VALUES(4,'Fleet')")
            cursor.execute("INSERT INTO tour_guides(user_id,name) VALUES(5,'Guide')")
            cursor.execute("""INSERT INTO bookings(user_id,guide_id,start_date,end_date,subtotal,total_amount,status)
                              VALUES(1,1,'2099-02-02','2099-02-05',300,300,'confirmed')""")
        self.enterContext(patch.object(backend, 'get_db_connection', side_effect=lambda: backend._PooledConn(db)))
        self.client = backend.app.test_client()

    def call(self, uid, method, path, **fields):
        roles = ['', 'CUSTOMER', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE', 'ADMIN']
        table = 'admin' if uid == 6 else 'users'
        token = backend.signed_token(dict(sub=uid, role=roles[uid], account=table,
                                          version=backend.session_version(table, uid, 'fixture')))
        result = self.client.open('/api/' + path, method=method, json=fields or None,
                                  headers={'Authorization': 'Bearer ' + token})
        self.assertIn(result.status_code, (200, 201), path)
        return result.get_json()

    def test_dashboard_round_trips(self):
        self.call(1, 'POST', 'support/tickets', email='customer@example.test', message='Help with tour dates')
        self.call(6, 'PUT', 'support/tickets/1', response='Dates confirmed', status='resolved')
        self.call(5, 'PUT', 'guide/bookings/1/arrangement', meetingPoint='Central Station')
        self.call(5, 'PUT', 'guide/bookings/1/arrangement', tourDate='2099-02-03')
        dash = self.call(1, 'GET', 'user-dashboard-data?email=customer@example.test')
        self.assertEqual(dash['supportTickets'][0]['response'], 'Dates confirmed')
        self.assertEqual(dash['bookings'][0]['meeting_point'], 'Central Station')
        self.assertEqual(dash['bookings'][0]['tour_date'], '2099-02-03')
        self.call(2, 'PUT', 'provider/profile', agencyName='Updated agency', fullName='New Agent')
        self.assertEqual(self.call(2, 'GET', 'provider/profile')['profile']['staff_name'], 'New Agent')
        self.call(3, 'POST', 'hotel/properties', name='Demo Stay', facilities=['Pool'])
        self.call(3, 'POST', 'hotel/room-types', roomType='Studio', guestCapacity=2, totalRooms=3, pricePerNight=120)
        self.call(3, 'PUT', 'hotel/room-types/1', roomType='Studio', guestCapacity=4, totalRooms=3, pricePerNight=140)
        self.assertEqual(self.call(3, 'GET', 'hotel/room-types')['roomTypes'][0]['guestCapacity'], 4)
        self.call(4, 'POST', 'vehicles', model='Demo bus', type='bus', travelDate='2099-01-01')
        self.call(4, 'PUT', 'vehicles/1', status='Delayed', departureTime='12:10')
        route = self.call(4, 'GET', 'provider/vehicles')['vehicles'][0]
        self.assertEqual((route['status'], route['travelDate']), ('Delayed', '2099-01-01'))
        self.call(6, 'POST', 'faqs', question='Where is the bus?', answer='At the station')
        self.call(6, 'PUT', 'faqs/1', question='Where is the bus?', answer='At the park')
        self.call(6, 'PUT', 'admin/catalog/faqs/1/visibility', active=False)
        self.assertEqual(self.call(1, 'GET', 'faqs')['faqs'], [])
        self.assertEqual(self.call(6, 'GET', 'admin/catalog/faqs')['faqs'][0]['answer'], 'At the park')


if __name__ == '__main__':
    unittest.main()
