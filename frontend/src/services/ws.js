/**
 * Helper to derive WebSocket base URL from VITE_API_BASE_URL or window.location.
 */
export function getWsBaseUrl() {
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
  return apiBase.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:').replace(/\/$/, '')
}
