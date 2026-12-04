import { defineConfig } from 'vite'
import type { PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'

/**
 * Fills in %OG_BASE% with the absolute origin the card is served from.
 *
 * Open Graph crawlers - Facebook's and Zalo's included - ignore a relative
 * og:image, and this link is forwarded in chat far more often than it is typed,
 * so the preview picture is the first thing most people see of the card. The
 * value cannot be written into index.html by hand because it is not known until
 * there is a domain, and the one thing worse than a relative URL is an absolute
 * one pointing at last month's deployment.
 *
 * Resolution order: an explicit OG_BASE, then Vercel's production host (not
 * VERCEL_URL, which is per-deployment and would pin the preview to whichever
 * build happened to run). Dev and a plain `vite build` with neither set fall
 * back to a relative path, which is correct locally and loud in a real build.
 */
function ogBase(): PluginOption {
  const explicit = process.env.OG_BASE?.replace(/\/$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin = explicit ?? (vercel ? `https://${vercel}` : '');

  return {
    name: 'og-base',
    transformIndexHtml(html) {
      return html.replaceAll('%OG_BASE%', origin);
    },
    closeBundle() {
      if (origin === '') {
        this.warn(
          'OG_BASE is unset, so og:image shipped as a relative path. Chat apps ' +
            'will show the card with no preview image. Set OG_BASE=https://your-domain ' +
            'or build on Vercel, which provides it.',
        );
      }
    },
  };
}

const plugins: PluginOption[] = [react(), tailwindcss(), ogBase()]

if (process.env.ANALYZE) {
  plugins.push(
    visualizer({ filename: 'dist/stats.html', gzipSize: true, brotliSize: true }),
  )
}

export default defineConfig({
  plugins,
  server: {
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
})
