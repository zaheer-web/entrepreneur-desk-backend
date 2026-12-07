import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  seoCollection,
  tagCollection
} from '../models/seoModel.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const SITE_NAME = 'Entrepreneur Desk';
const THEME_COLOR = '#d8b052';

const DEFAULT_DESCRIPTION =
  'Explore founder stories, startup insights, business news and in-depth conversations with entrepreneurs building the future of business.';

const DEFAULT_OG_IMAGE = '/og-image.png';

// =========================================
// SITE URL FROM ENV
// =========================================

const getSiteUrl = () => {
  return (
    process.env.SITE_URL ||
    'https://entrepreneurdesk.co'
  ).replace(/\/+$/, '');
};

// =========================================
// HTML ESCAPE
// =========================================

const esc = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

// =========================================
// NORMALIZE URL
// =========================================

const abs = (base, value) => {
  if (!value) return '';

  try {
    const baseUrl = new URL(base);
    const url = new URL(value, `${base}/`);

    const localHosts = [
      'localhost',
      '127.0.0.1',
      '0.0.0.0'
    ];

    // Localhost URLs ko production domain par convert karo
    if (localHosts.includes(url.hostname)) {
      url.protocol = baseUrl.protocol;
      url.host = baseUrl.host;
    }

    // Same website ke URLs se incorrect port remove karo
    if (url.hostname === baseUrl.hostname) {
      url.protocol = baseUrl.protocol;
      url.host = baseUrl.host;
    }

    return url.href;
  } catch {
    return `${base}/${String(value).replace(/^\/+/, '')}`;
  }
};

// =========================================
// CANONICAL URL GENERATOR
// =========================================

const getCanonicalUrl = (pagePath, existingCanonical = '') => {
  const base = getSiteUrl();

  if (!existingCanonical) {
    return `${base}${pagePath}`;
  }

  try {
    const canonical = new URL(existingCanonical, `${base}/`);
    const site = new URL(base);

    // Localhost canonical ko current page path ke production URL se replace karo
    if (
      ['localhost', '127.0.0.1', '0.0.0.0'].includes(
        canonical.hostname
      )
    ) {
      return `${base}${pagePath}`;
    }

    // Same domain hai to production host aur protocol use karo
    if (canonical.hostname === site.hostname) {
      canonical.protocol = site.protocol;
      canonical.host = site.host;

      return canonical.href;
    }

    // External canonical URL ko intentionally preserve karo
    return canonical.href;

  } catch {
    return `${base}${pagePath}`;
  }
};

// =========================================
// META KEYWORDS
// =========================================

const getKeywords = (seo) => {
  const keywords =
    seo.metaKeywords ||
    seo.meta_keywords ||
    [];

  if (Array.isArray(keywords)) {
    return keywords.join(', ');
  }

  return String(keywords || '');
};

// =========================================
// REMOVE DUPLICATE SEO TAGS
// =========================================

