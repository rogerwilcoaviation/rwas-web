#!/usr/bin/env node

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  isDiscoverableProductHandle,
  isPublicProductHandle,
} from '../lib/public-product-route.mjs';

const outputRoot = path.resolve(process.argv[2] || '.vercel/output/static');

function fail(message) {
  throw new Error(`SEO build artifact check failed: ${message}`);
}

async function readRequired(filePath, label) {
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) fail(`${label} is not a file: ${filePath}`);
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') fail(`${label} is missing: ${filePath}`);
    throw error;
  }
}

async function readRouteHtml(route) {
  const candidates = [
    path.join(outputRoot, route, 'index.html'),
    path.join(outputRoot, `${route}.html`),
    path.join(outputRoot, route),
  ];
  for (const candidate of candidates) {
    try {
      const fileStat = await stat(candidate);
      if (fileStat.isFile()) return readFile(candidate, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  fail(`built HTML is missing for /${route}`);
}

function decodeHtmlEntities(value = '') {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#(?:x27|39);/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

const sitemap = await readRequired(
  path.join(outputRoot, 'sitemap.xml'),
  'sitemap',
);
const urlBlocks = Array.from(
  sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g),
  (match) => match[1],
);
if (!urlBlocks.length) fail('sitemap contains no URL entries');

const sitemapProductRoutes = urlBlocks
  .map((block) => block.match(/<loc>([^<]+)<\/loc>/)?.[1])
  .filter(Boolean)
  .map((loc) => new URL(decodeHtmlEntities(loc)).pathname)
  .filter((route) => route.startsWith('/products/'))
  .sort();
const searchProductRoutes = JSON.parse(
  await readRequired(
    path.resolve('lib/site-search-product-routes.generated.json'),
    'generated public search product routes',
  ),
).sort();
if (new Set(sitemapProductRoutes).size !== sitemapProductRoutes.length) {
  fail('sitemap contains duplicate product routes');
}
if (new Set(searchProductRoutes).size !== searchProductRoutes.length) {
  fail('search index contains duplicate product routes');
}
for (const [label, routes] of [
  ['sitemap', sitemapProductRoutes],
  ['search index', searchProductRoutes],
]) {
  const excluded = routes.filter((route) => {
    const handle = route.slice('/products/'.length);
    return (
      isPublicProductHandle(handle) && !isDiscoverableProductHandle(handle)
    );
  });
  if (excluded.length) {
    fail(
      `${label} contains discovery-excluded product routes: ${excluded.join(', ')}`,
    );
  }
}
const sitemapSet = new Set(sitemapProductRoutes);
const searchSet = new Set(searchProductRoutes);
const missingFromSearch = sitemapProductRoutes.filter(
  (route) => !searchSet.has(route),
);
const missingFromSitemap = searchProductRoutes.filter(
  (route) => !sitemapSet.has(route),
);
if (missingFromSearch.length || missingFromSitemap.length) {
  fail(
    `public product route mismatch: ${missingFromSearch.length} missing from search [${missingFromSearch.join(', ')}], ${missingFromSitemap.length} missing from sitemap [${missingFromSitemap.join(', ')}]`,
  );
}

const lastmodCount = urlBlocks.filter((block) =>
  /<lastmod>[^<]+<\/lastmod>/.test(block),
).length;
const imageCount = urlBlocks.filter((block) =>
  /<image:image>/.test(block),
).length;
const minimumLastmod = Math.floor(urlBlocks.length * 0.9);
const minimumImages = Math.floor(urlBlocks.length * 0.8);

if (lastmodCount < minimumLastmod) {
  fail(
    `sitemap lastmod coverage is ${lastmodCount}/${urlBlocks.length}; expected at least 90%`,
  );
}
if (imageCount < minimumImages) {
  fail(
    `sitemap image coverage is ${imageCount}/${urlBlocks.length}; expected at least 80%`,
  );
}
for (const match of sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)) {
  if (!/^https:\/\//i.test(match[1])) {
    fail(`sitemap contains a non-absolute image URL: ${match[1]}`);
  }
}

const expectedPages = [
  {
    route: 'axis-system-planner',
    title: 'Garmin AXIS System Planner — Certified & Experimental | RWAS',
    image: '/images/blog/axis-build-planner-display-family-20260807.jpg',
  },
  {
    route: 'axis-system-planner/certified',
    title: 'Garmin AXIS Certified Aircraft System Planner | RWAS',
    image: '/images/blog/axis-build-planner-cockpit-20260807.jpg',
  },
  {
    route: 'axis-system-planner/experimental',
    title: 'Garmin AXIS Experimental Aircraft System Planner | RWAS',
    image: '/images/blog/axis-build-planner-operating-display-20260807.jpg',
  },
  {
    route: 'panel-planner',
    title: 'Aircraft Panel Planner & Garmin Panel Builder | RWAS',
    image: '/images/blog/panel-planner-r182-concept-tool.jpg',
  },
];

for (const expected of expectedPages) {
  const html = await readRouteHtml(expected.route);
  const title = decodeHtmlEntities(
    html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim(),
  );
  if (title !== expected.title) {
    fail(`/${expected.route} does not contain the approved title`);
  }
  if (!html.includes(expected.image)) {
    fail(`/${expected.route} does not contain its dedicated social image`);
  }
}

const esHtml = await readRouteHtml('es');
if (!/<html\b[^>]*\blang=["']es["']/i.test(esHtml)) {
  fail('/es is missing <html lang="es">');
}
const ptBrHtml = await readRouteHtml('pt-br');
if (!/<html\b[^>]*\blang=["']pt-BR["']/i.test(ptBrHtml)) {
  fail('/pt-br is missing <html lang="pt-BR">');
}
const papaAlphaHtml = await readRouteHtml('collections/papa-alpha-tools');
if (
  !/hreflang=["']pt-BR["']/i.test(papaAlphaHtml) ||
  !/hreflang=["']es["']/i.test(papaAlphaHtml)
) {
  fail('/collections/papa-alpha-tools is missing reciprocal hreflang links');
}

console.log(
  `SEO build artifact OK: ${urlBlocks.length} URLs, ${lastmodCount} lastmod entries, ${imageCount} image entries`,
);
