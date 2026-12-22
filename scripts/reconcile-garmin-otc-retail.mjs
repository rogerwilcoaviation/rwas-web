#!/usr/bin/env node

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  approvedPublicPrice,
  assertReviewedCommercialWrites,
} from './garmin-commercial-review.mjs';

const SHOPIFY_ENV_PATH =
  process.env.RWAS_SHOPIFY_ENV_PATH ||
  '/Users/rwas/.openclaw/workspace/configs/shopify.env';
const PRICE_AUTHORITY_PATH =
  process.env.RWAS_GARMIN_PRICE_AUTHORITY ||
  '/Users/rwas/.openclaw/cache/garmin-pricing/latest.json';
const RETAIL_COLLECTION_HANDLE = 'avionics-certified';

const POLICY_SOURCE = {
  title: '2026 Americas Aviation Dealer Requirements',
  page: 8,
  section: 'Installed Products excluded under the Garmin Installation Policy',
  asOf: '2026-01-01',
  sha256: '436346b360216e824d949d671df443d6a48111429cbe1216924938181c16070f',
};

const OTC_RETAIL_PRODUCTS = [
  // Exact green OTC rows in retained August 2026 Rev 5 catalog p22.
  // Duplicate identities still require the canonical-ID public-price reconciler.
  { sku: '010-12493-11', family: 'G5 Lightning Protection Installation Kit' },
  { sku: '011-04349-90', family: 'GMU 11 Installation Kit' },
  { sku: '010-01071-55', family: 'GSU 25C AOA Component' },
  { sku: '010-02232-60', family: 'GNC 355A' },
  { sku: '010-02232-61', family: 'GNC 355A' },
  { sku: '010-01822-60', family: 'GPS 175 International' },
  { sku: '010-02232-00', family: 'GNC 355' },
  { sku: '010-02232-50', family: 'GNC 355' },
  { sku: '010-02232-51', family: 'GNC 355' },
  { sku: '010-01822-50', family: 'GPS 175' },
  { sku: '010-01823-50', family: 'GNX 375' },
  { sku: '010-01823-51', family: 'GNX 375' },
  { sku: 'K10-00280-01', family: 'G5 Certified' },
  { sku: 'K10-00280-21', family: 'G5 Certified' },
  { sku: 'K10-00280-31', family: 'G5 Certified' },
  { sku: 'K10-00280-51', family: 'G5 Certified' },
  { sku: '010-02203-00', family: 'GAD 13' },
  { sku: '010-02203-K0', family: 'GAD 13 / GTP 59 kit' },
  { sku: '010-01074-70', family: 'GAP 26' },
  { sku: '010-01074-71', family: 'GAP 26' },
  { sku: '010-01074-00', family: 'GAP 26' },
  { sku: '010-01074-10', family: 'GAP 26' },
  { sku: '010-01074-20', family: 'GAP 26' },
  { sku: '010-01074-60', family: 'GAP 26' },
  { sku: '010-01560-31', family: 'GDL 82' },
  { sku: '010-02325-00', family: 'GI 275 Base' },
  { sku: '010-02325-10', family: 'GI 275 Base' },
  { sku: '010-02325-20', family: 'GI 275 Base' },
  { sku: 'K10-00202-00', family: 'Garmin AOA System' },
  { sku: 'K10-00202-10', family: 'Garmin AOA System' },
  { sku: 'K10-00202-20', family: 'Garmin AOA System' },
  { sku: '010-01287-00', family: 'GI 260 AOA' },
  {
    sku: 'K10-00276-05',
    family: 'GTX 335 with GPS, GA 35S and GAE 12 kit',
    eligibilityAuthority:
      'Aftermarket Price Catalog - October 2026 Rev.2 page 28 green OTC row and September 2026 Americas Dealer Requirements page 8 exact K10-00276-05 installation-policy exemption',
    catalogObservation:
      'Current Garmin DRC detail says Available Nov 4, 2026; this is future availability, not an in-stock claim. Authorization does not extend to another GTX 335 or GTX 335R suffix.',
    productId: 'gid://shopify/Product/8961871610075',
    variantId: 'gid://shopify/ProductVariant/47408834314459',
    handle: 'kit-gtx-335-w-gps-ga-35s-gae-12',
    removeTags: [],
  },
  { sku: '010-01083-01', family: 'GTX 325' },
  { sku: '010-01319-02', family: 'GMA 345' },
  { sku: '010-01319-10', family: 'GMA 342' },
  { sku: '010-01319-13', family: 'GMA 342' },
  { sku: '010-02480-01', family: 'GTR 205' },
  { sku: '010-02480-02', family: 'GTR 205' },
  {
    sku: '006-DA566-02',
    family: 'GTR 205 Audio Panel Enablement, Download',
    eligibilityAuthority:
      'September 2026 Garmin Americas dealer requirements list GTR 205 among products excluded from the installation policy; operator authorized exact-SKU retail sale on 2026-10-01',
    catalogObservation:
      'Exact catalog identity is a GTR 205 audio-panel enablement download. Retail eligibility does not imply automatic fulfillment, installation, or activation.',
    productId: 'gid://shopify/Product/8961869054171',
    variantId: 'gid://shopify/ProductVariant/47408830152923',
    handle: 'gtr-205-audio-panel-enablement',
    removeTags: ['otc-disabled', 'stock-check-required'],
    removeDealerOnlyMetafield: true,
  },
  { sku: '010-01788-00', family: 'GMU 11' },
  { sku: '010-01788-01', family: 'GMU 11' },
  { sku: '010-02481-01', family: 'GNC 215' },
  { sku: '010-02481-02', family: 'GNC 215' },
  { sku: '010-02544-41', family: 'GSB 15' },
  { sku: '010-02544-51', family: 'GSB 15' },
  { sku: '010-02201-10', family: 'GSB 15' },
  { sku: '010-02201-11', family: 'GSB 15' },
  { sku: '010-02201-00', family: 'GSB 15' },
  { sku: '010-02544-21', family: 'GSB 15' },
  { sku: '010-02544-31', family: 'GSB 15' },
  { sku: 'K11-00024-25', family: 'GFC 500 Mooney M20 Two-Axis Install Kit' },
  {
    sku: 'K11-00024-26',
    family: 'GFC 500 Mooney M20J/M20K Pitch Trim Install Kit',
  },
  { sku: 'K11-00024-27', family: 'GFC 500 Mooney M20 Yaw Damper Install Kit' },
  { sku: '211-00169-01', family: 'Install hardware' },
  {
    sku: '011-00950-01',
    family: '15/26-pin backshell with hardware',
    productId: 'gid://shopify/Product/8961821704411',
    variantId: 'gid://shopify/ProductVariant/47408754360539',
    handle: 'sub-assy-bkshl-w-hdw-15-26-pin',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-00950-02',
    family: '25/44-pin backshell with hardware',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-02',
    catalogObservation:
      'The operator-confirmed working Garmin pricing guide identifies this exact SKU as Sub-Assy,Bkshl w/Hdw,25/44 Pin; this authorization does not extend to other 011-00950 suffixes',
    productId: 'gid://shopify/Product/8961821868251',
    variantId: 'gid://shopify/ProductVariant/47408754491611',
    handle: 'sub-assy-bkshl-w-hdw-25-44-pin',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-00950-03',
    family: '37/62-pin backshell with hardware',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-09-29',
    catalogObservation:
      'Current Garmin DRC Quick Order identifies this exact SKU as Sub-Assy,Bkshl w/Hdw,37/62 Pin, available In Stock; this authorization does not extend to other 011-00950 suffixes',
    productId: 'gid://shopify/Product/10317737591003',
    variantId: 'gid://shopify/ProductVariant/50534144999643',
    handle: 'sub-assy-bkshl-w-hdw-37-62-pin',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-02977-01',
    family: 'GTX 345 connector kit',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-29',
    catalogObservation:
      'Retail authorization applies only to this exact connector-kit SKU and does not clear the GTX 345 LRU or related kits',
    productId: 'gid://shopify/Product/8961824391387',
    variantId: 'gid://shopify/ProductVariant/47408757506267',
    handle: 'sub-assy-gtx345-connector-kit',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-02977-00',
    family: 'GTX 335 / GTX 35R connector kit',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 011-02977-00 as GTX 335 Connector Kit at $120.00 List and In Stock. Garmin manual 190-01499-10 Rev. 3 Table 3-2 also maps this kit to GTX 35R. Authorization excludes the transponder and every other kit or suffix.',
    productId: 'gid://shopify/Product/8961824162011',
    variantId: 'gid://shopify/ProductVariant/47408757276891',
    handle: 'sub-assy-gtx325-connector-kit',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-01360-00',
    family: 'GTS 8XX processor connector kit',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 011-01360-00 as Sub-Assy, Connector Kit, GTS Processor at $570.00 List and In Stock. Authorization excludes the GTS processor and every related kit or suffix.',
    productId: 'gid://shopify/Product/8961823899867',
    variantId: 'gid://shopify/ProductVariant/47408756981979',
    handle: 'sub-assy-connector-kit-gts8xx',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-02817-00',
    family: 'Color-coded heat-shrink kit for GTS processor',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from John on 2026-11-25',
    catalogObservation:
      'The October 2026 Garmin aftermarket catalog identifies exact SKU 011-02817-00 as Heat Shrink Kit, Color Coded, GTS Processor at $15.00 List but does not show an OTC designation. John explicitly authorized this exact-SKU retail exception on 2026-11-25; no other Garmin product, kit, or suffix inherits it.',
    productId: 'gid://shopify/Product/8961772814555',
    variantId: 'gid://shopify/ProductVariant/47408705863899',
    handle: 'heat-shrink-kit-color-coded-gts-processor',
    removeTags: [
      'garmin-family:certified-manual-review',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-00796-35',
    family: 'Back plate for GDL 69/69A',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from John on 2026-12-08 and 2026-12-09',
    catalogObservation:
      'The November 2026 Garmin Aviation Dealer Price Catalog identifies exact SKU 011-00796-35 as Back plate, GDL 69/69A at $105.00 List without green OTC shading. John explicitly authorized this exact-SKU retail exception on 2026-12-08 (via Ryan) and 2026-12-09; no other Garmin product, kit, or suffix inherits it.',
    productId: 'gid://shopify/Product/8961741455579',
    variantId: 'gid://shopify/ProductVariant/47408682172635',
    handle: 'back-plate-gdl-69-69a',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '310-00196-01',
    family: '24-conductor FAA-PMA coil cord',
    eligibilityAuthority: 'Ryan Snell explicitly authorized exact-SKU retail sale on 2026-12-22',
    catalogObservation: 'Garmin December 21 2026 electronic price list identifies the exact SKU as Cable, Coil Cord, 24 Conductor, FAA-PMA at $699 List. Special order; live supplier availability and documentation not confirmed.',
    productId: 'gid://shopify/Product/9399652384987',
    variantId: 'gid://shopify/ProductVariant/48966494912731',
    handle: 'cable-coil-cord-24-conductor-faa-pma-310-00196-01',
    removeTags: ['garmin-category:garmin-dealer-install', 'garmin-family:certified-manual-review', 'otc-disabled', 'stock-check-required'],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '115-02757-00',
    family: 'GSA 28 servo mounting plate',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan Snell (delegated authority) on 2026-12-21',
    catalogObservation:
      'Shopify and Garmin GFC 500 install-kit BOMs identify exact SKU 115-02757-00 as SMP, GSA28 PLATE (GSA 28 servo plate) at $320.00 List. Ryan Snell explicitly authorized this exact-SKU retail exception on 2026-12-21; no other Garmin product, kit, or suffix inherits it.',
    productId: 'gid://shopify/Product/8961816920283',
    variantId: 'gid://shopify/ProductVariant/47408749445339',
    handle: 'smp-gsa28-plate',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '336-00044-00',
    family: 'Size 22D crimp contact for 18 and 20 AWG wire',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 336-00044-00 as Contact, Crimp, size 22D, 18 & 20 AWG at $5.00 List each and In Stock.',
    productId: 'gid://shopify/Product/8961746305243',
    variantId: 'gid://shopify/ProductVariant/47408685940955',
    handle: 'contact-crimp-size-22d-18-20-awg',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '211-63234-11',
    family: '4-40 x .437-inch flat-head passivated screw with nylon patch',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 211-63234-11 as Scr, 4-40x.437, FLHP100, SS/P, Nyl at $5.00 List each and In Stock.',
    productId: 'gid://shopify/Product/8961815544027',
    variantId: 'gid://shopify/ProductVariant/47408748331227',
    handle: 'scr-4-40x-437-flhp100-ss-p-nyl',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-01364-10',
    family: 'QMA right-angle connector kit, four pieces',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 011-01364-10 as QMA Right Angle Connector Kit (4 pieces) at $160.00 List and In Stock. Authorization does not extend to a straight connector kit or another suffix.',
    productId: 'gid://shopify/Product/8961803518171',
    variantId: 'gid://shopify/ProductVariant/47408736108763',
    handle: 'qma-right-angle-connector-kit-4-pieces',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-01364-11',
    family: 'QMA straight connector kit, four pieces',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-11-04',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-11-04 identifies exact SKU 011-01364-11 as QMA Straight Connector Kit (4 pieces) at $160.00 List and In Stock. Authorization does not extend to a right-angle connector kit or another suffix.',
    productId: 'gid://shopify/Product/8961803649243',
    variantId: 'gid://shopify/ProductVariant/47408736272603',
    handle: 'qma-straight-connector-kit-4-pieces',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-05779-10',
    family: 'GTR 205 / GTR 25R connector kit',
    eligibilityAuthority:
      'September 2026 Garmin Americas dealer requirements list GTR 205 among products excluded from the installation policy; John authorized this exact connector-kit SKU for retail sale on 2026-10-22',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order readback on 2026-10-22 identifies exact SKU 011-05779-10 as Sub-Assy, Connector Kit, GTR205/GTR25R at $145.00 List, In Stock and order-enabled for quantity five. Authorization excludes either radio and every related kit or suffix.',
    productId: 'gid://shopify/Product/8961819377883',
    variantId: 'gid://shopify/ProductVariant/47408752034011',
    handle: 'sub-assy-connector-kit-gtr205-gtr25r',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
      'otc-disabled',
      'stock-check-required',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '330-00185-26',
    family: '26-circuit high-density D-sub connector',
    productId: 'gid://shopify/Product/8961745092827',
    variantId: 'gid://shopify/ProductVariant/47408684990683',
    handle: 'conn-hidens-d-sub-mil-crp-26ckt',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  // OPERATOR-CONFIRMED exact-SKU exceptions (Ryan, 2026-09-28).
  // These are not manufacturer-document-verified OTC rows and do not create a
  // blanket rule for kits or components. Preserve the conflicting catalog
  // evidence in each record so later audits do not misstate the provenance.
  {
    sku: '011-03258-00',
    family: 'Flight Stream 110/210 connector kit',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-28',
    catalogObservation:
      'August 2026 Rev. 5 aviation catalog page 19 exact row is not green OTC-shaded; Flight Stream 210/510 remains installation-policy included',
    productId: 'gid://shopify/Product/8961746141403',
    variantId: 'gid://shopify/ProductVariant/47408685777115',
    handle: 'connector-kit-flight-stream-110-210',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '325-00122-00',
    family: 'Four-conductor configuration-module harness',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-28',
    catalogObservation:
      'No exact entry or green OTC designation found in the current aviation, MRP, or service-parts catalogs',
    productId: 'gid://shopify/Product/8961772650715',
    variantId: 'gid://shopify/ProductVariant/47408705732827',
    handle: 'harness-4-cond-config-module',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '330-00408-62',
    family: '62-pin high-density D-sub female connector',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-29; Garmin phone-order supply confirmed by operator',
    catalogObservation:
      'No independent current manufacturer catalog OTC designation was established for this exact SKU',
    productId: 'gid://shopify/Product/10317697745115',
    variantId: 'gid://shopify/ProductVariant/50534059802843',
    handle: 'garmin-62-pin-high-density-d-sub-female-connector-330-00408-62',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-01169-00',
    family: 'Ground adapter shell, size 1 through 3',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-02',
    catalogObservation:
      'The operator-confirmed working Garmin pricing guide identifies this exact SKU as Sub-Assy,Grnd Adaptr,Shell 1-3; retail authorization does not extend to 011-01169-01 or any connector kit',
    productId: 'gid://shopify/Product/8961824129243',
    variantId: 'gid://shopify/ProductVariant/47408757211355',
    handle: 'sub-assy-grnd-adaptr-shell-1-3',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-01169-01',
    family: 'Ground adapter shell, size 4 and 5',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC and $25-each retail exception from Ryan on 2026-09-29',
    catalogObservation:
      'Garmin installation manuals identify this exact component; current manufacturer LIST price was not independently verified',
    productId: 'gid://shopify/Product/10317702824155',
    variantId: 'gid://shopify/ProductVariant/50534082183387',
    handle: 'garmin-ground-adapter-shell-size-4-5-011-01169-01',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '336-00022-00',
    family: 'Size 20 mil-crimp socket contact',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-29',
    catalogObservation:
      'Current Garmin DRC Quick Order identifies this exact SKU as an individually orderable contact',
    productId: 'gid://shopify/Product/8961746206939',
    variantId: 'gid://shopify/ProductVariant/47408685842651',
    handle: 'cont-sckt-mil-crp-size-20',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '336-00055-00',
    family: 'Size 22 mil-crimp socket contact',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC exception from Ryan on 2026-09-29',
    catalogObservation:
      'Current Garmin DRC Quick Order identifies this exact SKU as an individually orderable contact',
    productId: 'gid://shopify/Product/8961746370779',
    variantId: 'gid://shopify/ProductVariant/47408686006491',
    handle: 'contact-sckt-mil-crimp-size-22',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '310-00196-00',
    family: 'Cable, coil cord, 12 conductor, FAA-PMA',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-01',
    catalogObservation:
      'The retained September 2026 autopilot price catalog identifies this exact accessory but does not designate OTC eligibility; no direct manufacturer prohibition was established for this exact SKU',
    productId: 'gid://shopify/Product/9399652352219',
    variantId: 'gid://shopify/ProductVariant/48966494847195',
    handle: 'cable-coil-cord-12-conductor-faa-pma-310-00196-00',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '011-04895-00',
    family: 'AP DISC/TRIM INT switch sub-assembly',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC retail authorization from Ryan on 2026-10-12',
    catalogObservation:
      'Fresh authenticated Garmin DRC exact product page and current September Rev 1 2026 Autopilot Price Catalog identify this exact orderable switch at $75.00 List/$56.25 Dealer and In Stock, without an exact MAP or MRP field. GFC 500 principal installation manual 190-02291-00 Rev 34 Table 3-1 and Note 6 identify the AP DISC/TRIM INT switch kit and its switch-series revisions. Retail eligibility is separate from aircraft installation applicability.',
    productId: 'gid://shopify/Product/8961818362075',
    variantId: 'gid://shopify/ProductVariant/47408750985435',
    handle: 'sub-assy-ap-disc-trim-int-switch',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '117-00931-00',
    family: 'Two-hole .156-inch bridle cable clamp with label',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC retail authorization from Ryan on 2026-10-12',
    catalogObservation:
      'Fresh authenticated Garmin DRC exact product page on 2026-10-12 identifies this exact individual BRIDLE CABLE CLAMP, .156, WITH LABEL at $70.00 List/$52.50 Dealer, In Stock and order-enabled. GFC 600 principal installation manual 190-01937-00 Rev 39 identifies 117-00931-00 as the two-hole clamp for .156-inch (5/32-inch) main cable, 1.500-inch length. Garmin model-installation addendum 190-01937-03 Rev 15 identifies two of this clamp inside kit 011-04888-02; that kit is not included in this authorization. Retail eligibility is separate from aircraft installation applicability.',
    productId: 'gid://shopify/Product/8961742667995',
    variantId: 'gid://shopify/ProductVariant/47408683253979',
    handle: 'bridle-cable-clamp-156-with-label',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '360-00009-00',
    family: '3V circuit-board-mount lithium cell',
    eligibilityAuthority:
      'Ryan authorized exact-SKU retail on 2026-10-28; manufacturer OTC authorization remains unconfirmed',
    catalogObservation:
      'Ryan supplied Garmin dealer product screen dated 2026-10-28 showing exact 360-00009-00 at $20.00 list and in stock; dealer purchasing availability does not establish OTC authorization.',
    productId: 'gid://shopify/Product/8961791197403',
    variantId: 'gid://shopify/ProductVariant/47408724082907',
    handle: 'lithium-cell-3v-pc-mount',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
      'garmin-subcategory:rack-backplate-mounting',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '330-00070-03',
    family: 'Blind threaded coaxial connector with groove',
    eligibilityAuthority: 'Ryan authorized exact-SKU retail on 2026-10-28',
    catalogObservation:
      'Authenticated Garmin DRC exact product page on 2026-10-28 identifies 330-00070-03 at $10.00 List, in stock and order-enabled. Operator authorization is not a manufacturer eligibility determination.',
    productId: 'gid://shopify/Product/8961745486043',
    variantId: 'gid://shopify/ProductVariant/47408685187291',
    handle: 'conn-coax-blind-thd-w-groove',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
      'garmin-subcategory:install-hardware-fallback',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '233-20003-00',
    family: 'Cable assembly with ball ends, 25 inch',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC retail authorization from Ryan on 2026-10-14',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order exact product readback on 2026-10-14 identifies Cable Assy,Ball Ends,25" at $70.00 List, In Stock and order-enabled. The current MRP List 10-7-2026 and exact marketing-memo search contain no row for 233-20003-00. Retail eligibility is an operator-authorized exact-SKU exception and remains separate from aircraft or installation applicability.',
    productId: 'gid://shopify/Product/8961743519963',
    variantId: 'gid://shopify/ProductVariant/47408683811035',
    handle: 'cable-assy-ball-ends-25',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '340-00035-00',
    family: 'GNC 4XX snapdome array',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC retail authorization from Ryan on 2026-10-19',
    catalogObservation:
      'Fresh authenticated Garmin DRC Quick Order exact product readback on 2026-10-19 identifies Snapdome Array,GNC4XX at $20.00 List, In Stock and order-enabled. The current MRP List 10-7-2026, current 2026 End of Year Price Adjustments Comparison and exact marketing-memo search contain no row for 340-00035-00. Retail eligibility is an operator-authorized exact-SKU exception and remains separate from installed-unit compatibility or repair applicability.',
    productId: 'gid://shopify/Product/8961817411803',
    variantId: 'gid://shopify/ProductVariant/47408749936859',
    handle: 'snapdome-array-gnc4xx',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '330-90006-01',
    family: 'D-sub slide lock kit, 15/26 pin',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-02',
    catalogObservation:
      'The operator-confirmed working Garmin pricing guide identifies this exact hardware SKU as DSub Slide Lock Kit,15/26 Pin; no Garmin LRU or related suffix inherits this authorization',
    productId: 'gid://shopify/Product/8961748435163',
    variantId: 'gid://shopify/ProductVariant/47408687710427',
    handle: 'dsub-slide-lock-kit-15-26-pin',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:certified-manual-review',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '330-90006-02',
    family: 'Slide lock kit',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization and $15.00 price from Ryan on 2026-10-02',
    catalogObservation:
      'Current Garmin DRC Quick Order recognizes this exact order-enabled connector-category SKU, reports in-stock availability and a 0.192 lb unit weight; the Slide Lock Kit identity is operator-supplied because DRC returned no description',
    productId: 'gid://shopify/Product/10324442120411',
    variantId: 'gid://shopify/ProductVariant/50555563213019',
    handle: 'garmin-slide-lock-kit-330-90006-02',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: 'K00-00745-00',
    family: 'GCU 475/476/477 replacement knob set',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU OTC retail exception from Ryan on 2026-10-08',
    catalogObservation:
      'Fresh authenticated Garmin DRC exact product page on 2026-10-08 identifies K00-00745-00 as the GCU 475/476/477 Replacement Knob Set, lists it as In Stock and order-enabled; retained Aviation Service Parts Price List page 10 identifies the three included knobs. Authorization excludes neighboring K00-00746-00 for GCU 275/276/478.',
    productId: 'gid://shopify/Product/8961781235931',
    variantId: 'gid://shopify/ProductVariant/47408713924827',
    handle: 'kit-gcu-475-476-477-replacement-knob-set',
    removeTags: [
      'garmin-category:garmin-dealer-install',
      'garmin-family:install-hardware',
    ],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '010-02303-00',
    family: 'aera 760 portable aviation GPS navigator, North America',
    productType: 'Pilot Gear',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-12; portable navigator is not an installed product covered by the Garmin Installation Policy',
    catalogObservation:
      'Fresh authenticated Garmin DRC exact product page on 2026-10-12 identifies exact North America SKU 010-02303-00 at $1,725.00 List/$1,293.75 Dealer, In Stock and order-enabled. October 2026 Aviation Dealer Price Catalog Rev.2 page 33 lists $1,725.00 List and $1,599.00 MRP and limits this suffix to the United States, Canada and Mexico. Authorization excludes 010-02303-01/-02/-03 and all other aera products.',
    productId: 'gid://shopify/Product/9039560278235',
    variantId: 'gid://shopify/ProductVariant/47932474786011',
    handle: 'aera-760',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  {
    sku: '010-02904-30',
    family: 'D2 Mach 2 47 mm aviator smartwatch, North America',
    productType: 'Watches & Accessories',
    eligibilityAuthority:
      'Operator-confirmed exact-SKU retail authorization from Ryan on 2026-10-12; wearable is not an installed product covered by the Garmin Installation Policy',
    catalogObservation:
      'Fresh authenticated Garmin DRC exact product page on 2026-10-12 identifies exact North America SKU 010-02904-30 at $1,349.99 List/$1,012.49 Dealer, In Stock and order-enabled. October 2026 Aviation Dealer Price Catalog Rev.2 page 35 lists $1,349.99 List and $1,349.99 MRP. Authorization excludes 010-02904-31/-32, 010-02905 variants and all other D2 products; existing promotion content is preserved but does not authorize an expired offer.',
    productId: 'gid://shopify/Product/8961746567387',
    variantId: 'gid://shopify/ProductVariant/47408686137563',
    handle: 'd2-mach-2-47-mm-titanium-oxford-brown-leather-band',
    removeTags: [],
    removeDealerOnlyMetafield: true,
  },
  // Operator-authorized maintenance tool, not Garmin clearance of installed LRUs.
  {
    sku: '117-01307-00',
    family: 'GFS 83 maintenance tool',
    productType: 'Aircraft Maintenance Tools',
    productId: 'gid://shopify/Product/9399656218843',
    variantId: 'gid://shopify/ProductVariant/48966499074267',
    handle: 'shaft-locking-device-gfs83-117-01307-00',
  },
];

const PUBLIC_PRICE_AUTHORITIES = {
  '010-02303-00': {
    list_price: 1725,
    source:
      'Fresh authenticated Garmin DRC exact product page and October 2026 Aviation Dealer Price Catalog Rev.2 page 33 for 010-02303-00; customer List Price shown as $1,725.00 and MRP $1,599.00',
    priceType: 'List',
    accessed: '2026-10-12',
  },
  '010-02904-30': {
    list_price: 1349.99,
    source:
      'Fresh authenticated Garmin DRC exact product page and October 2026 Aviation Dealer Price Catalog Rev.2 page 35 for 010-02904-30; customer List Price and MRP both shown as $1,349.99',
    priceType: 'List',
    accessed: '2026-10-12',
  },
  '117-00931-00': {
    list_price: 70,
    source:
      'Fresh authenticated Garmin DRC exact product page for 117-00931-00, read 2026-10-12; customer List Price shown as $70.00',
    priceType: 'List',
    accessed: '2026-10-12',
  },
  '360-00009-00': {
    list_price: 20,
    source:
      'Ryan-supplied Garmin dealer product screen for 360-00009-00 on 2026-10-28; list price $20.00',
    priceType: 'List',
    accessed: '2026-10-28',
  },
  '330-00070-03': {
    list_price: 10,
    source:
      'Authenticated Garmin DRC exact product page for 330-00070-03, read 2026-10-28; customer List Price $10.00',
    priceType: 'List',
    accessed: '2026-10-28',
  },
  '233-20003-00': {
    list_price: 70,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 233-20003-00 on 2026-10-14; customer List Price shown as $70.00',
    priceType: 'List',
    accessed: '2026-10-14',
  },
  '340-00035-00': {
    list_price: 20,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 340-00035-00 on 2026-10-19; customer List Price shown as $20.00',
    priceType: 'List',
    accessed: '2026-10-19',
  },
  '011-04895-00': {
    list_price: 75,
    source:
      'Fresh authenticated Garmin DRC exact product page and current Autopilot Price Catalog - September Rev 1 2026 exact row for 011-04895-00; customer List Price shown as $75.00',
    priceType: 'List',
    accessed: '2026-10-12',
  },
  'K00-00745-00': {
    list_price: 80,
    source:
      'Fresh authenticated Garmin DRC exact product page for K00-00745-00, read 2026-10-08; customer List Price shown as $80.00',
    priceType: 'List',
    accessed: '2026-10-08',
  },
  'K10-00276-05': {
    list_price: 3995,
    source:
      'Aftermarket Price Catalog - October 2026 Rev.2, published 2026-10-06, page 28 exact K10-00276-05 row',
    priceType: 'List',
    accessed: '2026-10-07',
  },
  '011-03258-00': {
    list_price: 95,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number; Ryan confirmed this price on 2026-09-28',
    priceType: 'List',
    accessed: '2026-09-28',
  },
  '325-00122-00': {
    list_price: 15,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number; Ryan confirmed this price on 2026-09-28',
    priceType: 'List',
    accessed: '2026-09-28',
  },
  '330-00408-62': {
    list_price: 67,
    source:
      'Ryan operator confirmation of exact SKU price and Garmin phone-order supply on 2026-09-29; not independently manufacturer-verified',
    priceType: 'Operator-confirmed retail',
    accessed: '2026-09-29',
  },
  '011-02977-01': {
    list_price: 130,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number',
    priceType: 'List',
    accessed: '2026-09-29',
  },
  '011-02977-00': {
    list_price: 120,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 011-02977-00 on 2026-11-04; customer List Price shown as $120.00 and In Stock',
    priceType: 'List',
    accessed: '2026-11-04',
  },
  '011-01360-00': {
    list_price: 570,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 011-01360-00 on 2026-11-04; customer List Price shown as $570.00 and In Stock',
    priceType: 'List',
    accessed: '2026-11-04',
  },
  '011-02817-00': {
    list_price: 15,
    source:
      'October 2026 Garmin aftermarket catalog exact row for 011-02817-00; customer List Price shown as $15.00. John authorized retail for this exact SKU on 2026-11-25 despite the catalog having no OTC designation.',
    priceType: 'List',
    accessed: '2026-11-25',
  },
  '011-00796-35': {
    list_price: 105,
    source:
      'November 2026 Garmin Aviation Dealer Price Catalog (p. 31) exact row for 011-00796-35; customer List Price shown as $105.00. John explicitly authorized retail for this exact SKU on 2026-12-08 and 2026-12-09 despite the catalog having no green OTC shading.',
    priceType: 'List',
    accessed: '2026-12-08',
  },
  '310-00196-01': {
    list_price: 699,
    source: 'Garmin electronic price list dated December 21 2026 and Ryan Snell confirmation on December 22 2026 for exact SKU.',
    priceType: 'List',
    accessed: '2026-12-22',
  },
  '115-02757-00': {
    list_price: 320,
    source:
      'Shopify catalog price ($320.00) and operator confirmation from Ryan Snell on 2026-12-21 for exact SKU 115-02757-00 (SMP, GSA28 PLATE).',
    priceType: 'List',
    accessed: '2026-12-21',
  },
  '336-00044-00': {
    list_price: 5,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 336-00044-00 on 2026-11-04; customer List Price shown as $5.00 each and In Stock',
    priceType: 'List each',
    accessed: '2026-11-04',
  },
  '211-63234-11': {
    list_price: 5,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 211-63234-11 on 2026-11-04; customer List Price shown as $5.00 each and In Stock',
    priceType: 'List each',
    accessed: '2026-11-04',
  },
  '011-01364-10': {
    list_price: 160,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 011-01364-10 on 2026-11-04; customer List Price shown as $160.00 and In Stock',
    priceType: 'List',
    accessed: '2026-11-04',
  },
  '011-01364-11': {
    list_price: 160,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 011-01364-11 on 2026-11-04; customer List Price shown as $160.00 and In Stock',
    priceType: 'List',
    accessed: '2026-11-04',
  },
  '011-05779-10': {
    list_price: 145,
    source:
      'Fresh authenticated Garmin DRC Quick Order exact product readback for 011-05779-10 on 2026-10-22; customer List Price shown as $145.00',
    priceType: 'List',
    accessed: '2026-10-22',
  },
  '011-01169-01': {
    list_price: 25,
    source:
      'Ryan operator confirmation of exact SKU price on 2026-09-29; not independently manufacturer-verified',
    priceType: 'Operator-confirmed retail',
    accessed: '2026-09-29',
  },
  '336-00022-00': {
    list_price: 5,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number and quantity 1',
    priceType: 'List each',
    accessed: '2026-09-29',
  },
  '336-00055-00': {
    list_price: 5,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number and quantity 1',
    priceType: 'List each',
    accessed: '2026-09-29',
  },
  '310-00196-00': {
    list_price: 399,
    source:
      'Ryan operator confirmation of exact SKU price on 2026-10-01; not independently manufacturer-verified',
    priceType: 'Operator-confirmed retail',
    accessed: '2026-10-01',
  },
  '011-01169-00': {
    list_price: 15,
    source:
      'Garmin LIST row in the retained July-named guide, which the operator confirmed on 2026-09-29 remains the working pricing guide despite its printed June 30, 2026 expiration; corroborated by the matching live Shopify price on 2026-10-02, without asserting a manufacturer extension',
    priceType: 'List',
    accessed: '2026-10-02',
  },
  '011-00950-01': {
    list_price: 40,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number',
    priceType: 'List',
    accessed: '2026-09-28',
  },
  '011-00950-02': {
    list_price: 30,
    source:
      'Garmin LIST row in the retained July-named guide, which the operator confirmed on 2026-09-29 remains the working pricing guide despite its printed June 30, 2026 expiration; corroborated by the matching live Shopify price on 2026-10-02, without asserting a manufacturer extension',
    priceType: 'List',
    accessed: '2026-10-02',
  },
  '011-00950-03': {
    list_price: 40,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number',
    priceType: 'List',
    accessed: '2026-09-29',
  },
  '330-00185-26': {
    list_price: 30,
    source:
      'Garmin DRC Quick Order live List Price readback for exact part number',
    priceType: 'List',
    accessed: '2026-09-28',
  },
  '330-90006-01': {
    list_price: 10,
    source:
      'Garmin LIST row in the retained July-named guide, which the operator confirmed on 2026-09-29 remains the working pricing guide despite its printed June 30, 2026 expiration; corroborated by the matching live Shopify price on 2026-10-02, without asserting a manufacturer extension',
    priceType: 'List',
    accessed: '2026-10-02',
  },
  '330-90006-02': {
    list_price: 15,
    source:
      'Ryan operator confirmation of exact SKU price on 2026-10-02; not independently manufacturer-verified. Current Garmin DRC Quick Order recognizes the exact SKU but returned $10 LIST, so the operator-authorized $15 retail price is preserved explicitly rather than presented as Garmin LIST',
    priceType: 'Operator-confirmed retail',
    accessed: '2026-10-02',
  },
  '006-DA566-02': {
    list_price: 1495,
    source:
      'Existing live Shopify retail price preserved by operator instruction; not asserted as current Garmin pricing authority',
    priceType: 'Existing retail preserved',
    accessed: '2026-10-01',
  },
  '117-01307-00': {
    list_price: 295,
    source:
      'Operator authorization to retain existing website price, corroborated by live Shopify 2026-09-23; no repricing or manufacturer clearance implied',
    priceType: 'Existing retail',
    accessed: '2026-09-23',
  },
  '211-00169-01': {
    list_price: 5.0,
    source:
      'Ryan confirmed $5.00 per Garmin website 2026-09-16; corroborated by expired July guide row 1598 and live storefront',
    url: 'https://www.rogerwilcoaviation.com/products/screw-machine-panel-mounting-0-550-black',
    priceType: 'List',
    accessed: '2026-09-16',
  },
  '010-01560-31': {
    list_price: 2475,
    source: 'Garmin GDL 82 product page',
    url: 'https://www.garmin.com/en-US/p/540911/pn/010-01560-31/',
    priceType: 'MAP',
    accessed: '2026-07-26',
  },
};

const REQUIRED_TAGS = ['garmin', 'garmin-retail-policy-2026', 'otc-eligible'];
const CONFLICTING_TAGS = new Set([
  'garmin-dealer-only',
  'install-by-rwas',
  'otc-disabled',
  'stock-check-required',
]);

const DUAL_G5_DESCRIPTION = `
<p><strong>Garmin Dual G5 AI/HSI Kit for certificated aircraft</strong> is a complete certified dual-display package for an electronic attitude indicator and HSI configuration.</p>
<p><strong>Retail price:</strong> The current Garmin retail price is shown on this page. For package and special pricing please contact us.</p>
<p><strong>Garmin kit part number:</strong> K10-00280-51</p>
<h3>Flight displays</h3>
<ul>
  <li>2 × certified G5 installation kits with lightning protection modules — K10-00280-11</li>
  <li>2 × G5 backup batteries — included with the G5 assemblies</li>
</ul>
<h3>Sensors</h3>
<ul>
  <li>1 × GMU 11 magnetometer, FAA-PMA — 010-01788-01</li>
  <li>1 × GMU 11 installation kit — 011-04349-90</li>
  <li>1 × GTP 59 outside-air-temperature probe — 011-00978-00</li>
  <li>1 × GPS antenna, BNC — 010-12444-10</li>
</ul>
<h3>Interfaces and connectors</h3>
<ul>
  <li>1 × GAD 13 adapter, FAA-PMA — 010-02203-00</li>
  <li>1 × 9-pin connector kit with CAN terminator, PMA — 011-03002-10</li>
  <li>1 × GAD 29D ARINC 429 adapter, FAA-PMA — 010-01172-21</li>
  <li>1 × GAD 29 connector kit — 011-03271-00</li>
</ul>
<h3>Registration and media</h3>
<ul>
  <li>1 × G5 STC product registration / permission letter — 010-12493-20</li>
  <li>1 × G5 microSD card — 010-12493-30</li>
</ul>
<h3>Ordering and installation</h3>
<p>This is a <strong>special-order equipment package</strong>. RWAS receives the package from Garmin and then ships it to you. We confirm Garmin availability and estimated transit time after ordering.</p>
<p>This listing is for <strong>equipment only</strong>; installation is not included. Installation in a certificated aircraft must be completed and returned to service by appropriately authorized personnel using Garmin-approved data and confirming STC/AML eligibility.</p>
`.trim();

const GDL_82_DESCRIPTION = `
<p><strong>Garmin GDL 82 ADS-B Out Datalink</strong> provides a compact, remote-mounted path to rule-compliant 978 MHz ADS-B Out for compatible U.S. aircraft operating below 18,000 feet.</p>
<p><strong>Retail price:</strong> The current Garmin MAP is shown on this page. For package and special pricing please contact us.</p>
<p><strong>Garmin part number:</strong> 010-01560-31</p>
<h3>Standard kit</h3>
<ul>
  <li>GDL 82 with built-in GPS/SBAS</li>
  <li>GA 35 WAAS antenna</li>
  <li>Connector kit</li>
</ul>
<h3>Compatibility and operation</h3>
<ul>
  <li>Integrates in-line with a compatible existing Mode A/C transponder and transponder antenna</li>
  <li>AutoSquawk technology synchronizes the transponder squawk code</li>
  <li>Anonymous mode support is available when operating VFR with a compatible installation</li>
</ul>
<h3>Ordering and installation</h3>
<p>This is a <strong>special-order equipment package</strong>. Garmin currently indicates an estimated availability window of 5–8 weeks; RWAS confirms availability and estimated transit time after ordering.</p>
<p>This listing is for <strong>equipment only</strong>; installation is not included. Installation and return to service must be completed by appropriately authorized personnel using Garmin-approved data and confirming aircraft eligibility.</p>
`.trim();

const POLICY_DESCRIPTIONS = {
  '340-00035-00':
    '<p><strong>Garmin Snapdome Array for GNC 4XX</strong></p><p>Garmin part number <strong>340-00035-00</strong>.</p><h3>Exact item</h3><p>This listing is for one snapdome array identified by Garmin for the GNC 4XX product family. It is a replacement component, not a complete navigator, bezel, display, keypad, installation kit, or installation service.</p><h3>Compatibility and availability</h3><p>Confirm the installed navigator model, hardware applicability, approved service data, and installation requirements before ordering. Installation and return to service must be completed by appropriately authorized personnel when required.</p><p>Garmin reported this exact item in stock when RWAS verified it on October 19, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '117-00931-00':
    '<p><strong>Garmin Bridle Cable Clamp, .156, with Label</strong></p><p>Garmin part number <strong>117-00931-00</strong>.</p><h3>Exact item</h3><p>This listing is for <strong>one individual two-hole clamp</strong> for .156-inch (5/32-inch) main cable, 1.500 inches long. It is not Garmin kit 011-04888-02 and does not include a second clamp or other kit contents.</p><h3>Applicability and availability</h3><p>Aircraft and autopilot applicability, approved installation data, cable and clamp compatibility, installation, and return to service must be confirmed separately by appropriately authorized personnel.</p><p>Garmin reported this exact item in stock when RWAS verified it on October 12, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-04895-00':
    '<p><strong>Garmin AP DISC/TRIM INT Switch Sub-Assembly</strong></p><p>Garmin part number <strong>011-04895-00</strong>.</p><h3>Identity and compatibility</h3><p>Garmin GFC 500 principal installation manual 190-02291-00 Revision 34 identifies this exact AP DISC/TRIM INT switch kit. Revision A and B kits contain the MB2000-series switch; Revision C contains the M8805-series switch.</p><p>This listing is for the switch sub-assembly only. Aircraft eligibility, installed-system compatibility, approved data, installation, and return to service must be confirmed separately by appropriately authorized personnel.</p><h3>Availability</h3><p>Garmin reported this item in stock when RWAS verified it on October 12, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  'K00-00745-00':
    '<p><strong>Garmin GCU 475/476/477 Replacement Knob Set</strong></p><p>Garmin part number <strong>K00-00745-00</strong>.</p><h3>Kit contents</h3><ul>\n<li>1 × inner knob — 430-00030-10</li>\n<li>1 × outer knob — 430-00031-10</li>\n<li>1 × joystick knob — 430-00035-10</li>\n</ul><h3>Compatibility and availability</h3><p>This exact kit is for the <strong>GCU 475, GCU 476, and GCU 477</strong>. It is not the K00-00746-00 knob set for GCU 275/276/478.</p><p>Garmin reported this item in stock when RWAS verified it on October 8, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p><p>This listing is for the replacement knob set only, not a controller or installation service. Confirm the installed controller model before ordering.</p>',
  'K10-00276-05':
    '<p><strong>Garmin GTX 335 with GPS Kit</strong></p><p>Garmin part number <strong>K10-00276-05</strong>.</p><h3>Garmin catalog kit contents</h3><ul>\n<li>GTX 335 ADS-B Out transponder with GPS</li>\n<li>GA 35S GPS/WAAS antenna</li>\n<li>GAE 12 altitude encoder</li>\n</ul><h3>Availability and installation</h3><p><strong>Future availability:</strong> Garmin currently indicates this kit will be available November 4, 2026. This is a special-order item and is not represented as in stock. RWAS confirms Garmin availability and delivery timing after purchase.</p><p>This listing is for equipment only; installation is not included. Aircraft compatibility, approved installation data, configuration, testing, and return to service must be confirmed by appropriately authorized personnel.</p>',
  '011-00950-01':
    '<p><strong>Garmin 15/26-Pin Backshell with Hardware</strong></p><p>Garmin part number <strong>011-00950-01</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one backshell-with-hardware subassembly to the order.</p><p>Confirm connector size and compatibility with the intended Garmin installation before ordering.</p>',
  '011-00950-02':
    '<p><strong>Garmin 25/44-Pin Backshell with Hardware</strong></p><p>Garmin part number <strong>011-00950-02</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one 25/44-pin backshell-with-hardware subassembly to the order.</p><p>Confirm connector size and compatibility with the intended Garmin installation before ordering.</p>',
  '011-00950-03':
    '<p><strong>Garmin 37/62-Pin Backshell with Hardware</strong></p><p>Garmin part number <strong>011-00950-03</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one 37/62-pin backshell-with-hardware subassembly to the order.</p><p>Confirm connector size and compatibility with the intended Garmin installation before ordering.</p>',
  '011-02977-01':
    "<p><strong>Garmin GTX 345 Connector Kit</strong></p><p>Garmin part number <strong>011-02977-01</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one Garmin GTX 345 connector kit to the order.</p><p>This listing does not make a separate claim about the kit's individual contents. Confirm compatibility with the intended installation before ordering.</p>",
  '011-02977-00':
    '<p><strong>Garmin GTX 335 / GTX 35R Connector Kit</strong></p><p>Garmin part number <strong>011-02977-00</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one Garmin connector kit to the order. Garmin DRC identifies this as the GTX 335 connector kit, and Garmin manual 190-01499-10 Revision 3 maps the same kit part number to the GTX 35R.</p><p>Confirm the exact transponder model and installation compatibility before ordering. This listing is for the connector kit only; it does not include a transponder, rack, backplate, antenna, installation, or return-to-service approval.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-01360-00':
    '<p><strong>Garmin GTS 8XX Processor Connector Kit</strong></p><p>Garmin part number <strong>011-01360-00</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one connector-kit subassembly to the order. This listing is for the connector kit only; it does not include a GTS processor, installation, configuration, testing, or return-to-service approval.</p><p>Confirm the intended GTS equipment and installation compatibility before ordering.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-02817-00':
    '<p><strong>Garmin Color-Coded Heat-Shrink Kit for GTS Processor</strong></p><p>Garmin part number <strong>011-02817-00</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one color-coded heat-shrink kit to the order. Quantity 7 adds seven kits.</p><p>This listing is for the heat-shrink kit only. It does not include a GTS processor, connector kit, installation, configuration, testing, or return-to-service approval. Confirm the intended GTS equipment and installation compatibility before ordering.</p>',
  '011-00796-35':
    '<p><strong>Garmin Back Plate, GDL 69/69A</strong></p><p>Garmin part number <strong>011-00796-35</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one GDL 69/69A back plate to the order.</p><p>This listing is for the back plate only. It does not include a GDL 69/69A receiver, mounting rack, connector kit, antenna, installation, configuration, testing, or return-to-service approval. Confirm exact aircraft and GDL 69/69A installation compatibility before ordering.</p>',
  '310-00196-01':
    "<p><strong>Garmin 24-Conductor Coil Cord, FAA-PMA</strong></p><p>Garmin part number <strong>310-00196-01</strong>.</p><p>Special-order item. Availability and delivery timing are subject to confirmation. Contact us before ordering if a signed certificate of conformance or other specific documentation is required.</p><p>Confirm part number and aircraft or equipment compatibility before ordering. Installation and approval are not included.</p>",
  '115-02757-00':
    '<p><strong>Garmin GSA 28 Servo Plate (SMP, GSA28 PLATE)</strong></p><p>Garmin part number <strong>115-02757-00</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one GSA 28 servo plate to the order.</p><p>This listing is for the servo plate only. It does not include a GSA 28 servo, capstan kit, connector kit, airframe mounting brackets, installation, configuration, testing, or return-to-service approval. Confirm exact aircraft and GFC 500 / GSA 28 installation compatibility before ordering.</p>',
  '336-00044-00':
    '<p><strong>Garmin Size 22D Crimp Contact for 18 and 20 AWG Wire</strong></p><p>Garmin part number <strong>336-00044-00</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one crimp contact to the order. This is not a pack, connector, backshell, or connector kit.</p><p>Confirm wire size, connector compatibility, approved tooling, installation data, and required authorized-personnel work before ordering or use.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '211-63234-11':
    '<p><strong>Garmin 4-40 x .437-Inch Flat-Head Screw with Nylon Patch</strong></p><p>Garmin part number <strong>211-63234-11</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one passivated flat-head screw to the order. This is not a hardware pack or connector kit.</p><p>Confirm dimensional, material, installation-data, and equipment applicability before ordering or use.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-01364-10':
    '<p><strong>Garmin QMA Right-Angle Connector Kit</strong></p><p>Garmin part number <strong>011-01364-10</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one four-piece right-angle QMA connector kit to the order.</p><p>This is the right-angle kit, not the straight 011-01364-11 kit. Confirm connector geometry, equipment, cable, and installation compatibility before ordering.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-01364-11':
    '<p><strong>Garmin QMA Straight Connector Kit</strong></p><p>Garmin part number <strong>011-01364-11</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one four-piece straight QMA connector kit to the order.</p><p>This is the straight kit, not the right-angle 011-01364-10 kit. Confirm connector geometry, equipment, cable, and installation compatibility before ordering.</p><p>Garmin reported this exact item in stock when RWAS verified it on November 4, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-05779-10':
    '<p><strong>Garmin GTR 205 / GTR 25R Connector Kit</strong></p><p>Garmin part number <strong>011-05779-10</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one Garmin connector kit to the order. This listing is for the connector kit only; it does not include a GTR 205 or GTR 25R radio.</p><h3>Compatibility and availability</h3><p>Confirm compatibility with the intended radio and installation before ordering. Installation and return to service must be completed by appropriately authorized personnel when required.</p><p>Garmin reported this exact kit in stock when RWAS verified quantity five on October 22, 2026. Availability and delivery timing can change; RWAS confirms current Garmin availability after purchase.</p>',
  '011-01169-00':
    '<p><strong>Garmin Ground Adapter Shell, Size 1–3</strong></p><p>Garmin part number <strong>011-01169-00</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one ground-adapter subassembly to the order.</p><p>This listing does not include a connector, backshell, contacts, or other connector-kit components. Confirm compatibility with the intended Garmin installation before ordering.</p>',
  '011-01169-01':
    '<p><strong>Garmin Ground Adapter Shell, Size 4 &amp; 5</strong></p><p>Garmin part number <strong>011-01169-01</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one ground-adapter subassembly to the order.</p><p>This listing does not include a connector, backshell, contacts, or other connector-kit components. Confirm compatibility with the intended Garmin installation before ordering.</p>',
  '336-00022-00':
    '<p><strong>Garmin Size 20 Mil-Crimp Socket Contact</strong></p><p>Garmin part number <strong>336-00022-00</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one contact to the order. This is not a pack or connector kit.</p><p>Confirm wire size, tooling, and connector compatibility before ordering.</p>',
  '336-00055-00':
    '<p><strong>Garmin Size 22 Mil-Crimp Socket Contact</strong></p><p>Garmin part number <strong>336-00055-00</strong>.</p><p><strong>Sold individually:</strong> quantity 1 adds one contact to the order. This is not a pack or connector kit.</p><p>Confirm wire size, tooling, and connector compatibility before ordering.</p>',
  '330-00408-62':
    '<p><strong>Garmin 62-Pin High-Density D-Sub Female Connector</strong></p><p>Garmin part number <strong>330-00408-62</strong>.</p><p>This is a <strong>special-order item</strong> available to order through RWAS and obtained from Garmin by phone order. Garmin availability and delivery timing are confirmed after purchase; this listing does not represent on-hand stock or a delivery estimate.</p><p>Connector contacts, backshell, termination style, and equipment compatibility are not specified by this listing and must be confirmed separately if required.</p>',
  '330-90006-01':
    '<p><strong>Garmin D-Sub Slide Lock Kit, 15/26 Pin</strong></p><p>Garmin part number <strong>330-90006-01</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one slide lock kit to the order.</p><p>Confirm connector size and compatibility with the intended Garmin installation before ordering.</p>',
  '330-90006-02':
    '<p><strong>Garmin Slide Lock Kit</strong></p><p>Garmin part number <strong>330-90006-02</strong>.</p><p><strong>Order unit:</strong> quantity 1 adds one slide lock kit to the order. Confirm connector size and compatibility with the intended Garmin installation before ordering.</p>',
  'K10-00280-51': DUAL_G5_DESCRIPTION,
  '010-01560-31': GDL_82_DESCRIPTION,
};

function loadEnv(path) {
  const contents = fs.readFileSync(path, 'utf8');
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const separator = line.indexOf('=');
    const key = line.slice(0, separator).trim();
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
    if (!process.env[key]) process.env[key] = value;
  }
}

function money(value) {
  return Number(value).toFixed(2);
}

function normalizeTags(tags, extraConflictingTags = []) {
  const conflictingTags = new Set([
    ...CONFLICTING_TAGS,
    ...extraConflictingTags.map((tag) => tag.toLowerCase()),
  ]);
  const kept = tags.filter((tag) => !conflictingTags.has(tag.toLowerCase()));
  const existing = new Set(kept.map((tag) => tag.toLowerCase()));
  for (const tag of REQUIRED_TAGS) {
    if (!existing.has(tag.toLowerCase())) kept.push(tag);
  }
  return kept;
}

function sameTags(left, right) {
  const normalize = (tags) =>
    [...tags]
      .map((tag) => tag.toLowerCase())
      .sort()
      .join('\n');
  return normalize(left) === normalize(right);
}

async function shopifyGraphql(query, variables = {}) {
  const domain = process.env.SHOPIFY_STORE_DOMAIN;
  const token = process.env.SHOPIFY_ADMIN_TOKEN;
  const version = process.env.SHOPIFY_API_VERSION || '2026-01';
  if (!domain || !token) {
    throw new Error(
      `Missing SHOPIFY_STORE_DOMAIN or SHOPIFY_ADMIN_TOKEN in ${SHOPIFY_ENV_PATH}`,
    );
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await fetch(
      `https://${domain}/admin/api/${version}/graphql.json`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token,
        },
        body: JSON.stringify({ query, variables }),
      },
    );
    if (response.status === 429) {
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(1000 * 2 ** attempt, 15000)),
      );
      continue;
    }
    if (!response.ok) {
      throw new Error(`Shopify Admin API returned HTTP ${response.status}`);
    }
    const payload = await response.json();
    if (payload.errors?.length) {
      const throttled = payload.errors.some((error) =>
        String(error.message || error)
          .toLowerCase()
          .includes('throttled'),
      );
      if (throttled) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(1000 * 2 ** attempt, 15000)),
        );
        continue;
      }
      throw new Error(JSON.stringify(payload.errors));
    }
    return payload.data;
  }
  throw new Error('Shopify Admin throttling retries exhausted');
}

