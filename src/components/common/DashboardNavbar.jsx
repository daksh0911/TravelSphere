import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Check, Compass, LogOut, Menu, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import CurrencySwitcher from './CurrencySwitcher';
import useBodyScrollLock from '../../hooks/useBodyScrollLock';
import './DashboardNavbar.css';

export default function DashboardNavbar({
  brandIcon: BrandIcon = Compass,
  roleLabel,
  title = 'TravelSphere',
  userName,
  userAvatar,
  userInitials = 'TS',
  sections = [],
  activeTab,
  onSelectTab,
  notifications = null,
  onMarkAllRead = null,
  onNotificationClick = null,
  onLogout,
  extraControl = null,
  drawerExtra = null,
  rightExtra = null,
  accentColor = '#0f172a',
}) {
  const [openMenu, setOpenMenu] = useState(null);
  const alertsRef = useRef(null);
  const location = useLocation();
  const routeKey = `${location.pathname}${location.hash}`;

  const drawerOpen = openMenu === `drawer:${routeKey}`;
  const alertsOpen = openMenu === `alerts:${routeKey}`;

  useBodyScrollLock(drawerOpen);

  const unreadCount = Array.isArray(notifications)
    ? notifications.filter(n => n.unread).length
    : 0;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    const onPointerDown = (e) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target)) {
        setOpenMenu(prev => (prev && prev.startsWith('alerts:') ? null : prev));
      }
    };
    const onExternalToggle = () => {
      const target = `drawer:${window.location.pathname}${window.location.hash}`;
      setOpenMenu(prev => (prev === target ? null : target));
    };

    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('ts:toggle-dash-drawer', onExternalToggle);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('ts:toggle-dash-drawer', onExternalToggle);
    };
  }, []);

  const closeAll = () => setOpenMenu(null);

  const handleTabPick = (id) => {
    onSelectTab(id);
    closeAll();
  };

  return (
    <>
      <header className="ts-dash-navbar" style={{ '--dash-accent': accentColor }}>
        <div className="ts-dash-navbar-inner">
          {/* Left: Mobile Hamburger + Persistent TravelSphere Brand + Concise Role Pill */}
          <div className="ts-dash-nav-left">
            <button
              type="button"
              className="ts-dash-hamburger"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setOpenMenu(`drawer:${routeKey}`)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>

            <div className="ts-dash-brand">
              <span className="ts-dash-brand-icon" aria-hidden="true">
                <BrandIcon size={17} />
              </span>
              <div className="ts-dash-brand-text">
                <span className="ts-dash-wordmark">TravelSphere</span>
                <span className="ts-dash-role-pill" title={title}>{roleLabel}</span>
              </div>
            </div>
          </div>

          {/* Center: Desktop Horizontal Pill Tab Switcher */}
          <nav className="ts-dash-desktop-tabs" aria-label={`${roleLabel} sections`}>
            {sections.map(({ id, icon: Icon, name, badge, alert }) => {
              const isActive = activeTab === id;
              return (
                <button
                  type="button"
                  key={id}
                  className={`ts-dash-tab-btn ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleTabPick(id)}
                >
                  {Icon && <Icon size={15} aria-hidden="true" />}
                  <span>{name}</span>
                  {badge > 0 && (
                    <span className={`ts-dash-tab-badge ${alert ? 'alert' : ''}`}>{badge}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Optional Desktop Slot + Currency Switcher + Alerts + Logout */}
          <div className="ts-dash-nav-right">
            {rightExtra}
            <CurrencySwitcher variant="light" />

            {Array.isArray(notifications) && (
              <div className="ts-dash-alerts-wrap" ref={alertsRef}>
                <button
                  type="button"
                  className="ts-dash-icon-btn"
                  aria-label="Notifications"
                  aria-expanded={alertsOpen}
                  onClick={() => setOpenMenu(alertsOpen ? null : `alerts:${routeKey}`)}
                >
                  <Bell size={18} aria-hidden="true" />
                  {unreadCount > 0 && <span className="ts-dash-bell-badge">{unreadCount}</span>}
                </button>

                {alertsOpen && (
                  <div className="ts-dash-alerts-popover" role="region" aria-label="Notifications">
                    <div className="ts-dash-alerts-head">
                      <h4>Notifications</h4>
                      {onMarkAllRead && unreadCount > 0 && (
                        <button type="button" onClick={onMarkAllRead}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="ts-dash-alerts-list">
                      {notifications.length === 0 ? (
                        <p className="ts-dash-alerts-empty">No recent alerts.</p>
                      ) : (
                        notifications.map((n, idx) => (
                          <div
                            key={n.id ?? idx}
                            className={`ts-dash-alert-item ${n.unread ? 'unread' : ''}`}
                            onClick={() => onNotificationClick?.(n.id)}
                            style={onNotificationClick ? { cursor: 'pointer' } : undefined}
                          >
                            <p>{n.text || n.title}</p>
                            {(n.time || n.message) && <span>{n.time || n.message}</span>}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="ts-dash-logout-btn"
              onClick={onLogout}
              aria-label="Logout"
              title="Logout"
            >
              {userAvatar ? (
                <img src={userAvatar} alt="" className="ts-dash-user-img" />
              ) : (
                <span className="ts-dash-user-initials">{userInitials}</span>
              )}
              <LogOut size={15} aria-hidden="true" />
              <span className="ts-dash-logout-text">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer with Hard Scroll Lock */}
      {drawerOpen && createPortal(
        <div className="ts-dash-drawer-portal" style={{ '--dash-accent': accentColor }}>
          <div
            className="ts-dash-drawer-backdrop"
            onClick={closeAll}
            aria-hidden="true"
          />
          <aside className="ts-dash-drawer" role="dialog" aria-modal="true" aria-label={`${roleLabel} navigation`}>
            <div className="ts-dash-drawer-header">
              <div className="ts-dash-drawer-user">
                {userAvatar ? (
                  <img src={userAvatar} alt="" className="ts-dash-drawer-avatar-img" />
                ) : (
                  <span className="ts-dash-drawer-avatar">{userInitials}</span>
                )}
                <div className="ts-dash-drawer-user-meta">
                  <strong>{userName || title}</strong>
                  <span>{roleLabel}</span>
                </div>
              </div>
              <button
                type="button"
                className="ts-dash-drawer-close"
                aria-label="Close navigation menu"
                onClick={closeAll}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {extraControl && <div className="ts-dash-drawer-extra">{extraControl}</div>}

            <nav className="ts-dash-drawer-links" aria-label="Dashboard sections">
              {sections.map(({ id, icon: Icon, name, badge, alert }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    type="button"
                    key={id}
                    className={`ts-dash-drawer-link ${isActive ? 'active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleTabPick(id)}
                  >
                    <span className="ts-dash-drawer-link-left">
                      {Icon && <Icon size={17} aria-hidden="true" />}
                      <span>{name}</span>
                    </span>
                    <span className="ts-dash-drawer-link-right">
                      {badge > 0 && (
                        <span className={`ts-dash-tab-badge ${alert ? 'alert' : ''}`}>{badge}</span>
                      )}
                      {isActive && <Check size={15} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}

              {typeof drawerExtra === 'function' ? drawerExtra(closeAll) : drawerExtra}
            </nav>

            <div className="ts-dash-drawer-footer">
              <button
                type="button"
                className="ts-dash-drawer-logout"
                onClick={() => {
                  closeAll();
                  onLogout();
                }}
              >
                <LogOut size={16} aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>,
        document.body
      )}
    </>
  );
}
