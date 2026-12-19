import { prepareLegalOcrAssets } from './scripts/prepare-legal-ocr-assets.mjs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import { validateBrowserSupabaseConfig } from './src/lib/supabaseConfig.ts';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  validateBrowserSupabaseConfig({ ...loadEnv(mode, process.cwd(), ''), ...process.env });
  prepareLegalOcrAssets();
  const buildStamp = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || `${Date.now()}`;
  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildStamp),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        workbox: {
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
          // Install only the app shell on first visit. Map data and the PDF/Excel/chart libraries
          // (about 4 MB, including three copies of the same boundary file) were downloaded in the
          // background on every first visit and slowed phones; they are now cached the first
          // time they are used (runtimeCaching below) and still work offline after that.
          globIgnores: [
            '**/legal-ocr/**',
            // Signed legal source scans load when a document is opened.
            '**/legal-sources/**',
            '**/data/**',
            '**/*.geojson',
            '**/vendor-pdf-*.js',
            '**/pdf-*.js',
            '**/pdf.worker*',
            '**/vendor-xlsx-*.js',
            // Word / Excel report export libraries load only when a report is exported.
            '**/exceljs*.js',
            '**/docx*.js',
            '**/reportExport-*.js',
            '**/vendor-charts-*.js',
            '**/hinunanganBoundariesGeoJSON-*.js',
            '**/ManageLandingPage-*.js',
          ],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,json,geojson}'],
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api(?:\/|$)/,
            /^\/assets\//,
            /^\/legal-ocr\//,
            /\.(?:m?js|css|json|map|wasm)(?:$|\?)/i,
            /^\/(?:sw|registerSW)\.js$/,
            /^\/workbox-/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => /^\/api(?:\/|$)/.test(url.pathname),
              handler: 'NetworkOnly',
            },
            {
              // Content-hashed build files never change, so a cached copy is always correct.
              urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/assets\//.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-assets-cache',
                expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/data\/.*\.geojson$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'geojson-boundary-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
                },
              },
            },
          ],
        },
        includeAssets: ['icon.svg', 'data/barangay_level_4.geojson'],
        manifest: {
          id: '/',
          name: 'DA Hinunangan Swine Registry',
          short_name: 'DASwineReg',
          description: 'DA Hinunangan Swine Registry with offline access, GIS mapping, and biosecurity monitoring.',
          theme_color: '#15803d',
          background_color: '#fbfbfb',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep Vite's tiny shared runtime helpers in their own chunk. Otherwise Rollup can place
            // them inside a heavy vendor chunk (it landed in vendor-pdf, ~590 KB), forcing every
            // page load to download jsPDF/html2canvas just to get the dynamic-import helper.
            if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers') || id.includes('vite/modulepreload-polyfill')) {
              return 'vendor-runtime';
            }
            if (id.includes('node_modules')) {
              if (id.includes('react/') || id.includes('react-dom/')) {
                return 'vendor-react';
              }
              if (id.includes('@google/genai')) {
                return 'vendor-genai';
              }
              if (id.includes('xlsx')) {
                return 'vendor-xlsx';
              }
              if (id.includes('jspdf') || id.includes('html2canvas')) {
                return 'vendor-pdf';
              }
              if (id.includes('leaflet') || id.includes('@vis.gl') || id.includes('@turf') || id.includes('shpjs')) {
                return 'vendor-gis';
              }
              if (id.includes('recharts') || id.includes('d3-')) {
                return 'vendor-charts';
              }
              if (id.includes('lucide-react') || id.includes('motion')) {
                return 'vendor-ui';
              }
              if (id.includes('firebase')) {
                return 'vendor-firebase';
              }
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