function assertNoUserErrors(result, field) {
  const errors = result[field]?.userErrors || [];
  if (errors.length) throw new Error(JSON.stringify(errors));
}

async function findCollection() {
  const data = await shopifyGraphql(
    `query RetailCollection($query: String!) {
      collections(first: 10, query: $query) {
        nodes { id handle title }
      }
    }`,
    { query: `handle:${RETAIL_COLLECTION_HANDLE}` },
  );
  const collection = data.collections.nodes.find(
    (node) => node.handle === RETAIL_COLLECTION_HANDLE,
  );
  if (!collection) {
    throw new Error(`Missing Shopify collection: ${RETAIL_COLLECTION_HANDLE}`);
  }
  return collection;
}

async function findSku(sku) {
  const data = await shopifyGraphql(
    `query ProductBySku($query: String!) {
      products(first: 20, query: $query) {
        nodes {
          id
          title
          handle
          productType
          status
          tags
          descriptionHtml
          dealerOnly: metafield(namespace: "custom", key: "dealer_only") {
            id
            value
            type
          }
          collections(first: 50) { nodes { id handle } }
          variants(first: 100) {
            nodes { id sku price }
          }
        }
      }
    }`,
    { query: `sku:${sku}` },
  );

  const matches = [];
  for (const product of data.products.nodes) {
    if (product.status !== 'ACTIVE') continue;
    for (const variant of product.variants.nodes) {
      if (variant.sku === sku) matches.push({ product, variant });
    }
  }
  return matches;
}

