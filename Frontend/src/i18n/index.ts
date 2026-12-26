import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './locales/en.json';

const localeLoaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  hi: () => import('./locales/hi.json'),
  ta: () => import('./locales/ta.json'),
  te: () => import('./locales/te.json'),
  kn: () => import('./locales/kn.json'),
  ml: () => import('./locales/ml.json'),
};

// Keep English eager for instant first paint and lazy-load non-English bundles into separate chunks.
const lazyLocaleBackend = {
  type: 'backend' as const,
  read(
    language: string,
    _namespace: string,
    callback: (error: Error | null, data?: Record<string, unknown> | null) => void
  ) {
    const code = (language || 'en').split('-')[0].toLowerCase();
    if (code === 'en') {
      callback(null, en);
      return;
    }
    const loader = localeLoaders[code];
    if (!loader) {
      callback(null, en);
      return;
    }
    loader()
      .then((mod) => callback(null, mod.default))
      .catch((err: unknown) =>
        callback(err instanceof Error ? err : new Error('Failed to load locale bundle'), null)
      );
  },
};

i18next
  .use(lazyLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'en',
    supportedLngs: ['en', 'hi', 'ta', 'te', 'kn', 'ml'],
    load: 'languageOnly',
    partialBundledLanguages: true,
    debug: false,
    resources: {
      en: { translation: en },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

const syncDocumentLang = (lng?: string) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = (lng || 'en').split('-')[0].toLowerCase();
  }
};

syncDocumentLang(i18next.resolvedLanguage || i18next.language);
i18next.on('languageChanged', syncDocumentLang);

export default i18next;
