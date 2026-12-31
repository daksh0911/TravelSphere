import { useState, useEffect } from 'react';
import AuthContext from './authContextObject';
import { loginUser, registerUser, sendRegistrationOtp, loginSocialUser } from '../services/authService';
import api, { isServerAuthenticated } from '../services/api';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      if (!sessionStorage.getItem('travelsphere_session_token')) return null;
      if (import.meta.env.PROD && !isServerAuthenticated()) return null;
      const savedUser = sessionStorage.getItem('travelsphere_active_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(() => Boolean(user && isServerAuthenticated()));
  const [error, setError] = useState(null);

  const logout = () => {
    sessionStorage.removeItem('travelsphere_session_token');
    sessionStorage.removeItem('travelsphere_active_user');
    setUser(null);
    setLoading(false);
  };

  useEffect(() => {
    // Discard the old shared profile and any unpaired pre-upgrade token.
    try { localStorage.removeItem('travelsphere_active_user'); } catch { /* storage disabled */ }
    if (!sessionStorage.getItem('travelsphere_active_user')) {
      sessionStorage.removeItem('travelsphere_session_token');
    }
    window.addEventListener('ts:session-ended', logout);
    return () => window.removeEventListener('ts:session-ended', logout);
  }, []);

  useEffect(() => {
    if (!user || !isServerAuthenticated()) return;
    let disposed = false;
    let checking = false;
    const check = async () => {
      if (checking || !isServerAuthenticated()) return;
      checking = true;
      try {
        const { data } = await api.get('/session');
        if (disposed) return;
        if (String(data.id) !== String(user.id ?? user.user_id) || data.role !== user.role) {
          logout();
          return;
        }
        setLoading(false);
      } catch {
        // The interceptor handles 401. Retry transient failures without
        // granting access to an unverified session restored from storage.
      } finally {
        checking = false;
      }
    };
    const onStorage = event => {
      if (event.key === 'travelsphere_session_changed') check();
    };
    const onVisible = () => {
      if (!document.hidden) check();
    };
    check();
    const timer = window.setInterval(onVisible, 30000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', check);
    window.addEventListener('online', check);
    window.addEventListener('storage', onStorage);
    window.addEventListener('ts:check-session', check);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('online', check);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('ts:check-session', check);
    };
  }, [user]);

  const login = async (credentials) => {
    setLoading(true);
    setError(null);
    try {
      const res = await loginUser(credentials);
      if (res.success && res.user) {
        if (res.token) sessionStorage.setItem('travelsphere_session_token', res.token);
        sessionStorage.setItem('travelsphere_active_user', JSON.stringify(res.user));
        setUser(res.user);
        return { success: true, message: res.message, user: res.user };
      } else {
        throw new Error(res.message || 'Login failed.');
      }
    } catch (err) {
      const errMsg = err.message || 'Login failed.';
      setError(errMsg);
      throw new Error(errMsg, { cause: err });
    } finally {
      setLoading(false);
    }
  };

  const socialLogin = async (provider) => {
    setLoading(true);
    setError(null);
    try {
      const res = await loginSocialUser(provider);
      if (res.success && res.user) {
        if (res.token) sessionStorage.setItem('travelsphere_session_token', res.token);
        sessionStorage.setItem('travelsphere_active_user', JSON.stringify(res.user));
        setUser(res.user);
        return { success: true, message: res.message, user: res.user };
      } else {
        throw new Error(res.message || 'Social login failed.');
      }
    } catch (err) {
      const errMsg = err.message || 'Social login failed.';
      setError(errMsg);
      throw new Error(errMsg, { cause: err });
    } finally {
      setLoading(false);
    }
  };

  const sendOtp = async (userData) => {
    setLoading(true);
    setError(null);
    try {
      const res = await sendRegistrationOtp(userData);
      if (res.success) {
        return res;
      }
      throw new Error(res.message || 'Unable to send OTP.');
    } catch (err) {
      const errMsg = err.message || 'Unable to send OTP.';
      setError(errMsg);
      const wrapped = new Error(errMsg, { cause: err });
      if (err.retryAfterSeconds) wrapped.retryAfterSeconds = err.retryAfterSeconds;
      throw wrapped;
    } finally {
      setLoading(false);
    }
  };

  const register = async (userData) => {
    setLoading(true);
    setError(null);
    try {
      const res = await registerUser(userData);
      if (res.success) {
        return { success: true, message: res.message, user: res.user };
      } else {
        throw new Error(res.message || 'Registration failed.');
      }
    } catch (err) {
      const errMsg = err.message || 'Registration failed.';
      setError(errMsg);
      throw new Error(errMsg, { cause: err });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      setUser,
      isAuthenticated: !!user,
      loading,
      error,
      login,
      socialLogin,
      sendOtp,
      register,
      logout
    }}>
      {children}
    </AuthContext.Provider>
  );
};

