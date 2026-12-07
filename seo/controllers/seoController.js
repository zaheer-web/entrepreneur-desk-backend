import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seoCollection, tagCollection } from '../models/seoModel.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const esc = (v='') => String(v).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const abs = (base, value) => !value ? '' : /^https?:\/\//i.test(value) ? value : `${base}${value.startsWith('/')?'':'/'}${value}`;
export const createSeoController = ({db, col}) => ({
 list: async (_req,res) => res.json(await seoCollection(db).find({}, {projection:{_id:0}}).sort({path:1}).toArray()),
 save: async (req,res) => { const d=req.body||{}; if(!d.path || !d.title) return res.status(400).json({detail:'Path and meta title are required'}); const pathKey=d.path.startsWith('/')?d.path:`/${d.path}`; const clean={...d,path:pathKey,updated_at:new Date().toISOString()}; await seoCollection(db).updateOne({path:pathKey},{$set:clean},{upsert:true}); res.json(clean); },
 remove: async (req,res) => { await seoCollection(db).deleteOne({path:`/${req.params.path.replace(/^\/+/, '')}`}); res.json({ok:true}); },
 tags: async (_req,res) => res.json(await tagCollection(db).find({}, {projection:{_id:0}}).toArray()),
 saveTags: async (req,res) => { const tags={...req.body,updated_at:new Date().toISOString()}; await tagCollection(db).updateOne({id:'global'},{$set:{id:'global',...tags}},{upsert:true}); res.json(tags); },
 render: async (req,res) => {
  const base=(process.env.SITE_URL||`${req.protocol}://${req.get('host')}`).replace(/\/$/,'');
  const routePath=decodeURIComponent(req.query?.path || req.path || '/').split('?')[0] || '/';
  let seo=await seoCollection(db).findOne({path:routePath},{projection:{_id:0}});
  let post=null;
  if(!seo && routePath.startsWith('/story/')) { post=await col('posts').findOne({slug:routePath.slice(7),status:'published',deleted:{$ne:true}},{projection:{_id:0}}); if(post) seo=post.seo||{title:post.seo_title||post.title,description:post.meta_description||post.dek||'',focusKeywords:[post.focus_keyword,...(post.tags||[])].filter(Boolean),metaKeywords:post.meta_keywords||post.tags||[],canonicalUrl:post.canonical_url||'',ogTitle:post.og_title||post.seo_title||post.title,ogDescription:post.og_description||post.meta_description||post.dek||'',ogImage:post.og_image||post.image||'',twitterTitle:post.twitter_title||post.og_title||post.seo_title||post.title,twitterDescription:post.twitter_description||post.og_description||post.meta_description||post.dek||'',twitterImage:post.twitter_image||post.og_image||post.image||'',schema:post.json_schema||{'@context':'https://schema.org','@type':post.schema_type||'Article','headline':post.title,'description':post.meta_description||post.dek||''}}; }
  seo ||= {title:'Entrepreneur Desk',description:'Founder stories, startup insights and business news.'};
  const s=await col('settings').findOne({id:'site'})||{};
  const title=seo.title||'Entrepreneur Desk', description=seo.description||'', image=abs(base,seo.ogImage||seo.og_image||s.default_og_image||'/og-image.png'), canonical=seo.canonicalUrl||seo.canonical_url||`${base}${routePath}`;
  const tags=await tagCollection(db).findOne({id:'global'})||{};
  let html; try { html=await fs.readFile(path.resolve(process.env.FRONTEND_DIST_PATH || path.resolve(here,'../../../frontend/dist'), 'index.html'),'utf8'); } catch { html='<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div></body></html>'; }
  const jsonld=JSON.stringify(seo.schema||{'@context':'https://schema.org','@type':'WebPage','name':title,'url':canonical}).replace(/</g,'\\u003c');
  const head=`<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="keywords" content="${esc((seo.metaKeywords||seo.meta_keywords||[]).join ? (seo.metaKeywords||seo.meta_keywords||[]).join(', ') : seo.metaKeywords||seo.meta_keywords||'')}"><link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="${post?'article':'website'}"><meta property="og:title" content="${esc(seo.ogTitle||title)}"><meta property="og:description" content="${esc(seo.ogDescription||description)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(seo.twitterTitle||title)}"><meta name="twitter:description" content="${esc(seo.twitterDescription||description)}"><meta name="twitter:image" content="${esc(abs(base,seo.twitterImage||seo.twitter_image||image))}"><script type="application/ld+json">${jsonld}</script>${tags.head_html||''}`;
  html=html.replace(/<title>[\s\S]*?<\/title>/i,'').replace('</head>',`${head}</head>`).replace('</body>',`${tags.body_html||''}</body>`);
  res.status(post?200:seo?200:404).type('html').send(html);
 }
});