async function buildAudit(
  priceAuthority,
  collection,
  policies = OTC_RETAIL_PRODUCTS,
) {
  const records = [];
  for (const policy of policies) {
    const authority =
      approvedPublicPrice(policy.sku) ||
      PUBLIC_PRICE_AUTHORITIES[policy.sku] ||
      priceAuthority.rows[policy.sku];
    if (!authority || !Number.isFinite(Number(authority.list_price))) {
      records.push({
        ...policy,
        state: 'missing-price-authority',
      });
      continue;
    }

    const matches = await findSku(policy.sku);
    if (matches.length !== 1) {
      records.push({
        ...policy,
        expectedPrice: money(authority.list_price),
        state:
          matches.length === 0 ? 'missing-storefront-product' : 'ambiguous-sku',
        matchCount: matches.length,
      });
      continue;
    }

    const { product, variant } = matches[0];
    if (
      policy.productId &&
      (product.id !== policy.productId ||
        variant.id !== policy.variantId ||
        product.handle !== policy.handle ||
        product.variants.nodes.length !== 1)
    ) {
      records.push({
        ...policy,
        state: 'ambiguous-sku',
        matchCount: matches.length,
      });
      continue;
    }
    const nextTags = normalizeTags(product.tags, policy.removeTags);
    const currentTagNames = new Set(
      product.tags.map((tag) => tag.toLowerCase()),
    );
    const nextTagNames = new Set(nextTags.map((tag) => tag.toLowerCase()));
    const addedTags = nextTags.filter(
      (tag) => !currentTagNames.has(tag.toLowerCase()),
    );
    const removedTags = product.tags.filter(
      (tag) => !nextTagNames.has(tag.toLowerCase()),
    );
    const inRetailCollection = product.collections.nodes.some(
      (node) => node.id === collection.id,
    );
    const expectedPrice = money(authority.list_price);
    const changes = {
      productType:
        product.productType !== (policy.productType || 'Avionics — Certified'),
      tags: !sameTags(product.tags, nextTags),
      retailPrice: money(variant.price) !== expectedPrice,
      retailCollection: !inRetailCollection,
      description:
        Boolean(POLICY_DESCRIPTIONS[policy.sku]) &&
        product.descriptionHtml.trim() !== POLICY_DESCRIPTIONS[policy.sku],
      dealerOnlyMetafield: Boolean(
        policy.removeDealerOnlyMetafield && product.dealerOnly,
      ),
    };

    records.push({
      ...policy,
      state: Object.values(changes).some(Boolean)
        ? 'changes-required'
        : 'verified',
      productId: product.id,
      variantId: variant.id,
      handle: product.handle,
      title: product.title,
      currentPrice: money(variant.price),
      expectedPrice,
      currentProductType: product.productType,
      inRetailCollection,
      currentTags: product.tags,
      nextTags,
      addedTags,
      removedTags,
      currentDealerOnlyMetafield: product.dealerOnly,
      changes,
    });
  }
  return records;
}

