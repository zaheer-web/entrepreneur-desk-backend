import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  seoCollection,
  tagCollection
} from '../models/seoModel.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const esc = (v = '') =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

// Convert relative and localhost URLs into production URLs
const abs = (base, value) => {
  if (!value) return '';

  const raw = String(value).trim();

  try {
    const url = new URL(raw, `${base}/`);

    const localHosts = [
      'localhost',
      '127.0.0.1',
      '0.0.0.0'
    ];

    // Replace localhost URLs with production domain
    if (localHosts.includes(url.hostname)) {
      return `${base}${url.pathname}${url.search}${url.hash}`;
    }

    // Return absolute URL
    return url.href;
  } catch {
    return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
  }
};

export const createSeoController = ({ db, col }) => ({

  // GET ALL SEO PAGES
  list: async (_req, res) => {
    const pages = await seoCollection(db)
      .find({}, { projection: { _id: 0 } })
      .sort({ path: 1 })
      .toArray();

    res.json(pages);
  },

  // SAVE SEO PAGE
  save: async (req, res) => {
    const d = req.body || {};

    if (!d.path || !d.title) {
      return res.status(400).json({
        detail: 'Path and meta title are required'
      });
    }

    const pathKey = d.path.startsWith('/')
      ? d.path
      : `/${d.path}`;

    const clean = {
      ...d,
      path: pathKey,
      updated_at: new Date().toISOString()
    };

    await seoCollection(db).updateOne(
      { path: pathKey },
      { $set: clean },
      { upsert: true }
    );

    res.json(clean);
  },

  // DELETE SEO PAGE
  remove: async (req, res) => {
    await seoCollection(db).deleteOne({
      path: `/${req.params.path.replace(/^\/+/, '')}`
    });

    res.json({ ok: true });
  },

  // GET GLOBAL TAGS
  tags: async (_req, res) => {
    const tags = await tagCollection(db)
      .find({}, { projection: { _id: 0 } })
      .toArray();

    res.json(tags);
  },

  // SAVE GLOBAL TAGS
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
      { upsert: true }
    );

    res.json(tags);
  },

  // SEO HTML RENDERER
  render: async (req, res) => {

    const base = (
      process.env.SITE_URL ||
      `${req.protocol}://${req.get('host')}`
    ).replace(/\/+$/, '');

    const routePath = decodeURIComponent(
      req.query?.path || req.seoPath || req.path || '/'
    ).split('?')[0] || '/';

    // FIND NORMAL PAGE SEO
    let seo = await seoCollection(db).findOne(
      { path: routePath },
      { projection: { _id: 0 } }
    );

    let post = null;

    // FIND DYNAMIC STORY SEO
    if (!seo && routePath.startsWith('/story/')) {

      post = await col('posts').findOne({
        slug: routePath.slice(7),
        status: 'published',
        deleted: { $ne: true }
      }, {
        projection: { _id: 0 }
      });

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
            post.canonical_url ||
            '',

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

    // DEFAULT SEO
    seo ||= {
      title: 'Entrepreneur Desk',
      description:
        'Founder stories, startup insights and business news.'
    };

    // SITE SETTINGS
    const s =
      await col('settings').findOne({ id: 'site' }) || {};

    // SEO TITLE
    const title =
      seo.title ||
      'Entrepreneur Desk';

    // META DESCRIPTION
    const description =
      seo.description ||
      '';

    // OG IMAGE
    const image = abs(
      base,
      seo.ogImage ||
      seo.og_image ||
      s.default_og_image ||
      '/og-image.png'
    );

    // CANONICAL URL
    const canonical = abs(
      base,
      seo.canonicalUrl ||
      seo.canonical_url ||
      routePath
    );

    // GLOBAL TAGS
    const tags =
      await tagCollection(db).findOne({
        id: 'global'
      }) || {};

    // READ FRONTEND HTML
    let html;

    try {

      const frontendPath = path.resolve(
        process.env.FRONTEND_DIST_PATH ||
        path.resolve(here, '../../../frontend/dist')
      );

      html = await fs.readFile(
        path.join(frontendPath, 'index.html'),
        'utf8'
      );

    } catch (error) {

      console.error(
        'SEO FRONTEND HTML ERROR:',
        error.message
      );

      html = `<!doctype html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>
<div id="root"></div>
</body>
</html>`;

    }

    // META KEYWORDS
    const keywords =
      seo.metaKeywords ||
      seo.meta_keywords ||
      [];

    const keywordsContent = Array.isArray(keywords)
      ? keywords.join(', ')
      : keywords;

    // TWITTER IMAGE
    const twitterImage = abs(
      base,
      seo.twitterImage ||
      seo.twitter_image ||
      image
    );

    // JSON-LD SCHEMA
    const jsonld = JSON.stringify(
      seo.schema || {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        url: canonical
      }
    ).replace(/</g, '\\u003c');

    // SEO HEAD HTML
    const head = `
<title>${esc(title)}</title>

<meta name="description" content="${esc(description)}">

<meta name="keywords" content="${esc(keywordsContent)}">

<link rel="canonical" href="${esc(canonical)}">

<meta property="og:type" content="${post ? 'article' : 'website'}">

<meta property="og:title" content="${esc(seo.ogTitle || title)}">

<meta property="og:description" content="${esc(
      seo.ogDescription || description
    )}">

<meta property="og:url" content="${esc(canonical)}">

<meta property="og:image" content="${esc(image)}">

<meta property="og:image:width" content="1200">

<meta property="og:image:height" content="630">

<meta name="twitter:card" content="summary_large_image">

<meta name="twitter:title" content="${esc(
      seo.twitterTitle || title
    )}">

<meta name="twitter:description" content="${esc(
      seo.twitterDescription || description
    )}">

<meta name="twitter:image" content="${esc(twitterImage)}">

<script type="application/ld+json">${jsonld}</script>

${tags.head_html || ''}
`;

    // REMOVE EXISTING DUPLICATE SEO TAGS
    html = html
      .replace(
        /<title\b[^>]*>[\s\S]*?<\/title>/gi,
        ''
      )
      .replace(
        /<meta\b(?=[^>]*\bname\s*=\s*["']description["'])[^>]*>/gi,
        ''
      )
      .replace(
        /<meta\b(?=[^>]*\bname\s*=\s*["']keywords["'])[^>]*>/gi,
        ''
      )
      .replace(
        /<link\b(?=[^>]*\brel\s*=\s*["']canonical["'])[^>]*>/gi,
        ''
      )
      .replace(
        /<meta\b(?=[^>]*\bproperty\s*=\s*["']og:)[^>]*>/gi,
        ''
      )
      .replace(
        /<meta\b(?=[^>]*\bname\s*=\s*["']twitter:)[^>]*>/gi,
        ''
      )
      .replace(
        /<script\b(?=[^>]*\btype\s*=\s*["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gi,
        ''
      );

    // INJECT SEO TAGS
    html = html
      .replace(
        '</head>',
        `${head}\n</head>`
      )
      .replace(
        '</body>',
        `${tags.body_html || ''}\n</body>`
      );

    // SEND HTML
    res
      .status(200)
      .type('html')
      .send(html);

  }

});