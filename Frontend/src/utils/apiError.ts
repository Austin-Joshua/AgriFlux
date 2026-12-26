import axios from 'axios';
import i18n from '../i18n';

export function isTransientGatewayError(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return false;
  const status = err.response?.status;
  if (status === 502 || status === 503 || status === 504) return true;
  if (!err.response && (err.code === 'ECONNABORTED' || err.message === 'Network Error')) {
    return true;
  }
  return false;
}

export function getFriendlyApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = err.response?.data?.message;
    if (typeof serverMsg === 'string' && serverMsg.trim()) {
      return serverMsg.trim();
    }
    const status = err.response?.status;
    if (status === 502 || status === 503 || status === 504) {
      return i18n.t(
        'errors.serverUnavailable',
        'Server is temporarily reconnecting. Please try again in a moment.'
      );
    }
    if (err.code === 'ECONNABORTED') {
      return i18n.t('errors.timeout', 'The request took too long. Please try again.');
    }
    if (!err.response) {
      return i18n.t(
        'errors.networkError',
        'Unable to reach the server. Check your connection and try again.'
      );
    }
  }
  return fallback;
}

export async function retryOnGatewayBlip<T>(fn: () => Promise<T>, delayMs = 900): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientGatewayError(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return await fn();
  }
}
