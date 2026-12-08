/* eslint-disable @next/next/no-img-element */
/*
 * Blog Article template — Ship 1 refactor (2026-04-21, revised)
 *
 * Chrome now matches the approved D2 PDP mockup at /preview/pdp_mockup.html:
 *   Dateline (ink strip) -> Masthead (bone, gold double rule)
 *   -> primary Nav (single row) -> CredentialsBar (bone, below nav)
 *   -> BulletinBar (ink strip, outlined pill) -> <main.bs-stage> -> Footer
 *
 * Article content is preserved verbatim (title, byline, body, sidebars,
 * schema.org JSON-LD). The hero image is wrapped in a Specimen card for
 * the letterpress lift; body prose and sidebars flow on the watermark
 * (no outer hero Specimen card).
 *
 * newspaper.css is still imported because renderMarkdownBody emits
 * np-body-text / np-headline-xl / np-kicker / np-byline / np-drop /
 * np-pull-quote / np-box / np-ad-btn classes defined there. Porting
 * those into the broadsheet token system is a follow-on ship.
 */
import '../../newspaper.css';
import blogData from '../../../public/blog-articles.json';
import { notFound } from 'next/navigation';
import Link from 'next/link';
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
import { serviceLinksForBlogArticle } from '@/lib/service-links';
import { blogImageDimensions } from '@/data/blog-image-dimensions';

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdown(text: string) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(
      /\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g,
      (_match, label: string, href: string) => {
        const isAxisPlanner = href.includes('/axis-system-planner/');
        const className = isAxisPlanner ? ' class="np-axis-planner-cta"' : '';
        const inlineStyle = isAxisPlanner
          ? ' style="display:inline-flex;align-items:center;justify-content:space-between;gap:18px;width:100%;max-width:430px;box-sizing:border-box;padding:13px 16px;border:2px solid #151515;background:#d8a928;color:#151515;font-family:Arial,sans-serif;font-size:14px;font-weight:800;line-height:1.2;letter-spacing:.04em;text-decoration:none;text-transform:uppercase;box-shadow:4px 4px 0 #151515;"'
          : '';
        const arrow = isAxisPlanner
          ? '<span aria-hidden="true">\u2192</span>'
          : '';
        const isInternal = href.startsWith(
          'https://www.rogerwilcoaviation.com/',
        );
        const attributedHref =
          isAxisPlanner && !href.includes('?')
            ? `${href}?source=article`
            : href;
        return `<a href="${attributedHref}"${className}${inlineStyle}${isInternal ? '' : ' target="_blank" rel="noopener noreferrer"'}>${label}${arrow}</a>`;
      },
    );
}

