import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { AppRoutes } from './App.jsx';
import './index.css';

// Lightweight Core Web Vitals observer (LCP, FCP, CLS, INP, TTFB)
if (typeof window !== 'undefined' && 'PerformanceObserver' in window) {
  window.__CAMPUS_VITALS__ = {};
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav) {
      window.__CAMPUS_VITALS__.TTFB = Math.round(nav.responseStart - nav.requestStart);
    }
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          window.__CAMPUS_VITALS__.FCP = Math.round(entry.startTime);
        }
      }
    }).observe({ type: 'paint', buffered: true });

    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) window.__CAMPUS_VITALS__.LCP = Math.round(last.startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });

    let cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) cls += entry.value;
      }
      window.__CAMPUS_VITALS__.CLS = Number(cls.toFixed(4));
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    // Unsupported browser performance entry types ignored safely
  }
}

const rootEl = document.getElementById('root');
const app = (
  <React.StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>
);

if (rootEl && rootEl.firstElementChild !== null) {
  hydrateRoot(rootEl, app);
} else if (rootEl) {
  createRoot(rootEl).render(app);
}
