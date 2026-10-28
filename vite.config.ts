import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { aiValidators } from './tooling/aiValidators.ts';
import { markdownVisitor } from './tooling/markdownVisitor.ts';
import { lezerLinks } from './tooling/lezerLinks.ts';

export default defineConfig({
  plugins: [react(), aiValidators(), markdownVisitor(), lezerLinks()],
  worker: { plugins: () => [markdownVisitor()] },
  // The browser export uses document; the portable decoder also works in Workers.
  resolve: { alias: {
    'decode-named-character-reference': fileURLToPath(import.meta.resolve('decode-named-character-reference')),
    'micromark-util-edit-map': fileURLToPath(new URL('./src/services/micromarkEditMap.ts', import.meta.url)),
    'micromark-util-chunked': fileURLToPath(new URL('./src/services/micromarkChunked.ts', import.meta.url)),
  } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  test: { environment: 'node', clearMocks: true, exclude: [...configDefaults.exclude, 'docs/audit/**'] },
  build: {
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
