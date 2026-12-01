import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const SITE = 'https://www.rogerwilcoaviation.com';

const SOURCE_PAGES = [
  { file: 'app/page.tsx', url: `${SITE}/`, title: 'RWAS Home', topic: 'overview' },
  { file: 'app/about/page.tsx', url: `${SITE}/about`, title: 'About RWAS', topic: 'company' },
  { file: 'app/contact/page.tsx', url: `${SITE}/contact`, title: 'Contact RWAS', topic: 'contact' },
  { file: 'app/locations/yankton/page.tsx', url: `${SITE}/locations/yankton`, title: 'Yankton KYKN Location', topic: 'contact' },
  { file: 'app/terms/page.tsx', url: `${SITE}/terms`, title: 'RWAS Terms & Rates', topic: 'terms' },
  { file: 'app/financing/page.tsx', url: `${SITE}/financing`, title: 'Avionics & Maintenance Financing', topic: 'financing' },
  { file: 'app/shop-capabilities/page.tsx', url: `${SITE}/shop-capabilities`, title: 'Shop Capabilities', topic: 'capabilities' },
  { file: 'app/services/page.tsx', url: `${SITE}/services`, title: 'Aircraft Services Overview', topic: 'services' },
  {
    file: 'app/services/garmin-installation-northern-plains/page.tsx',
    url: `${SITE}/services/garmin-installation-northern-plains`,
    title: 'Garmin Avionics Installation at KYKN',
    topic: 'garmin',
  },
  {
    file: 'app/services/g3x-touch-installation/page.tsx',
    url: `${SITE}/services/g3x-touch-installation`,
    title: 'Garmin G3X Touch Installation',
    topic: 'garmin',
  },
  {
    file: 'app/services/gtn-xi-navigator-installation/page.tsx',
    url: `${SITE}/services/gtn-xi-navigator-installation`,
    title: 'Garmin GTN 650Xi & 750Xi Installation',
    topic: 'garmin',
  },
  {
    file: 'app/services/gfc-500-autopilot-installation/page.tsx',
    url: `${SITE}/services/gfc-500-autopilot-installation`,
    title: 'Garmin GFC 500 Autopilot Installation',
    topic: 'garmin',
  },
  {
    file: 'app/services/ads-b-installation/page.tsx',
    url: `${SITE}/services/ads-b-installation`,
    title: 'ADS-B Out Installation & Transponders',
    topic: 'garmin',
  },
  {
    file: 'app/panel-planner/page.tsx',
    url: `${SITE}/panel-planner`,
    title: 'RWAS Garmin Panel Planner',
    topic: 'planners',
  },
  {
    file: 'app/axis-system-planner/page.tsx',
    url: `${SITE}/axis-system-planner`,
    title: 'Garmin AXIS Build-A-System Planner',
    topic: 'planners',
  },
  {
    file: 'app/services/ndt-inspection/page.tsx',
    url: `${SITE}/services/ndt-inspection`,
    title: 'Aircraft NDT Inspection & Testing',
    topic: 'ndt',
  },
  {
    file: 'app/services/fiber-laser-fabrication/page.tsx',
    url: `${SITE}/services/fiber-laser-fabrication`,
    title: 'Aircraft Fiber Laser Fabrication',
    topic: 'fabrication',
  },
  {
    file: 'app/services/custom-printing-finishing/page.tsx',
    url: `${SITE}/services/custom-printing-finishing`,
    title: 'UV Printing & Powder Coating',
    topic: 'fabrication',
  },
  {
    file: 'app/services/custom-printing-finishing/uv-printing/page.tsx',
    url: `${SITE}/services/custom-printing-finishing/uv-printing`,
    title: 'UV Printing Service',
    topic: 'fabrication',
  },
  {
    file: 'app/services/custom-printing-finishing/powder-coating/page.tsx',
    url: `${SITE}/services/custom-printing-finishing/powder-coating`,
    title: 'Powder Coating Service',
    topic: 'fabrication',
  },
  {
    file: 'app/services/aircraft-maintenance/page.tsx',
    url: `${SITE}/services/aircraft-maintenance`,
    title: 'Aircraft Maintenance & Annual Inspections',
    topic: 'maintenance',
  },
  {
    file: 'app/services/rotax-repair/page.tsx',
    url: `${SITE}/services/rotax-repair`,
    title: 'Rotax Aircraft Engine Maintenance',
    topic: 'rotax',
  },
  {
    file: 'app/services/pre-buy-inspection/page.tsx',
    url: `${SITE}/services/pre-buy-inspection`,
    title: 'Pre-Buy Facility Recommendations',
    topic: 'prebuy',
  },
  {
    file: 'app/aircraft-for-sale/page.tsx',
    url: `${SITE}/aircraft-for-sale`,
    title: 'RWAS Aviation Exchange',
    topic: 'exchange',
  },
];

