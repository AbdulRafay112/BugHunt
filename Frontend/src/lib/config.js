// Single source of truth for the frontend API base URL.
// Override via NEXT_PUBLIC_API_BASE (e.g. "http://192.168.0.110:3081/api" or HTTPS URL)
// or window.BUG_HUNT_CONFIG.adminApiBase. Defaults to same-origin "/api" proxy.
export const DEFAULT_API_BASE = '/api';

export function getApiBase() {
  if (typeof window !== 'undefined' && window.BUG_HUNT_CONFIG?.adminApiBase) {
    return window.BUG_HUNT_CONFIG.adminApiBase.replace(/\/$/, '');
  }
  return (process.env.NEXT_PUBLIC_API_BASE || DEFAULT_API_BASE).replace(/\/$/, '');
}
