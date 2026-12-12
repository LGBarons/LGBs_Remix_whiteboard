export const ADMIN_GOOGLE_EMAIL = 'lgbarons@gmail.com';
export const AUTH_RESET_EPOCH = 'v2_google_group_reset_2026';

// In-memory session token (never persisted to localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function clearLegacyAuthStorage(): void {
  try {
    sessionStorage.removeItem('admin_logged_in');
    sessionStorage.removeItem('app_gate_unlocked');
    localStorage.removeItem('app_gate_unlocked_persisted');
    localStorage.removeItem('board_user_identity');
    localStorage.removeItem('board_username');
    localStorage.removeItem('board_avatar');
  } catch {
    // Ignore storage access errors
  }
}

export function ensureAuthResetEpoch(): boolean {
  try {
    const current = localStorage.getItem('auth_reset_epoch');
    if (current !== AUTH_RESET_EPOCH) {
      clearLegacyAuthStorage();
      localStorage.setItem('auth_reset_epoch', AUTH_RESET_EPOCH);
      return true;
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
}
