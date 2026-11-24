import { checkNativeComplexTables } from './check-markdown-complex-tables-desktop.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { checkNativeCodeBody } from './check-markdown-code-body-desktop.mjs';
import { checkNativeTableCell } from './check-markdown-table-cell-desktop.mjs';
import { checkNativeMobilePreview } from './check-markdown-mobile-preview-desktop.mjs';
import { checkNativeHistoryDiff } from './check-markdown-history-diff-desktop.mjs';
import { checkNativeFormulaCopy } from './check-markdown-formula-copy-desktop.mjs';
import { checkNativeMermaidTabs } from './check-markdown-mermaid-tabs-desktop.mjs';

import { checkNativeWritingAssist } from './check-markdown-writing-assist-desktop.mjs';
import { checkNativeTypewriter } from './check-markdown-typewriter-desktop.mjs';

import { checkNativeDisclosures } from './check-markdown-disclosures-desktop.mjs';

import { checkNativeTabsInsert } from './check-markdown-tabs-insert-desktop.mjs';

const tests = { 'complex-tables': checkNativeComplexTables, 'tabs-insert': checkNativeTabsInsert, disclosures: checkNativeDisclosures, 'code-body': checkNativeCodeBody, 'table-cell': checkNativeTableCell, 'mermaid-tabs': checkNativeMermaidTabs, 'formula-copy': checkNativeFormulaCopy, 'history-diff': checkNativeHistoryDiff, 'mobile-preview': checkNativeMobilePreview, 'writing-assist': checkNativeWritingAssist, typewriter: checkNativeTypewriter };
export async function checkNativeInlineScenario(page, { phase, out, check, shot, checks, errors }) {
  const restart = phase === 'restart';
  const scenario = Object.keys(tests).find(name => phase === name ||
    (restart && fs.existsSync(path.join(out, `manifest-${name}.json`))));
  if (!scenario) return false;
  await tests[scenario](page, { restart, check, shot, out });
  check(`${scenario} WebView2 console contains no errors`, errors.length === 0);
  fs.writeFileSync(path.join(out, `${scenario}-${phase}-results.json`), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} native ${scenario} checks passed: ${out}`);
  return true;
}
