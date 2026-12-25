import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'rwas-status-test-'));
const outfile = join(dir, 'status.mjs');
await build({
  entryPoints: ['functions/api/status.ts'],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
});
const { onRequestGet } = await import(pathToFileURL(outfile).href);

test.after(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeHealthyEnv(d1Rows = [{ status: 'provider_accepted', count: 1 }]) {
  return {
    SELLER_API: {
      async fetch(req) {
        assert.equal(req.method, 'GET');
        assert.equal(new URL(req.url).pathname, '/api/aircraft-sale/browse');
        return Response.json({ listings: [{ id: '1' }, { id: '2' }] });
      },
      async jerryWebsite(input) {
        assert.equal(input.operation, 'context');
        return { enabled: true, identity: null, guestMode: 'public' };
      },
    },
    JERRY_CONVERSATIONS_ENABLED: 'true',
    SHOPIFY_STORE_DOMAIN: 'example.myshopify.com',
    SHOPIFY_STOREFRONT_ACCESS_TOKEN: 'public-storefront-token',
    SHOPIFY_STOREFRONT_API_VERSION: '2025-10',
    RESEND_API_KEY: 're_secret_never_echoed',
    TURNSTILE_SECRET_KEY: 'ts_secret_never_echoed',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAADBTcvCdprG6EEdl',
    CONTACT_FROM_EMAIL: 'RWAS <noreply@rogerwilcoaviation.com>',
    CONTACT_TO_EMAIL: 'service@rwas.team',
    INTAKE_DISPATCH_SECRET: 'dispatch_secret_never_echoed_1234567890',
    INTAKE_RECEIPTS: {
      prepare(sql) {
        assert.match(
          sql,
          /^SELECT status, COUNT\(\*\) AS count FROM intake_outbox GROUP BY status$/,
        );
        return {
          async all() {
            return { results: d1Rows };
          },
        };
      },
    },
  };
}

test('GET /api/status reports operational when all bindings and probes succeed without leaking secrets', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.match(
      String(url),
      /example\.myshopify\.com\/api\/2025-10\/graphql\.json$/,
    );
    assert.equal(init?.method, 'POST');
    return Response.json({ data: { shop: { name: 'RWAS' } } });
  };
  try {
    const res = await onRequestGet({
      request: new Request('https://www.rogerwilcoaviation.com/api/status'),
      env: makeHealthyEnv(),
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.match(res.headers.get('X-Robots-Tag') || '', /noindex/);
    const raw = await res.text();
    for (const secret of [
      're_secret_never_echoed',
      'ts_secret_never_echoed',
      'dispatch_secret_never_echoed_1234567890',
      'public-storefront-token',
    ]) {
      assert.ok(
        !raw.includes(secret),
        `Secret must never appear in status payload: ${secret}`,
      );
    }
    const payload = JSON.parse(raw);
    assert.equal(payload.overall, 'operational');
    assert.equal(payload.services.length, 5);
    assert.ok(payload.services.every((s) => s.state === 'operational'));
    assert.match(
      payload.services.find((s) => s.id === 'aircraft-marketplace').summary,
      /2 active listings/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/status flags quote-requests as degraded when intake_outbox has dead_letter items', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({ data: { shop: { name: 'RWAS' } } });
  try {
    const res = await onRequestGet({
      request: new Request('https://www.rogerwilcoaviation.com/api/status'),
      env: makeHealthyEnv([
        { status: 'provider_accepted', count: 4 },
        { status: 'dead_letter', count: 2 },
      ]),
    });
    const payload = await res.json();
    assert.equal(payload.overall, 'degraded');
    const quotes = payload.services.find((s) => s.id === 'quote-requests');
    assert.equal(quotes.state, 'degraded');
    assert.match(quotes.summary, /2 items needing review/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GET /api/status reports down when SELLER_API or Shopify fails', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('network down');
  };
  try {
    const env = makeHealthyEnv();
    delete env.SELLER_API;
    const res = await onRequestGet({
      request: new Request('https://www.rogerwilcoaviation.com/api/status'),
      env,
    });
    const payload = await res.json();
    assert.equal(payload.overall, 'down');
    assert.equal(
      payload.services.find((s) => s.id === 'aircraft-marketplace').state,
      'down',
    );
    assert.equal(
      payload.services.find((s) => s.id === 'captain-jerry').state,
      'down',
    );
    assert.equal(
      payload.services.find((s) => s.id === 'shopify-checkout').state,
      'down',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
