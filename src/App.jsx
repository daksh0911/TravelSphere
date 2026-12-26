import { Suspense } from 'react';
import { HashRouter, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import AppRoutes from './routes/AppRoutes';
import { AuthProvider } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import GlobalExperienceLayer from './components/common/GlobalExperienceLayer';
import SiteCommandCenter from './components/common/SiteCommandCenter';
import Toaster from './components/common/Toaster';
import ErrorBoundary from './components/common/ErrorBoundary';
import NetworkStatusBanner from './components/common/NetworkStatusBanner';
import { lazyWithRetry } from './utils/lazyWithRetry';
const LiveTravelMessenger = lazyWithRetry(() => import('./components/common/LiveTravelMessenger'));

function RoutedErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

function App() {
  const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || window.matchMedia('(max-width: 768px)').matches);

  return (
    <MotionConfig reducedMotion={isMobile ? 'always' : 'user'}>
      <AuthProvider>
        <CurrencyProvider>
          <GlobalExperienceLayer />
          <NetworkStatusBanner />
          <HashRouter>
            <SiteCommandCenter />
            <Toaster />
            <RoutedErrorBoundary>
              <AppRoutes />
            </RoutedErrorBoundary>
            <Suspense fallback={null}>
              <LiveTravelMessenger />
            </Suspense>
          </HashRouter>
        </CurrencyProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
