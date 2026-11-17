import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { aiValidators } from './tooling/aiValidators.ts';
import { markdownVisitor } from './tooling/markdownVisitor.ts';
import { lezerLinks } from './tooling/lezerLinks.ts';

export default defineConfig({
  plugins: [react(), aiValidators(), markdownVisitor(), lezerLinks()],
  worker: { plugins: () => [markdownVisitor()] },
  optimizeDeps: { include: ['@floating-ui/react'] },
  // The browser export uses document; the portable decoder also works in Workers.
  resolve: { dedupe: ['react', 'react-dom', 'slate', 'slate-react', 'slate-dom', '@plait/core', '@codemirror/state', '@codemirror/view', '@codemirror/language', '@lezer/common', '@lezer/highlight'], alias: {
    'decode-named-character-reference': fileURLToPath(import.meta.resolve('decode-named-character-reference')),
    // KaTeX's HTML parser must use its DOM-free entry in preview Workers.
    'hast-util-from-html-isomorphic': fileURLToPath(import.meta.resolve('hast-util-from-html-isomorphic')),
    'micromark-util-edit-map': fileURLToPath(new URL('./src/services/micromarkEditMap.ts', import.meta.url)),
    'micromark-util-chunked': fileURLToPath(new URL('./src/services/micromarkChunked.ts', import.meta.url)),
  } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  // Bound concurrent jsdom/SQLite/parser workers; preserve individual test deadlines.
  test: { server: { deps: { inline: ['@material/material-color-utilities'] } }, environment: 'node', maxWorkers: 4, clearMocks: true, exclude: [...configDefaults.exclude, 'docs/audit/**'] },
  build: {
    // Desktop CSP permits local fonts; keep small KaTeX fonts out of data URLs.
    assetsInlineLimit: file => /\.(?:woff2?|ttf|otf)$/i.test(file) ? false : undefined,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'tiptap', test: /node_modules[\\/]@tiptap[\\/]/ },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
});
