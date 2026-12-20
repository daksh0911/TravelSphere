import { Suspense, useEffect } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import { useAuth } from '../context/useAuth';
import useNoIndex from '../hooks/useNoIndex';
import { formatPageTitle } from '../hooks/usePageTitle';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import Home from '../pages/customer/Home';
import Vehicles from '../pages/customer/Vehicles';
import VehicleBooking from '../pages/customer/VehicleBooking';

const Destinations = lazyWithRetry(() => import('../pages/customer/Destinations'));
const DestinationDetail = lazyWithRetry(() => import('../pages/customer/DestinationDetail'));
const TourPackages = lazyWithRetry(() => import('../pages/customer/TourPackages'));
const PackageDetail = lazyWithRetry(() => import('../pages/customer/PackageDetail'));
const Hotels = lazyWithRetry(() => import('../pages/customer/Hotels'));
const About = lazyWithRetry(() => import('../pages/customer/About'));
const Contact = lazyWithRetry(() => import('../pages/customer/Contact'));
const Support = lazyWithRetry(() => import('../pages/customer/Support'));
const Legal = lazyWithRetry(() => import('../pages/customer/Legal'));
const NotFound = lazyWithRetry(() => import('../pages/NotFound'));
const CustomerDashboard = lazyWithRetry(() => import('../pages/customer/Dashboard'));
const Login = lazyWithRetry(() => import('../pages/auth/Login'));
const Register = lazyWithRetry(() => import('../pages/auth/Register'));
const AdminDashboard = lazyWithRetry(() => import('../pages/admin/AdminDashboard'));
const AgentDashboard = lazyWithRetry(() => import('../pages/agent/AgentDashboard'));
const HotelDashboard = lazyWithRetry(() => import('../pages/hotel/HotelDashboard'));
const TransportDashboard = lazyWithRetry(() => import('../pages/transport/TransportDashboard'));
const GuideDashboard = lazyWithRetry(() => import('../pages/guide/GuideDashboard'));
const ItineraryPlanner = lazyWithRetry(() => import('../pages/customer/ItineraryPlanner'));
const Transit = lazyWithRetry(() => import('../pages/customer/Transit'));

