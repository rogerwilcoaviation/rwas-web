'use client';

import { useCallback, useEffect, useState } from 'react';

export type DisplayState =
  | 'operational'
  | 'degraded'
  | 'down'
  | 'checking'
  | 'unverified';

export type StatusRow = {
  id: string;
  name: string;
  detail: string;
  state: DisplayState;
  latencyMs?: number;
  summary?: string;
  unverifiedScope?: string | null;
};

type ApiStatusPayload = {
  checkedAt?: string;
  overall?: 'operational' | 'degraded' | 'down';
  readOnlyNote?: string;
  services?: Array<{
    id: string;
    name: string;
    detail: string;
    state: 'operational' | 'degraded' | 'down';
    latencyMs?: number;
    summary?: string;
    unverifiedScope?: string | null;
  }>;
};

const BASELINE_SERVICES: StatusRow[] = [
  {
    id: 'website',
    name: 'rogerwilcoaviation.com',
    detail: 'Marketing site, blog, and product pages (Cloudflare Pages).',
    state: 'checking',
  },
  {
    id: 'aircraft-marketplace',
    name: 'Aircraft Marketplace',
    detail:
      'Aviation Exchange listings API and seller portal (/api/aircraft-sale).',
    state: 'checking',
  },
  {
    id: 'captain-jerry',
    name: 'Captain Jerry',
    detail: 'AI assistant widget and website gateway (/api/jerry).',
    state: 'checking',
  },
  {
    id: 'shopify-checkout',
    name: 'Shopify Checkout',
    detail: 'Storefront API, cart (/api/cart), and Shopify checkout.',
    state: 'checking',
  },
  {
    id: 'quote-requests',
    name: 'Quote Requests',
    detail:
      'Contact & avionics quote forms, Turnstile verification, and email intake queue.',
    state: 'checking',
  },
];

const DEFAULT_READ_ONLY_NOTE =
  'Live checks are strictly read-only: they verify edge reachability, API bindings, Storefront connectivity, and queue health without submitting quotes, sending chat messages, or placing orders.';

const STATE_META: Record<
  DisplayState,
  { color: string; textColor: string; label: string }
> = {
  operational: {
    color: '#1b5e38',
    textColor: '#164d2e',
    label: 'Operational',
  },
  degraded: {
    color: '#9a5b00',
    textColor: '#7a4700',
    label: 'Degraded',
  },
  down: {
    color: '#8a1c1c',
    textColor: '#7a1717',
    label: 'Unavailable',
  },
  checking: {
    color: '#645746',
    textColor: '#4c4235',
    label: 'Checking live status…',
  },
  unverified: {
    color: '#645746',
    textColor: '#4c4235',
    label: 'Live check unavailable',
  },
};

function StatusBadge({ state }: { state: DisplayState }) {
  const { color, textColor, label } = STATE_META[state];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.45rem',
        fontVariantCaps: 'all-small-caps',
        letterSpacing: '0.06em',
        fontWeight: 700,
        color: textColor,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '0.68rem',
          height: '0.68rem',
          borderRadius: '50%',
          background: color,
          boxShadow: '0 0 0 2px rgba(0,0,0,0.08)',
          flexShrink: 0,
        }}
      />
      {label}
    </span>
  );
}