async function updateProduct(record) {
  const product = {
    id: record.productId,
    productType: record.productType || 'Avionics — Certified',
    tags: record.nextTags,
  };
  if (POLICY_DESCRIPTIONS[record.sku]) {
    product.descriptionHtml = POLICY_DESCRIPTIONS[record.sku];
  }

  const result = await shopifyGraphql(
    `mutation ReconcileOtcProduct($product: ProductUpdateInput!) {
      productUpdate(product: $product) {
        product { id handle }
        userErrors { field message }
      }
    }`,
    { product },
  );
  assertNoUserErrors(result, 'productUpdate');
}

async function updateVariantPrice(record) {
  const result = await shopifyGraphql(
    `mutation ReconcileOtcPrice($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        productVariants { id sku price }
        userErrors { field message }
      }
    }`,
    {
      productId: record.productId,
      variants: [{ id: record.variantId, price: record.expectedPrice }],
    },
  );
  assertNoUserErrors(result, 'productVariantsBulkUpdate');
}

async function addToCollection(record, collection) {
  const result = await shopifyGraphql(
    `mutation AddOtcProductToRetail($id: ID!, $productIds: [ID!]!) {
      collectionAddProducts(id: $id, productIds: $productIds) {
        userErrors { field message }
      }
    }`,
    { id: collection.id, productIds: [record.productId] },
  );
  const errors = result.collectionAddProducts.userErrors.filter(
    (error) => !error.message.toLowerCase().includes('already exists'),
  );
  if (errors.length) throw new Error(JSON.stringify(errors));
}