// Protected Route Guard: checks auth status, role permissions, and marks private routes noindex
function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, user, loading } = useAuth();
  useNoIndex();

  if (loading) return <RouteLoadingBar />;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  const userRole = (user?.role || '').toUpperCase();
  if (allowedRoles && !allowedRoles.map(r => r.toUpperCase()).includes(userRole)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function RouteLoadingBar() {
  return (
    <div className="ts-route-loading-bar" role="progressbar" aria-label="Loading page">
      <div className="ts-route-loading-progress" />
    </div>
  );
}

export default function AppRoutes() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    // Keep canonical URL and og:url synchronized with the active route
    const origin = 'https://travel--sphere.vercel.app';
    const canonicalPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
    const canonicalHref = `${origin}${canonicalPath}`;
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalHref);

    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', canonicalHref);

    // Centralized route-level document title fallback (prevents stale titles across transitions)
    const ROUTE_TITLES = {
      '/': null,
      '/destinations': 'Destinations',
      '/packages': 'Tour Packages',
      '/tour-packages': 'Tour Packages',
      '/hotels': 'Hotels',
      '/vehicles': 'Vehicles',
      '/transport': 'Flights, Trains & Buses',
      '/flights': 'Flights',
      '/trains': 'High-Speed Trains',
      '/buses': 'Intercity Coaches',
      '/transit': 'Flights, Trains & Buses',
      '/itinerary-planner': 'AI Trip Planner & Studio',
      '/trip-planner': 'AI Trip Planner & Studio',
      '/about': 'About Us',
      '/contact': 'Contact Us',
      '/support': 'Support & FAQs',
      '/faq': 'Support & FAQs',
      '/privacy': 'Privacy Policy',
      '/terms': 'Terms of Service',
      '/login': 'Sign In',
      '/register': 'Create Account',
      '/user-dashboard': 'Customer Dashboard',
      '/admin-dashboard': 'Admin Dashboard',
      '/agent-dashboard': 'Agent Dashboard',
      '/hotel-dashboard': 'Hotel Dashboard',
      '/transport-dashboard': 'Transport Dashboard',
      '/guide-dashboard': 'Guide Dashboard',
    };
    if (Object.prototype.hasOwnProperty.call(ROUTE_TITLES, canonicalPath)) {
      document.title = formatPageTitle(ROUTE_TITLES[canonicalPath]);
    }
  }, [location.pathname]);

  useEffect(() => {
    let idleId = 0;
    let cancelled = false;

    const prefetchCommonRoutes = () => {
      if (cancelled) return;
      void Promise.all([
        import('../pages/customer/Destinations'),
        import('../pages/customer/TourPackages'),
        import('../pages/customer/Hotels'),
      ]).catch(() => {
        // Ignore background prefetch errors (e.g. offline or mid-deploy);
        // lazyWithRetry will handle recovery on actual navigation.
      });
    };

    if ('requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(prefetchCommonRoutes, { timeout: 2200 });
    } else {
      idleId = window.setTimeout(prefetchCommonRoutes, 1200);
    }

    return () => {
      cancelled = true;
      if ('cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      } else {
        window.clearTimeout(idleId);
      }
    };
  }, []);

  return (
    <LayoutGroup id="travelsphere-route-layout">
      <motion.div
        key={location.pathname}
        className="route-transition-stage"
        initial={{ opacity: 0.92 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
      >
        <Suspense fallback={<RouteLoadingBar />}>
          <Routes location={location}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />

            {/* Canonical protected role dashboards; legacy aliases redirect cleanly to avoid auth drift */}
            <Route
              path="/admin-dashboard"
              element={
                <ProtectedRoute allowedRoles={['ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/admin" element={<Navigate to="/admin-dashboard" replace />} />
            <Route path="/admin/dashboard" element={<Navigate to="/admin-dashboard" replace />} />

            <Route
              path="/user-dashboard"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER', 'USER', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <CustomerDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/customer-dashboard" element={<Navigate to="/user-dashboard" replace />} />
            <Route path="/customer/dashboard" element={<Navigate to="/user-dashboard" replace />} />
            <Route path="/dashboard" element={<Navigate to="/user-dashboard" replace />} />

            <Route
              path="/agent-dashboard"
              element={
                <ProtectedRoute allowedRoles={['TRAVEL_AGENT', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <AgentDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/agent/dashboard" element={<Navigate to="/agent-dashboard" replace />} />

            <Route
              path="/hotel-dashboard"
              element={
                <ProtectedRoute allowedRoles={['HOTEL_MANAGER', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <HotelDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/hotel/dashboard" element={<Navigate to="/hotel-dashboard" replace />} />

            <Route
              path="/transport-dashboard"
              element={
                <ProtectedRoute allowedRoles={['TRANSPORT_PROVIDER', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <TransportDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/transport/dashboard" element={<Navigate to="/transport-dashboard" replace />} />

            <Route
              path="/guide-dashboard"
              element={
                <ProtectedRoute allowedRoles={['TOUR_GUIDE', 'ADMIN', 'ADMINISTRATOR', 'SUPER_ADMIN']}>
                  <GuideDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="/guide/dashboard" element={<Navigate to="/guide-dashboard" replace />} />

            <Route path="/" element={<MainLayout />}>
              <Route index element={<Home />} />
              <Route path="destinations" element={<Destinations />} />
              <Route path="destinations/:id" element={<DestinationDetail />} />
              <Route path="packages" element={<TourPackages />} />
              <Route path="tour-packages" element={<TourPackages />} />
              <Route path="packages/:id" element={<PackageDetail />} />
              <Route path="tour-packages/:id" element={<PackageDetail />} />
              <Route path="itinerary-planner" element={<ItineraryPlanner />} />
              <Route path="trip-planner" element={<ItineraryPlanner />} />
              <Route path="transport" element={<Transit />} />
              <Route path="flights" element={<Transit />} />
              <Route path="trains" element={<Transit />} />
              <Route path="buses" element={<Transit />} />
              <Route path="transit" element={<Transit />} />
              <Route path="hotels" element={<Hotels />} />
              <Route path="vehicles" element={<Vehicles />} />
              <Route path="vehicles/:id" element={<VehicleBooking />} />
              <Route path="vehicles/book/:id" element={<VehicleBooking />} />
              <Route path="vehicle-booking/:id" element={<VehicleBooking />} />
              <Route path="about" element={<About />} />
              <Route path="contact" element={<Contact />} />
              <Route path="faq" element={<Support />} />
              <Route path="support" element={<Support />} />
              <Route path="terms" element={<Legal type="terms" />} />
              <Route path="privacy" element={<Legal type="privacy" />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            </Routes>
          </Suspense>
      </motion.div>
    </LayoutGroup>
  );
}
