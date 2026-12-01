import ActivityTracker from '../activity-tracker';
import { replaceLegacyAircraftCatalog } from '@/lib/public-aircraft-marketplace.mjs';
import { hasProductSnippetEligibility } from '@/lib/product-snippet-eligibility.mjs';
/* eslint-disable @next/next/no-html-link-for-pages */
/*
 * /aircraft-for-sale/[id] — Ship 3 Tranche C migration
 *
 * Server component. Renders the full detail for a single listing and
 * includes JSON-LD Product markup for search/shopping previews.
 *
 * Chrome now matches the rest of Ship 2/3: BroadsheetLayout → Dateline →
 * Masthead → BroadsheetNav → CredentialsBar → BulletinBar → <main.bs-stage>
 * → BroadsheetFooter. Content blocks are wrapped in Specimen cards for the
 * letterpress lift over the enr_h05 watermark.
 *
 * ISR, generateStaticParams, and the sale-api fetch logic are unchanged.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  BroadsheetLayout,
  Dateline,
  Masthead,
  BroadsheetNav,
  CredentialsBar,
  BulletinBar,
  BroadsheetFooter,
  Specimen,
} from '@/components/shared/broadsheet';
import { truncateMeta } from '@/lib/seo';
import { PhotoCarousel } from './photo-carousel';
import { ConditionReport } from '../condition-report';
import { richTextHtml } from '@/lib/marketplace/rich-text.mjs';

export const revalidate = 60;

const AIRCRAFT_LISTING_FALLBACK_IMAGE =
  'https://www.rogerwilcoaviation.com/newspaper/images/r182_panel.jpg';

/*
 * Required because the site is configured with `output: 'export'` (static
 * export). At build time we enumerate every active listing and pre-render
 * its detail page. New listings added after deploy won't have a detail page
 * until the next build — an acceptable tradeoff given the review-before-live
 * workflow. In replacement mode the legacy catalog is empty. Next's static
 * exporter still requires a nonempty parameter list for this dynamic route,
 * so it receives one reserved, unlisted route that always calls notFound().
 * This is export plumbing, not an aircraft listing or a legacy API lookup.
 */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  if (replaceLegacyAircraftCatalog()) return [{ id: '__rwas-empty-catalog__' }];
  try {
    const resp = await fetch(
      'https://sale-api.rogerwilcoaviation.com/browse?include=sold',
      { cache: 'no-store' },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      listings?: Array<{ id?: string; status?: string }>;
    };
    return (data.listings || [])
      .filter(
        (l) =>
          l.id && (!l.status || l.status === 'active' || l.status === 'sold'),
      )
      .map((l) => ({ id: l.id as string }));
  } catch {
    return [];
  }
}

// With `output: 'export'`, only the IDs returned above can render at runtime
// — dynamicParams: false makes unknown IDs 404 at build time rather than
// attempting a runtime render that would fail silently in a static host.
export const dynamicParams = false;

interface Photo {
  key: string;
  name?: string;
  contentType?: string;
}

interface Listing {
  id: string;
  status?: string;
  soldAt?: string;
  createdAt?: string;
  updatedAt?: string;
  sellerEmail?: string;
  sellerName?: string;
  sellerPhone?: string;
  sellerLocation?: string;
  make?: string;
  model?: string;
  year?: string;
  serialNumber?: string;
  nNumber?: string;
  totalTime?: string;
  engineTime?: string;
  engineModel?: string;
  propTime?: string;
  propModel?: string;
  price?: string;
  priceLabel?: string;
  description?: string;
  descriptionRichText?: string;
  avionics?: string;
  avionicsRichText?: string;
  equipmentList?: string;
  equipmentListRichText?: string;
  annualDue?: string;
  usefulLoad?: string;
  fuelCapacity?: string;
  cruiseSpeed?: string;
  range?: string;
  category?: string;
  condition?: string;
  exteriorRating?: string | number;
  interiorRating?: string | number;
  exteriorConditionNotes?: string;
  interiorConditionNotes?: string;
  specifications?: Record<string, string | number>;
  damageHistory?: string;
  photos?: Photo[];
  logbooks?: {
    airframe?: Array<{ key: string; name?: string; size?: number }>;
    powerplant?: Array<{ key: string; name?: string; size?: number }>;
    propeller?: Array<{ key: string; name?: string; size?: number }>;
    adSbCompliance?: Array<{ key: string; name?: string; size?: number }>;
    misc?: Array<{ key: string; name?: string; size?: number }>;
  };
}

