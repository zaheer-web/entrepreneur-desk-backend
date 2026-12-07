import { createSeoController } from '../controllers/seoController.js';
import { normalPages } from '../seeds/normalPages.js';
export function registerSeoRoutes(app,{db,col,authenticate,admin}) {
 const c=createSeoController({db,col});
 app.get('/api/seo',async(req,res)=>{const p=req.query.path||'/';const doc=await db.collection('seo_pages').findOne({path:p},{projection:{_id:0}});res.json(doc||null)});
 app.get('/api/admin/seo/pages',authenticate,admin,c.list);
 app.put('/api/admin/seo/pages',authenticate,admin,c.save);
 app.delete('/api/admin/seo/pages/:path',authenticate,admin,c.remove);
 app.get('/api/admin/seo/tags',authenticate,admin,c.tags);
 app.put('/api/admin/seo/tags',authenticate,admin,c.saveTags);
app.get('/seo/render', (req, res) => {
  req.seoPath = req.query.path || '/';
  return c.render(req, res);
});
 app.get('/sitemap.xml',async(req,res)=>{const base=(process.env.SITE_URL||`${req.protocol}://${req.get('host')}`).replace(/\/$/,'');const pages=await db.collection('seo_pages').find({noindex:{$ne:true}},{projection:{path:1,updated_at:1}}).toArray();const posts=await col('posts').find({status:'published',deleted:{$ne:true},noindex:{$ne:true}},{projection:{slug:1,updated_at:1}}).toArray();const paths=[...new Set([...pages.map(x=>x.path),...normalPages.map(x=>x.path),...posts.map(x=>`/story/${x.slug}`)])];res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(p=>`<url><loc>${base}${p}</loc></url>`).join('')}</urlset>`)});
 app.get('/robots.txt',async(req,res)=>{const base=(process.env.SITE_URL||`${req.protocol}://${req.get('host')}`).replace(/\/$/,'');const s=await col('settings').findOne({id:'site'})||{};res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /sign-in\nDisallow: /sign-up\n${s.robots_extra||''}\nSitemap: ${base}/sitemap.xml\n`)});
 app.get('/api/admin/seo/seed',authenticate,admin,async(_req,res)=>{let count=0;for(const p of normalPages){await db.collection('seo_pages').updateOne({path:p.path},{$setOnInsert:{...p,canonicalUrl:`${(process.env.SITE_URL||'').replace(/\/$/,'')}${p.path}`,created_at:new Date().toISOString()}},{upsert:true});count++}res.json({ok:true,seeded:count})});
}