function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;|&lsquo;|&apos;/g, "'")
    .replace(/&rdquo;|&ldquo;|&quot;/g, '"')
    .replace(/&mdash;/g, ' — ')
    .replace(/&ndash;/g, '–')
    .replace(/&middot;/g, ' · ')
    .replace(/&rarr;/g, '->')
    .replace(/&times;/g, '×')
    .replace(/&nbsp;/g, ' ');
}

function extractReadableTextFromTsx(source, file = '') {
  // Prefer everything from `<main` downward so imports/metadata code aren't mixed in,
  // plus any FAQ / JSON-LD text or string arrays above it.
  const jsonLdStrings = [];
  for (const match of source.matchAll(/(?:text|description|name):\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) {
    const val = match[2].replace(/\s+/g, ' ').trim();
    if (val.length > 24 && !val.startsWith('http') && !val.startsWith('/')) {
      jsonLdStrings.push(val);
    }
  }
  const mainMatch = source.match(/<main\b[\s\S]*?<\/main>/);
  let htmlChunk = mainMatch ? mainMatch[0] : source;
  if (file.endsWith('app/terms/page.tsx')) {
    const termsIdx = htmlChunk.indexOf('RWAS SERVICE AGREEMENT TERMS');
    if (termsIdx !== -1) htmlChunk = htmlChunk.slice(Math.max(0, termsIdx - 40));
  }
  const cleaned = decodeEntities(
    htmlChunk
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/\{siteMetadata\.businessName\}/g, 'Roger Wilco Aviation Services')
      .replace(/className=\{?[^>\n]+\}?/g, ' ')
      .replace(/aria-[a-z-]+=\{?[^>\n]+\}?/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\{['"`]([^'"`]+)['"`]\}/g, ' $1 ')
      .replace(/\{[^}]{0,200}\}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  const combined = [...new Set([...jsonLdStrings, cleaned])]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return combined.slice(0, 4500);
}

function cleanMarkdown(md) {
  return String(md || '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function main() {
  const root = resolve('.');
  const entries = [];

  for (const page of SOURCE_PAGES) {
    try {
      const raw = await readFile(resolve(root, page.file), 'utf8');
      const text = extractReadableTextFromTsx(raw, page.file);
      if (text) {
        entries.push({
          id: 'page:' + new URL(page.url).pathname,
          kind: 'page',
          topic: page.topic,
          title: page.title,
          url: page.url,
          text,
        });
      }
    } catch (error) {
      console.warn(`Skipping ${page.file}: ${error.message}`);
    }
  }

  // Published blog articles
  try {
    const blogRaw = JSON.parse(
      await readFile(resolve(root, 'public/blog-articles.json'), 'utf8'),
    );
    const articles = Array.isArray(blogRaw)
      ? blogRaw
      : blogRaw.articles || [];
    for (const article of articles) {
      if (article.status && article.status !== 'published') continue;
      const slug = article.id || article.slug;
      if (!slug || !article.title) continue;
      const bodyText = cleanMarkdown(
        article.body_markdown || article.body || article.lead || '',
      );
      const summaryText = [article.lead, bodyText]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2200);
      entries.push({
        id: `blog:${slug}`,
        kind: 'blog',
        topic: 'blog',
        date: article.date || '',
        title: article.title,
        url: `${SITE}/blog/${slug}`,
        text: `${article.title} (${article.date || 'undated'}). ${summaryText}`.slice(
          0,
          2400,
        ),
      });
    }
  } catch (error) {
    console.warn(`Skipping blog-articles.json: ${error.message}`);
  }

  // llms.txt summary
  try {
    const llms = await readFile(resolve(root, 'public/llms.txt'), 'utf8');
    entries.push({
      id: 'meta:llms-txt',
      kind: 'summary',
      topic: 'overview',
      title: 'RWAS Official Website Summary (llms.txt)',
      url: `${SITE}/llms.txt`,
      text: cleanMarkdown(llms).slice(0, 3200),
    });
  } catch {}

  const payloadForHash = JSON.stringify(entries);
  const corpusHash = createHash('sha256')
    .update(payloadForHash)
    .digest('hex')
    .slice(0, 16);

  const knowledgeData = {
    knowledgeVersion: '2026-11-30-rwas-v2',
    corpusHash,
    entries,
  };

  const outFile = resolve(root, 'lib/jerry-knowledge-data.mjs');
  const fileContents =
    '// Generated by scripts/generate-jerry-knowledge.mjs. Do not edit by hand.\n' +
    `export const JERRY_KNOWLEDGE_CORPUS = ${JSON.stringify(knowledgeData, null, 2)};\n`;

  await writeFile(outFile, fileContents, 'utf8');
  console.log(
    `Generated ${outFile} (${entries.length} entries, hash=${corpusHash}, ${(Buffer.byteLength(fileContents) / 1024).toFixed(1)} KB)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
