import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

function shortFileHash(relPath: string): string {
  const full = path.resolve(__dirname, relPath);
  if (!fs.existsSync(full)) return "dev";
  return createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 10);
}

function resolveSiteOrigin(): string {
  const raw =
    process.env.VITE_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "");
  return raw.replace(/\/+$/, "");
}

function seoMetaPlugin(): Plugin {
  const siteOrigin = resolveSiteOrigin();

  return {
    name: "turbo-c-seo",
    transformIndexHtml(html, ctx) {
      let out = html.replace(/%SITE_ORIGIN%/g, siteOrigin);
      if (siteOrigin) {
        const isGuide = ctx.filename.endsWith("guide.html");
        const canonicalUrl = isGuide ? `${siteOrigin}/guide.html` : `${siteOrigin}/`;
        out = out.replace(
          "</head>",
          `    <link rel="canonical" href="${canonicalUrl}" />\n  </head>`
        );
      }
      return out;
    },
    closeBundle() {
      const distDir = path.resolve(__dirname, "dist");
      if (!fs.existsSync(distDir) || !siteOrigin) return;

      const robots = `User-agent: *\nAllow: /\nSitemap: ${siteOrigin}/sitemap.xml\n`;
      fs.writeFileSync(path.join(distDir, "robots.txt"), robots, "utf8");

      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteOrigin}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${siteOrigin}/guide.html</loc>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>
`;
      fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemap, "utf8");
    },
  };
}

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "package.json"), "utf8")
) as { dependencies?: Record<string, string> };

const bundleHash = shortFileHash("public/tc/turbo-cpp-101.jsdos");
const wasmHash = shortFileHash("public/vendor/js-dos/emulators/wdosbox.wasm");
const jsdosTag = `${(pkg.dependencies?.["js-dos"] ?? "8").replace(/[^\w.-]/g, "")}-${wasmHash}`;

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

export default defineConfig({
  plugins: [seoMetaPlugin()],
  define: {
    __BUNDLE_HASH__: JSON.stringify(bundleHash),
    __JSDOS_ASSET_TAG__: JSON.stringify(jsdosTag),
  },
  build: {
    target: "es2022",
    outDir: "dist",
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        guide: path.resolve(__dirname, "guide.html"),
      },
    },
  },
  server: {
    port: 5173,
    headers: SECURITY_HEADERS,
  },
  preview: {
    headers: SECURITY_HEADERS,
  },
});