function renderMarkdownBody(markdown?: string) {
  if (!markdown) return [] as string[];

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let usedDrop = false;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const cls = usedDrop ? 'np-body-text' : 'np-body-text np-drop';
    usedDrop = true;
    blocks.push(
      `<p class="${cls}">${formatInlineMarkdown(paragraph.join(' '))}</p>`,
    );
    paragraph = [];
  };

  const flushList = () => {
    if (!listItems.length) return;
    const isPlannerCtaList = listItems.every((item) =>
      item.includes('/axis-system-planner/'),
    );
    blocks.push(
      `<ul${isPlannerCtaList ? ' class="np-axis-planner-cta-list"' : ''} style="margin:10px 0 10px 22px;">${listItems
        .map(
          (item) =>
            `<li class="np-body-text" style="text-align:left; margin:4px 0;">${formatInlineMarkdown(item)}</li>`,
        )
        .join('')}</ul>`,
    );
    listItems = [];
  };

  const imageMatch = (line: string) =>
    line.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/);

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    const image = imageMatch(trimmed);
    if (image) {
      flushParagraph();
      flushList();
      const [, alt, src] = image;
      const isAuthorThumbnail = src.endsWith('/dane-allison.jpg');
      const dimensions = blogImageDimensions[src];
      const dimensionAttributes = dimensions
        ? ` width="${dimensions.width}" height="${dimensions.height}"`
        : '';
      blocks.push(
        isAuthorThumbnail
          ? `<figure style="float:right;width:140px;max-width:35%;margin:0 0 18px 24px;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${dimensionAttributes} loading="lazy" decoding="async" style="width:100%;height:auto;border:1px solid #1a1a1a;display:block;" /><figcaption class="np-kicker" style="margin-top:6px;">${escapeHtml(alt)}</figcaption></figure>`
          : `<figure style="margin:18px 0;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${dimensionAttributes} loading="lazy" decoding="async" style="width:100%;height:auto;border:1px solid #1a1a1a;display:block;" /><figcaption class="np-kicker" style="margin-top:6px;">${escapeHtml(alt)}</figcaption></figure>`,
      );
      continue;
    }
    if (/^###\s+/.test(trimmed)) {
      flushParagraph();
      flushList();
      blocks.push(
        `<h3 class="np-headline-md" style="margin-top:14px;">${formatInlineMarkdown(trimmed.replace(/^###\s+/, ''))}</h3>`,
      );
      continue;
    }
    if (/^##\s+/.test(trimmed)) {
      flushParagraph();
      flushList();
      blocks.push(
        `<h2 class="np-headline-xl" style="font-size:22px; margin-top:14px;">${formatInlineMarkdown(trimmed.replace(/^##\s+/, ''))}</h2>`,
      );
      continue;
    }
    if (/^-\s+/.test(trimmed)) {
      flushParagraph();
      listItems.push(trimmed.replace(/^-\s+/, ''));
      continue;
    }
    paragraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function youtubeEmbedUrl(value?: string) {
  if (!value) return null;

  const match = value.match(
    /(?:youtube\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return match ? `https://www.youtube.com/embed/${match[1]}` : null;
}

const publishedArticles = blogData.articles.filter(
  (article) => article.status === 'published',
);
const allArticles = blogData.articles;

export async function generateStaticParams() {
  // Export draft article pages too so direct review links work on Cloudflare Pages.
  // The public blog index still filters to publishedArticles only.
  return allArticles.map((article) => ({ slug: article.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = allArticles.find((entry) => entry.id === slug);

  if (!article) {
    return {
      title: { absolute: 'Article not found | Roger Wilco Aviation Services' },
    };
  }

  const siteUrl = 'https://www.rogerwilcoaviation.com';
  const articleUrl = `${siteUrl}/blog/${article.id}`;
  const imageUrl = article.image
    ? article.image.startsWith('http')
      ? article.image
      : `${siteUrl}${article.image}`
    : `${siteUrl}/newspaper/images/logo.png`;

  const seoTitle = truncateMeta(
    (article as { seo_title?: string }).seo_title || `${article.title} | RWAS`,
    60,
  );
  const seoDescription = truncateMeta(
    (article as { meta_description?: string }).meta_description || article.lead,
    155,
  );
  const updatedTime = (article as { updated_at?: string }).updated_at;

  return {
    title: { absolute: seoTitle },
    description: seoDescription,
    alternates: { canonical: articleUrl },
    openGraph: {
      title: article.title,
      description: seoDescription,
      url: articleUrl,
      type: 'article',
      publishedTime:
        (article as { published_at?: string }).published_at || article.date,
      modifiedTime: updatedTime,
      authors: article.byline ? [article.byline] : undefined,
      images: [
        {
          url: imageUrl,
          alt: (article as { image_alt?: string }).image_alt || article.title,
        },
      ],
    },
    robots:
      article.status === 'published'
        ? undefined
        : { index: false, follow: false, noarchive: true },
    twitter: {
      card: 'summary_large_image',
      title: article.title,
      description: seoDescription,
      images: [imageUrl],
    },
  };
}

export default async function BlogArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = allArticles.find((entry) => entry.id === slug);

  if (!article) notFound();

  const relatedArticles = publishedArticles
    .filter((entry) => entry.id !== article.id)
    .slice(0, 4);
  const markdownBlocks = renderMarkdownBody(
    (article as { body_markdown?: string }).body_markdown,
  );
  const videoEmbedUrl = youtubeEmbedUrl(
    (article as { video_url?: string }).video_url,
  );
  const ctaLabel = (article as { cta_label?: string }).cta_label;
  const ctaUrl = (article as { cta_url?: string }).cta_url;
  const articleImageAlt =
    (article as { image_alt?: string }).image_alt || article.title;
  const articleImageDimensions = article.image
    ? blogImageDimensions[article.image]
    : undefined;
  const relatedServiceLinks = serviceLinksForBlogArticle(article);

  const siteUrl = 'https://www.rogerwilcoaviation.com';
  const articleUrl = `${siteUrl}/blog/${article.id}`;
  const imageUrl = article.image
    ? article.image.startsWith('http')
      ? article.image
      : `${siteUrl}${article.image}`
    : `${siteUrl}/newspaper/images/logo.png`;
  const seoDescription = truncateMeta(
    (article as { meta_description?: string }).meta_description || article.lead,
    155,
  );
  const updatedTime = (article as { updated_at?: string }).updated_at;
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${articleUrl}#article`,
    headline: article.title,
    description: seoDescription,
    image: [imageUrl],
    datePublished:
      (article as { published_at?: string }).published_at || article.date,
    dateModified:
      updatedTime ||
      (article as { published_at?: string }).published_at ||
      article.date,
    author:
      article.author === 'Roger Wilco Aviation Services'
        ? {
            '@type': 'Organization',
            name: article.byline || 'Roger Wilco Aviation Services',
            url: siteUrl,
          }
        : {
            '@type': 'Person',
            name: article.author,
            affiliation: {
              '@type': 'Organization',
              name: 'Roger Wilco Aviation Services',
              url: siteUrl,
            },
          },
    publisher: {
      '@type': 'Organization',
      name: 'Roger Wilco Aviation Services',
      '@id': `${siteUrl}#organization`,
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/newspaper/images/logo.png`,
      },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
    articleSection: article.category,
    keywords: (article as { tags?: string[] }).tags
      ? (article as { tags: string[] }).tags.join(', ')
      : undefined,
    mentions: relatedServiceLinks.length
      ? relatedServiceLinks.map((service) => ({
          '@type': 'Service',
          name: service.label,
          url: `${siteUrl}${service.href}`,
        }))
      : undefined,
    isPartOf: { '@id': `${siteUrl}#website` },
  };

  return (
    <BroadsheetLayout>
      {/* Article schema.org JSON-LD (P2.4) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }}
      />

      <Dateline />
      <Masthead />
      <BroadsheetNav activeHref="/blog/" />
      <CredentialsBar />
      <BulletinBar />

      <main id="main-content" tabIndex={-1} className="bs-stage">
        {/* Article header — kicker, title, byline. Flows directly on watermark. */}
        <header
          style={{
            borderBottom: '2px solid var(--ink-900)',
            padding: '4px 0 18px',
          }}
        >
          <span className="np-kicker">
            {article.category.replace(/-/g, ' ')}
          </span>
          <h1
            className="np-headline-xl"
            style={{ fontSize: '34px', margin: '6px 0' }}
          >
            {article.title}
          </h1>
          <div className="np-byline">
            {article.byline} &middot; {article.date} &middot; {article.source}
          </div>
        </header>

        <div
          className="rwas-article-grid"
          style={{
            gap: 0,
            padding: '22px 0',
            alignItems: 'start',
          }}
        >
          {/* Body column */}
          <div className="rwas-article-body">
            {article.subtitle ? (
              <p
                className="np-body-text"
                style={{
                  fontStyle: 'italic',
                  fontSize: '18px',
                  lineHeight: 1.5,
                  marginBottom: '14px',
                }}
              >
                {article.subtitle}
              </p>
            ) : null}

            {article.image ? (
              <figure style={{ margin: '0 0 18px' }}>
                <Specimen variant="hero">
                  <a
                    href="#article-image-zoom"
                    className="bs-product-image-link"
                    aria-label={`Click image to enlarge: ${articleImageAlt}`}
                  >
                    <img
                      src={article.image}
                      alt={articleImageAlt}
                      width={articleImageDimensions?.width}
                      height={articleImageDimensions?.height}
                      fetchPriority="high"
                      decoding="async"
                      style={{
                        width: '100%',
                        height: 'auto',
                        display: 'block',
                      }}
                    />
                    <span>Click image to enlarge</span>
                  </a>
                </Specimen>
                <div
                  id="article-image-zoom"
                  className="bs-product-image-lightbox"
                  aria-label={`Expanded ${articleImageAlt}`}
                >
                  <a
                    className="bs-product-image-lightbox__backdrop"
                    href="#"
                    aria-label="Close expanded image"
                  />
                  <div className="bs-product-image-lightbox__panel">
                    <a
                      className="bs-product-image-lightbox__close"
                      href="#"
                      aria-label="Close expanded image"
                    >
                      ×
                    </a>
                    <img
                      src={article.image}
                      alt={articleImageAlt}
                      width={articleImageDimensions?.width}
                      height={articleImageDimensions?.height}
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                </div>
                {(article as { image_caption?: string }).image_caption ? (
                  <figcaption
                    className="np-kicker"
                    style={{ marginTop: '6px' }}
                  >
                    {(article as { image_caption?: string }).image_caption}
                  </figcaption>
                ) : null}
                {(article as { image_credit?: string }).image_credit ? (
                  <figcaption
                    className="np-kicker"
                    style={{ marginTop: '6px' }}
                  >
                    {(article as { image_credit_url?: string })
                      .image_credit_url ? (
                      <a
                        href={
                          (article as { image_credit_url?: string })
                            .image_credit_url
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        {(article as { image_credit?: string }).image_credit}
                      </a>
                    ) : (
                      (article as { image_credit?: string }).image_credit
                    )}
                    {(article as { image_license?: string }).image_license ? (
                      <>
                        {' · '}
                        {(article as { image_license_url?: string })
                          .image_license_url ? (
                          <a
                            href={
                              (article as { image_license_url?: string })
                                .image_license_url
                            }
                            target="_blank"
                            rel="noreferrer"
                          >
                            {
                              (article as { image_license?: string })
                                .image_license
                            }
                          </a>
                        ) : (
                          (article as { image_license?: string }).image_license
                        )}
                      </>
                    ) : null}
                  </figcaption>
                ) : null}
              </figure>
            ) : null}

            <p className="np-body-text np-drop">{article.lead}</p>
            {ctaLabel && ctaUrl ? (
              <p style={{ margin: '18px 0 22px' }}>
                <a
                  className="bs-cta-primary"
                  href={ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {ctaLabel}
                </a>
              </p>
            ) : null}
            {videoEmbedUrl ? (
              <figure style={{ margin: '18px 0' }}>
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    paddingBottom: '56.25%',
                    border: '1px solid var(--ink-900)',
                    background: '#000',
                  }}
                >
                  <iframe
                    src={videoEmbedUrl}
                    title={
                      (article as { video_title?: string }).video_title ||
                      `${article.title} video`
                    }
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      border: 0,
                    }}
                  />
                </div>
                <figcaption className="np-kicker" style={{ marginTop: '6px' }}>
                  Garmin AXIS Flight Displays: The Center of Your Panel
                </figcaption>
              </figure>
            ) : null}
            {markdownBlocks.length
              ? markdownBlocks.map((block, index) => (
                  <div
                    key={index}
                    dangerouslySetInnerHTML={{ __html: block }}
                  />
                ))
              : article.body.map((paragraph, index) => (
                  <p key={index} className="np-body-text">
                    {paragraph}
                  </p>
                ))}

            <div className="np-pull-quote" style={{ marginTop: '18px' }}>
              For current pricing or installation scheduling, call RWAS at{' '}
              <a href="tel:+16052998178">(605) 299-8178</a> or{' '}
              <Link href="/contact">contact the service desk</Link>.
            </div>
          </div>

          <div className="np-col-divider rwas-article-divider" />

          {/* Sidebar column — flat specimens filed inside the stage */}
          <div
            className="rwas-article-sidebar"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <Specimen variant="flat" as="aside">
              <div className="np-box-title">Article File</div>
              <p className="np-body-text" style={{ marginBottom: '8px' }}>
                Author: {article.author}
                <br />
                Source: {article.source || 'RWAS Desk'}
                <br />
                Published:{' '}
                {article.published_at
                  ? article.published_at.slice(0, 10)
                  : article.date}
                {updatedTime ? (
                  <>
                    <br />
                    Updated: {updatedTime.slice(0, 10)}
                  </>
                ) : null}
              </p>
              {article.source_url ? (
                <a
                  className="np-ad-btn"
                  href={article.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Source Reference
                </a>
              ) : null}
            </Specimen>

            <Specimen variant="flat" as="aside">
              <div className="np-box-title">Topics</div>
              {article.tags.map((tag) => (
                <div className="np-box-row" key={tag}>
                  <span>{tag}</span>
                  <span className="np-box-pg">&sect;</span>
                </div>
              ))}
            </Specimen>

            {relatedServiceLinks.length ? (
              <Specimen variant="flat" as="aside">
                <div className="np-box-title">Related RWAS Services</div>
                {relatedServiceLinks.map((service) => (
                  <div className="np-box-row" key={service.href}>
                    <Link href={service.href}>
                      <span>{service.label}</span>
                      <span className="np-box-pg">&rarr;</span>
                    </Link>
                  </div>
                ))}
              </Specimen>
            ) : null}

            <Specimen variant="flat" as="aside">
              <div className="np-box-title">Recent Dispatches</div>
              {relatedArticles.map((entry) => (
                <div className="np-box-row" key={entry.id}>
                  <a href={`/blog/${entry.id}`}>
                    <span>{entry.title}</span>
                    <span className="np-box-pg">&rarr;</span>
                  </a>
                </div>
              ))}
            </Specimen>
          </div>
        </div>
      </main>

      <BroadsheetFooter />
    </BroadsheetLayout>
  );
}
