import axios from 'axios';
import { sanitizeObject } from '../utils/security.js';

const isProductionBrowser = typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

const API_BASE_URL = import.meta.env?.VITE_API_URL ||
  (isProductionBrowser ? '/api' : 'http://localhost:5000/api');

export const isServerAuthenticated = () => {
  if (typeof window === 'undefined') return false;
  const token = sessionStorage.getItem('travelsphere_session_token') || '';
  return Boolean(token && !token.startsWith('demo-token-') && !token.startsWith('mock-'));
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  },
  timeout: 10000,
});

// Security Interceptor for Outgoing Requests
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('travelsphere_session_token');
  // Only attach genuine server-issued tokens so offline demo/mock tokens do not trigger false 401 wipes
  if (isServerAuthenticated() && config.url !== '/auth/login') {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (config.data && typeof config.data === 'object') {
    config.data = sanitizeObject(config.data);
  }

  return config;
}, (error) => Promise.reject(error));

// Security Interceptor for Incoming Responses (Handling 401 unauthorized when server token expires)
api.interceptors.response.use(
  (response) => {
    const { url, headers } = response.config;
    if (response.data?.success && (url === '/auth/change-password' || url === '/auth/reset-password')) {
      // Other tabs must check their own token. They may belong to another account.
      try {
        localStorage.setItem('travelsphere_session_changed', String(Date.now()));
      } catch { /* Other tabs will recheck on focus or their next poll. */ }
      if (url === '/auth/change-password' &&
          headers.Authorization === 'Bearer ' + sessionStorage.getItem('travelsphere_session_token')) {
        window.dispatchEvent(new Event('ts:session-ended'));
      } else {
        window.dispatchEvent(new Event('ts:check-session'));
      }
    }
    return response;
  },
  (error) => {
    const token = sessionStorage.getItem('travelsphere_session_token');
    if (error.response?.status === 401 && token && error.config?.headers?.Authorization === 'Bearer ' + token) {
      window.dispatchEvent(new Event('ts:session-ended'));
    }
    return Promise.reject(error);
  }
);

export default api;
