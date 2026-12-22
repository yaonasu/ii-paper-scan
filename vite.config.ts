import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

const DIST_DOCS = [
  'LICENSE',
  'THIRD_PARTY_LICENSES.md',
  'THIRD_PARTY_NOTICES.txt',
  'LICENSE_AUDIT.md',
  'PRIVACY.md',
];

const MANIFEST_SCRIPT_ID = 'offline-precache-manifest';

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

function parsePrecacheEntries(swSource: string): PrecacheEntry[] {
  const entries: PrecacheEntry[] = [];
  const seen = new Set<string>();
  const regex = /\{\s*"?url"?\s*:\s*"([^"]+)"\s*,\s*"?revision"?\s*:\s*(?:"([^"]*)"|null)\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(swSource)) !== null) {
    const url = match[1];
    if (url.startsWith('assets/aistudio/')) continue;
    const revision = match[2] ?? null;
    const key = `${url}\0${revision ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({url, revision});
  }
  return entries;
}

export default defineConfig(() => {
  return {
    // Use relative base so GitHub Pages subpath hosting (e.g. /ii-paper-scan/) works cleanly.
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-production-csp',
        apply: 'build',
        transformIndexHtml(html: string): string {
          const meta = `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />\n`;
          return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n${meta.trimEnd()}`);
        },
      },
      {
        name: 'prepare-dist-public-assets',
        apply: 'build',
        writeBundle(): void {
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          // Copy distribution legal/privacy docs before VitePWA generates sw.js precache manifest.
          for (const doc of DIST_DOCS) {
            const srcPath = path.resolve(__dirname, doc);
            if (fs.existsSync(srcPath)) {
              fs.copyFileSync(srcPath, path.resolve(distDir, doc));
            }
          }
          // Remove raw uploaded attachment directory so dist/ never includes unused AI Studio assets.
          const rawAssetDir = path.resolve(distDir, 'assets', 'aistudio');
          if (fs.existsSync(rawAssetDir)) {
            fs.rmSync(rawAssetDir, {recursive: true, force: true});
          }
        },
      },
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'auto',
        // globPatterns already covers icons, vendor/opencv.js, manifest.webmanifest, and copied docs.
        includeAssets: [],
        includeManifestIcons: false,
        manifest: {
          id: './',
          name: 'ii-paper-scan',
          short_name: 'ii-paper',
          description:
            '完全ローカル処理・広告なし・アカウント不要の無料ドキュメントスキャナー（八百茄子）。',
          lang: 'ja',
          theme_color: '#0F6B56',
          background_color: '#F5F6F7',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: './',
          scope: './',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['LICENSE', '**/*.{js,css,html,ico,png,svg,wasm,txt,md,webmanifest}'],
          globIgnores: ['assets/aistudio/**'],
          // Raise precache ceiling so bundled opencv.js (~11MB raw, ~3.5MB gzip) works offline.
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: false,
          skipWaiting: false,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
        },
        devOptions: {
          enabled: false,
        },
      }),
      {
        name: 'embed-offline-precache-manifest',
        apply: 'build',
        enforce: 'post',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          // Ensure raw attachment directory is removed even if recreated after writeBundle.
          const rawAssetDir = path.resolve(distDir, 'assets', 'aistudio');
          if (fs.existsSync(rawAssetDir)) {
            fs.rmSync(rawAssetDir, {recursive: true, force: true});
          }

          const swPath = path.resolve(distDir, 'sw.js');
          const indexPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(swPath) || !fs.existsSync(indexPath)) {
            return;
          }

          const swSource = fs.readFileSync(swPath, 'utf8');
          const entries = parsePrecacheEntries(swSource);
          if (entries.length === 0) {
            throw new Error('[embed-offline-precache-manifest] No precache entries parsed from dist/sw.js');
          }

          // Store exact url+revision for all precached files except index.html itself
          // (index.html cannot contain its own final content hash, so it is matched by URL).
          const manifestPayload = {
            entries: entries.map((e) =>
              e.url === 'index.html' ? {url: e.url, revision: null, self: true} : e,
            ),
          };
          const jsonText = JSON.stringify(manifestPayload).replace(/</g, '\\u003c');
          const scriptTag = `    <script id="${MANIFEST_SCRIPT_ID}" type="application/json">${jsonText}</script>\n`;

          const currentHtml = fs.readFileSync(indexPath, 'utf8');
          const strippedHtml = currentHtml.replace(
            new RegExp(`\\s*<script id="${MANIFEST_SCRIPT_ID}" type="application/json">[\\s\\S]*?</script>\\s*`),
            '\n',
          );
          const updatedHtml = strippedHtml.replace('</head>', `${scriptTag}  </head>`);
          if (updatedHtml === strippedHtml) {
            throw new Error('[embed-offline-precache-manifest] Could not locate </head> in dist/index.html');
          }
          fs.writeFileSync(indexPath, updatedHtml, 'utf8');

          // Keep dist/sw.js revision for index.html strictly synchronized with the written file.
          const newIndexRevision = crypto.createHash('md5').update(updatedHtml).digest('hex');
          const indexRevPattern = /(\{\s*"?url"?\s*:\s*"index\.html"\s*,\s*"?revision"?\s*:\s*)"[^"]*"/;
          if (!indexRevPattern.test(swSource)) {
            throw new Error('[embed-offline-precache-manifest] Could not locate index.html revision in dist/sw.js');
          }
          const updatedSw = swSource.replace(indexRevPattern, `$1"${newIndexRevision}"`);
          fs.writeFileSync(swPath, updatedSw, 'utf8');
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'jspdf'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        html2canvas: path.resolve(__dirname, 'src/utils/empty-stub.ts'),
        canvg: path.resolve(__dirname, 'src/utils/empty-stub.ts'),
        dompurify: path.resolve(__dirname, 'src/utils/empty-stub.ts'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
