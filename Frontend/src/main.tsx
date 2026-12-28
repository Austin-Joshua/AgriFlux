import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './i18n/index.ts';

// Promote deferred Google Fonts stylesheet without render-blocking HTML parse (CSP-safe)
const fontLink = document.getElementById('af-gfonts') as HTMLLinkElement | null;
if (fontLink) {
  fontLink.media = 'all';
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
