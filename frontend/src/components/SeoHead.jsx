import React from 'react';
import { Helmet } from 'react-helmet-async';
import { getRuntimeConfig } from '../lib/config.js';

export function SeoHead({
  title,
  description,
  canonicalPath = '/',
  noindex = false,
  ogType = 'website',
  jsonLd = []
}) {
  const cfg = getRuntimeConfig();
  const baseUrl = (cfg.appBaseUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const canonicalUrl = `${baseUrl}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`;
  const fullTitle = title.includes('CampusResolve AI') ? title : `${title} | CampusResolve AI`;
  const schemas = Array.isArray(jsonLd) ? jsonLd : [jsonLd];

  return (
    <Helmet>
      <html lang="en" />
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonicalUrl} />
      <meta name="robots" content={noindex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large'} />
      {cfg.googleSiteVerification && !noindex && (
        <meta name="google-site-verification" content={cfg.googleSiteVerification} />
      )}
      <meta property="og:type" content={ogType} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:site_name" content="CampusResolve AI" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      {schemas.filter(Boolean).map((schema, idx) => (
        <script key={idx} type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      ))}
    </Helmet>
  );
}
