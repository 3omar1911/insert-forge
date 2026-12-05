import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const SITE_URL_TOKEN = '__SITE_URL__';

function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const path = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
  return path ? `/${path}/` : '/';
}

function resolveSiteUrl(env: Record<string, string>): string {
  const explicit = (env.VITE_SITE_URL ?? '').trim();
  if (explicit) return explicit;

  // Vercel exposes the stable production hostname during the build.
  const vercelHost = (
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.VERCEL_URL ??
    ''
  ).trim();
  if (!vercelHost) return '';
  return /^https?:\/\//i.test(vercelHost) ? vercelHost : `https://${vercelHost}`;
}

function seoPlugin(siteUrl: string): Plugin {
  const base = siteUrl.trim().replace(/\/+$/, '');
  if (base && !/^https?:\/\/[^"'\s]+$/i.test(base)) {
    throw new Error('VITE_SITE_URL must be an absolute http(s) URL without quotes or whitespace.');
  }
  const canonical = `${base}/`;
  const robots = [
    'User-agent: *',
    'Allow: /',
    ...(base ? ['', `Sitemap: ${canonical}sitemap.xml`] : []),
    '',
  ].join('\n');
  const sitemap = base
    ? `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${canonical}</loc>
    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`
    : '';

  return {
    name: 'insertforge-seo',
    transformIndexHtml(html) {
      return html.replaceAll(SITE_URL_TOKEN, () => base);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0];
        if (path === '/robots.txt') {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8');
          response.end(robots);
          return;
        }
        if (path === '/sitemap.xml') {
          if (base) {
            response.setHeader('Content-Type', 'application/xml; charset=utf-8');
            response.end(sitemap);
          } else {
            response.statusCode = 404;
            response.setHeader('Content-Type', 'text/plain; charset=utf-8');
            response.end('Set VITE_SITE_URL to generate sitemap.xml.\n');
          }
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots });
      if (sitemap) {
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: normalizeBasePath(env.VITE_BASE_PATH),
    plugins: [react(), seoPlugin(resolveSiteUrl(env))],
  };
});
