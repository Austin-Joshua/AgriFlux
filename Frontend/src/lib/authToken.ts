/**
 * Strictly in-memory JWT holder for active-tab requests (never written to localStorage/sessionStorage).
 * Cross-reload persistence relies on the server-issued httpOnly `agriflux_token` cookie.
 */
let inMemoryToken: string | null = null;

export const setInMemoryToken = (token: string | null): void => {
  inMemoryToken = token;
};

export const getInMemoryToken = (): string | null => inMemoryToken;

/**
 * Returns an Authorization header only when an in-memory token exists;
 * avoids sending empty `Bearer ` strings after httpOnly cookie reloads.
 */
export const getOptionalAuthHeaders = (): Record<string, string> =>
  inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {};