async function deleteDealerOnlyMetafield(record) {
  const result = await shopifyGraphql(
    `mutation DeleteDealerOnlyMetafield($metafields: [MetafieldIdentifierInput!]!) {
      metafieldsDelete(metafields: $metafields) {
        deletedMetafields { ownerId namespace key }
        userErrors { field message }
      }
    }`,
    {
      metafields: [
        {
          ownerId: record.productId,
          namespace: 'custom',
          key: 'dealer_only',
        },
      ],
    },
  );
  assertNoUserErrors(result, 'metafieldsDelete');
}

async function applyAudit(records, collection) {
  const actionable = records.filter(
    (record) => record.state === 'changes-required',
  );
  for (const record of actionable) {
    if (
      record.changes.productType ||
      record.changes.tags ||
      record.changes.description
    ) {
      await updateProduct(record);
    }
    if (record.changes.retailPrice) await updateVariantPrice(record);
    if (record.changes.retailCollection) {
      await addToCollection(record, collection);
    }
    if (record.changes.dealerOnlyMetafield) {
      await deleteDealerOnlyMetafield(record);
    }
  }
  return actionable.length;
}

function publicRecord(record) {
  const {
    productId: _productId,
    variantId: _variantId,
    currentTags: _currentTags,
    nextTags: _nextTags,
    currentDealerOnlyMetafield: _currentDealerOnlyMetafield,
    ...safe
  } = record;
  return safe;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const requestedSkus = process.argv
    .filter((argument) => argument.startsWith('--sku='))
    .map((argument) => argument.slice('--sku='.length).trim())
    .filter(Boolean);
  const requestedSkuSet = new Set(requestedSkus);
  const policies = requestedSkus.length
    ? OTC_RETAIL_PRODUCTS.filter((policy) => requestedSkuSet.has(policy.sku))
    : OTC_RETAIL_PRODUCTS;
  const unknownSkus = requestedSkus.filter(
    (sku) => !OTC_RETAIL_PRODUCTS.some((policy) => policy.sku === sku),
  );
  if (unknownSkus.length) {
    throw new Error(
      `Requested SKU is not in OTC policy: ${unknownSkus.join(', ')}`,
    );
  }
  if (apply) assertReviewedCommercialWrites(policies.map((p) => p.sku));
  loadEnv(SHOPIFY_ENV_PATH);

  const priceAuthority = JSON.parse(
    fs.readFileSync(PRICE_AUTHORITY_PATH, 'utf8'),
  );
  const collection = await findCollection();
  const before = await buildAudit(priceAuthority, collection, policies);
  const blockers = before.filter((record) =>
    ['missing-price-authority', 'ambiguous-sku'].includes(record.state),
  );
  if (blockers.length) {
    throw new Error(
      `Unsafe catalog state: ${blockers.map((record) => `${record.sku}:${record.state}`).join(', ')}`,
    );
  }

  let mutationsApplied = 0;
  if (apply) mutationsApplied = await applyAudit(before, collection);
  const after = apply
    ? await buildAudit(priceAuthority, collection, policies)
    : before;
  const failedVerification = after.filter(
    (record) =>
      !['verified', 'missing-storefront-product'].includes(record.state),
  );

  const selectedAuthorities = policies.map((policy) => {
    const reviewed = approvedPublicPrice(policy.sku);
    const exact = reviewed || PUBLIC_PRICE_AUTHORITIES[policy.sku];
    const authority = exact || priceAuthority.rows[policy.sku];
    return {
      sku: policy.sku,
      authorityType: exact ? 'exact-current-authority' : 'retained-cache-row',
      list_price: Number(authority.list_price),
      priceType: authority.priceType || 'List',
      source: authority.source || priceAuthority.source,
      accessed: authority.accessed || authority.asOf || null,
    };
  });

  const output = {
    mode: apply ? 'apply' : 'dry-run',
    policySource: POLICY_SOURCE,
    priceAuthority: {
      fallbackSource: {
        source: priceAuthority.source,
        modified: priceAuthority.modified,
        sha256: priceAuthority.sha256,
        status:
          'Retained fallback cache; evaluate printed expiry before current use. Not used for SKUs with an exact current authority.',
      },
      selectedAuthorities,
      publicSources: Object.entries(PUBLIC_PRICE_AUTHORITIES).map(
        ([sku, authority]) => ({ sku, ...authority }),
      ),
    },
    retailCollection: {
      handle: collection.handle,
      title: collection.title,
    },
    policySkuCount: policies.length,
    mutationsApplied,
    results: after.map(publicRecord),
    catalogGaps: [],
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);

  if (apply && failedVerification.length) {
    throw new Error(
      `Post-apply verification failed: ${failedVerification.map((record) => `${record.sku}:${record.state}`).join(', ')}`,
    );
  }
}

export {
  OTC_RETAIL_PRODUCTS,
  PUBLIC_PRICE_AUTHORITIES,
  POLICY_DESCRIPTIONS,
  POLICY_SOURCE,
  buildAudit,
  applyAudit,
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    process.stderr.write(
      `Garmin OTC reconciliation failed: ${error.message}\n`,
    );
    process.exitCode = 1;
  });