function overallCopy(overall: DisplayState): {
  heading: string;
  borderColor: string;
} {
  switch (overall) {
    case 'operational':
      return {
        heading: 'All monitored services responding normally',
        borderColor: '#1b5e38',
      };
    case 'degraded':
      return {
        heading: 'One or more services report degraded status',
        borderColor: '#9a5b00',
      };
    case 'down':
      return {
        heading: 'Service disruption detected on one or more endpoints',
        borderColor: '#8a1c1c',
      };
    case 'checking':
      return {
        heading: 'Running live read-only service checks…',
        borderColor: '#645746',
      };
    default:
      return {
        heading: 'Live status endpoint could not be reached',
        borderColor: '#645746',
      };
  }
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not yet completed';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export default function LiveStatusBoard({
  manualReviewDate,
}: {
  manualReviewDate: string;
}) {
  const [services, setServices] = useState<StatusRow[]>(BASELINE_SERVICES);
  const [overall, setOverall] = useState<DisplayState>('checking');
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [readOnlyNote, setReadOnlyNote] = useState<string>(
    DEFAULT_READ_ONLY_NOTE,
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const runChecks = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const response = await fetch('/api/status', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as ApiStatusPayload;
      if (!Array.isArray(data?.services) || data.services.length === 0) {
        throw new Error('Unexpected status payload');
      }
      setServices(
        data.services.map((svc) => ({
          id: svc.id,
          name: svc.name,
          detail: svc.detail,
          state: svc.state,
          latencyMs: svc.latencyMs,
          summary: svc.summary,
          unverifiedScope: svc.unverifiedScope ?? null,
        })),
      );
      setOverall(data.overall || 'operational');
      setCheckedAt(data.checkedAt || new Date().toISOString());
      if (data.readOnlyNote) setReadOnlyNote(data.readOnlyNote);
    } catch {
      setOverall('unverified');
      setFetchError(
        'Could not fetch /api/status from this browser. The static baseline below reflects the latest manual review; contact us if you are experiencing an outage.',
      );
      setServices((prev) =>
        prev.map((row) => ({
          ...row,
          state: 'unverified',
          summary: undefined,
        })),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const banner = overallCopy(overall);

  return (
    <div>
      <div
        role="status"
        aria-live="polite"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem 1.25rem',
          padding: '0.85rem 1rem',
          marginBottom: '1rem',
          background: 'var(--bone, #fbf7ec)',
          border: '1px solid var(--ink-700, #2a333c)',
          borderLeft: `4px solid ${banner.borderColor}`,
        }}
      >
        <div>
          <p
            style={{
              margin: 0,
              fontWeight: 700,
              color: 'var(--ink-900, #0f1418)',
            }}
          >
            {banner.heading}
          </p>
          <p
            style={{
              margin: '0.2rem 0 0',
              fontSize: '0.85rem',
              color: 'var(--ink-700, #2a333c)',
            }}
          >
            Live check: {formatTimestamp(checkedAt)} &middot; Last manual
            review: {manualReviewDate}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runChecks()}
          disabled={loading}
          style={{
            padding: '0.45rem 0.9rem',
            background: 'var(--ink-900, #0f1418)',
            color: 'var(--cream, #f4efe3)',
            border: '1px solid var(--ink-900, #0f1418)',
            fontSize: '0.78rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            cursor: loading ? 'wait' : 'pointer',
            opacity: loading ? 0.7 : 1,
          }}
        >
          {loading ? 'Checking…' : 'Re-run live checks'}
        </button>
      </div>

      <p className="bs-body">{fetchError || readOnlyNote}</p>

      <ul className="bs-svc-list">
        {services.map((s) => (
          <li key={s.id} className="bs-svc">
            <p className="bs-svc-name">
              {s.name} &middot; <StatusBadge state={s.state} />
            </p>
            <p className="bs-svc-desc">{s.detail}</p>
            {s.summary ? (
              <p
                style={{
                  margin: '0.35rem 0 0',
                  fontSize: '0.9rem',
                  color: 'var(--ink-900, #0f1418)',
                }}
              >
                {s.summary}
                {typeof s.latencyMs === 'number' ? (
                  <span
                    style={{
                      marginLeft: '0.45rem',
                      fontSize: '0.8rem',
                      color: 'var(--ink-700, #2a333c)',
                    }}
                  >
                    ({s.latencyMs} ms)
                  </span>
                ) : null}
              </p>
            ) : null}
            {s.unverifiedScope ? (
              <p
                style={{
                  margin: '0.2rem 0 0',
                  fontSize: '0.82rem',
                  color: 'var(--ink-700, #2a333c)',
                }}
              >
                Scope note: {s.unverifiedScope}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
