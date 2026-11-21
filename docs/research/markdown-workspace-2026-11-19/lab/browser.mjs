import { createRequire } from 'node:module';
import path from 'node:path';
export const { chromium } = createRequire(
  path.resolve(
    process.env.MOSAICMIND_BROWSER_NODE_MODULES || 'docs/audit/browser-runtime/node_modules',
    '__lab__.cjs',
  ),
)('playwright');
