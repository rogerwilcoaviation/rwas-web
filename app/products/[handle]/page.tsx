import { hasProductSnippetEligibility } from '@/lib/product-snippet-eligibility.mjs';
import quoteRetailPolicy from '@/data/garmin-quote-retail-display.json';
import { verifiedQuoteRetailPrice } from '@/lib/garmin-quote-retail-display.mjs';
/* eslint-disable @next/next/no-img-element */
/*
 * Product detail template — Ship 2 refactor (2026-04-21).
 *
 * Chrome matches the approved D2 PDP mockup at /preview/pdp_mockup.html.
 * Each content card (photo box, price card, spec card, trust cells, options)
 * carries the 3D specimen lift (4px 4px 0 ink-900) over the enr_h05 chart.
 *
 * Business rules (driven by Shopify product tags):
 *   otc-eligible       → Add to Cart (Papa-Alpha OR Garmin — brand-agnostic)
 *   otc-disabled +
 *   stock-check-required → "Check availability" CTA + OTC notice
 *   garmin-map-locked  → adds "Garmin List Price — Sold at MAP" line
 *
 * Never render "in stock" or "ships same day" for any Garmin product that
 * is not explicitly tagged `otc-eligible`.
 *
 * CTAs merged 2026-04-21: "Confirm stock first" + "Talk to a pilot" collapsed
 * into a single "Check availability" CTA. Live-pilot contact remains in the
 * trust strip's third cell.
 */
import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { isCartPurchaseExceptionProduct } from '@/lib/cart-purchase-exceptions';
import PdpPriceCard, {
  type PdpVariant,
} from '@/components/shopify/PdpPriceCard';
import { PdpImageGallery } from '@/components/shopify/PdpImageGallery';
import {
  PAPA_ALPHA_RIGGING_CHART_ROWS,
  PAPA_ALPHA_RIGGING_KIT_CONTENTS,
  type PapaAlphaChartToolKey,
} from '@/data/papaAlphaRiggingChart';
import {
  FALLBACK_PRODUCT_HANDLES,
  getProductByHandle,
  getSeoProductHandles,
  getProductsByTag,
  isDealerInstallProductType,
  isOtcCollection,
  isOtcEligible,
  PRIORITY_PRODUCT_HANDLES,
  type ShopifyProductDetail,
} from '@/lib/shopify';
import {
  productMetaDescription,
  productSeoTitle,
  truncateMeta,
} from '@/lib/seo';
import {
  BroadsheetLayout,
  Dateline,
  Masthead,
  BroadsheetNav,
  CredentialsBar,
  BulletinBar,
  BroadsheetFooter,
} from '@/components/shared/broadsheet';
import {
  isShopifyPlaceholderImage,
  productImageAlt,
  productImageUrl,
} from '@/lib/product-image';
import { serviceLinksForProduct } from '@/lib/service-links';

const SITE_ORIGIN = 'https://www.rogerwilcoaviation.com';
const DEFAULT_SOCIAL_IMAGE = `${SITE_ORIGIN}/og-default.jpg`;

function isProductImage(
  image: ShopifyProductDetail['featuredImage'],
): image is NonNullable<ShopifyProductDetail['featuredImage']> {
  return Boolean(image?.url);
}

function absoluteImageUrl(url: string | null | undefined) {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;
  return `${SITE_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

function productImageCandidates(product: ShopifyProductDetail) {
  return [
    ...product.images,
    ...product.variants.map((variant) => variant.image).filter(Boolean),
    product.featuredImage,
  ].filter(isProductImage);
}

// Strip Garmin "Buy & Save rebate form" paragraph from Shopify descriptionHtml.
// John (2026-04-21): on Garmin PDPs, remove "Click here for Garmin's Buy & Save rebate form."
function sanitizeProductHtml(html: string): string {
  if (!html) return '';
  let out = html;
  // Remove <p>-wrapped rebate link
  out = out.replace(
    /<p>\s*<a[^>]*BuyAndSaveRebateForm[^>]*>[\s\S]*?<\/a>\s*<\/p>/gi,
    '',
  );
  // Remove bare rebate anchor
  out = out.replace(/<a[^>]*BuyAndSaveRebateForm[^>]*>[\s\S]*?<\/a>/gi, '');
  return out;
}

export async function generateStaticParams() {
  try {
    const handles = await getSeoProductHandles();
    return Array.from(new Set([...PRIORITY_PRODUCT_HANDLES, ...handles])).map(
      (handle) => ({ handle }),
    );
  } catch {
    return FALLBACK_PRODUCT_HANDLES.map((handle) => ({ handle }));
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle: rawHandle } = await params;
  const handle = decodeURIComponent(rawHandle);
  try {
    const product = await getProductByHandle(handle);
    if (!product) return { title: 'Product not found' };
    const description = truncateMeta(
      papaAlphaApplicabilityIntro(product) ||
        (isPa31RudderTrimProduct(product)
          ? PA31_RUDDER_TRIM_INTRO
          : productMetaDescription(product)),
    );
    const url = `https://www.rogerwilcoaviation.com/products/${encodeURIComponent(product.handle)}`;
    const imageCandidates = productImageCandidates(product);
    const metaImage = imageCandidates.find(
      (image) => !isShopifyPlaceholderImage(image.url, image.altText),
    );
    const imageUrl = metaImage?.url || DEFAULT_SOCIAL_IMAGE;
    const imageAlt = metaImage
      ? productImageAlt(metaImage.url, metaImage.altText, product.title)
      : 'Roger Wilco Aviation Services';
    const handleSkuMatch = product.handle.match(
      /(\d{3}-\d{5}-[a-z0-9]{2})$/i,
    );
    const sku =
      product.variants.find((variant) => variant.sku)?.sku ||
      (handleSkuMatch ? handleSkuMatch[1].toUpperCase() : undefined);
    const title = productSeoTitle(product.title, product.productType, sku);
    return {
      title: { absolute: title },
      description,
      alternates: { canonical: url },
      openGraph: {
        type: 'website',
        url,
        title,
        description,
        images: [{ url: imageUrl, alt: imageAlt }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [imageUrl],
      },
    };
  } catch {
    return { title: 'Product not found' };
  }
}

