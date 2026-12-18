import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Moves the inlined IIFE script from `<head><script type="module" crossorigin>` to
 * a classic `<script>` at the bottom of `<body>` for 100% WebView & iframe compatibility.
 */
function classicInlineBodyScript(): Plugin {
  return {
    name: 'classic-inline-body-script',
    closeBundle() {
      const outFile = path.resolve(process.cwd(), 'dist/index.html');
      if (!fs.existsSync(outFile)) return;
      const html = fs.readFileSync(outFile, 'utf8');
      const match = html.match(/<script type="module" crossorigin>([\s\S]*?)<\/script>/);
      if (!match) return;
      const code = match[1]!;
      const next = html
        .replace(match[0], () => '')
        .replace('</body>', () => `<script>${code}</script>\n  </body>`);
      fs.writeFileSync(outFile, next, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), classicInlineBodyScript()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 100000000,
    rollupOptions: {
      output: {
        format: 'iife',
      },
    },
  },
});
