import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server.app as flask_app  # noqa: E402


class FakeCursor:
    def __init__(self, state):
        self.state = state
        self._rows = []
        self.rowcount = 0
        self.lastrowid = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        return False

    def execute(self, sql, params=None):
        params = list(params or ())
        norm = " ".join(str(sql).split())
        upper = norm.upper()
        self._rows = []
        self.rowcount = 0

        if upper.startswith("CREATE TABLE") or upper.startswith("ALTER TABLE") or upper.startswith("SHOW COLUMNS"):
            return

        where_part = upper.split("WHERE", 1)[1] if "WHERE" in upper else ""

        if "FROM USERS" in upper and "EMAIL" in where_part:
            e1 = params[0]
            e2 = params[1] if len(params) > 1 else e1
            self._rows = [dict(u) for u in self.state["users"] if u["email"] in (e1, e2)]
            return
        if "FROM ADMIN" in upper and "EMAIL" in where_part:
            e1 = params[0]
            e2 = params[1] if len(params) > 1 else e1
            self._rows = [dict(a) for a in self.state["admin"] if a["email"] in (e1, e2)]
            return
        if "FROM USERS" in upper and "USER_ID" in where_part:
            uid = str(params[0])
            self._rows = [dict(u) for u in self.state["users"] if str(u["user_id"]) == uid]
            return
        if "FROM ADMIN" in upper and "ADMIN_ID" in where_part:
            aid = str(params[0])
            self._rows = [dict(a) for a in self.state["admin"] if str(a["admin_id"]) == aid]
            return
        if "FROM USERS WHERE PHONE" in upper or "FROM ADMIN WHERE PHONE" in upper:
            phone = params[0]
            table = "admin" if "FROM ADMIN" in upper else "users"
            self._rows = [r for r in self.state[table] if r.get("phone") == phone]
            return
        if upper.startswith("INSERT INTO USERS"):
            self.state["next_id"] += 1
            nid = self.state["next_id"]
            self.state["users"].append({
                "user_id": nid,
                "id": nid,
                "name": params[0],
                "email": params[1],
                "password": params[2],
                "phone": params[3],
                "country": params[4] if len(params) > 4 else "",
                "role": params[5] if len(params) > 5 else "CUSTOMER",
                "is_active": 1,
                "avatar_url": "",
            })
            self.lastrowid = nid
            self.rowcount = 1
            return
        if upper.replace("`", "").startswith(("UPDATE USERS SET PASSWORD", "UPDATE ADMIN SET PASSWORD")):
            table = upper.split()[1].strip("`").lower()
            key = "email" if "EMAIL" in where_part else flask_app.ACCOUNT_KEYS[table]
            for u in self.state[table]:
                if str(u[key]) == str(params[1]) and (len(params) == 2 or u["password"] == params[2]):
                    u["password"] = params[0]
                    self.rowcount = 1
            return
        if upper.startswith("UPDATE USERS SET NAME"):
            name, phone, uid = params[0], params[1], str(params[-1])
            for u in self.state["users"]:
                if str(u["user_id"]) == uid:
                    u["name"] = name
                    u["phone"] = phone
                    self.rowcount = 1
            return
        if upper.startswith("UPDATE PASSWORD_RESETS SET USED"):
            email = params[0]
            for pr in self.state.setdefault("password_resets", []):
                if pr["email"].strip().lower() == str(email).strip().lower():
                    pr["used"] = 1
                    self.rowcount += 1
            return
        if upper.startswith("INSERT INTO PASSWORD_RESETS"):
            self.state.setdefault("password_resets", []).append({
                "reset_id": len(self.state.get("password_resets", [])) + 1,
                "email": params[0],
                "code_hash": params[1],
                "expires_at": int(params[2]),
                "used": 0,
            })
            self.rowcount = 1
            return
        if "FROM PASSWORD_RESETS" in upper:
            email = str(params[0]).strip().lower()
            matches = [pr for pr in self.state.get("password_resets", []) if pr["email"].strip().lower() == email and pr["used"] == 0]
            self._rows = [matches[-1]] if matches else []
            return
        if upper.startswith("UPDATE REGISTRATION_OTPS SET USED = 1 WHERE LOWER"):
            email = str(params[0]).strip().lower()
            for r in self.state.setdefault("registration_otps", []):
                if r["email"].strip().lower() == email and r["used"] == 0:
                    r["used"] = 1
                    self.rowcount += 1
            return
        if upper.startswith("UPDATE REGISTRATION_OTPS SET USED = 1 WHERE OTP_ID"):
            oid = int(params[0])
            for r in self.state.setdefault("registration_otps", []):
                if r["otp_id"] == oid and (len(params) == 1 or r["used"] == 0):
                    r["used"] = 1
                    self.rowcount = 1
            return
        if upper.startswith("UPDATE REGISTRATION_OTPS SET ATTEMPTS"):
            attempts, exhausted, oid = int(params[0]), int(params[1]), int(params[2])
            for r in self.state.setdefault("registration_otps", []):
                if r["otp_id"] == oid:
                    r["attempts"] = attempts
                    r["used"] = exhausted
                    self.rowcount = 1
            return
        if upper.startswith("INSERT INTO REGISTRATION_OTPS"):
            otps = self.state.setdefault("registration_otps", [])
            oid = len(otps) + 1
            otps.append({
                "otp_id": oid,
                "email": str(params[0]).strip().lower(),
                "phone": str(params[1]),
                "code_hash": str(params[2]),
                "expires_at": int(params[3]),
                "attempts": 0,
                "max_attempts": int(params[4]),
                "used": 0,
            })
            self.lastrowid = oid
            self.rowcount = 1
            return
        if "FROM REGISTRATION_OTPS" in upper:
            otps = self.state.setdefault("registration_otps", [])
            email = str(params[0]).strip().lower()
            if "AND PHONE =" in upper:
                phone = str(params[1])
                matches = [r for r in otps if r["email"] == email and r["phone"] == phone and r["used"] == 0]
            else:
                matches = [r for r in otps if r["email"] == email and r["used"] == 0]
            self._rows = [dict(matches[-1])] if matches else []
            return
        if "FROM PACKAGES WHERE PACKAGE_ID" in upper:
            pid = int(params[0])
            self._rows = [p for p in self.state["packages"] if p["package_id"] == pid]
            return
        if "FROM PACKAGES" in upper:
            self._rows = list(self.state["packages"])
            return
        if "FROM COUPONS WHERE" in upper:
            code = str(params[0]).upper()
            self._rows = [c for c in self.state["coupons"] if c["code"].upper() == code]
            return
        if upper.startswith("INSERT INTO BOOKINGS"):
            self.state["next_id"] += 1
            bid = self.state["next_id"]
            self.state["bookings"].append({
                "booking_id": bid,
                "user_id": params[0],
                "package_id": params[1],
                "status": "confirmed",
                "total_amount": params[-3] if len(params) >= 3 else 1045,
                "end_date": "2028-05-06",
            })
            self.lastrowid = bid
            self.rowcount = 1
            return
        if "FROM BOOKINGS WHERE BOOKING_ID" in upper:
            bid = str(params[0])
            self._rows = [b for b in self.state["bookings"] if str(b["booking_id"]) == bid]
            return
        if upper.startswith("UPDATE BOOKINGS SET STATUS"):
            st, bid = params[0], str(params[1])
            for b in self.state["bookings"]:
                if str(b["booking_id"]) == bid:
                    b["status"] = st
                    self.rowcount = 1
            return
        if upper.startswith("INSERT INTO PAYMENTS"):
            self.state["next_id"] += 1
            self.lastrowid = self.state["next_id"]
            self.rowcount = 1
            return
        if upper.startswith("INSERT INTO WISHLIST"):
            self.state["next_id"] += 1
            wid = self.state["next_id"]
            self.state["wishlist"].append({"wishlist_id": wid, "user_id": params[0], "target_id": params[1], "package_id": params[1]})
            self.lastrowid = wid
            self.rowcount = 1
            return
        if upper.startswith("DELETE FROM WISHLIST"):
            uid, pid = str(params[0]), str(params[1])
            before = len(self.state["wishlist"])
            self.state["wishlist"] = [w for w in self.state["wishlist"] if not (str(w["user_id"]) == uid and str(w["target_id"]) == pid)]
            self.rowcount = before - len(self.state["wishlist"])
            return
        if "FROM WISHLIST" in upper:
            uid = str(params[0])
            self._rows = [w for w in self.state["wishlist"] if str(w["user_id"]) == uid]
            return
        if upper.startswith("INSERT INTO TRIP_PLANS"):
            self.state["next_id"] += 1
            tid = self.state["next_id"]
            self.state["trip_plans"].append({
                "tplan_id": tid, "plan_id": tid, "id": tid,
                "user_id": params[0], "title": params[1],
                "start_date": params[2], "end_date": params[3],
                "budget": params[4], "itinerary": params[5], "status": params[6],
            })
            self.lastrowid = tid
            self.rowcount = 1
            return
        if upper.startswith("SELECT") and "FROM TRIP_PLANS WHERE USER_ID" in upper:
            uid = str(params[0])
            self._rows = [t for t in self.state["trip_plans"] if str(t["user_id"]) == uid]
            return
        if upper.startswith("UPDATE TRIP_PLANS SET"):
            tid, uid = str(params[-2]), str(params[-1])
            for t in self.state["trip_plans"]:
                if str(t["tplan_id"]) == tid and str(t["user_id"]) == uid:
                    if params[0] is not None:
                        t["title"] = params[0]
                    self.rowcount = 1
            return
        if upper.startswith("DELETE FROM TRIP_PLANS"):
            tid = str(params[0])
            uid = str(params[1]) if len(params) > 1 else None
            before = len(self.state["trip_plans"])
            self.state["trip_plans"] = [
                t for t in self.state["trip_plans"]
                if not (str(t["tplan_id"]) == tid and (uid is None or str(t["user_id"]) == uid))
            ]
            self.rowcount = before - len(self.state["trip_plans"])
            return
        if upper.startswith("INSERT INTO REVIEWS"):
            self.state["next_id"] += 1
            rid = self.state["next_id"]
            self.state["reviews"].append({
                "review_id": rid, "user_id": params[0], "booking_id": params[1],
                "package_id": params[2], "package_title": params[3],
                "rating": params[4], "comment": params[5],
            })
            self.lastrowid = rid
            self.rowcount = 1
            return
        if upper.startswith("DELETE FROM REVIEWS"):
            rid = str(params[0])
            uid = str(params[1]) if len(params) > 1 else None
            before = len(self.state["reviews"])
            self.state["reviews"] = [
                r for r in self.state["reviews"]
                if not (str(r["review_id"]) == rid and (uid is None or str(r["user_id"]) == uid))
            ]
            self.rowcount = before - len(self.state["reviews"])
            return
        if "FROM REVIEWS" in upper:
            self._rows = list(self.state["reviews"])
            return
        if upper.startswith("UPDATE NOTIFICATIONS SET IS_READ = 1 WHERE NOTIFICATION_ID"):
            nid, uid = str(params[0]), str(params[1])
            for n in self.state["notifications"]:
                if str(n["notification_id"]) == nid and str(n["user_id"]) == uid:
                    n["is_read"] = 1
                    self.rowcount = 1
            return
        if "FROM NOTIFICATIONS" in upper:
            uid = str(params[0])
            self._rows = [n for n in self.state["notifications"] if str(n["user_id"]) == uid]
            return
        if upper.startswith("INSERT INTO SUPPORT_TICKETS"):
            self.state["next_id"] += 1
            sid = self.state["next_id"]
            self.state["support_tickets"].append({
                "ticket_id": sid, "ticket_code": params[0], "user_id": params[1],
                "name": params[2], "email": params[3], "message": params[-1], "status": "open",
            })
            self.lastrowid = sid
            self.rowcount = 1
            return
        if "FROM SUPPORT_TICKETS" in upper:
            self._rows = list(self.state["support_tickets"])
            return
        if "FROM TOUR_GUIDES WHERE USER_ID" in upper:
            uid = str(params[0])
            self._rows = [dict(g) for g in self.state.get("tour_guides", []) if str(g.get("user_id")) == uid]
            return
        if "FROM GUIDE_DATE_AVAILABILITY" in upper:
            gid = str(params[0])
            self._rows = [dict(r) for r in self.state.get("guide_date_availability", []) if str(r["guide_id"]) == gid]
            return
        if upper.startswith("INSERT INTO GUIDE_DATE_AVAILABILITY"):
            gid, d_iso, st = params[0], params[1], params[2]
            rows = self.state.setdefault("guide_date_availability", [])
            for r in rows:
                if r["guide_id"] == gid and str(r["avail_date"]) == str(d_iso):
                    r["status"] = st
                    self.rowcount = 1
                    return
            rows.append({"guide_id": gid, "avail_date": d_iso, "status": st})
            self.rowcount = 1
            return
        if "FROM VEHICLES WHERE VEHICLE_ID" in upper:
            vid = str(params[0])
            self._rows = [dict(v) for v in self.state.get("vehicles", []) if str(v["vehicle_id"]) == vid]
            return
        if upper.startswith("UPDATE VEHICLES SET AVAILABLE_SEATS = COALESCE(AVAILABLE_SEATS, CAPACITY) -"):
            cnt, vid, req_cnt = int(params[0]), str(params[1]), int(params[2])
            for v in self.state.get("vehicles", []):
                cur_avail = v["available_seats"] if v.get("available_seats") is not None else v["capacity"]
                if str(v["vehicle_id"]) == vid and cur_avail >= req_cnt:
                    v["available_seats"] = cur_avail - cnt
                    self.rowcount = 1
                    return
            return
        if upper.startswith("UPDATE VEHICLES SET AVAILABLE_SEATS = LEAST"):
            cnt, vid = int(params[0]), str(params[1])
            for v in self.state.get("vehicles", []):
                cur_avail = v["available_seats"] if v.get("available_seats") is not None else v["capacity"]
                if str(v["vehicle_id"]) == vid:
                    v["available_seats"] = min(v["capacity"], cur_avail + cnt)
                    self.rowcount = 1
                    return
            return
        if upper.startswith("INSERT INTO NOTIFICATIONS"):
            self.state["next_id"] += 1
            nid = self.state["next_id"]
            row = {
                "notification_id": nid,
                "user_id": params[0],
                "title": params[1],
                "message": params[2],
                "is_read": 0,
            }
            self.state["notifications"].insert(0, row)
            self.lastrowid = nid
            self.rowcount = 1
            return
        if "FROM NOTIFICATIONS WHERE NOTIFICATION_ID" in upper:
            nid = str(params[0])
            self._rows = [n for n in self.state["notifications"] if str(n["notification_id"]) == nid]
            return

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class FakeConn:
    def __init__(self, state):
        self.state = state

    def begin(self):
        pass

    def cursor(self):
        return FakeCursor(self.state)

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