function formatPrice(amount: string, currencyCode: string) {
  const numericAmount = Number(amount);
  const hasCents = Math.round(numericAmount * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(numericAmount);
}

function isPlaceholderOption(option: { name: string; values: string[] }) {
  const name = option.name.trim().toLowerCase();
  const values = option.values.map((value) => value.trim().toLowerCase());
  return (
    name === 'title' && values.length === 1 && values[0] === 'default title'
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Product-type gating — brand-agnostic. OTC catalog types take the
 * add-to-cart path regardless of legacy Garmin tag coverage.
 * ────────────────────────────────────────────────────────────────────────── */
const OTC_PRODUCT_TYPES = new Set([
  'Pilot Gear',
  'Watches & Accessories',
  'Papa-Alpha Tools',
  'Avionics — Experimental',
]);

type Gating = {
  otc: 'eligible' | 'disabled' | 'unknown';
  stockCheckRequired: boolean;
  mapLocked: boolean;
  isGarmin: boolean;
  isDealerInstall: boolean;
};

function gateFromProduct(
  tags: string[],
  vendor: string | undefined,
  productType: string | undefined,
  collections: string[],
): Gating {
  const lower = tags.map((t) => t.toLowerCase());
  const isPapaAlpha =
    lower.includes('papa-alpha') ||
    (productType || '').toLowerCase().includes('papa-alpha');
  const isGarmin =
    !isPapaAlpha &&
    ((vendor || '').toLowerCase().includes('garmin') ||
      (productType || '').toLowerCase().includes('garmin') ||
      lower.includes('garmin') ||
      lower.includes('garmin-product') ||
      lower.some((t) => t.startsWith('garmin-family:')));
  // Route through isOtcEligible so the global OTC kill switch (in lib/shopify.ts)
  // applies to PDPs too. When OTC is re-enabled, this delegates back to the
  // tag-based logic without further changes here.
  const perProductOtcEligible = isOtcEligible({ tags: lower });
  // Shopify's legacy Garmin tags are not a reliable commerce signal: many
  // saleable watches/accessories have only taxonomy tags. Product type is the
  // authoritative OTC boundary for the PDP. Keep certified avionics and
  // dealer-install types outside this allowlist so they remain quote-only.
  const productTypeOtcEligible = OTC_PRODUCT_TYPES.has(productType || '');
  const isDealerInstall = isDealerInstallProductType(productType);
  const perProductOtcDisabled = lower.includes('otc-disabled');
  const mapLocked = lower.includes('garmin-map-locked');

  // Collection-level OTC override (e.g., Garmin Watches — MAP-locked,
  // direct-ship from Garmin) WINS over per-product `otc-disabled` /
  // `stock-check-required` tags, mirroring the rule used by ProductCard on
  // collection grids (see project_rwas_otc_add_to_cart memory).
  const collectionOtc = collections.some((handle) => isOtcCollection(handle));

  const otcEligible =
    productTypeOtcEligible || collectionOtc || perProductOtcEligible;
  // Only a collection-level OTC override (e.g. garmin-watches) clears the
  // stock-check-required rule. A per-product `otc-eligible` tag on its own
  // (e.g., Garmin G5 kits that also carry `stock-check-required`) keeps the
  // Check-stock pill and the 'RWAS does not hold Garmin stock' notice.
  const stockCheckRequired =
    productTypeOtcEligible || collectionOtc
      ? false
      : lower.includes('stock-check-required') ||
        (isGarmin && !perProductOtcEligible);
  const otc: Gating['otc'] = otcEligible
    ? 'eligible'
    : perProductOtcDisabled
      ? 'disabled'
      : 'unknown';
  return { otc, stockCheckRequired, mapLocked, isGarmin, isDealerInstall };
}

const D2_WATCH_BRIEFINGS: Record<
  string,
  {
    caseSize: string;
    finish: string;
    band: string;
    display: string;
    battery: string;
    saleNote: string;
    technical: Record<string, string>;
    highlights: Array<{ label: string; copy: string }>;
  }
> = {
  'd2-mach-2-47-mm-titanium-oxford-brown-leather-band': {
    caseSize: '47 mm',
    finish: 'Titanium case',
    band: 'Oxford Brown leather band',
    display: 'AMOLED display with sapphire lens',
    battery: 'Up to 24 days in smartwatch mode',
    saleNote:
      'Garmin D2 Mach 2 promotion valid through June 29, 2026, while available through authorized Garmin aviation dealers.',
    technical: {
      'Case size': '47 mm',
      'Case / bezel': 'Titanium case and bezel',
      Lens: 'Sapphire lens',
      Band: 'Oxford Brown leather band',
      Display: 'AMOLED aviation smartwatch display',
      Battery:
        'Up to 24 days in smartwatch mode; GPS endurance varies by GNSS and display settings',
      'Aviation navigation':
        'Direct-to, nearest-airport reference, moving-map style awareness, HSI course guidance and UTC/time-zone tools',
      'Airport / weather tools':
        'Airport information plus METAR/TAF and aviation weather awareness when paired/connected',
      'Pilot tools':
        'Flight logging support, timers, configurable aviation data fields, barometric/altitude awareness and UTC/time-zone references',
      'Garmin ecosystem':
        'Garmin Pilot and flyGarmin ecosystem support where available',
      Connectivity:
        'Bluetooth, Wi-Fi and ANT+ smartwatch connectivity; no built-in inReach satellite/LTE on this model',
      'Health / training':
        'Garmin wellness, sleep, training and activity tracking features',
      'Ground features':
        'Garmin Pay, music support and smart notifications when paired with a compatible phone',
      Fulfillment:
        'Special-order Garmin item; Garmin delivers to RWAS, then RWAS delivers to the customer',
    },
    highlights: [
      {
        label: 'Flight-ready tools',
        copy: 'Moving-map style aviation tools, nearest-airport/direct-to functions, HSI course guidance, timers and UTC/time-zone references.',
      },
      {
        label: 'Weather before launch',
        copy: 'Pilot-focused weather views including METAR/TAF awareness, NEXRAD, winds and temperature overlays when paired with the Garmin ecosystem.',
      },
      {
        label: 'Daily performance watch',
        copy: 'Health monitoring, training readiness, suggested workouts and travel recovery tools in a dress-watch aviation package.',
      },
    ],
  },
  'd2-mach-2-51-mm-carbon-gray-dlc-titanium-vented-titanium-bracelet': {
    caseSize: '51 mm',
    finish: 'Carbon Gray DLC titanium',
    band: 'Vented titanium bracelet',
    display: '1.4-inch AMOLED display with sapphire lens',
    battery: 'Up to 24 days in smartwatch mode',
    saleNote:
      'Garmin D2 Mach 2 promotion valid through June 29, 2026, while available through authorized Garmin aviation dealers.',
    technical: {
      'Case size': '51 mm',
      'Case / bezel': 'Carbon Gray DLC titanium case and bezel',
      Lens: 'Sapphire lens',
      Band: 'Vented titanium bracelet',
      Display: '1.4-inch AMOLED aviation smartwatch display',
      Battery:
        'Up to 24 days in smartwatch mode; GPS endurance varies by GNSS and display settings',
      'Aviation navigation':
        'Direct-to, nearest-airport reference, moving-map style awareness, HSI course guidance and UTC/time-zone tools',
      'Airport / weather tools':
        'Airport information plus METAR/TAF and aviation weather awareness when paired/connected',
      'Pilot tools':
        'Flight logging support, timers, configurable aviation data fields, barometric/altitude awareness, UTC/time-zone references and red-shift/flashlight utility',
      'Garmin ecosystem':
        'Garmin Pilot and flyGarmin ecosystem support where available',
      Connectivity:
        'Bluetooth, Wi-Fi and ANT+ smartwatch connectivity; no built-in inReach satellite/LTE on this model',
      'Health / training':
        'Garmin wellness, sleep, training and activity tracking features',
      'Ground features':
        'Built-in LED flashlight, Garmin Pay, music support and smart notifications when paired with a compatible phone',
      Fulfillment:
        'Special-order Garmin item; Garmin delivers to RWAS, then RWAS delivers to the customer',
    },
    highlights: [
      {
        label: 'Premium cockpit watch',
        copy: 'Larger 51 mm case, titanium bracelet, UTC bezel styling and aviation-first widgets for pilots who want a more substantial watch.',
      },
      {
        label: 'Advanced flight awareness',
        copy: 'Airport data, moving-map style navigation, weather awareness and flight logging support through Garmin’s aviation ecosystem.',
      },
      {
        label: 'Everyday capability',
        copy: 'Built-in LED flashlight, red shift mode, fitness metrics and long battery life for travel days as well as flight days.',
      },
    ],
  },
  'd2-mach-2-pro-51-mm-carbon-gray-dlc-titanium-chestnut-leather-band': {
    caseSize: '51 mm',
    finish: 'Carbon Gray DLC titanium',
    band: 'Chestnut leather band',
    display: '1.4-inch AMOLED display with sapphire lens',
    battery: 'Up to 24 days in smartwatch mode',
    saleNote:
      'Garmin D2 Mach 2 promotion valid through June 29, 2026, while available through authorized Garmin aviation dealers.',
    technical: {
      'Case size': '51 mm',
      'Case / bezel': 'Carbon Gray DLC titanium case and bezel',
      Lens: 'Sapphire lens',
      Band: 'Chestnut leather band',
      Display: '1.4-inch AMOLED aviation smartwatch display',
      Battery:
        'Up to 24 days in smartwatch mode; GPS and inReach/LTE endurance vary by mode, coverage and settings',
      'Aviation navigation':
        'Dynamic flight mapping, Direct-to, nearest-airport navigation, HSI course guidance and UTC/time-zone tools',
      'Airport / weather tools':
        'Airport information plus METAR/TAF and aviation weather awareness when paired/connected',
      'Pilot tools':
        'Flight logging support, timers, configurable aviation data fields, barometric/altitude awareness, UTC/time-zone references, red-shift/flashlight utility and inReach status tools',
      'Garmin ecosystem':
        'PlaneSync compatibility, Garmin Pilot integration and flyGarmin ecosystem support where available',
      Connectivity:
        'Bluetooth, Wi-Fi, ANT+, LTE and inReach satellite connectivity between flights',
      'inReach / SOS':
        'Messaging, LiveTrack and SOS features require active Garmin subscription and are subject to coverage/regional availability',
      'Flight-use caveat':
        'Garmin notes satellite/LTE service is not for in-flight use; present it as between-flight/ground connectivity',
      'Health / training':
        'Garmin wellness, sleep, training and activity tracking features',
      'Ground features':
        'Built-in LED flashlight, Garmin Pay, music support and smart notifications when paired with a compatible phone',
      Fulfillment:
        'Special-order Garmin item; Garmin delivers to RWAS, then RWAS delivers to the customer',
    },
    highlights: [
      {
        label: 'D2 Mach 2 Pro connectivity',
        copy: 'Adds Garmin inReach technology with LTE and satellite connectivity between flights for messaging, LiveTrack and SOS features.',
      },
      {
        label: 'Ultimate aviator toolset',
        copy: 'Dynamic flight mapping, HSI guidance, nearest-airport navigation, PlaneSync compatibility and Garmin Pilot integration.',
      },
      {
        label: 'Important service note',
        copy: 'inReach/LTE features require an active Garmin subscription and are intended for ground use between flights, subject to coverage and regional availability.',
      },
    ],
  },
};

const TECHNICAL_COMPARISON_ROWS = [
  'Case size',
  'Case / bezel',
  'Lens',
  'Band',
  'Display',
  'Battery',
  'Aviation navigation',
  'Airport / weather tools',
  'Pilot tools',
  'Garmin ecosystem',
  'Connectivity',
  'inReach / SOS',
  'Flight-use caveat',
  'Health / training',
  'Ground features',
  'Fulfillment',
] as const;

function technicalComparisonValue(handle: string, row: string) {
  return D2_WATCH_BRIEFINGS[handle]?.technical[row] || '—';
}

function populatedTechnicalComparisonRows(
  currentHandle: string,
  relatedHandles: string[],
) {
  return TECHNICAL_COMPARISON_ROWS.filter((row) =>
    [currentHandle, ...relatedHandles].some(
      (handle) => technicalComparisonValue(handle, row) !== '—',
    ),
  );
}

const PA31_RUDDER_TRIM_HANDLE = 'pa-31-rudder-trim-rigging-tool';
const PAPA_ALPHA_APPLICABILITY_HANDLES = [
  'pa-28-32-34-44-aileron-and-flap-rigging-tool-1',
  'bell-crank-rigging-tool',
  'rigging-kit',
  'rudder-rigging-tool',
  'stabilator-rigging-tool',
] as const;

const PA31_RUDDER_TRIM_INTRO =
  'Applicability guide for the Papa-Alpha PA-31 rudder trim rigging tool set. Match the aircraft model and serial-number range before ordering; serial ranges marked N/A do not use this rudder trim tool.';

const PAPA_ALPHA_APPLICABILITY_CONFIG: Record<
  string,
  {
    heading: string;
    intro: string;
    toolColumn: string;
    primaryLabel: string;
  }
> = {
  'pa-28-32-34-44-aileron-and-flap-rigging-tool-1': {
    heading: 'Aileron and flap tool applicability',
    intro:
      'Match Piper PA-28, PA-32, PA-34, and PA-44 models and serial ranges to the exact Papa-Alpha aileron and flap rigging tool before ordering from RWAS.',
    toolColumn: 'Aileron/flap rigging tool',
    primaryLabel: 'Aileron / flap',
  },
  'bell-crank-rigging-tool': {
    heading: 'Bell crank tool applicability',
    intro:
      'Applicability guide for the Papa-Alpha bell crank reference tools. Use the aircraft model and serial-number range together, then select the matching bell crank tool variant.',
    toolColumn: 'Bell crank tool',
    primaryLabel: 'Bell crank',
  },
  'rigging-kit': {
    heading: 'Rigging kit selector',
    intro:
      'Papa-Alpha rigging kit selector for Piper PA-series aircraft. Match model and serial range to KT-01 through KT-23 before ordering.',
    toolColumn: 'Kit',
    primaryLabel: 'Kit',
  },
  'rudder-rigging-tool': {
    heading: 'Rudder tool applicability',
    intro:
      'Applicability guide for the Papa-Alpha rudder reference tools. Match the aircraft model and serial-number range before ordering, then select the matching rudder tool variant.',
    toolColumn: 'Rudder tool',
    primaryLabel: 'Rudder',
  },
  'stabilator-rigging-tool': {
    heading: 'Stabilator tool applicability',
    intro:
      'Applicability guide for the Papa-Alpha stabilator rigging tools. Match the aircraft model and serial-number range before ordering, then select the matching stabilator tool variant.',
    toolColumn: 'Stabilator tool',
    primaryLabel: 'Stabilator',
  },
};

type PapaAlphaApplicabilityRow = {
  model: string;
  serials: string;
  tool: string;
};

const PAPA_ALPHA_APPLICABILITY_TOOL_KEYS: Record<
  string,
  PapaAlphaChartToolKey
> = {
  'pa-28-32-34-44-aileron-and-flap-rigging-tool-1': 'aileronFlap',
  'bell-crank-rigging-tool': 'bellcrank',
  'rigging-kit': 'kit',
  'rudder-rigging-tool': 'rudder',
  'stabilator-rigging-tool': 'stabilator',
};

function spreadsheetToolValue(value: string) {
  return value.trim() || 'N/A';
}

function papaAlphaSpreadsheetRowsForHandle(
  handle: string,
): PapaAlphaApplicabilityRow[] | null {
  const toolKey = PAPA_ALPHA_APPLICABILITY_TOOL_KEYS[handle];
  if (!toolKey) return null;

  return PAPA_ALPHA_RIGGING_CHART_ROWS.map((row) => ({
    model: row.model,
    serials: row.serials || 'N/A',
    tool: spreadsheetToolValue(row[toolKey]),
  }));
}

const PA31_RUDDER_TRIM_ROWS: PapaAlphaApplicabilityRow[] =
  PAPA_ALPHA_RIGGING_CHART_ROWS.filter((row) =>
    row.model.startsWith('PA-31'),
  ).map((row) => ({
    model: row.model,
    serials: row.serials || 'N/A',
    tool: spreadsheetToolValue(row.misc),
  }));

function isPa31RudderTrimProduct(
  product: Pick<ShopifyProductDetail, 'handle' | 'title' | 'variants'>,
) {
  return (
    product.handle === PA31_RUDDER_TRIM_HANDLE ||
    product.title.toLowerCase().includes('pa-31 rudder trim') ||
    product.variants.some(
      (variant) => variant.sku === 'RT-01' || variant.sku === 'RT-02',
    )
  );
}

function isPapaAlphaApplicabilityProduct(
  product: Pick<ShopifyProductDetail, 'handle'>,
) {
  return PAPA_ALPHA_APPLICABILITY_HANDLES.includes(
    product.handle as (typeof PAPA_ALPHA_APPLICABILITY_HANDLES)[number],
  );
}

function papaAlphaApplicabilityIntro(
  product: Pick<ShopifyProductDetail, 'handle'>,
) {
  if (product.handle === PA31_RUDDER_TRIM_HANDLE) return PA31_RUDDER_TRIM_INTRO;
  return PAPA_ALPHA_APPLICABILITY_CONFIG[product.handle]?.intro;
}

function toolClassName(tool: string) {
  if (tool === 'N/A') return 'na';
  if (tool.includes('#2')) return 'tool-two';
  return 'tool-one';
}

function splitModelAndSerial(
  value: string,
): Pick<PapaAlphaApplicabilityRow, 'model' | 'serials'> {
  const tokens = value.trim().split(/\s+/);
  const serialIndex = tokens.findIndex((token, index) => {
    if (index === 0) return false;
    const clean = token.replace(/^[,(]+|[,.)]+$/g, '');
    return (
      clean === 'N/A' ||
      /^[0-9]{2}[A-Z]*-[0-9A-Z]+$/i.test(clean) ||
      /^[0-9]{6,}$/i.test(clean)
    );
  });

  if (serialIndex < 0) {
    return { model: value.trim(), serials: 'N/A' };
  }

  const model = tokens
    .slice(0, serialIndex)
    .join(' ')
    .replace(/^PA-\d{2},\s+(?=PA-\d{2})/i, '');

  return {
    model,
    serials: tokens.slice(serialIndex).join(' '),
  };
}

function toolTokensForProduct(
  product: Pick<ShopifyProductDetail, 'handle' | 'variants'>,
) {
  const variantTools = product.variants.flatMap((variant) => {
    const title = variant.title.trim();
    const sku = variant.sku?.trim();
    const aliases = [
      title,
      title.replace(/\bBell Crank\b/gi, 'Bellcrank'),
      title.replace(/\bBellcrank\b/gi, 'Bell Crank'),
    ];
    return [...aliases, sku].filter((value): value is string =>
      Boolean(value && value.toLowerCase() !== 'default title'),
    );
  });
  const tableToolAliases =
    product.handle === 'pa-28-32-34-44-aileron-and-flap-rigging-tool-1'
      ? [
          'PA-28/32/34/44 Aileron and Flap Rigging Tool #1',
          'PA-34-200T/220T Aileron And Flap Rigging Tool #2',
        ]
      : [];
  return Array.from(
    new Set(['N/A', ...variantTools, ...tableToolAliases]),
  ).sort((a, b) => b.length - a.length);
}

function hasRowBoundaryAfter(value: string, index: number) {
  return /^\s*(?:PA-\d|$)/.test(value.slice(index));
}

function nextToolMatch(
  rowsText: string,
  startIndex: number,
  toolTokens: string[],
  allowKitCodes: boolean,
) {
  let best: { index: number; tool: string } | null = null;
  const lowerRowsText = rowsText.toLowerCase();

  for (const token of toolTokens) {
    const lowerToken = token.toLowerCase();
    let index = lowerRowsText.indexOf(lowerToken, startIndex);
    while (index >= 0) {
      if (hasRowBoundaryAfter(rowsText, index + token.length)) {
        const tool = rowsText.slice(index, index + token.length);
        if (
          !best ||
          index < best.index ||
          (index === best.index && token.length > best.tool.length)
        ) {
          best = { index, tool };
        }
        break;
      }
      index = lowerRowsText.indexOf(lowerToken, index + token.length);
    }
  }

  if (allowKitCodes) {
    const kitPattern = /KT-\d{2}/g;
    kitPattern.lastIndex = startIndex;
    let match: RegExpExecArray | null;
    while ((match = kitPattern.exec(rowsText))) {
      if (hasRowBoundaryAfter(rowsText, match.index + match[0].length)) {
        if (!best || match.index < best.index) {
          best = { index: match.index, tool: match[0] };
        }
        break;
      }
    }
  }

  return best;
}

function parsePapaAlphaApplicabilityRows(
  product: Pick<ShopifyProductDetail, 'handle' | 'description' | 'variants'>,
): PapaAlphaApplicabilityRow[] {
  const spreadsheetRows = papaAlphaSpreadsheetRowsForHandle(product.handle);
  if (spreadsheetRows) return spreadsheetRows;

  const headerPattern =
    product.handle === 'rigging-kit'
      ? /Aircraft\s+S\/N\s+KIT/i
      : product.handle === 'bell-crank-rigging-tool'
        ? /Aircraft\s+Model\s+S\/N\s+Bellcrank/i
        : product.handle === 'rudder-rigging-tool'
          ? /Aircraft\s+Model\s+S\/N\s+Rudder/i
          : product.handle === 'stabilator-rigging-tool'
            ? /Aircraft\s+S\/N\s+Stabilator\s+Rigging\s+Tool/i
            : /Aircraft\s+Model\s+S\/N\s+Aileron-\s*Flap/i;
  const headerMatch = headerPattern.exec(product.description);
  if (!headerMatch) return [];

  const toolTokens = toolTokensForProduct(product);
  const rowsText = product.description
    .slice(headerMatch.index + headerMatch[0].length)
    .split('KIT CONTENTS:')[0]
    .replace(/\s+/g, ' ')
    .trim();
  const rows: PapaAlphaApplicabilityRow[] = [];
  let cursor = 0;

  while (cursor < rowsText.length) {
    const match = nextToolMatch(
      rowsText,
      cursor,
      toolTokens,
      product.handle === 'rigging-kit',
    );
    if (!match) break;

    const rowText = rowsText.slice(cursor, match.index).trim();
    if (rowText) {
      const { model, serials } = splitModelAndSerial(rowText);
      rows.push({ model, serials, tool: match.tool });
    }
    cursor = match.index + match.tool.length;
    while (cursor < rowsText.length && /\s/.test(rowsText[cursor])) cursor += 1;
  }

  return rows;
}

function parseRiggingKitContents(description: string) {
  const [, contentsText = ''] = description.split('KIT CONTENTS:');
  return contentsText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+(?=KT-\d{2}\s)/)
    .map((entry) => {
      const match = entry.match(/^(KT-\d{2})\s+(.+)$/);
      return match
        ? { kit: match[1], contents: match[2].replaceAll(',', ', ') }
        : null;
    })
    .filter((entry): entry is { kit: string; contents: string } =>
      Boolean(entry),
    );
}

function PapaAlphaApplicabilityGuide({
  product,
}: {
  product: Pick<ShopifyProductDetail, 'handle' | 'description' | 'variants'>;
}) {
  const config = PAPA_ALPHA_APPLICABILITY_CONFIG[product.handle];
  if (!config) return null;

  const rows = parsePapaAlphaApplicabilityRows(product);
  const kitContents =
    product.handle === 'rigging-kit' ? PAPA_ALPHA_RIGGING_KIT_CONTENTS : [];
  const supportedRows = rows.filter((row) => row.tool !== 'N/A');
  const notApplicableRows = rows.length - supportedRows.length;
  const toolCounts = Array.from(
    supportedRows.reduce((counts, row) => {
      counts.set(row.tool, (counts.get(row.tool) || 0) + 1);
      return counts;
    }, new Map<string, number>()),
  ).sort((a, b) => b[1] - a[1]);
  const topToolCounts = toolCounts.slice(0, 6);
  const maxToolCount = Math.max(...topToolCounts.map(([, count]) => count), 1);

  if (!rows.length) return null;

  return (
    <section
      className="bs-pa31-applicability bs-pa-applicability"
      aria-label={`${config.heading} chart`}
    >
      <div className="bs-section-kicker">Application chart</div>
      <h2>{config.heading}</h2>
      <p>{config.intro}</p>

      <div className="bs-pa31-summary" aria-label="Applicability summary">
        <div className="bs-pa31-summary-item tool-one">
          <span>{supportedRows.length}</span>
          Supported ranges
        </div>
        <div className="bs-pa31-summary-item tool-two">
          <span>{toolCounts.length}</span>
          {config.primaryLabel} options
        </div>
        <div className="bs-pa31-summary-item na">
          <span>{notApplicableRows}</span>
          Not applicable
        </div>
      </div>

      <div
        className="bs-pa31-chart bs-pa-chart"
        aria-label="Most common matching tools"
      >
        {topToolCounts.map(([tool, count], index) => (
          <div
            className={`bs-pa31-chart-bar ${index === 0 ? 'tool-one' : index === 1 ? 'tool-two' : 'tool-neutral'}`}
            style={
              {
                '--bar-size': `${Math.max(2, (count / maxToolCount) * 12)}`,
              } as CSSProperties
            }
            key={tool}
          >
            <span>{tool}</span>
            <b>{count}</b>
          </div>
        ))}
        {notApplicableRows ? (
          <div
            className="bs-pa31-chart-bar na"
            style={
              {
                '--bar-size': `${Math.max(2, (notApplicableRows / Math.max(rows.length, 1)) * 12)}`,
              } as CSSProperties
            }
          >
            <span>N/A</span>
            <b>{notApplicableRows}</b>
          </div>
        ) : null}
      </div>

      <div className="bs-pa31-table-wrap">
        <table className="bs-pa31-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Serial number</th>
              <th>{config.toolColumn}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.model}-${row.serials}-${row.tool}`}>
                <td>
                  <strong>{row.model}</strong>
                </td>
                <td>{row.serials}</td>
                <td>
                  <span
                    className={`bs-pa31-tool-pill ${toolClassName(row.tool)}`}
                  >
                    {row.tool}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {kitContents.length ? (
        <div className="bs-pa-kit-contents" aria-label="Rigging kit contents">
          <h3>Kit contents</h3>
          <div className="bs-pa-kit-grid">
            {kitContents.map((entry) => (
              <div className="bs-pa-kit-item" key={entry.kit}>
                <strong>{entry.kit}</strong>
                <span>{entry.contents}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Pa31RudderTrimApplicability() {
  const toolOneCount = PA31_RUDDER_TRIM_ROWS.filter((row) =>
    row.tool.includes('#1'),
  ).length;
  const toolTwoCount = PA31_RUDDER_TRIM_ROWS.filter((row) =>
    row.tool.includes('#2'),
  ).length;
  const notApplicableCount = PA31_RUDDER_TRIM_ROWS.filter(
    (row) => row.tool === 'N/A',
  ).length;

  return (
    <section
      className="bs-pa31-applicability"
      aria-label="PA-31 rudder trim rigging tool applicability"
    >
      <div className="bs-section-kicker">Application chart</div>
      <h2>PA-31 rudder trim tool applicability</h2>
      <p>
        Use the aircraft model and serial-number range together. The chart below
        separates the PA-31 Rudder Trim Rigging Tool #1, the PA-31P Rudder Trim
        Rigging Tool #2, and serial ranges where this rudder trim tool is not
        applicable.
      </p>

      <div className="bs-pa31-summary" aria-label="Applicability summary">
        <div className="bs-pa31-summary-item tool-one">
          <span>{toolOneCount}</span>
          Tool #1 ranges
        </div>
        <div className="bs-pa31-summary-item tool-two">
          <span>{toolTwoCount}</span>
          Tool #2 ranges
        </div>
        <div className="bs-pa31-summary-item na">
          <span>{notApplicableCount}</span>
          Not applicable
        </div>
      </div>

      <div className="bs-pa31-chart" aria-hidden="true">
        <div
          className="bs-pa31-chart-bar tool-one"
          style={{ '--bar-size': `${toolOneCount}` } as CSSProperties}
        >
          <span>Tool #1</span>
        </div>
        <div
          className="bs-pa31-chart-bar tool-two"
          style={{ '--bar-size': `${toolTwoCount}` } as CSSProperties}
        >
          <span>Tool #2</span>
        </div>
        <div
          className="bs-pa31-chart-bar na"
          style={{ '--bar-size': `${notApplicableCount}` } as CSSProperties}
        >
          <span>N/A</span>
        </div>
      </div>

      <div className="bs-pa31-table-wrap">
        <table className="bs-pa31-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Serial number</th>
              <th>Rudder trim rigging tool</th>
            </tr>
          </thead>
          <tbody>
            {PA31_RUDDER_TRIM_ROWS.map((row) => (
              <tr key={`${row.model}-${row.serials}`}>
                <td>
                  <strong>{row.model}</strong>
                </td>
                <td>{row.serials}</td>
                <td>
                  <span
                    className={`bs-pa31-tool-pill ${toolClassName(row.tool)}`}
                  >
                    {row.tool}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const DUAL_G5_KIT_GROUPS = [
  {
    title: 'Flight displays',
    items: [
      '2 × certified G5 installation kits with lightning protection modules — K10-00280-11',
      '2 × G5 backup batteries — included with the G5 assemblies',
    ],
  },
  {
    title: 'Sensors',
    items: [
      '1 × GMU 11 magnetometer, FAA-PMA — 010-01788-01',
      '1 × GMU 11 installation kit — 011-04349-90',
      '1 × GTP 59 outside-air-temperature probe — 011-00978-00',
      '1 × GPS antenna, BNC — 010-12444-10',
    ],
  },
  {
    title: 'Interfaces & connectors',
    items: [
      '1 × GAD 13 adapter, FAA-PMA — 010-02203-00',
      '1 × 9-pin connector kit with CAN terminator, PMA — 011-03002-10',
      '1 × GAD 29D ARINC 429 adapter, FAA-PMA — 010-01172-21',
      '1 × GAD 29 connector kit — 011-03271-00',
    ],
  },
  {
    title: 'Registration & media',
    items: [
      '1 × G5 STC product registration / permission letter — 010-12493-20',
      '1 × G5 microSD card — 010-12493-30',
    ],
  },
];

function DualG5KitDetails() {
  return (
    <section className="bs-pilot-briefing" aria-label="Dual G5 kit details">
      <div className="bs-section-kicker">Complete package</div>
      <h2>Everything included in Garmin kit K10-00280-51</h2>
      <p>
        A certified dual-display package for an electronic attitude indicator
        and HSI configuration, supplied with the required sensors, interfaces,
        registration media, and installation hardware.
      </p>

      <div className="bs-brief-grid">
        {DUAL_G5_KIT_GROUPS.map((group) => (
          <div className="bs-brief-card" key={group.title}>
            <span>{group.title}</span>
            <ul>
              {group.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="bs-promo-note">
        <strong>Special order:</strong> RWAS orders the package from Garmin,
        receives it at our facility, and then ships it to you. For package and
        special pricing please contact us. We will also confirm Garmin
        availability and estimated transit time.
      </div>

      <div className="bs-promo-note">
        <strong>Equipment only:</strong> Installation is not included. A
        certificated-aircraft installation must be completed and returned to
        service by appropriately authorized personnel using Garmin-approved data
        and confirming STC/AML eligibility.
      </div>
    </section>
  );
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle: rawHandle } = await params;
  const handle = decodeURIComponent(rawHandle);
  let product: Awaited<ReturnType<typeof getProductByHandle>> = null;
  try {
    product = await getProductByHandle(handle);
  } catch {
    product = null;
  }

  if (!product) {
    return (
      <BroadsheetLayout>
        <Dateline />
        <Masthead />
        <BroadsheetNav activeHref="/collections" />
        <CredentialsBar />
        <BulletinBar />
        <main id="main-content" tabIndex={-1} className="bs-stage">
          <section className="bs-hero">
            <div>
              <div className="bs-product-dateline">
                Pilot Shop <span className="gilded">·</span> Detail
              </div>
              <h2 className="bs-product-headline">
                Product temporarily unavailable
              </h2>
              <p className="bs-product-subhead">
                We could not load this product right now. Please try again
                shortly, or call (605) 299-8178.
              </p>
              <div className="bs-cta-row bs-cta-row--single">
                <Link className="bs-cta-primary" href="/collections">
                  Back to collections
                </Link>
              </div>
            </div>
          </section>
        </main>
        <BroadsheetFooter />
      </BroadsheetLayout>
    );
  }

  const gating = gateFromProduct(
    product.tags || [],
    product.vendor,
    product.productType,
    product.collections || [],
  );
  const cartPurchaseException = isCartPurchaseExceptionProduct(product);
  if (cartPurchaseException) {
    gating.otc = 'eligible';
  }
  // Some Storefront responses omit variant images even when Admin mappings
  // exist. For these two tools only, use the verified numbered photo alt text.
  if (product.handle === PA31_RUDDER_TRIM_HANDLE) {
    for (const variant of product.variants) {
      const number =
        variant.sku === 'RT-01' ? '1' : variant.sku === 'RT-02' ? '2' : null;
      if (number && !variant.image) {
        variant.image =
          product.images.find((image) =>
            image.altText?.endsWith(`Rudder Trim Rigging Tool #${number}`),
          ) || null;
      }
    }
  }
  const imageCandidates = productImageCandidates(product);
  const heroImg =
    (product.handle === PA31_RUDDER_TRIM_HANDLE
      ? product.variants[0]?.image
      : null) ??
    imageCandidates.find(
      (image) => !isShopifyPlaceholderImage(image.url, image.altText),
    ) ??
    imageCandidates[0];
  // All product images use the same accessible native-dialog lightbox. Products
  // with multiple real photos also receive thumbnail browsing.
  const galleryImages = (() => {
    const seen = new Set<string>();
    const list: Array<{ url: string; altText: string | null }> = [];
    const orderedCandidates =
      product.handle === PA31_RUDDER_TRIM_HANDLE
        ? [
            ...product.variants
              .map((variant) => variant.image)
              .filter(isProductImage),
            ...imageCandidates,
          ]
        : imageCandidates;
    for (const image of orderedCandidates) {
      if (!image?.url || seen.has(image.url)) continue;
      if (isShopifyPlaceholderImage(image.url, image.altText)) continue;
      seen.add(image.url);
      list.push({ url: image.url, altText: image.altText ?? null });
    }
    return list;
  })();
  const vendor = product.vendor || 'RWAS';
  const firstSku = product.variants[0]?.sku;
  const primaryPrice = product.variants[0]?.price;
  const approvedQuoteRetailPrice =
    gating.isGarmin && gating.otc !== 'eligible'
      ? verifiedQuoteRetailPrice(product, quoteRetailPolicy)
      : null;
  // Public retail display is fail-closed for non-OTC Garmin products. Shopify's
  // catalog price is not, by itself, authorization to publish a dealer/install
  // price. The reviewed policy binds product, variant, SKU, amount and currency.
  const publicPriceAllowed =
    !gating.isGarmin ||
    gating.otc === 'eligible' ||
    Boolean(approvedQuoteRetailPrice);
  const hasSingleVariant = product.variants.length === 1;
  const normalListPrice = product.variants[0]?.compareAtPrice;
  const hasSalePrice = Boolean(
    normalListPrice &&
      primaryPrice &&
      Number(normalListPrice.amount) > Number(primaryPrice.amount),
  );
  const d2Briefing = D2_WATCH_BRIEFINGS[product.handle];
  const relatedServiceLinks = serviceLinksForProduct(product);
  const visibleOptions = product.options.filter(
    (opt) => !isPlaceholderOption(opt),
  );
  const familyTag = (product.tags || []).find((tag) =>
    tag.toLowerCase().startsWith('family-'),
  );
  let comparisonProducts: Awaited<ReturnType<typeof getProductsByTag>> = [];
  if (familyTag) {
    try {
      comparisonProducts = (await getProductsByTag(familyTag, 8)).filter(
        (item) => item.handle !== product.handle,
      );
    } catch {
      comparisonProducts = [];
    }
  }

  // Breadcrumb dateline
  const productTypeLabel =
    product.productType || (gating.isGarmin ? 'Garmin' : 'Shop');
  const showPa31RudderTrimApplicability = isPa31RudderTrimProduct(product);
  const showPapaAlphaApplicability = isPapaAlphaApplicabilityProduct(product);
  const showDualG5KitDetails =
    product.handle === 'garmin-dual-g5-ai-hsi-kit-k10-00280-51';
  const isAxisSystemListing = product.handle.startsWith('garmin-axis-');
  const isScbfFixture =
    product.handle === 'papa-alpha-scbf-1-surface-control-balancing-fixture';
  const isBaggageLockTool =
    product.handle === 'papa-alpha-baggage-door-lock-tool';
  const hasItemizedKitContents = /<h2[^>]*>[^<]*kit contents\b/i.test(
    product.descriptionHtml || '',
  );
  const cleanDescText = isScbfFixture
    ? 'A flight control balancing tool for measuring the static balance moment of applicable Cessna ailerons, elevators and rudders.'
    : isBaggageLockTool
      ? 'A purpose-made specialty wrench for technicians servicing the retaining nut on the back of an applicable Piper baggage-door lock assembly.'
    : isAxisSystemListing
      ? ''
      : hasItemizedKitContents
        ? 'Garmin kit components and part numbers are listed below.'
        : showDualG5KitDetails
          ? 'A complete certified dual-display package for an electronic attitude indicator and HSI configuration.'
          : showPa31RudderTrimApplicability || showPapaAlphaApplicability
            ? papaAlphaApplicabilityIntro(product) || PA31_RUDDER_TRIM_INTRO
            : (product.description || '')
                .replace(/^[^\n]*Buy\s*&\s*Save rebate form\.?\s*\n*/i, '')
                .replace(
                  /Click here for Garmin's Buy\s*&\s*Save rebate form\.?\s*/gi,
                  '',
                )
                .trim();
  const breadcrumbs = ['Pilot Shop', productTypeLabel, vendor].filter(Boolean);

  // Variant payload for the client component — keep only what we need.
  const variantPayload: PdpVariant[] = product.variants.map((v) => {
    const selectedOptions = v.selectedOptions.filter(
      (opt) =>
        !(
          opt.name.trim().toLowerCase() === 'title' &&
          opt.value.trim().toLowerCase() === 'default title'
        ),
    );
    return {
      id: v.id,
      title:
        v.title.trim().toLowerCase() === 'default title'
          ? 'Standard configuration'
          : v.title,
      sku: v.sku,
      // Do not serialize an unapproved dealer/install price into the client
      // payload merely to hide it with CSS/conditional rendering.
      price: publicPriceAllowed
        ? v.price
        : { amount: '0', currencyCode: v.price.currencyCode },
      compareAtPrice: publicPriceAllowed ? v.compareAtPrice : null,
      availableForSale: v.availableForSale,
      selectedOptions,
      image: v.image,
    };
  });
  const canonicalUrl = `https://www.rogerwilcoaviation.com/products/${encodeURIComponent(product.handle)}`;
  const imageUrls = imageCandidates
    .filter((img) => !isShopifyPlaceholderImage(img.url, img.altText))
    .map((img) => absoluteImageUrl(img.url))
    .filter((url): url is string => Boolean(url));
  const fallbackSchemaImage = absoluteImageUrl(
    productImageUrl(heroImg?.url, 1200, heroImg?.altText, product.handle),
  );
  const schemaImageUrls = imageUrls.length
    ? Array.from(new Set(imageUrls))
    : fallbackSchemaImage
      ? [fallbackSchemaImage]
      : undefined;
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl}#breadcrumb`,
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
        name: 'Collections',
        item: 'https://www.rogerwilcoaviation.com/collections',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: product.title,
        item: canonicalUrl,
      },
    ],
  };
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonicalUrl}#product`,
    name: product.title,
    description: truncateMeta(cleanDescText || product.title, 500),
    sku: firstSku || undefined,
    mpn: firstSku || undefined,
    brand: product.vendor
      ? { '@type': 'Brand', name: product.vendor }
      : undefined,
    category: product.productType || undefined,
    image: schemaImageUrls,
    url: canonicalUrl,
    offers: (() => {
      if (!primaryPrice) return undefined;
      // Non-OTC Garmin listings are quote/install inquiries, not online
      // transactional offers. A reviewed equipment retail price may be shown
      // in the page, but it must never become a Product Offer in JSON-LD.
      if (gating.isGarmin && gating.otc !== 'eligible') return undefined;
      // Default path: full Offer with price, used for non-Garmin products
      // (Papa-Alpha tools) and Garmin products tagged otc-eligible (Garmin
      // Watches collection and similar).
      return {
        '@type': 'Offer',
        price: primaryPrice.amount,
        priceCurrency: primaryPrice.currencyCode,
        itemCondition: 'https://schema.org/NewCondition',
        availability: product.tags.includes('rwas-custom-bundle')
          ? undefined
          : product.availableForSale
            ? gating.isGarmin
              ? 'https://schema.org/PreOrder'
              : 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
        url: canonicalUrl,
        seller: {
          '@type': 'Organization',
          name: 'Roger Wilco Aviation Services',
        },
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          applicableCountry: 'US',
          returnPolicyCategory:
            'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 30,
          returnMethod: 'https://schema.org/ReturnByMail',
          returnFees: 'https://schema.org/ReturnShippingFees',
        },
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingDestination: {
            '@type': 'DefinedRegion',
            addressCountry: 'US',
          },
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            handlingTime: {
              '@type': 'QuantitativeValue',
              minValue: 1,
              maxValue: 3,
              unitCode: 'DAY',
            },
            transitTime: {
              '@type': 'QuantitativeValue',
              minValue: 2,
              maxValue: 5,
              unitCode: 'DAY',
            },
          },
        },
      };
    })(),
  };

  return (
    <BroadsheetLayout>
      {hasProductSnippetEligibility(productSchema) && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <Dateline />
      <Masthead />
      <BroadsheetNav activeHref="/collections" />
      <CredentialsBar />
      <BulletinBar />

      <main
        id="main-content"
        tabIndex={-1}
        className="bs-stage"
        data-product-snippet-eligible={hasProductSnippetEligibility(
          productSchema,
        )}
      >
        {/* Hero — photo + summary */}
        <section className="bs-hero">
          <figure className="bs-photo-box" style={isBaggageLockTool ? { minWidth: 0, width: '100%' } : undefined}>
            {heroImg ? (
              <PdpImageGallery
                images={
                  galleryImages.length
                    ? galleryImages
                    : [{ url: heroImg.url, altText: heroImg.altText ?? null }]
                }
                title={product.title}
                handle={handle}
              />
            ) : (
              <div
                style={{
                  aspectRatio: '4/3',
                  background: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--ink-500)',
                }}
              >
                Image coming soon
              </div>
            )}
            <figcaption className="bs-photo-caption">
              <div className="num">01</div>
              <div className="cap">{product.title}</div>
            </figcaption>
          </figure>

          <div>
            <div className="bs-product-dateline">
              {breadcrumbs.map((b, i) => (
                <span key={b + i}>
                  {b}
                  {i < breadcrumbs.length - 1 ? (
                    <span className="gilded"> · </span>
                  ) : null}
                </span>
              ))}
            </div>
            <p className="bs-product-kicker">
              {d2Briefing
                ? 'Authorized Garmin aviation dealer offering'
                : 'From the workbench'}
            </p>
            <h1 className="bs-product-headline">{product.title}</h1>
            {isBaggageLockTool ? (
              <PdpPriceCard
                productTitle={product.title}
                variants={variantPayload}
                otc={gating.otc}
                stockCheckRequired={gating.stockCheckRequired}
                isGarmin={gating.isGarmin}
                mapLocked={gating.mapLocked}
                isDealerInstall={gating.isDealerInstall}
                cartPurchaseException={cartPurchaseException}
              />
            ) : null}
            {cleanDescText ? (
              <p className="bs-product-subhead">{cleanDescText}</p>
            ) : null}
            {isBaggageLockTool ? (
              <ul className="bs-body" style={{ paddingLeft: 22, marginTop: 12 }}>
                <li>Offset working head and extended handle</li>
                <li>Finished black with Papa-Alpha branding</li>
                <li>For maintenance use; not a replacement lock</li>
              </ul>
            ) : null}

            <div className="bs-byline">
              <span>By the RWAS Pilot Shop Desk</span>
              <span className="sep">◆</span>
              <span className="vendor-row">
                From <strong>{vendor}</strong>
              </span>
              {hasSingleVariant && firstSku ? (
                <>
                  <span className="sep">◆</span>
                  <span>SKU {firstSku}</span>
                </>
              ) : null}
            </div>

            {/* Price card — variant dropdown + single CTA live inside this client component */}
            {!isBaggageLockTool ? <PdpPriceCard
              productTitle={product.title}
              variants={variantPayload}
              otc={gating.otc}
              stockCheckRequired={gating.stockCheckRequired}
              isGarmin={gating.isGarmin}
              mapLocked={gating.mapLocked}
              showQuoteRetailPrice={Boolean(approvedQuoteRetailPrice)}
              verifiedQuoteRetailDisplay={Boolean(approvedQuoteRetailPrice)}
              showGarminListPriceLabel={
                ['010-02326-10', '010-02326-20', '010-02327-20'].includes(
                  firstSku || '',
                ) && Boolean(approvedQuoteRetailPrice)
              }
              isDealerInstall={gating.isDealerInstall}
              cartPurchaseException={cartPurchaseException}
            /> : null}
          </div>
        </section>

        {/* Detail — article + spec aside */}
        <section className="bs-detail">
          <article>
            {isBaggageLockTool ? <h2>Detailed description</h2> : null}
            {!cleanDescText || hasItemizedKitContents || isScbfFixture || isBaggageLockTool ? (
              <div
                className={`bs-body bs-body--rich${isScbfFixture || isBaggageLockTool ? ' bs-pa31-table-wrap' : ''}`}
                dangerouslySetInnerHTML={{
                  __html: sanitizeProductHtml(
                    product.descriptionHtml || product.description || '',
                  ),
                }}
              />
            ) : null}

            {showPa31RudderTrimApplicability ? (
              <Pa31RudderTrimApplicability />
            ) : null}
            {showPapaAlphaApplicability ? (
              <PapaAlphaApplicabilityGuide product={product} />
            ) : null}
            {showDualG5KitDetails ? <DualG5KitDetails /> : null}

            {d2Briefing ? (
              <section
                className="bs-pilot-briefing"
                aria-label="Pilot briefing"
              >
                <div className="bs-section-kicker">Pilot briefing</div>
                <h2>Built for the flight deck, sold by an aviation shop</h2>
                <p>
                  RWAS presents the D2 Mach 2 line as an aviation product first:
                  exact Garmin SKU, current promotional price, normal Garmin
                  list price after the sale, and practical pilot notes before
                  you buy.
                </p>
                <div className="bs-brief-grid">
                  {d2Briefing.highlights.map((item) => (
                    <div className="bs-brief-card" key={item.label}>
                      <span>{item.label}</span>
                      {item.copy}
                    </div>
                  ))}
                </div>
                <div className="bs-promo-note">
                  <strong>Current Garmin promotion:</strong>{' '}
                  {d2Briefing.saleNote}
                </div>
              </section>
            ) : null}

            {/* Trust strip */}
            <div className={`bs-trust-strip${isBaggageLockTool || isScbfFixture ? ' bs-trust-strip--tool-cards' : ''}`}>
              <div className="cell">
                <span className="lab">Order &amp; fulfillment</span>
                {gating.isGarmin &&
                gating.otc === 'eligible' &&
                !gating.stockCheckRequired ? (
                  <>
                    Garmin retail products are sold at the current Garmin
                    promotional sale price when applicable. Garmin delivers to
                    RWAS first; RWAS then delivers to the customer and handles
                    warranty claims.
                  </>
                ) : gating.isGarmin ? (
                  <>
                    Garmin components are ordered directly from Garmin in
                    Kansas, shipped to our facility, then shipped directly to
                    you. Turn-around time can vary.{' '}
                    <strong>
                      The best course of action is to call us to confirm
                      availability.
                    </strong>
                  </>
                ) : product.tags.includes('rwas-custom-bundle') ? (
                  <>
                    This is an RWAS custom-assembled package. Component
                    availability is confirmed during fulfillment; no stock or
                    lead-time promise is made on this page.
                  </>
                ) : gating.otc === 'eligible' ? (
                  <>
                    Based on inventory, Papa-Alpha parts can be shipped same day
                    if ordered before 2pm local.
                  </>
                ) : (
                  <>
                    Call (605) 299-8178 or email avionics@rwas.team to confirm
                    availability and lead time before placing an order.
                  </>
                )}
              </div>
              {!isBaggageLockTool && !isScbfFixture ? <div className="cell">
                <span className="lab">Warranty &amp; service</span>
                {gating.isGarmin ? (
                  <>
                    Warranty for Garmin product is shipped back to Garmin for
                    repair or replacement. Warranty for labor of installation is
                    life-time (conditions apply).
                  </>
                ) : (
                  <>
                    Manufacturer warranty. Service and support from our Part 145
                    repair station at KYKN in Yankton.
                  </>
                )}
              </div> : null}
              <div className="cell">
                <span className="lab">Talk to a pilot</span>
                Call (605) 299-8178 — staffed by pilots and A&amp;Ps, not a call
                center.
              </div>
              {isBaggageLockTool || isScbfFixture ? relatedServiceLinks.map((service) => (
                <div className="cell" key={service.href}>
                  <span className="lab">Related service</span>
                  <Link href={service.href}>{service.label}</Link>
                  <br />
                  {service.description}
                </div>
              )) : null}
            </div>

            {!isBaggageLockTool && !isScbfFixture && relatedServiceLinks.length ? (
              <section
                className="bs-trust-strip"
                aria-label="Related RWAS services"
              >
                {relatedServiceLinks.map((service) => (
                  <div className="cell" key={service.href}>
                    <span className="lab">Related service</span>
                    <Link href={service.href}>{service.label}</Link>
                    <br />
                    {service.description}
                  </div>
                ))}
              </section>
            ) : null}
          </article>

          {/* Spec aside — built from variant options for now */}
          <aside>
            <div className="bs-spec-card">
              <h2>Specifications</h2>
              <table>
                <tbody>
                  {product.vendor ? (
                    <tr>
                      <th>Manufacturer</th>
                      <td>{product.vendor}</td>
                    </tr>
                  ) : null}
                  {product.productType ? (
                    <tr>
                      <th>Type</th>
                      <td>{product.productType}</td>
                    </tr>
                  ) : null}
                  {hasSingleVariant && firstSku ? (
                    <tr>
                      <th>SKU</th>
                      <td>{firstSku}</td>
                    </tr>
                  ) : null}
                  {d2Briefing ? (
                    <>
                      <tr>
                        <th>Case Size</th>
                        <td>{d2Briefing.caseSize}</td>
                      </tr>
                      <tr>
                        <th>Finish</th>
                        <td>{d2Briefing.finish}</td>
                      </tr>
                      <tr>
                        <th>Band</th>
                        <td>{d2Briefing.band}</td>
                      </tr>
                      <tr>
                        <th>Display</th>
                        <td>{d2Briefing.display}</td>
                      </tr>
                      <tr>
                        <th>Battery</th>
                        <td>{d2Briefing.battery}</td>
                      </tr>
                    </>
                  ) : null}
                  {hasSingleVariant && primaryPrice && publicPriceAllowed ? (
                    <tr>
                      <th>{hasSalePrice ? 'Sale Price' : 'Price'}</th>
                      <td>
                        <strong>
                          {formatPrice(
                            primaryPrice.amount,
                            primaryPrice.currencyCode,
                          )}
                        </strong>
                      </td>
                    </tr>
                  ) : null}
                  {publicPriceAllowed && hasSalePrice && normalListPrice ? (
                    <tr>
                      <th>Normal List Price After Sale</th>
                      <td>
                        {formatPrice(
                          normalListPrice.amount,
                          normalListPrice.currencyCode,
                        )}
                      </td>
                    </tr>
                  ) : null}
                  {visibleOptions.map((opt) => (
                    <tr key={opt.name}>
                      <th>{opt.name}</th>
                      <td>{opt.values.join(', ')}</td>
                    </tr>
                  ))}
                  <tr>
                    <th>Service area</th>
                    <td>We come to you</td>
                  </tr>
                  <tr>
                    <th>Certification</th>
                    <td>FAA Part 145 · RWSR491E</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </aside>
        </section>

        {comparisonProducts.length ? (
          <section
            className="bs-comparison-section"
            aria-label="Related product comparison"
          >
            <div className="bs-section-kicker">Compare related products</div>
            <h2>Side-by-side feature comparison</h2>
            <p>
              Compare this item with related products in the same RWAS/Garmin
              family before you add it to the cart.
            </p>
            <div className="bs-comparison-scroll">
              <table className="bs-comparison-table">
                <tbody>
                  <tr>
                    <th>Image</th>
                    <td className="current-product">
                      {heroImg ? (
                        <img
                          src={productImageUrl(
                            heroImg.url,
                            120,
                            heroImg.altText || product.title,
                            handle,
                          )}
                          alt={productImageAlt(
                            heroImg.url,
                            heroImg.altText,
                            product.title,
                          )}
                          loading="lazy"
                          decoding="async"
                          width={120}
                          height={90}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    {comparisonProducts.map((item) => (
                      <td key={item.handle}>
                        {item.featuredImage ? (
                          <img
                            src={productImageUrl(
                              item.featuredImage.url,
                              120,
                              item.featuredImage.altText || item.title,
                              item.handle,
                            )}
                            alt={productImageAlt(
                              item.featuredImage.url,
                              item.featuredImage.altText,
                              item.title,
                            )}
                            loading="lazy"
                            decoding="async"
                            width={120}
                            height={90}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>Model</th>
                    <td className="current-product">
                      <strong>{product.title}</strong>
                    </td>
                    {comparisonProducts.map((item) => (
                      <td key={item.handle}>
                        <strong>{item.title}</strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>SKU</th>
                    <td className="current-product">{firstSku || '—'}</td>
                    {comparisonProducts.map((item) => (
                      <td key={item.handle}>
                        {item.variants?.[0]?.sku || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>Sale price</th>
                    <td className="current-product">
                      <strong>
                        {primaryPrice
                          ? formatPrice(
                              primaryPrice.amount,
                              primaryPrice.currencyCode,
                            )
                          : 'Contact RWAS'}
                      </strong>
                    </td>
                    {comparisonProducts.map((item) => {
                      const price =
                        item.variants?.[0]?.price ||
                        item.priceRange?.minVariantPrice;
                      return (
                        <td key={item.handle}>
                          <strong>
                            {price
                              ? formatPrice(price.amount, price.currencyCode)
                              : 'Contact RWAS'}
                          </strong>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th>Normal list price</th>
                    <td className="current-product">
                      {normalListPrice
                        ? formatPrice(
                            normalListPrice.amount,
                            normalListPrice.currencyCode,
                          )
                        : '—'}
                    </td>
                    {comparisonProducts.map((item) => {
                      const list = item.variants?.[0]?.compareAtPrice;
                      return (
                        <td key={item.handle}>
                          {list
                            ? formatPrice(list.amount, list.currencyCode)
                            : '—'}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th>Product type</th>
                    <td className="current-product">
                      {product.productType || '—'}
                    </td>
                    {comparisonProducts.map((item) => (
                      <td key={item.handle}>
                        {item.productType || product.productType || '—'}
                      </td>
                    ))}
                  </tr>
                  {populatedTechnicalComparisonRows(
                    product.handle,
                    comparisonProducts.map((item) => item.handle),
                  ).map((row) => (
                    <tr key={row}>
                      <th>{row}</th>
                      <td className="current-product">
                        {technicalComparisonValue(product.handle, row)}
                      </td>
                      {comparisonProducts.map((item) => (
                        <td key={item.handle}>
                          {technicalComparisonValue(item.handle, row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th>Best fit</th>
                    <td className="current-product">
                      {d2Briefing?.highlights[0]?.copy ||
                        truncateMeta(cleanDescText || product.description, 180)}
                    </td>
                    {comparisonProducts.map((item) => {
                      const brief = D2_WATCH_BRIEFINGS[item.handle];
                      return (
                        <td key={item.handle}>
                          {brief?.highlights[0]?.copy ||
                            truncateMeta(item.description || item.title, 180)}
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="bs-comparison-select-row">
                    <th>Select</th>
                    <td className="current-product">
                      <span className="bs-current-selection">
                        Current selection
                      </span>
                    </td>
                    {comparisonProducts.map((item) => (
                      <td key={item.handle}>
                        <Link
                          className="bs-compare-link bs-select-model-link"
                          href={`/products/${item.handle}`}
                        >
                          Select this model
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </main>

      <BroadsheetFooter />
    </BroadsheetLayout>
  );
}
