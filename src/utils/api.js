import { API_BASE_URL } from '../config/env';
const BASE_URL = API_BASE_URL;

let inMemoryAccessToken = typeof window !== 'undefined' ? localStorage.getItem('mk_access_token') : null;
let inMemoryRefreshToken = typeof window !== 'undefined' ? localStorage.getItem('mk_refresh_token') : null;
let sessionExpiredListener = null;

export function setTokens({ access, refresh }) {
  inMemoryAccessToken = access || null;
  if (typeof window !== 'undefined') {
    if (access) {
      localStorage.setItem('mk_access_token', access);
    } else {
      localStorage.removeItem('mk_access_token');
    }
  }

  if (refresh !== undefined) {
    inMemoryRefreshToken = refresh || null;
    if (typeof window !== 'undefined') {
      if (refresh) {
        localStorage.setItem('mk_refresh_token', refresh);
      } else {
        localStorage.removeItem('mk_refresh_token');
      }
    }
  }
}

export function clearTokens() {
  inMemoryAccessToken = null;
  inMemoryRefreshToken = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem('mk_access_token');
    localStorage.removeItem('mk_refresh_token');
  }
}

export function getTokens() {
  if (typeof window !== 'undefined') {
    inMemoryAccessToken = localStorage.getItem('mk_access_token') || inMemoryAccessToken;
    inMemoryRefreshToken = localStorage.getItem('mk_refresh_token') || inMemoryRefreshToken;
  }
  return {
    access: inMemoryAccessToken,
    refresh: inMemoryRefreshToken,
  };
}

export function setOnSessionExpired(listener) {
  sessionExpiredListener = listener;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest(endpoint, options = {}, isRetry = false) {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  // The browser must generate the multipart content type (including its
  // boundary) for FormData.  Setting application/json here makes DRF try to
  // parse image/PDF bytes as JSON.
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  const currentAccessToken = inMemoryAccessToken || (typeof window !== 'undefined' ? localStorage.getItem('mk_access_token') : null);
  if (currentAccessToken && !options.skipAuth) {
    headers['Authorization'] = `Bearer ${currentAccessToken}`;
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (netErr) {
    throw new ApiError(netErr.message || 'Network request failed', 0, null);
  }

  let data = null;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    try {
      const text = await response.text();
      data = text ? { message: text } : null;
    } catch {
      data = null;
    }
  }

  // Intercept 401 for single token refresh retry
  if (response.status === 401 && !isRetry && !options.skipAuth && inMemoryRefreshToken) {
    try {
      const refreshUrl = `${BASE_URL}/api/accounts/token/refresh/`;
      const refreshRes = await fetch(refreshUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: inMemoryRefreshToken }),
      });

      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        inMemoryAccessToken = refreshData.access;
        if (refreshData.refresh) {
          inMemoryRefreshToken = refreshData.refresh;
        }
        // Retry original request once
        return await apiRequest(endpoint, options, true);
      } else {
        // Refresh token failed/expired
        clearTokens();
        if (sessionExpiredListener) {
          sessionExpiredListener();
        }
        throw new ApiError('Session expired. Please log in again.', refreshRes.status, await refreshRes.json().catch(() => null));
      }
    } catch (err) {
      if (err instanceof ApiError) throw err;
      clearTokens();
      if (sessionExpiredListener) {
        sessionExpiredListener();
      }
      throw new ApiError('Session refresh failed.', 401, null);
    }
  }

  if (!response.ok) {
    const errorMsg = (data && (data.detail || data.message)) || `HTTP ${response.status} Error`;
    throw new ApiError(errorMsg, response.status, data);
  }

  return data;
}

export function parseContentDispositionFilename(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return '';
  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  const plainMatch = headerValue.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i);
  const raw = plainMatch ? (plainMatch[1] || plainMatch[2] || '') : '';
  return raw.trim().replace(/^["']|["']$/g, '');
}

export async function fetchProtectedFileWithMeta(endpoint) {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
  const getToken = () =>
    inMemoryAccessToken || (typeof window !== 'undefined' ? localStorage.getItem('mk_access_token') : null);
  const requestFile = () => {
    const token = getToken();
    return fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };

  let response;
  try {
    response = await requestFile();
  } catch (error) {
    throw new ApiError(error?.message || 'Could not download the file.', 0, null);
  }

  if (response.status === 401 && inMemoryRefreshToken) {
    try {
      const refreshResponse = await fetch(`${BASE_URL}/api/accounts/token/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: inMemoryRefreshToken }),
      });
      if (!refreshResponse.ok) throw new Error('Session expired. Please sign in again.');
      const refreshed = await refreshResponse.json();
      setTokens({ access: refreshed.access, refresh: refreshed.refresh ?? inMemoryRefreshToken });
      response = await requestFile();
    } catch (error) {
      clearTokens();
      if (sessionExpiredListener) sessionExpiredListener();
      throw new ApiError(error?.message || 'Session refresh failed.', 401, null);
    }
  }

  if (!response.ok) {
    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try { data = await response.json(); } catch { data = null; }
    } else {
      try {
        const text = await response.text();
        try { data = JSON.parse(text); } catch { data = text ? { detail: text } : null; }
      } catch { data = null; }
    }
    const detail = (data && (data.detail || data.message)) || `File request failed (${response.status}).`;
    throw new ApiError(typeof detail === 'string' ? detail : `File request failed (${response.status}).`, response.status, data);
  }

  const blob = await response.blob();
  const filename = parseContentDispositionFilename(response.headers.get('content-disposition'));
  const contentType = response.headers.get('content-type') || '';
  return { blob, filename, contentType };
}

export async function fetchProtectedFile(endpoint) {
  const { blob } = await fetchProtectedFileWithMeta(endpoint);
  return blob;
}

export async function openProtectedFile(endpoint) {
  const fileTab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  try {
    const blob = await fetchProtectedFile(endpoint);
    const objectUrl = URL.createObjectURL(blob);
    if (fileTab) {
      fileTab.location = objectUrl;
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } else {
      URL.revokeObjectURL(objectUrl);
      throw new ApiError('Allow pop-ups to view this document.', 0, null);
    }
  } catch (error) {
    fileTab?.close();
    throw error;
  }
}

export default {
  apiRequest,
  setTokens,
  clearTokens,
  getTokens,
  setOnSessionExpired,
  ApiError,
};
