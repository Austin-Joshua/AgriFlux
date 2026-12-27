/**
 * Strictly in-memory JWT holder for active-tab requests (never written to localStorage/sessionStorage).
 * Cross-reload persistence relies on the server-issued httpOnly `agriflux_token` cookie.
 */
let inMemoryToken: string | null = null;

export const setInMemoryToken = (token: string | null): void => {
  inMemoryToken = token;
};

export const getInMemoryToken = (): string | null => inMemoryToken;