async function getListing(id: string): Promise<Listing | null> {
  if (replaceLegacyAircraftCatalog()) return null;
  try {
    const resp = await fetch(
      `https://sale-api.rogerwilcoaviation.com/listing/${encodeURIComponent(id)}`,
      { next: { revalidate: 60 } },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { listing?: Listing };
    const l = data.listing;
    if (!l || !l.id) return null;
    return l;
  } catch {
    return null;
  }
}

function headline(l: Listing): string {
  return (
    [l.year, l.make, l.model].filter(Boolean).join(' ') || 'Aircraft listing'
  );
}

function priceLabel(l: Listing): string {
  if (!l.price) return 'Price on request';
  const n = Number(String(l.price).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return 'Price on request';
  return `$${n.toLocaleString()}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const l = await getListing(id);
  if (!l) {
    return {
      title: 'Listing not found — Roger Wilco Aviation Services',
      robots: { index: false, follow: false },
    };
  }
  const sold = l.status === 'sold';
  const titleSuffix = ' | RWAS';
  const titleBase = `${sold ? 'SOLD — ' : ''}${headline(l)} — ${priceLabel(l)}`;
  const titleLimit = 60 - titleSuffix.length;
  const titleCore =
    titleBase.length <= titleLimit
      ? titleBase
      : titleBase
          .slice(0, titleLimit)
          .replace(/\s+[^\s]*$/u, '')
          .replace(/[—,:;\-/]+$/u, '')
          .trimEnd();
  const title = `${titleCore}${titleSuffix}`;
  const description = truncateMeta(
    l.description ||
      `${headline(l)} listed on Aviation Exchange. Tail ${l.nNumber || 'n/a'}.`,
  );
  const url = `https://www.rogerwilcoaviation.com/aircraft-for-sale/${encodeURIComponent(l.id)}`;
  const firstPhoto = (l.photos || [])[0];
  const imageUrl = firstPhoto
    ? `https://sale-api.rogerwilcoaviation.com/files/${encodeURIComponent(firstPhoto.key)}?w=1600&q=82`
    : AIRCRAFT_LISTING_FALLBACK_IMAGE;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title,
      description,
      images: [{ url: imageUrl, alt: `${headline(l)} — ${l.nNumber || ''}` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  };
}

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AircraftDetailPage({ params }: PageProps) {
  const { id } = await params;
  const listing = await getListing(id);
  if (!listing) notFound();

  const h = headline(listing);
  const isSold = listing.status === 'sold';
  const priceStr = priceLabel(listing);
  const photos = listing.photos || [];
  const photoUrls = photos.map(
    (p) =>
      `https://sale-api.rogerwilcoaviation.com/files/${encodeURIComponent(p.key)}?w=400&q=75`,
  );
  const canonicalUrl = `https://www.rogerwilcoaviation.com/aircraft-for-sale/${encodeURIComponent(listing.id)}`;

  // JSON-LD for Product + vehicle properties, plus breadcrumbs.
  const additionalProperty = [
    { name: 'Tail number', value: listing.nNumber },
    { name: 'Year', value: listing.year },
    { name: 'Make', value: listing.make },
    { name: 'Model', value: listing.model },
    { name: 'Serial number', value: listing.serialNumber },
    {
      name: 'Airframe total time',
      value: listing.totalTime ? `${listing.totalTime} hours` : undefined,
    },
    {
      name: 'Engine time',
      value: listing.engineTime ? `${listing.engineTime} hours` : undefined,
    },
    { name: 'Engine model', value: listing.engineModel },
  ].filter((property) => property.value);
  const productJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonicalUrl}#aircraft`,
    name: h,
    description: listing.description || h,
    url: canonicalUrl,
    identifier: listing.nNumber || listing.serialNumber,
    model: listing.model,
    productionDate: listing.year,
    additionalProperty: additionalProperty.map((property) => ({
      '@type': 'PropertyValue',
      name: property.name,
      value: property.value,
    })),
  };
  if (listing.make)
    productJsonLd.brand = { '@type': 'Brand', name: listing.make };
  productJsonLd.image = photoUrls.length
    ? photoUrls
    : [AIRCRAFT_LISTING_FALLBACK_IMAGE];
  if (listing.price && Number(listing.price) > 0) {
    productJsonLd.offers = {
      '@type': 'Offer',
      price: String(listing.price),
      priceCurrency: 'USD',
      availability:
        !isSold && listing.status === 'active'
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      url: canonicalUrl,
      seller: {
        '@type': 'Organization',
        name: 'Roger Wilco Aviation Services',
      },
    };
  }
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://www.rogerwilcoaviation.com/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Aviation Exchange',
        item: 'https://www.rogerwilcoaviation.com/aircraft-for-sale',
      },
      { '@type': 'ListItem', position: 3, name: h, item: canonicalUrl },
    ],
  };

  // Spec fields in order
  const SPECS: Array<{ label: string; value?: string; suffix?: string }> = [
    { label: 'Tail Number', value: listing.nNumber },
    { label: 'Year', value: listing.year },
    { label: 'Make', value: listing.make },
    { label: 'Model', value: listing.model },
    { label: 'Serial Number', value: listing.serialNumber },
    { label: 'Airframe Total Time', value: listing.totalTime, suffix: 'hrs' },
    { label: 'Engine Time', value: listing.engineTime, suffix: 'hrs' },
    { label: 'Engine Model', value: listing.engineModel },
    { label: 'Prop Time', value: listing.propTime, suffix: 'hrs' },
    { label: 'Prop Model', value: listing.propModel },
    { label: 'Annual Due', value: listing.annualDue },
    { label: 'Useful Load', value: listing.usefulLoad, suffix: 'lbs' },
    { label: 'Fuel Capacity', value: listing.fuelCapacity, suffix: 'gal' },
    { label: 'Cruise Speed', value: listing.cruiseSpeed, suffix: 'kts' },
    { label: 'Range', value: listing.range, suffix: 'nm' },
    { label: 'Category', value: listing.category },
    { label: 'Condition', value: listing.condition },
    { label: 'Damage History', value: listing.damageHistory },
    { label: 'Location', value: listing.sellerLocation },
  ];
  const specs = SPECS.filter(
    (s) =>
      s.value !== undefined &&
      s.value !== null &&
      String(s.value).trim() !== '',
  );

  return (
    <BroadsheetLayout>
      <ActivityTracker />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            ...(hasProductSnippetEligibility(productJsonLd)
              ? [productJsonLd]
              : []),
            breadcrumbJsonLd,
          ]).replace(/</g, '\\u003c'),
        }}
      />
      <style>{`
        .a4s-back {
          font-family: Arial, sans-serif;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: #6a6a6a;
          text-decoration: none;
          display: inline-block;
          margin-bottom: 12px;
        }
        .a4s-detail-hero { position: relative; overflow: hidden; }
        .a4s-detail-header { display: flex; gap: 28px; flex-wrap: wrap; align-items: flex-start; }
        .a4s-detail-gallery { flex: 1 1 420px; min-width: 280px; }
        .a4s-detail-summary { flex: 1 1 320px; min-width: 260px; }
        .a4s-sold-splash {
          position: absolute;
          z-index: 5;
          top: 36%;
          left: -8%;
          width: 116%;
          transform: rotate(-8deg);
          border-top: 8px solid #8b0000;
          border-bottom: 8px solid #8b0000;
          background: rgba(139, 0, 0, 0.88);
          color: #fff7e6;
          font-family: Arial, sans-serif;
          font-size: clamp(68px, 13vw, 180px);
          font-weight: 900;
          line-height: 0.95;
          letter-spacing: 0;
          text-align: center;
          text-transform: uppercase;
          text-shadow: 0 4px 12px rgba(0, 0, 0, 0.42);
          pointer-events: none;
          box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28);
        }
        .a4s-sold-note {
          display: inline-block;
          margin: 0 0 14px;
          padding: 10px 16px;
          border: 3px solid #8b0000;
          background: #fff7e6;
          color: #8b0000;
          font-family: Arial, sans-serif;
          font-size: 18px;
          font-weight: 900;
          letter-spacing: 0;
          text-transform: uppercase;
        }
        .a4s-detail-subtitle {
          font-family: Arial, sans-serif;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.12em;
          color: #6a6a6a;
          margin: 0 0 6px;
        }
        .a4s-detail-price {
          font-family: Georgia, serif;
          font-size: 26px;
          font-weight: 700;
          color: #1a1a1a;
          margin: 10px 0 4px;
        }
        .a4s-detail-location {
          font-family: Arial, sans-serif;
          font-size: 12px;
          color: #333;
          margin-bottom: 4px;
        }
        .a4s-detail-cta {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          margin: 14px 0 4px;
        }
        .a4s-detail-cta.is-sold { display: none; }
        .a4s-detail-cta a {
          display: inline-block;
          padding: 10px 18px;
          background: #C49A2A;
          color: #111;
          font-family: Arial, sans-serif;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.12em;
          text-decoration: none;
          border: 1px solid #111;
        }
        .a4s-detail-cta .secondary { background: transparent; }

        .a4s-specs-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 0;
          border-top: 1px solid #e0ddd5;
          border-left: 1px solid #e0ddd5;
          margin: 4px 0;
        }
        .a4s-spec {
          padding: 14px 16px;
          border-bottom: 1px solid #e0ddd5;
          border-right: 1px solid #e0ddd5;
        }
        .a4s-spec dt {
          font-family: Arial, sans-serif;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: #514b40;
          margin-bottom: 5px;
        }
        .a4s-spec dd {
          font-family: Georgia, serif;
          font-size: 17px;
          font-weight: 600;
          margin: 0;
          line-height: 1.45;
          overflow-wrap: anywhere;
        }

        .a4s-prose {
          font-family: Georgia, serif;
          font-size: 15px;
          line-height: 1.65;
          color: #1a1a1a;
          white-space: pre-line;
          margin: 0;
        }
        .a4s-prose ul { list-style-type: disc; list-style-position: outside; padding-inline-start: 1.6em; }
        .a4s-prose ol { list-style-type: decimal; list-style-position: outside; padding-inline-start: 1.6em; }
        .a4s-logbooks { display: flex; flex-direction: column; gap: 12px; }
        .a4s-logbook-section {
          padding: 10px 12px;
          background: rgba(250, 250, 247, 0.85);
          border: 1px solid #e5e5dc;
        }
        .a4s-logbook-section h3 {
          font-family: Georgia, serif;
          font-size: 14px;
          font-weight: 700;
          margin: 0 0 6px;
          color: #1a1a1a;
        }
        .a4s-logbook-section ul {
          list-style: none;
          padding: 0;
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .a4s-logbook-section a {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 8px;
          background: #fff;
          border: 1px solid #ddd;
          color: #1a1a1a;
          text-decoration: none;
          font-size: 12px;
        }
        .a4s-logbook-name {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .a4s-logbook-size { font-size: 10px; color: #888; }

        .a4s-seller-card dl {
          margin: 8px 0 0;
          display: grid;
          grid-template-columns: 110px 1fr;
          gap: 6px 12px;
        }
        .a4s-seller-card dt {
          font-family: Arial, sans-serif;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #6a6a6a;
        }
        .a4s-seller-card dd {
          margin: 0;
          font-family: Georgia, serif;
          font-size: 15px;
        }
        .a4s-seller-card a { color: #1a1a1a; text-decoration: underline; }
        .a4s-seller-disclaimer {
          margin-top: 14px;
          font-family: Arial, sans-serif;
          font-size: 11px;
          color: #555;
          line-height: 1.55;
        }
        @media (max-width: 640px) {
          .a4s-sold-splash {
            top: 28%;
            font-size: clamp(54px, 22vw, 96px);
            border-width: 5px;
          }
          .a4s-sold-note {
            font-size: 15px;
          }
        }
      `}</style>

      <Dateline />
      <Masthead certLocation="" />
      <BroadsheetNav activeHref="/aircraft-for-sale" />
      <CredentialsBar />
      <BulletinBar />

      <main id="main-content" tabIndex={-1} className="bs-stage">
        <a href="/aircraft-for-sale" className="a4s-back">
          &larr; Back to listings
        </a>

        {/* ── HERO: Gallery + Summary ────────────────────────────────── */}
        <Specimen variant="hero" as="section" className="a4s-detail-hero">
          {isSold ? <div className="a4s-sold-splash">Sold</div> : null}
          <div className="a4s-detail-header">
            <div className="a4s-detail-gallery">
              <PhotoCarousel photoUrls={photoUrls} alt={h} />
            </div>
            <div className="a4s-detail-summary">
              {isSold ? (
                <div className="a4s-sold-note">
                  Sold - this aircraft has sold
                </div>
              ) : null}
              <div className="a4s-detail-subtitle">
                {listing.nNumber
                  ? `Tail ${listing.nNumber}`
                  : 'Aircraft listing'}
              </div>
              <h1
                className="bs-headline bs-headline--section"
                style={{ margin: '0 0 6px' }}
              >
                {h}
              </h1>
              <div className="a4s-detail-price">
                {isSold ? 'Sold' : priceStr}
              </div>
              {listing.sellerLocation ? (
                <div className="a4s-detail-location">
                  Located in {listing.sellerLocation}
                </div>
              ) : null}
              <div className={`a4s-detail-cta${isSold ? ' is-sold' : ''}`}>
                {listing.sellerEmail && !isSold ? (
                  <a
                    href={`mailto:${encodeURIComponent(listing.sellerEmail)}?subject=${encodeURIComponent('Inquiry: ' + h + (listing.nNumber ? ' (' + listing.nNumber + ')' : ''))}`}
                  >
                    Email seller
                  </a>
                ) : (
                  <p>Seller inquiries are unavailable for this listing.</p>
                )}
              </div>
            </div>
          </div>
        </Specimen>

        {/* ── SPECIFICATIONS ─────────────────────────────────────────── */}
        {specs.length ? (
          <Specimen variant="flat" as="section">
            <span className="bs-kicker">Section B2</span>
            <h2 className="bs-headline bs-headline--section">Specifications</h2>
            <hr className="section-rule" />
            <dl className="a4s-specs-grid">
              {specs.map((s) => (
                <div className="a4s-spec" key={s.label}>
                  <dt>{s.label}</dt>
                  <dd>
                    {s.value}
                    {s.suffix ? <span> {s.suffix}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </Specimen>
        ) : null}

        <Specimen variant="flat" as="section">
          <ConditionReport fields={listing} headingLevel={2} />
        </Specimen>

        {/* ── DESCRIPTION ────────────────────────────────────────────── */}
        {listing.description ? (
          <Specimen variant="flat" as="section">
            <span className="bs-kicker">Section B3</span>
            <h2 className="bs-headline bs-headline--section">Description</h2>
            <hr className="section-rule" />
            <div className="a4s-prose" dangerouslySetInnerHTML={{__html: richTextHtml(listing.description, listing.descriptionRichText)}} />
          </Specimen>
        ) : null}

        {/* ── AVIONICS ───────────────────────────────────────────────── */}
        {listing.avionics ? (
          <Specimen variant="flat" as="section">
            <span className="bs-kicker">Section B4</span>
            <h2 className="bs-headline bs-headline--section">Avionics</h2>
            <hr className="section-rule" />
            <div className="a4s-prose" dangerouslySetInnerHTML={{__html: richTextHtml(listing.avionics, listing.avionicsRichText)}} />
          </Specimen>
        ) : null}

        {/* ── EQUIPMENT ──────────────────────────────────────────────── */}
        {listing.equipmentList ? (
          <Specimen variant="flat" as="section">
            <span className="bs-kicker">Section B5</span>
            <h2 className="bs-headline bs-headline--section">Equipment</h2>
            <hr className="section-rule" />
            <div className="a4s-prose" dangerouslySetInnerHTML={{__html: richTextHtml(listing.equipmentList, listing.equipmentListRichText)}} />
          </Specimen>
        ) : null}

        {/* ── LOGBOOKS & DOCUMENTS ───────────────────────────────────── */}
        {(() => {
          const lb = listing.logbooks || {};
          const sections: Array<{
            key: string;
            label: string;
            files: Array<{ key: string; name?: string; size?: number }>;
          }> = [
            {
              key: 'airframe',
              label: 'Airframe Logbook',
              files: lb.airframe || [],
            },
            {
              key: 'powerplant',
              label: 'Engine Logbook',
              files: lb.powerplant || [],
            },
            {
              key: 'propeller',
              label: 'Propeller Logbook',
              files: lb.propeller || [],
            },
            {
              key: 'adSbCompliance',
              label: 'AD / SB Compliance',
              files: lb.adSbCompliance || [],
            },
            { key: 'misc', label: 'Other Documents', files: lb.misc || [] },
          ].filter((s) => s.files.length > 0);
          if (!sections.length) return null;
          const fmtSize = (n?: number) => {
            if (!n || n <= 0) return '';
            if (n < 1024) return n + ' B';
            if (n < 1048576) return Math.round(n / 1024) + ' KB';
            return (n / 1048576).toFixed(1) + ' MB';
          };
          return (
            <Specimen variant="flat" as="section">
              <span className="bs-kicker">Section B6</span>
              <h2 className="bs-headline bs-headline--section">
                Logbooks &amp; Documents
              </h2>
              <hr className="section-rule" />
              <div className="a4s-logbooks">
                {sections.map((s) => (
                  <div key={s.key} className="a4s-logbook-section">
                    <h3>{s.label}</h3>
                    <ul>
                      {s.files.map((f) => (
                        <li key={f.key}>
                          <a
                            href={`https://sale-api.rogerwilcoaviation.com/files/${encodeURIComponent(f.key)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span style={{ fontSize: 14 }}>📄</span>
                            <span className="a4s-logbook-name">
                              {f.name || f.key.split('/').pop()}
                            </span>
                            {f.size ? (
                              <span className="a4s-logbook-size">
                                {fmtSize(f.size)}
                              </span>
                            ) : null}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Specimen>
          );
        })()}

        {/* ── SELLER ─────────────────────────────────────────────────── */}
        <Specimen variant="flat" as="section" className="a4s-seller-card">
          <span className="bs-kicker">Section B7</span>
          <h2 className="bs-headline bs-headline--section">Seller</h2>
          <hr className="section-rule" />
          <dl>
            {listing.sellerName ? (
              <>
                <dt>Name</dt>
                <dd>{listing.sellerName}</dd>
              </>
            ) : null}
            {listing.sellerLocation ? (
              <>
                <dt>Location</dt>
                <dd>{listing.sellerLocation}</dd>
              </>
            ) : null}
            {listing.sellerEmail ? (
              <>
                <dt>Email</dt>
                <dd>
                  <a href={`mailto:${listing.sellerEmail}`}>
                    {listing.sellerEmail}
                  </a>
                </dd>
              </>
            ) : null}
            {listing.sellerPhone ? (
              <>
                <dt>Phone</dt>
                <dd>
                  <a
                    href={`tel:${listing.sellerPhone.replace(/[^0-9+]/g, '')}`}
                  >
                    {listing.sellerPhone}
                  </a>
                </dd>
              </>
            ) : null}
          </dl>
          <p className="a4s-seller-disclaimer">
            RWAS introduces buyers and sellers. We are not the seller of record
            unless explicitly noted. We do not vet seller aircraft or perform
            pre-buy inspections. We can{' '}
            <a href="/services/pre-buy-inspection">
              recommend an independent pre-buy facility
            </a>
            .
          </p>
        </Specimen>
      </main>

      <BroadsheetFooter showLocation={false} />
    </BroadsheetLayout>
  );
}
