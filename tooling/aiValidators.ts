import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';
import type { Plugin } from 'vite';
import { analysisJsonSchema, ocrJsonSchema, stageSchemas } from '../src/ai/schemaDefinitions.ts';

const moduleId = 'virtual:mosaicmind-ai-validators';

// Compile on the Node side so WebView never needs eval or Function under the release CSP.
export function aiValidators(): Plugin {
  return {
    name: 'mosaicmind-ai-validators',
    resolveId(id) {
      if (id === moduleId) return `\0${moduleId}`;
    },
    load(id) {
      if (id !== `\0${moduleId}`) return;
      const ajv = new Ajv({ allErrors: true, strict: true, code: { source: true, esm: true } });
      const schemas = { ...stageSchemas, analysis: analysisJsonSchema, ocr: ocrJsonSchema };
      for (const [name, schema] of Object.entries(schemas)) ajv.addSchema(schema, name);
      const source = standaloneCode(ajv, Object.fromEntries(Object.keys(schemas).map(name => [name, name])));
      const imports = new Map<string, string>();
      // Ajv emits CommonJS imports for its small runtime helpers, even in ESM mode.
      const code = source.replace(/require\("(ajv\/dist\/runtime\/[^"\n]+)"\)\.default/g, (_, specifier: string) => {
        let binding = imports.get(specifier);
        if (!binding) {
          binding = `ajvHelper${imports.size}`;
          imports.set(specifier, binding);
        }
        return binding;
      });
      if (/\brequire\(/.test(code)) throw new Error('Unsupported Ajv standalone dependency.');
      return [...imports].map(([specifier, binding]) => `import ${binding} from '${specifier}.js';`).join('\n') + '\n' + code;
    },
  };
}
