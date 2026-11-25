const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

let accessTokenMemory = null;
let refreshPromise = null;
let onSessionExpiredCallback = null;

export function setAccessToken(token) {
  accessTokenMemory = token || null;
}

export function getAccessToken() {
  return accessTokenMemory;
}

export function setOnSessionExpired(cb) {
  onSessionExpiredCallback = cb;
}

export class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function performRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include'
    })
      .then(async (res) => {
        if (!res.ok) {
          setAccessToken(null);
          return null;
        }
        const json = await res.json();
        const token = json?.data?.accessToken || null;
        setAccessToken(token);
        return json?.data || null;
      })
      .catch(() => {
        setAccessToken(null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/**
 * Centralized API request wrapper with automatic access-token injection,
 * single-flight refresh retry on 401, and normalized ApiError responses.
 */
export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuthRetry = false
  } = options;

  const requestHeaders = {
    ...headers
  };

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (accessTokenMemory) {
    requestHeaders.Authorization = `Bearer ${accessTokenMemory}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: requestHeaders,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the CommerceCare API server. Please check your connection.');
  }

  if (response.status === 401 && !skipAuthRetry && !path.startsWith('/auth/')) {
    const refreshed = await performRefresh();
    if (refreshed?.accessToken) {
      return apiRequest(path, { ...options, skipAuthRetry: true });
    }
    if (onSessionExpiredCallback) {
      onSessionExpiredCallback();
    }
  }

  let parsed = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok || parsed?.success === false) {
    const err = parsed?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'REQUEST_FAILED',
      err.message || `Request failed with status ${response.status}.`,
      err.details || []
    );
  }

  return parsed?.data ?? parsed;
}

export { performRefresh };
