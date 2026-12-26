// Locale-aware formatting helpers for all 6 supported AgriFlux languages.

const INTL_LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
};

export function resolveIntlLocale(lang?: string): string {
  const base = (lang || 'en').split('-')[0].toLowerCase();
  return INTL_LOCALE_MAP[base] || 'en-IN';
}

export function formatLocalizedNumber(
  value: number,
  lang?: string,
  options?: Intl.NumberFormatOptions
): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(resolveIntlLocale(lang), options).format(value);
}

export function formatLocalizedCurrency(
  value: number,
  lang?: string,
  currency = 'INR'
): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(resolveIntlLocale(lang), {
    style: 'currency',
    currency,
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function formatLocalizedDate(
  input: string | number | Date | null | undefined,
  lang?: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
): string {
  if (!input) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input).slice(0, 10);
  return new Intl.DateTimeFormat(resolveIntlLocale(lang), options).format(date);
}
