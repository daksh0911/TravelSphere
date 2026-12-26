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


if __name__ == '__main__':
    unittest.main()
