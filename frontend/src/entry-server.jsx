import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { HelmetProvider } from 'react-helmet-async';
import { AppRoutes } from './App.jsx';

export async function render(url, initialConfig = {}) {
  globalThis.window = globalThis.window || {};
  globalThis.window.__CAMPUS_CONFIG__ = initialConfig;

  const helmetContext = {};
  const html = renderToString(
    <HelmetProvider context={helmetContext}>
      <StaticRouter location={url}>
        <AppRoutes />
      </StaticRouter>
    </HelmetProvider>
  );

  const { helmet } = helmetContext;
  const headHtml = helmet
    ? [
        helmet.title?.toString() || '',
        helmet.meta?.toString() || '',
        helmet.link?.toString() || '',
        helmet.script?.toString() || ''
      ].join('\n')
    : '';

  return { html, headHtml };
}
