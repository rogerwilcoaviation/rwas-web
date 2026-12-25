/*
 * Cloudflare Pages Function — /api/status
 *
 * Strictly read-only live health check for the five public services listed on
 * /status. Never writes to D1, never sends email, never invokes LLM chat
 * completions, never creates Shopify carts/orders, and never exposes secrets
 * or customer rows.
 */

export type ServiceState = 'operational' | 'degraded' | 'down';

export type ServiceCheckResult = {
  id:
    | 'website'
    | 'aircraft-marketplace'
    | 'captain-jerry'
    | 'shopify-checkout'
    | 'quote-requests';
  name: string;
  detail: string;
  state: ServiceState;
  latencyMs: number;
  summary: string;
  unverifiedScope: string | null;
};

export type StatusPayload = {
  checkedAt: string;
  overall: ServiceState;
  readOnlyNote: string;
  services: ServiceCheckResult[];
};

type D1Prepared = {
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
};

type D1Like = {
  prepare(sql: string): D1Prepared;
};

type SellerApiBinding = {
  fetch(request: Request): Promise<Response>;
  jerryWebsite?: (input: {
    operation: string;
    proof: { cookie: string; origin: string };
  }) => Promise<{ enabled?: boolean; error?: string; status?: number }>;
};

export type StatusEnv = {
  SELLER_API?: SellerApiBinding;
  JERRY_CONVERSATIONS_ENABLED?: string;
  SHOPIFY_STORE_DOMAIN?: string;
  SHOPIFY_STOREFRONT_ACCESS_TOKEN?: string;
  SHOPIFY_STOREFRONT_API_VERSION?: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  CONTACT_TO_EMAIL?: string;
  INTAKE_DISPATCH_SECRET?: string;
  INTAKE_RECEIPTS?: D1Like;
};

const CHECK_TIMEOUT_MS = 4000;

const REQUIRED_QUOTE_VARS: Array<keyof StatusEnv> = [
  'RESEND_API_KEY',
  'TURNSTILE_SECRET_KEY',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
  'CONTACT_FROM_EMAIL',
  'CONTACT_TO_EMAIL',
  'INTAKE_DISPATCH_SECRET',
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}

function hasNonBlank(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function checkAircraftMarketplace(
  origin: string,
  env: StatusEnv,
): Promise<ServiceCheckResult> {
  const started = Date.now();
  const base = {
    id: 'aircraft-marketplace' as const,
    name: 'Aircraft Marketplace',
    detail:
      'Aviation Exchange listings API and seller portal (/api/aircraft-sale).',
    unverifiedScope:
      'Seller sign-in, listing submission, and moderation emails are not exercised by this read-only check.',
  };

  if (!env.SELLER_API?.fetch) {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Seller API service binding is not configured.',
    };
  }

  try {
    const target = new URL('/api/aircraft-sale/browse', origin);
    const res = await withTimeout(
      env.SELLER_API.fetch(
        new Request(target.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
        }),
      ),
      CHECK_TIMEOUT_MS,
    );
    if (!res.ok) {
      return {
        ...base,
        state: res.status >= 500 ? 'down' : 'degraded',
        latencyMs: Date.now() - started,
        summary: `Listings API returned HTTP ${res.status}.`,
      };
    }
    const payload = (await res.json()) as { listings?: unknown[] };
    if (!Array.isArray(payload?.listings)) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: 'Listings API returned an unexpected response shape.',
      };
    }
    const count = payload.listings.length;
    return {
      ...base,
      state: 'operational',
      latencyMs: Date.now() - started,
      summary: `Public listings API responding (${count} active ${count === 1 ? 'listing' : 'listings'}).`,
    };
  } catch {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Listings API did not respond within timeout.',
    };
  }
}

async function checkCaptainJerry(
  origin: string,
  env: StatusEnv,
): Promise<ServiceCheckResult> {
  const started = Date.now();
  const base = {
    id: 'captain-jerry' as const,
    name: 'Captain Jerry',
    detail: 'AI assistant widget and website gateway (/api/jerry).',
    unverifiedScope:
      'Live AI chat completions are not invoked by this read-only check.',
  };

  if (env.JERRY_CONVERSATIONS_ENABLED !== 'true') {
    return {
      ...base,
      state: 'degraded',
      latencyMs: Date.now() - started,
      summary: 'Website assistant conversations are currently disabled.',
    };
  }

  if (typeof env.SELLER_API?.jerryWebsite !== 'function') {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Assistant gateway binding is unavailable.',
    };
  }

  try {
    const context = await withTimeout(
      env.SELLER_API.jerryWebsite({
        operation: 'context',
        proof: { cookie: '', origin },
      }),
      CHECK_TIMEOUT_MS,
    );
    if (context?.error || (context?.status && context.status >= 400)) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: 'Assistant context endpoint reported an error.',
      };
    }
    if (context?.enabled !== true) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: 'Assistant gateway responded but reported disabled state.',
      };
    }
    return {
      ...base,
      state: 'operational',
      latencyMs: Date.now() - started,
      summary: 'Assistant gateway and public context endpoint responding.',
    };
  } catch {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Assistant gateway did not respond within timeout.',
    };
  }
}

