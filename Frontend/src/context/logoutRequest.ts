import axios from 'axios';

export interface LogoutClient {
  defaults: { headers: { common: Record<string, unknown> } };
  post: (
    url: string,
    data?: unknown,
    config?: { headers?: Record<string, string> }
  ) => Promise<unknown>;
}

/**
 * Captures the bearer token BEFORE deleting the global Authorization header
 * and sends it explicitly on POST /auth/logout so the server can revoke tokenVersion.
 */
export function sendLogoutRequest(
  apiUrl: string,
  capturedToken: string | null,
  client: LogoutClient = axios
): Promise<unknown> {
  const token = capturedToken?.trim() || null;
  delete client.defaults.headers.common['Authorization'];
  return client.post(
    `${apiUrl}/auth/logout`,
    {},
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
  );
}
