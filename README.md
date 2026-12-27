# TravelSphere — Full-Stack Travel Package Management System

**Live Deployment:** https://travel--sphere.vercel.app/

TravelSphere is a full-stack, multi-role Travel Package Management System engineered for production-style deployment on **Vercel** with a **Python Flask serverless API** and **TiDB Cloud MySQL (`TLS`)**. It supports 6 dedicated role portals, live catalog & room inventory management, multi-currency conversion (6 currencies), real-time transport route schedules, server-side search/filtering, PDF vouchers & boarding passes, and automated security/build verification.

---

## Architecture & Tech Stack

- **Frontend:** React 19, Vite, React Router (`HashRouter`), Framer Motion, Recharts, Leaflet, jsPDF, Lucide Icons
- **Production API:** Python Flask serverless (`api/index.py` → `server/app.py`) with PyMySQL TLS connection reuse, Vercel Edge CDN caching on public catalog GETs (`60–307ms` warm hits), structured JSON error responses (`404`/`405`/`413`/`500`), and `X-Request-Id` tracing
- **Database:** TiDB Cloud MySQL (`travel_db`, **24 relational tables**) with `DB_SSL=true` TLS enforcement
- **Local Alt Backends:** Node/Express (`server/server.js`) and Django (`django_backend/`) remain available for local reference/development

---

## 6 Role Dashboards

| Role | Portal Route | Core Live Capabilities |
| :--- | :--- | :--- |
| **Super Admin** | `/#/admin-dashboard` | Live revenue/booking trajectory & category donut charts, dynamic MoM metric, account management, provider approvals, destinations, packages, coupons, FAQs, reviews, bookings, tickets, contact inbox, DB-backed profile |
| **Travel Agent** | `/#/agent-dashboard` | Live package CRUD, booking status management, client inquiries & replies, custom trip plan quotes, DB-backed agency profile |
| **Hotel Manager** | `/#/hotel-dashboard` | Live hotel room-type inventory CRUD (`hotel_room_types`), live reservations, property & manager profile saved to DB |
| **Transport Provider** | `/#/transport-dashboard` | Live fleet & real route CRUD (`origin`, `destination`, `departure_time`, `arrival_time`, `duration`), passenger bookings, DB-backed company profile |
| **Tour Guide** | `/#/guide-dashboard` | Incoming tour requests, accept/reject actions, schedule & availability view, DB-backed guide profile |
| **Customer** | `/#/user-dashboard` | Destination/package/hotel/vehicle browsing, live room availability (`51` room types across `17` hotels), bookings, wishlist, reviews, trip plans, PDF vouchers, multi-currency checkout demo |

*Demo seed accounts use the `<role>@travelmail.com` pattern (`admin`, `agent`, `hotel`, `transport`, `guide`, `customer`) seeded in `database/seed.sql` with pure bcrypt hashes. Passwords are intentionally excluded from production JS bundles and this README.*

---

## Security Controls

- **Zero credential leaks in production bundles:** `scripts/verify-build.mjs` runs automatically during `npm run build` and fails the build if any plaintext demo password pattern appears in `dist/assets/*.js`.
- **Fail-fast production secrets:** `server/app.py` refuses to start in production if `AUTH_SECRET` is missing.
- **Session revocation & pure bcrypt:** Passwords use bcrypt; changing or resetting a password invalidates all existing HMAC session tokens for that account across servers via keyed session versioning.
- **Strict RBAC & ownership checks:** Protected endpoints enforce `401` when unauthenticated and `403` for cross-role or cross-user access; `GET`/`PUT /api/provider/profile` is strictly scoped to the authenticated account.
- **HTTP security headers:** Strict CSP (`script-src 'self'`), HSTS preload, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-Robots-Tag: noindex, nofollow` on auth/dashboard routes.

---

## Database Schema (24 Tables)

Core catalog & booking tables in `database/schema.sql`: `users`, `admin`, `travel_agents`, `hotel_managers`, `transport_providers`, `tour_guides`, `destinations` (8), `packages` (16), `hotels` (17), `hotel_room_types` (51 — 3 per hotel), `vehicles` (5 with full route columns), `trip_plans`, `bookings`, `payments`, `coupons` (4), `reviews`, `wishlist`, `contact_messages`, `faqs` (5), `notifications`, `support_tickets`, `partner_applications`, `agent_inquiries`, `password_resets`.

---

## Key API Endpoints

- **Health & Catalog (Edge CDN cached):** `GET /api/health`, `/api/packages` (`?q=&category=&maxPrice=&sort=`), `/api/packages/:id`, `/api/destinations`, `/api/hotels`, `/api/vehicles`, `/api/transport`, `/api/tours`, `/api/guides`, `/api/tour-guides`, `/api/reviews`, `/api/coupons`, `/api/faqs`
- **Live Room Availability (`no-store`):** `GET /api/hotels/:id/room-types?checkIn=&checkOut=&guests=`
- **Auth & Sessions:** `POST /api/auth/login`, `/api/auth/register`, `/api/auth/change-password`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `GET /api/session`, `GET /api/auth/me`
- **Bookings, Admin & Profiles:** `GET/POST /api/bookings`, `GET/PUT /api/provider/profile`, `GET /api/admin/stats`, `GET/POST /api/contact`, `POST/DELETE /api/coupons`, `POST/PUT/DELETE /api/destinations`, `POST/DELETE /api/faqs`, `POST/PUT/DELETE /api/vehicles`

---

## Environment Variables (Vercel / Local `.env`)

Never commit `.env` files or secrets. Required server variables:
- `DB_HOST`, `DB_PORT` (`4000` for TiDB Cloud), `DB_USER`, `DB_PASSWORD`, `DB_NAME` (`travel_db`), `DB_SSL` (`true` for TiDB Cloud)
- `AUTH_SECRET` (random strong secret; required in production)
- Optional: `CORS_ORIGINS`, `ADMIN_API_KEY`, `DB_SSL_CA`

---

## Local Development & Verification

```bash
npm install
npm run dev       # Vite dev server (http://localhost:5173)
npm run lint      # ESLint check (0 errors)
npm run build     # Production build + SPA fallback + secret-leak gate
npm test          # Node unit & security test suite (79 tests)
python -m unittest server/test_flask_runtime.py server/test/test_flask_partner_workflows.py
```

---

## Documented Out-of-Scope / External Services

Because this is a college/portfolio deployment without paid third-party keys:
- **Live payment gateway capture** (Stripe/Razorpay) is intentionally not connected; checkout uses demo payment confirmation.
- **Outbound email delivery** (SMTP/Resend) is not wired; reset codes are stored securely hashed in `password_resets`.
- **OAuth social sign-in** (Google/Apple/Facebook) intentionally returns `501` until official OAuth credentials are configured.