async function checkShopifyCheckout(
  env: StatusEnv,
): Promise<ServiceCheckResult> {
  const started = Date.now();
  const base = {
    id: 'shopify-checkout' as const,
    name: 'Shopify Checkout',
    detail: 'Storefront API, cart (/api/cart), and Shopify checkout.',
    unverifiedScope:
      'Cart creation, payment processing, and order confirmation emails are not transacted by this read-only check.',
  };

  const domain = (env.SHOPIFY_STORE_DOMAIN || 'm06wpv-na.myshopify.com').trim();
  const token = (env.SHOPIFY_STOREFRONT_ACCESS_TOKEN || '').trim();
  const version = (env.SHOPIFY_STOREFRONT_API_VERSION || '2025-10').trim();

  if (!token) {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Shopify Storefront API token is not configured.',
    };
  }

  try {
    const res = await fetch(`https://${domain}/api/${version}/graphql.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': token,
      },
      body: JSON.stringify({ query: '{ shop { name } }' }),
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        ...base,
        state: res.status >= 500 ? 'down' : 'degraded',
        latencyMs: Date.now() - started,
        summary: `Shopify Storefront API returned HTTP ${res.status}.`,
      };
    }
    const json = (await res.json()) as {
      data?: { shop?: { name?: string } };
      errors?: unknown[];
    };
    if (json.errors?.length || !json.data?.shop?.name) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: 'Shopify Storefront API responded without valid shop data.',
      };
    }
    return {
      ...base,
      state: 'operational',
      latencyMs: Date.now() - started,
      summary: 'Shopify Storefront API reachable and Cart API configured.',
    };
  } catch {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Shopify Storefront API could not be reached.',
    };
  }
}

async function checkQuoteRequests(env: StatusEnv): Promise<ServiceCheckResult> {
  const started = Date.now();
  const base = {
    id: 'quote-requests' as const,
    name: 'Quote Requests',
    detail:
      'Contact & avionics quote forms, Turnstile verification, and email intake queue.',
    unverifiedScope:
      'Live form submission, Resend acceptance, and inbox delivery are not triggered by this read-only check.',
  };

  const missingCount = REQUIRED_QUOTE_VARS.filter(
    (key) => !hasNonBlank(env[key]),
  ).length;

  if (!env.INTAKE_RECEIPTS?.prepare) {
    return {
      ...base,
      state: missingCount > 0 ? 'down' : 'degraded',
      latencyMs: Date.now() - started,
      summary:
        missingCount > 0
          ? 'Quote intake configuration and receipt queue binding are incomplete.'
          : 'Durable intake receipt queue binding is not configured.',
    };
  }

  try {
    // Strictly aggregate counts by status; never reads customer payloads or PII.
    const queryResult = await withTimeout(
      env.INTAKE_RECEIPTS.prepare(
        'SELECT status, COUNT(*) AS count FROM intake_outbox GROUP BY status',
      ).all<{ status: string; count: number }>(),
      CHECK_TIMEOUT_MS,
    );
    const counts = new Map<string, number>();
    for (const row of queryResult?.results || []) {
      counts.set(String(row.status), Number(row.count) || 0);
    }
    const attentionCount =
      (counts.get('dead_letter') || 0) + (counts.get('needs_review') || 0);
    const retryingCount = counts.get('retry') || 0;

    if (missingCount > 0) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: `Receipt queue reachable, but ${missingCount} required mail/verification setting${missingCount === 1 ? ' is' : 's are'} missing.`,
      };
    }

    if (attentionCount > 0) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: `Receipt queue reachable with ${attentionCount} item${attentionCount === 1 ? '' : 's'} needing review.`,
      };
    }

    if (retryingCount > 0) {
      return {
        ...base,
        state: 'degraded',
        latencyMs: Date.now() - started,
        summary: `Receipt queue reachable with ${retryingCount} queued delivery ${retryingCount === 1 ? 'retry' : 'retries'}.`,
      };
    }

    return {
      ...base,
      state: 'operational',
      latencyMs: Date.now() - started,
      summary:
        'Quote configuration, Turnstile, and durable receipt queue healthy (0 failed or retrying items).',
    };
  } catch {
    return {
      ...base,
      state: 'down',
      latencyMs: Date.now() - started,
      summary: 'Durable receipt queue check failed.',
    };
  }
}

function summarizeOverall(services: ServiceCheckResult[]): ServiceState {
  if (services.some((s) => s.state === 'down')) return 'down';
  if (services.some((s) => s.state === 'degraded')) return 'degraded';
  return 'operational';
}

export const onRequestGet = async ({
  request,
  env,
}: {
  request: Request;
  env: StatusEnv;
}) => {
  const url = new URL(request.url);
  const websiteStarted = Date.now();
  const websiteCheck: ServiceCheckResult = {
    id: 'website',
    name: 'rogerwilcoaviation.com',
    detail: 'Marketing site, blog, and product pages (Cloudflare Pages).',
    state: 'operational',
    latencyMs: Math.max(1, Date.now() - websiteStarted),
    summary: 'Cloudflare Pages edge runtime responding.',
    unverifiedScope: null,
  };

  const [marketplace, jerry, shopify, quotes] = await Promise.all([
    checkAircraftMarketplace(url.origin, env),
    checkCaptainJerry(url.origin, env),
    checkShopifyCheckout(env),
    checkQuoteRequests(env),
  ]);

  const services: ServiceCheckResult[] = [
    websiteCheck,
    marketplace,
    jerry,
    shopify,
    quotes,
  ];

  const payload: StatusPayload = {
    checkedAt: new Date().toISOString(),
    overall: summarizeOverall(services),
    readOnlyNote:
      'Live read-only checks verify edge reachability, API bindings, Storefront connectivity, and queue health without submitting quotes, sending chat messages, or placing orders.',
    services,
  };

  return jsonResponse(payload, 200);
};