const removeExistingSeoTags = (html) => {
  const patterns = [
    /<title\b[^>]*>[\s\S]*?<\/title>/gi,

    /<meta\b[^>]*name=["']description["'][^>]*>/gi,
    /<meta\b[^>]*name=["']keywords["'][^>]*>/gi,
    /<meta\b[^>]*name=["']robots["'][^>]*>/gi,
    /<meta\b[^>]*name=["']theme-color["'][^>]*>/gi,

    /<link\b[^>]*rel=["']canonical["'][^>]*>/gi,

    /<meta\b[^>]*property=["']og:[^"']+["'][^>]*>/gi,
    /<meta\b[^>]*name=["']twitter:[^"']+["'][^>]*>/gi,

    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi
  ];

  for (const pattern of patterns) {
    html = html.replace(pattern, '');
  }

  return html;
};

// =========================================
// SEO CONTROLLER
// =========================================

export const createSeoController = ({ db, col }) => ({

  // =====================================
  // GET ALL SEO PAGES
  // =====================================

  list: async (_req, res) => {

    const pages = await seoCollection(db)
      .find({}, {
        projection: { _id: 0 }
      })
      .sort({ path: 1 })
      .toArray();

    // Admin panel ko corrected canonical URL return karo
    const updatedPages = pages.map((page) => ({
      ...page,

      canonicalUrl: getCanonicalUrl(
        page.path,
        page.canonicalUrl || page.canonical_url || ''
      )
    }));

    res.json(updatedPages);
  },

  // =====================================
  // SAVE SEO PAGE
  // =====================================

  save: async (req, res) => {

    const data = req.body || {};

    if (!data.path || !data.title) {
      return res.status(400).json({
        detail: 'Path and meta title are required'
      });
    }

    const pathKey = data.path.startsWith('/')
      ? data.path
      : `/${data.path}`;

    // Automatically generate canonical from .env
    const canonicalUrl = getCanonicalUrl(
      pathKey,
      data.canonicalUrl || data.canonical_url || ''
    );

    const clean = {
      ...data,

      path: pathKey,

      canonicalUrl,

      updated_at: new Date().toISOString()
    };

    await seoCollection(db).updateOne(
      { path: pathKey },
      {
        $set: clean
      },
      {
        upsert: true
      }
    );

    res.json(clean);
  },

  // =====================================
  // DELETE SEO PAGE
  // =====================================

  remove: async (req, res) => {

    const pagePath = `/${req.params.path.replace(/^\/+/, '')}`;

    await seoCollection(db).deleteOne({
      path: pagePath
    });

    res.json({
      ok: true
    });
  },

  // =====================================
  // GET GLOBAL SEO TAGS
  // =====================================

  tags: async (_req, res) => {

    const tags = await tagCollection(db)
      .find({}, {
        projection: { _id: 0 }
      })
      .toArray();

    res.json(tags);
  },

  // =====================================
  // SAVE GLOBAL SEO TAGS
  // =====================================

  saveTags: async (req, res) => {

    const tags = {
      ...req.body,
      updated_at: new Date().toISOString()
    };

    await tagCollection(db).updateOne(
      { id: 'global' },
      {
        $set: {
          id: 'global',
          ...tags
        }
      },
      {
        upsert: true
      }
    );

    res.json(tags);
  },

  // =====================================
  // SEO HTML RENDERER
  // =====================================

  render: async (req, res) => {

    const base = getSiteUrl();

    const routePath = decodeURIComponent(
      req.query?.path || req.path || '/'
    ).split('?')[0] || '/';

    let seo = await seoCollection(db).findOne(
      {
        path: routePath
      },
      {
        projection: { _id: 0 }
      }
    );

    let post = null;

    // =====================================
    // DYNAMIC STORY SEO
    // =====================================

    if (!seo && routePath.startsWith('/story/')) {

      const slug = routePath.slice(7);

      post = await col('posts').findOne(
        {
          slug,
          status: 'published',
          deleted: { $ne: true }
        },
        {
          projection: { _id: 0 }
        }
      );

      if (post) {

        seo = post.seo || {

          title:
            post.seo_title ||
            post.title,

          description:
            post.meta_description ||
            post.dek ||
            '',

          focusKeywords: [
            post.focus_keyword,
            ...(post.tags || [])
          ].filter(Boolean),

          metaKeywords:
            post.meta_keywords ||
            post.tags ||
            [],

          canonicalUrl:
            post.canonical_url || '',

          ogTitle:
            post.og_title ||
            post.seo_title ||
            post.title,

          ogDescription:
            post.og_description ||
            post.meta_description ||
            post.dek ||
            '',

          ogImage:
            post.og_image ||
            post.image ||
            '',

          ogImageAlt:
            post.og_image_alt ||
            post.title,

          twitterTitle:
            post.twitter_title ||
            post.og_title ||
            post.seo_title ||
            post.title,

          twitterDescription:
            post.twitter_description ||
            post.og_description ||
            post.meta_description ||
            post.dek ||
            '',

          twitterImage:
            post.twitter_image ||
            post.og_image ||
            post.image ||
            '',

          schema:
            post.json_schema || {
              '@context': 'https://schema.org',
              '@type': post.schema_type || 'Article',
              headline: post.title,
              description:
                post.meta_description ||
                post.dek ||
                ''
            }
        };
      }
    }

    // =====================================
    // DEFAULT SEO
    // =====================================

    seo ||= {
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION
    };

    const settings =
      await col('settings').findOne({
        id: 'site'
      }) || {};

    const globalTags =
      await tagCollection(db).findOne({
        id: 'global'
      }) || {};

    // =====================================
    // META DATA
    // =====================================

    const title =
      seo.title || SITE_NAME;

    const description =
      routePath === '/' &&
      (!seo.description || seo.description.length < 110)
        ? DEFAULT_DESCRIPTION
        : seo.description || DEFAULT_DESCRIPTION;

    // Canonical always uses production URL
    const canonical = getCanonicalUrl(
      routePath,
      seo.canonicalUrl ||
      seo.canonical_url ||
      ''
    );

    const image = abs(
      base,
      seo.ogImage ||
      seo.og_image ||
      settings.default_og_image ||
      DEFAULT_OG_IMAGE
    );

    const imageAlt =
      seo.ogImageAlt ||
      seo.og_image_alt ||
      seo.title ||
      SITE_NAME;

    const ogTitle =
      seo.ogTitle ||
      seo.og_title ||
      title;

    const ogDescription =
      seo.ogDescription ||
      seo.og_description ||
      description;

    const twitterTitle =
      seo.twitterTitle ||
      seo.twitter_title ||
      ogTitle;

    const twitterDescription =
      seo.twitterDescription ||
      seo.twitter_description ||
      ogDescription;

    const twitterImage = abs(
      base,
      seo.twitterImage ||
      seo.twitter_image ||
      image
    );

    const keywords = getKeywords(seo);

    // =====================================
    // LOAD FRONTEND HTML
    // =====================================

    let html;

    try {

      const distPath =
        process.env.FRONTEND_DIST_PATH ||
        path.resolve(here, '../../../frontend/dist');

      html = await fs.readFile(
        path.resolve(distPath, 'index.html'),
        'utf8'
      );

    } catch (error) {

      console.error('SEO HTML read error:', error);

      html = `
        <!doctype html>
        <html>
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body>
            <div id="root"></div>
          </body>
        </html>
      `;
    }

    // =====================================
    // JSON-LD STRUCTURED DATA
    // =====================================

    const schema =
      seo.schema || {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: canonical
      };

    const jsonld = JSON.stringify(schema)
      .replace(/</g, '\\u003c');

    // =====================================
    // COMPLETE SEO HEAD
    // =====================================

    const head = `

      <title>${esc(title)}</title>

      <meta name="description" content="${esc(description)}">

      <meta name="keywords" content="${esc(keywords)}">

      <meta name="robots" content="${
        seo.noindex
          ? 'noindex, nofollow'
          : 'index, follow'
      }">

      <meta name="theme-color" content="${THEME_COLOR}">

      <link rel="canonical" href="${esc(canonical)}">

      <!-- FAVICON -->

      <link rel="icon" type="image/x-icon" href="/favicon.ico">

      <link rel="shortcut icon" href="/favicon.ico">

      <link rel="apple-touch-icon" href="/apple-touch-icon.png">

      <!-- OPEN GRAPH -->

      <meta property="og:type" content="${post ? 'article' : 'website'}">

      <meta property="og:site_name" content="${SITE_NAME}">

      <meta property="og:locale" content="en_IN">

      <meta property="og:title" content="${esc(ogTitle)}">

      <meta property="og:description" content="${esc(ogDescription)}">

      <meta property="og:url" content="${esc(canonical)}">

      <meta property="og:image" content="${esc(image)}">

      <meta property="og:image:alt" content="${esc(imageAlt)}">

      <meta property="og:image:width" content="1200">

      <meta property="og:image:height" content="630">

      <!-- TWITTER / X -->

      <meta name="twitter:card" content="summary_large_image">

      <meta name="twitter:title" content="${esc(twitterTitle)}">

      <meta name="twitter:description" content="${esc(twitterDescription)}">

      <meta name="twitter:image" content="${esc(twitterImage)}">

      <meta name="twitter:image:alt" content="${esc(imageAlt)}">

      <!-- STRUCTURED DATA -->

      <script type="application/ld+json">${jsonld}</script>

      ${globalTags.head_html || ''}

    `;

    html = removeExistingSeoTags(html);

    html = html.replace(
      '</head>',
      `${head}</head>`
    );

    html = html.replace(
      '</body>',
      `${globalTags.body_html || ''}</body>`
    );

    res
      .status(post || seo ? 200 : 404)
      .type('html')
      .send(html);

  }

});