class FlaskRuntimeTestCase(unittest.TestCase):
    def setUp(self):
        flask_app.RATE_BUCKETS.clear()
        self.client = flask_app.app.test_client()
        self.state = {
            "next_id": 500,
            "users": [{
                "user_id": 10,
                "id": 10,
                "name": "Alice Walker",
                "email": "customer@travelsphere.org",
                "password": flask_app.hash_password_bcrypt("SphereCustomer@2026"),
                "phone": "+91 9876543210",
                "role": "CUSTOMER",
                "is_active": 1,
                "avatar_url": "",
            }],
            "admin": [],
            "packages": [{
                "package_id": 1,
                "title": "Maldives Overwater Luxury Escape",
                "category": "Honeymoon Specials",
                "location": "Maldives",
                "days": 5,
                "price": 1045,
                "is_active": 1,
            }],
            "coupons": [{
                "coupon_id": 1, "code": "TRAVEL20", "discount_type": "percentage",
                "discount_value": 20, "min_amount": 500, "max_uses": 100, "used_count": 0,
                "expires_at": "2030-12-31", "is_active": 1,
            }],
            "bookings": [{
                "booking_id": 101, "user_id": 10, "package_id": 1, "status": "confirmed",
                "total_amount": 2090, "end_date": "2028-05-06",
            }],
            "wishlist": [],
            "trip_plans": [],
            "reviews": [],
            "notifications": [{"notification_id": 1, "user_id": 10, "title": "Hi", "is_read": 0}],
            "support_tickets": [],
            "password_resets": [],
            "registration_otps": [],
            "tour_guides": [{"guide_id": 1, "user_id": 30, "name": "Marco Rossi"}],
            "guide_date_availability": [],
            "vehicles": [{"vehicle_id": 5, "model": "Range Rover Sport", "capacity": 7, "available_seats": 7, "is_active": 1}],
        }

    def test_health_and_offline_catalog_fallbacks(self):
        with patch.object(flask_app, "get_db_connection", side_effect=RuntimeError("offline")):
            res = self.client.get("/api/health")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.get_json()["database"], "offline")
            self.assertIn("nosniff", res.headers.get("X-Content-Type-Options", ""))

            for endpoint in ("/api/packages", "/api/packages/1", "/api/tour-guides", "/api/destinations", "/api/hotels", "/api/vehicles", "/api/faqs"):
                r = self.client.get(endpoint)
                self.assertEqual(r.status_code, 200, f"{endpoint} should gracefully fall back")
            self.assertEqual(self.client.get("/api/packages/999999").status_code, 404)

    def test_password_changes_revoke_only_the_matching_accounts_sessions(self):
        roles = ('ADMIN', 'CUSTOMER', 'TRAVEL_AGENT', 'HOTEL_MANAGER', 'TRANSPORT_PROVIDER', 'TOUR_GUIDE')
        for role in roles:
            with self.subTest(role=role), patch.object(flask_app, 'get_db_connection', side_effect=lambda: FakeConn(self.state)):
                flask_app.RATE_BUCKETS.clear()
                table = 'admin' if role == 'ADMIN' else 'users'
                email = role.lower() + '@example.test'
                uid = 10 if table == 'admin' else len(self.state['users']) + 20
                self.state[table].append({
                    'email': email, 'role': role, 'user_id': uid, 'admin_id': uid, 'is_active': 1,
                    'password': flask_app.hash_password_bcrypt('Before-Test-1')
                })

                def login(address, password):
                    return self.client.post('/api/auth/login', json={'email': address, 'password': password})

                def headers(response):
                    self.assertEqual(response.status_code, 200)
                    return {'Authorization': 'Bearer ' + response.get_json()['token']}

                def status(auth):
                    return self.client.get('/api/session', headers=auth).status_code

                other = headers(login('customer@travelsphere.org', 'SphereCustomer@2026'))
                first = headers(login(email, 'Before-Test-1'))
                second = headers(login(email, 'Before-Test-1'))
                self.assertNotEqual(first, second)
                self.assertEqual(status(first), 200)
                self.assertEqual(status(second), 200)
                change = '/api/auth/change-password'
                invalid = self.client.post(change, headers=first, json={
                    'currentPassword': 'wrong', 'newPassword': 'After-Test-2'})
                self.assertEqual(invalid.status_code, 400)
                self.assertEqual(status(second), 200)
                changed = self.client.post(change, headers=first, json={
                    'currentPassword': 'Before-Test-1', 'newPassword': 'After-Test-2'})
                self.assertEqual(changed.status_code, 200)
                for stale in (first, second):
                    self.assertEqual(status(stale), 401)
                    self.assertEqual(self.client.post(change, headers=stale, json={}).status_code, 401)
                self.assertEqual(status(other), 200)
                self.assertEqual(login(email, 'Before-Test-1').status_code, 401)
                fresh = headers(login(email, 'After-Test-2'))
                self.assertEqual(status(fresh), 200)
                # Returning to a previous password must never revive an old token.
                self.assertEqual(self.client.post(change, headers=fresh, json={
                    'currentPassword': 'After-Test-2', 'newPassword': 'Before-Test-1'}).status_code, 200)
                self.assertEqual(status(first), 401)
                self.assertEqual(status(fresh), 401)

    def test_reset_revokes_sessions_and_old_unversioned_tokens_fail_closed(self):
        with patch.object(flask_app, 'get_db_connection', side_effect=lambda: FakeConn(self.state)):
            email = self.state['users'][0]['email']
            login = self.client.post('/api/auth/login', json={'email': email, 'password': 'SphereCustomer@2026'})
            auth = {'Authorization': 'Bearer ' + login.get_json()['token']}
            legacy = flask_app.signed_token({'sub': 10, 'role': 'CUSTOMER'})
            self.assertEqual(self.client.get('/api/session', headers={'Authorization': 'Bearer ' + legacy}).status_code, 401)
            with patch.object(flask_app.secrets, 'token_hex', return_value='abcdef'):
                self.client.post('/api/auth/forgot-password', json={'email': email})
            response = self.client.post('/api/auth/reset-password', json={
                'email': email, 'resetCode': 'RST-ABCDEF', 'newPassword': 'Reset-Test-3'})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(self.client.get('/api/session', headers=auth).status_code, 401)
            self.assertEqual(self.client.get('/api/wishlist', headers=auth).status_code, 401)

    def test_auth_security_and_customer_crud(self):
        with patch.object(flask_app, "get_db_connection", side_effect=lambda: FakeConn(self.state)):
            # Reject admin elevation on public signup
            r_admin = self.client.post("/api/auth/register", json={
                "fullName": "Bad Actor", "email": "bad@example.com", "password": "Password@123",
                "phone": "9876543219", "countryCode": "+91", "role": "ADMIN",
            })
            self.assertEqual(r_admin.status_code, 403)

            # Valid login + change password
            r_login = self.client.post("/api/auth/login", json={
                "email": "customer@travelsphere.org", "password": "SphereCustomer@2026",
            })
            self.assertEqual(r_login.status_code, 200)
            token = r_login.get_json()["token"]
            headers = {"Authorization": f"Bearer {token}"}

            r_reset_bad = self.client.post("/api/auth/reset-password", json={
                "email": "customer@travelsphere.org", "resetCode": "RESET123", "newPassword": "NewPassword@2026",
            })
            self.assertEqual(r_reset_bad.status_code, 400)

            r_pw = self.client.post("/api/auth/change-password", headers=headers, json={
                "currentPassword": "SphereCustomer@2026", "newPassword": "UpdatedFlask@2026",
            })
            self.assertEqual(r_pw.status_code, 200)
            self.assertEqual(self.client.get("/api/wishlist", headers=headers).status_code, 401)
            login = self.client.post("/api/auth/login", json={
                "email": "customer@travelsphere.org", "password": "UpdatedFlask@2026",
            })
            headers = {"Authorization": "Bearer " + login.get_json()["token"]}

            # Wishlist CRUD
            self.assertEqual(self.client.post("/api/wishlist", headers=headers, json={"userId": 10, "packageId": 1}).status_code, 200)
            self.assertEqual(len(self.client.get("/api/wishlist", headers=headers).get_json()["wishlist"]), 1)
            self.assertEqual(self.client.delete("/api/wishlist/1", headers=headers).status_code, 200)

            # Trip plans CRUD & IDOR isolation
            tp = self.client.post("/api/trip-plans", headers=headers, json={"userId": 10, "title": "Kyoto Plan", "budget": 2000})
            self.assertEqual(tp.status_code, 201)
            pid = tp.get_json()["plan"]["plan_id"]
            self.assertEqual(self.client.get("/api/trip-plans?userId=20", headers=headers).status_code, 403)
            self.assertEqual(self.client.put(f"/api/trip-plans/{pid}", headers=headers, json={"title": "Updated Kyoto"}).status_code, 200)
            self.assertEqual(self.client.delete(f"/api/trip-plans/{pid}", headers=headers).status_code, 200)

            # Cancel own booking, block cross-user booking cancel
            other = {**self.state["users"][0], "user_id": 20, "email": "other@example.test"}
            self.state["users"].append(other)
            other_token = self.client.post("/api/auth/login", json={
                "email": other["email"], "password": "UpdatedFlask@2026"
            }).get_json()["token"]
            self.assertEqual(
                self.client.put("/api/bookings/101/status", headers={"Authorization": f"Bearer {other_token}"}, json={"status": "cancelled"}).status_code,
                403,
            )
            self.assertEqual(self.client.put("/api/bookings/101/status", headers=headers, json={"status": "cancelled"}).status_code, 200)

            # Notifications & Support Ticket
            self.assertEqual(self.client.put("/api/notifications/1/read", headers=headers).status_code, 200)
            self.assertEqual(
                self.client.post("/api/support/tickets", headers=headers, json={"name": "Alice", "email": "customer@travelsphere.org", "message": "Help needed"}).status_code,
                201,
            )
            self.assertEqual(len(self.client.get("/api/support/tickets/mine", headers=headers).get_json()["tickets"]), 1)

            # Admin route forbidden for customer
            self.assertEqual(self.client.get("/api/users", headers=headers).status_code, 403)

    def test_guide_availability_transport_seats_and_payment_reminders(self):
        with patch.object(flask_app, "get_db_connection", side_effect=lambda: FakeConn(self.state)):
            pw_hash = flask_app.hash_password_bcrypt("Partner@2027")
            self.state["users"].extend([
                {"user_id": 30, "id": 30, "name": "Marco", "email": "guide@example.test", "password": pw_hash, "role": "TOUR_GUIDE", "is_active": 1},
                {"user_id": 31, "id": 31, "name": "Sarah", "email": "agent@example.test", "password": pw_hash, "role": "TRAVEL_AGENT", "is_active": 1},
            ])
            cust_tok = self.client.post("/api/auth/login", json={"email": "customer@travelsphere.org", "password": "SphereCustomer@2026"}).get_json()["token"]
            guide_tok = self.client.post("/api/auth/login", json={"email": "guide@example.test", "password": "Partner@2027"}).get_json()["token"]
            agent_tok = self.client.post("/api/auth/login", json={"email": "agent@example.test", "password": "Partner@2027"}).get_json()["token"]
            cust_hdr = {"Authorization": f"Bearer {cust_tok}"}
            guide_hdr = {"Authorization": f"Bearer {guide_tok}"}
            agent_hdr = {"Authorization": f"Bearer {agent_tok}"}

            # Guide availability: RBAC + persist + invalid validation
            self.assertEqual(self.client.get("/api/guide/availability", headers=cust_hdr).status_code, 403)
            self.assertEqual(self.client.put("/api/guide/availability", headers=guide_hdr, json={"date": "bad-date", "status": "Blocked"}).status_code, 400)
            r_avail = self.client.put("/api/guide/availability", headers=guide_hdr, json={"date": "2099-05-01", "status": "Blocked"})
            self.assertEqual(r_avail.status_code, 200)
            self.assertEqual(r_avail.get_json()["dates"].get("2099-05-01"), "Blocked")
            self.assertEqual(self.client.get("/api/guide/availability", headers=guide_hdr).get_json()["dates"].get("2099-05-01"), "Blocked")

            # Transport seats: atomic decrement, prevent negative seats (409), restore clamped at capacity
            r_dec = self.client.post("/api/vehicles/5/seats", headers=cust_hdr, json={"action": "decrement", "count": 5})
            self.assertEqual(r_dec.status_code, 200)
            self.assertEqual(r_dec.get_json()["availableSeats"], 2)
            r_over = self.client.post("/api/vehicles/5/seats", headers=cust_hdr, json={"action": "decrement", "count": 5})
            self.assertEqual(r_over.status_code, 409)
            r_rest = self.client.post("/api/vehicles/5/seats", headers=cust_hdr, json={"action": "restore", "count": 10})
            self.assertEqual(r_rest.status_code, 200)
            self.assertEqual(r_rest.get_json()["availableSeats"], 7)

            # Payment reminder persisted in notifications table & readable by traveler
            self.assertEqual(self.client.post("/api/notifications/payment-reminder", headers=cust_hdr, json={"bookingId": "BK-101"}).status_code, 403)
            self.assertEqual(self.client.post("/api/notifications/payment-reminder", headers=agent_hdr, json={"bookingId": "BK-99999"}).status_code, 404)
            r_rem = self.client.post("/api/notifications/payment-reminder", headers=agent_hdr, json={"bookingId": "BK-101", "customerName": "Alice Walker", "amount": 2090})
            self.assertEqual(r_rem.status_code, 201)
            notifs = self.client.get("/api/notifications", headers=cust_hdr).get_json()["notifications"]
            self.assertTrue(any("101" in n["title"] for n in notifs))

    def test_registration_otp_send_verify_limits_and_sms_gating(self):
        with patch.object(flask_app, "get_db_connection", side_effect=lambda: FakeConn(self.state)):
            base_payload = {
                "fullName": "Alex Traveler",
                "email": "alex.otp@example.test",
                "password": "Password@123",
                "country": "India",
                "countryCode": "+91",
                "phone": "+91 1234567890",
                "role": "CUSTOMER",
            }
            # 1. Registration without OTP rejected
            no_otp = self.client.post("/api/auth/register", json=base_payload)
            self.assertEqual(no_otp.status_code, 400)

            # 2. Duplicate email rejected before issuing OTP
            dup_otp = self.client.post("/api/auth/register/send-otp", json={
                **base_payload, "email": "customer@travelsphere.org"
            })
            self.assertEqual(dup_otp.status_code, 409)

            with patch.dict(os.environ, {}, clear=True):
                failed = self.client.post("/api/auth/register/send-otp", json=base_payload)
            self.assertEqual(failed.status_code, 502)
            self.assertNotIn("demoOtp", failed.get_json())
            self.assertEqual(self.state["registration_otps"][-1]["used"], 1)
            with patch.object(flask_app, "_deliver_registration_sms", return_value=('sms', None)), patch.object(flask_app.secrets, "randbelow", return_value=234567):
                send_res = self.client.post("/api/auth/register/send-otp", json=base_payload)
            self.assertEqual(send_res.status_code, 200)
            self.assertNotIn("demoOtp", send_res.get_json())
            self.assertNotIn("334567", send_res.get_data(as_text=True))
            demo_otp = "334567"

            # 4. Resend cooldown enforced
            rapid_resend = self.client.post("/api/auth/register/send-otp", json=base_payload)
            self.assertEqual(rapid_resend.status_code, 429)

            # 5. Mismatched phone rejected even with same email & OTP
            bad_phone = self.client.post("/api/auth/register", json={
                **base_payload, "phone": "+91 9999999999", "otp": demo_otp
            })
            self.assertEqual(bad_phone.status_code, 400)

            # 6. Wrong OTP increments attempts and locks after max attempts (5)
            wrong_otp = "000000" if demo_otp != "000000" else "999999"
            for i in range(4):
                r_bad = self.client.post("/api/auth/register", json={**base_payload, "otp": wrong_otp})
                self.assertEqual(r_bad.status_code, 400, f"Attempt {i + 1} should fail cleanly")
            r_locked = self.client.post("/api/auth/register", json={**base_payload, "otp": wrong_otp})
            self.assertEqual(r_locked.status_code, 429)
            r_after_lock = self.client.post("/api/auth/register", json={**base_payload, "otp": demo_otp})
            self.assertEqual(r_after_lock.status_code, 400)

            # 7. Simulate expired cooldown and SMS provider configured -> no demoOtp returned
            self.state["registration_otps"].clear()
            class FakeResp:
                status = 201
                def __enter__(self): return self
                def __exit__(self, *args): return False

            with patch.dict(os.environ, {
                "TWILIO_ACCOUNT_SID": "AC_test",
                "TWILIO_AUTH_TOKEN": "tok_test",
                "TWILIO_FROM_NUMBER": "+15005550006",
            }), patch.object(flask_app.urllib.request, "urlopen", return_value=FakeResp()) as mock_open, \
                 patch.object(flask_app.secrets, "randbelow", return_value=234567):
                sms_res = self.client.post("/api/auth/register/send-otp", json=base_payload)
                self.assertEqual(sms_res.status_code, 200)
                sms_json = sms_res.get_json()
                self.assertEqual(sms_json["deliveryMode"], "sms")
                self.assertNotIn("demoOtp", sms_json)
                self.assertEqual(mock_open.call_count, 1)

            # 8. Register with verified OTP (234567 + 100000 = 334567) succeeds and saves formatted phone
            reg_ok = self.client.post("/api/auth/register", json={**base_payload, "otp": "334567"})
            self.assertEqual(reg_ok.status_code, 201)
            self.assertEqual(reg_ok.get_json()["user"]["phone"], "+91 1234567890")
            self.assertEqual(self.state["registration_otps"][-1]["used"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
