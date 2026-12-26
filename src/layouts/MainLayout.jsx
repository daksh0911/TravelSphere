import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import FooterReveal from '../components/layout/FooterReveal';

const MainLayout = () => {
  return (
    <div className="main-layout">
      <a href="#main-content" className="skip-link" onClick={event => {
        // HashRouter owns the fragment. Move focus without replacing the route.
        event.preventDefault();
        const main = document.getElementById('main-content');
        main.focus({ preventScroll: true });
        main.scrollIntoView();
      }}>Skip to main content</a>
      <Navbar />
      <main id="main-content" tabIndex={-1} style={{ paddingTop: '76px', minHeight: 'calc(100vh - 400px)' }}>
        <Suspense
          fallback={
            <div className="ts-route-loading-bar" role="progressbar" aria-label="Loading page">
              <div className="ts-route-loading-progress" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      <FooterReveal><Footer /></FooterReveal>
    </div>
  );
};

export default MainLayout;
