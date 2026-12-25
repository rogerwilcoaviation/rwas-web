import { build } from 'esbuild';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
// Pages advanced mode ignores /functions. Bundle the actual handlers explicitly;
// do not duplicate their implementation inside the existing generated application.
const root = resolve(process.argv[2] || '.vercel/output/static');
const typographyCss = readFileSync(
  resolve('public/site-typography.css'),
  'utf8',
);
const directory = resolve(root, '_worker.js');
await build({
  stdin: {
    contents: `
import { onRequestPost as intake } from './functions/api/service-intake';
import { onRequestGet as receipt } from './functions/api/service-receipt';
import { onRequestPost as dispatch } from './functions/api/intake-dispatch';
import { onRequestGet as config } from './functions/api/service-intake-config';
import { onRequestGet as siteStatus } from './functions/api/status';
import { STAGING_ORIGIN } from './functions/_intake/core';
import { sellerMail, sellerDestinationAllowed } from './functions/_seller/mail.mjs';
export { handleSiteLanguage } from './functions/_site-language/translate.mjs';
export { handleJerry } from './functions/_jerry/gateway.mjs';
export { reviewNotification } from './functions/_seller/review-notifications.mjs';
export { intake, receipt, dispatch, config, siteStatus, STAGING_ORIGIN, sellerMail, sellerDestinationAllowed };`,
    resolveDir: process.cwd(),
    sourcefile: 'intake-entry.ts',
  },
  outfile: resolve(directory, 'rwas-intake.js'),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
});
const index = resolve(directory, 'index.js');
renameSync(index, resolve(directory, 'rwas-csp-wrapper.js'));
writeFileSync(
  index,
  `import app from './rwas-csp-wrapper.js';
import { intake, receipt, dispatch, config, siteStatus, STAGING_ORIGIN, sellerMail, sellerDestinationAllowed, handleSiteLanguage, handleJerry, reviewNotification } from './rwas-intake.js';
export default { ...app, async fetch(request, env, ctx) {
 const url = new URL(request.url);
 const path = url.pathname;
 const isolated = env.INTAKE_STAGING_MODE === 'true' || url.origin === STAGING_ORIGIN;
 const withTypography = (response) => {
   if (!(response.headers.get('Content-Type') || '').includes('text/html')) return response;
   return new HTMLRewriter().on('head', { element(head) {
     head.append(${JSON.stringify('<style data-rwas-typography>' + typographyCss + '</style>')}, { html: true });
   }}).transform(response);
 };
 const withLanguage = (response) => {
   if (!['GET','HEAD'].includes(request.method) || path.startsWith('/api/') || /^\\/(?:ops|work-order-system)(?:\\/|$)/.test(path) || !(response.headers.get('Content-Type') || '').includes('text/html')) return response;
   let react = false;
   return new HTMLRewriter().on('meta[name="rwas-react-language"]', {element(){react=true;}}).on('body', {element(body){body.onEndTag(end=>{if(!react)end.before('<link rel="stylesheet" href="/site-language.css?v=20261024"><script data-site-language-runtime defer src="/site-language.js?v=20261024-sitewide-v3"></script>',{html:true});});}}).transform(response);
 };
 const protect = (response) => {
   if (!isolated) return response;
   const result = new Response(response.body, response);
   result.headers.set('X-Robots-Tag', 'noindex, nofollow');
   return result;
 };
 if (url.origin === STAGING_ORIGIN && env.INTAKE_STAGING_MODE !== 'true') return protect(new Response('Staging disabled', {status:503}));
 if (isolated && path === '/robots.txt') return protect(new Response('User-agent: *\\nDisallow: /\\n'));

 // UUID listings are created after the static export. Their visibility is
 // decided only by the seller service, including unpublish and QA expiry.
 // Explicit false retains the operational kill-switch; true retains all IDs.
 if (path === '/aircraft-for-sale/sitemap.xml') {
   if (!sellerDestinationAllowed(request, env, STAGING_ORIGIN)) return protect(new Response('Staging destination not allowed', {status:503}));
   if (request.method !== 'GET' && request.method !== 'HEAD') return protect(new Response('Method not allowed.', {status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}}));
   if (!env.SELLER_API) return protect(new Response('Seller service is not configured.',{status:503}));
   const target = new URL(request.url); target.pathname = '/api/aircraft-sale/sitemap.xml';
   return protect(await env.SELLER_API.fetch(new Request(target, {method:request.method,headers:request.headers})));
 }
 const sellerDetail = /^\\/aircraft-for-sale\\/([^/]+)\\/?$/.exec(path);
 const sellerUuid = sellerDetail && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sellerDetail[1]);
 const sellerPublicRoute = env.SELLER_PUBLIC_ROUTES_ENABLED === 'true' ||
   (env.SELLER_PUBLIC_ROUTES_ENABLED === undefined && sellerUuid);
 if (sellerDetail && sellerPublicRoute) {
   if (!sellerDestinationAllowed(request, env, STAGING_ORIGIN)) return protect(new Response('Staging destination not allowed', {status:503}));
   if (request.method !== 'GET' && request.method !== 'HEAD') return protect(new Response('Method not allowed.', {status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}}));
   if (!env.SELLER_API) return protect(new Response('Seller service is not configured.',{status:503}));
   const target = new URL(request.url); target.pathname = '/api/aircraft-sale/listing/' + sellerDetail[1];
   const headers = new Headers(request.headers); headers.set('Accept','text/html');
   const response = await env.SELLER_API.fetch(new Request(target, {method:'GET',headers}));
   return protect(request.method === 'HEAD' ? new Response(null, response) : withLanguage(withTypography(response)));
 }
 if (path.startsWith('/api/jerry/')) {
   if (!sellerDestinationAllowed(request, env, STAGING_ORIGIN)) return protect(new Response('Destination not allowed',{status:503}));
   return protect(await handleJerry(request, env));
 }
 if (path === '/api/aircraft-sale' || path.startsWith('/api/aircraft-sale/')) {
   if (!sellerDestinationAllowed(request, env, STAGING_ORIGIN)) return protect(new Response('Staging destination not allowed', {status:503}));
   if (!env.SELLER_API) return protect(Response.json({error:'Seller service is not configured.'},{status:503}));
   const notified = await reviewNotification(request, env);
   if (notified) return protect(notified);
   const activityId = /^\\/api\\/aircraft-sale\\/(?:admin|staff)\\/activity\\/([A-Za-z0-9_-]{1,128})$/.exec(path);
   if (activityId && request.method === 'GET' && env.JERRY_CONVERSATIONS_ENABLED === 'true' && env.SELLER_API.jerryActivity) {
     const result = await env.SELLER_API.jerryActivity({eventId:activityId[1],staff:path.includes('/staff/'),proof:{cookie:request.headers.get('Cookie')||'',origin:url.origin,authorization:request.headers.get('Authorization')||'',csrf:request.headers.get('X-RWAS-CSRF')||''}});
     return protect(Response.json(result,{status:result.status||200,headers:{'Cache-Control':'no-store'}}));
   }
   const mailed = await sellerMail(request, env);
   if (mailed) return protect(mailed);
   return protect(withTypography(await env.SELLER_API.fetch(request)));
 }

 if (path === '/api/site-language' || path === '/api/site-language/catalog') return protect(await handleSiteLanguage(request, env, ctx));
 if (path === '/api/status') {
   if (request.method !== 'GET' && request.method !== 'HEAD') return protect(new Response(JSON.stringify({error:'Method not allowed.'}), {status:405, headers:{Allow:'GET, HEAD','Content-Type':'application/json','Cache-Control':'no-store'}}));
   const response = await siteStatus({request, env});
   return protect(request.method === 'HEAD' ? new Response(null, response) : response);
 }
 const routes = { '/api/service-intake-config': ['GET', config], '/api/service-intake': ['POST', intake], '/api/service-receipt': ['GET', receipt], '/api/intake-dispatch': ['POST', dispatch] };
 if (Object.prototype.hasOwnProperty.call(routes, path)) {
   if (env.INTAKE_STAGING_MODE === 'true' && url.origin !== STAGING_ORIGIN) return protect(new Response('Staging destination not allowed', {status:503}));
   const [method, handler] = routes[path];
   if (request.method !== method) return protect(new Response(JSON.stringify({error:'Method not allowed.'}), {status:405, headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));
   return protect(await handler({request, env}));
 }
 return protect(withLanguage(await app.fetch(request, env, ctx)));
}};
`,
);
const routesPath = resolve(root, '_routes.json');
const routes = JSON.parse(readFileSync(routesPath, 'utf8'));
for (const path of [
  '/api/jerry/*',
  '/api/site-language',
  '/api/site-language/*',
  '/api/status',
  '/api/service-intake',
  '/api/service-receipt',
  '/api/intake-dispatch',
  '/api/service-intake-config',
  '/api/aircraft-sale',
  '/api/aircraft-sale/*',
]) {
  routes.include = routes.include || [];
  if (
    !routes.include.some(
      (p) => p === path || (p.endsWith('*') && path.startsWith(p.slice(0, -1))),
    )
  )
    routes.include.push(path);
  routes.exclude = (routes.exclude || []).filter((p) => p !== path);
  if (
    routes.exclude.some(
      (p) => p.includes('*') && path.startsWith(p.split('*')[0]),
    )
  )
    throw new Error(
      'An existing wildcard exclusion would bypass intake or seller API',
    );
}
// Translation dictionaries are generated after Next's asset manifest. Serve
// this public, content-addressed directory directly from Pages static assets.
if (!(routes.exclude || []).includes('/_site-language/*'))
  (routes.exclude ||= []).push('/_site-language/*');
writeFileSync(routesPath, JSON.stringify(routes, null, 2));
console.log(
  'Staged four explicit intake routes; existing application and CSP preserved.',
);

// Only the exact authorized preview branch gets this artifact-level rule. Unlike
// Worker response headers, Pages _headers also covers excluded/static assets.
const previewBranches = new Set([
  'intake-restoration-20260922',
  'repair/aircraft-seller-workflow',
]);
const buildBranches = [
  process.env.CF_PAGES_BRANCH,
  process.env.GITHUB_HEAD_REF,
].filter(Boolean);
if (
  buildBranches.length &&
  buildBranches.every(
    (branch) => branch === buildBranches[0] && previewBranches.has(branch),
  )
) {
  const headersPath = resolve(root, '_headers');
  const existing = existsSync(headersPath)
    ? readFileSync(headersPath, 'utf8')
    : '';
  writeFileSync(
    headersPath,
    existing +
      '\n# Authorized intake preview only: static assets included\n/*\n  X-Robots-Tag: noindex, nofollow\n',
  );
}
