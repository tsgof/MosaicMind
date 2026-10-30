// Design-time checks only. Product validation must be precompiled and enforce host permissions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const root = new URL('../', import.meta.url);
const readJson = path => JSON.parse(fs.readFileSync(new URL(path, root), 'utf8'));
const schema = readJson('docs/schemas/writing-action-package-v1.schema.json');
const ajv = new Ajv({ strict: true, allErrors: true });
assert.equal(ajv.validateSchema(schema), true, ajv.errorsText());
const validate = ajv.compile(schema);

function check(pkg) {
  if (!validate(pkg)) return [ajv.errorsText(validate.errors)];
  const errors = [];
  const require = (ok, message) => { if (!ok) errors.push(message); };
  require(Buffer.byteLength(JSON.stringify(pkg), 'utf8') <= 256 * 1024, 'package exceeds 256 KiB');
  const ids = new Set();
  for (const action of pkg.contributes.writingActions) {
    const prefix = `${action.id}: `;
    require(action.id.startsWith(`${pkg.id}.`), prefix + 'action outside package namespace');
    require(!ids.has(action.id), prefix + 'duplicate action id');
    ids.add(action.id);
    const sources = new Map();
    for (const source of action.sources) {
      require(!sources.has(source.name), prefix + 'duplicate source name');
      sources.set(source.name, source);
    }
    for (const [name, parameter] of Object.entries(action.parameters)) {
      require(parameter.type === 'enum' ? parameter.values.includes(parameter.default)
        : [...parameter.default].length <= parameter.maxLength, prefix + `invalid default for ${name}`);
    }
    for (const section of action.prompt.sections) {
      if (section.kind === 'source') require(sources.has(section.name), prefix + `unknown source ${section.name}`);
      if (section.kind === 'parameter') require(Object.hasOwn(action.parameters, section.name), prefix + `unknown parameter ${section.name}`);
    }
    if (action.output.kind === 'replace-selection') {
      require(sources.get(action.output.targetSource)?.kind === 'selection.active', prefix + 'output must target active selection');
    } else {
      const title = Object.hasOwn(action.parameters, action.output.titleParameter) ? action.parameters[action.output.titleParameter] : null;
      require(title?.type === 'string' && title.maxLength <= 200 && title.default.trim().length > 0,
        prefix + 'title must reference a nonempty string parameter with maxLength <= 200');
    }
  }
  return errors;
}

const exampleDir = new URL('docs/examples/writing-actions/', root);
const names = fs.readdirSync(exampleDir).filter(name => name.endsWith('.json')).sort();
assert.ok(names.length >= 2, 'the two required example packages must exist');
for (const name of names) assert.deepEqual(check(readJson(`docs/examples/writing-actions/${name}`)), [], name);
const packages = ['rewrite-selection.json', 'weekly-report.json'].map(name => {
  assert.ok(names.includes(name), `missing required example: ${name}`);
  return readJson(`docs/examples/writing-actions/${name}`);
});

let negativeCases = 0;
function rejects(label, index, mutate) {
  const pkg = structuredClone(packages[index]);
  mutate(pkg, pkg.contributes.writingActions[0]);
  assert.ok(check(pkg).length > 0, `must reject: ${label}`);
  negativeCases++;
}
rejects('unknown schema field', 0, pkg => { pkg.confirmed = true; });
rejects('namespace', 0, (_pkg, action) => { action.id = 'other.package.rewrite'; });
rejects('duplicate action', 0, (pkg, action) => { pkg.contributes.writingActions.push(structuredClone(action)); });
rejects('duplicate source', 0, (_pkg, action) => { action.sources.push(structuredClone(action.sources[0])); });
rejects('missing source reference', 0, (_pkg, action) => { action.prompt.sections.push({ kind: 'source', name: 'missing' }); });
rejects('missing parameter reference', 0, (_pkg, action) => { action.prompt.sections.push({ kind: 'parameter', name: 'missing' }); });
rejects('enum default outside values', 0, (_pkg, action) => { action.parameters.tone.default = 'missing'; });
rejects('string default beyond maxLength', 1, (_pkg, action) => { action.parameters.title.maxLength = 1; });
rejects('missing selection target', 0, (_pkg, action) => { action.output.targetSource = 'missing'; });
rejects('saved source as selection target', 0, (_pkg, action) => { action.sources[0].kind = 'document.saved.explicit'; });
rejects('missing title target', 1, (_pkg, action) => { action.output.titleParameter = 'missing'; });
rejects('enum title target', 1, (_pkg, action) => { action.parameters.title = { type: 'enum', label: 'title', default: 'x', values: ['x'] }; });
rejects('blank title default', 1, (_pkg, action) => { action.parameters.title.default = ' '; });
rejects('title length bound', 1, (_pkg, action) => { action.parameters.title.maxLength = 201; });
rejects('package byte budget', 0, pkg => {
  const original = pkg.contributes.writingActions[0];
  pkg.contributes.writingActions = Array.from({ length: 8 }, (_, i) => {
    const action = structuredClone(original);
    action.id = `${pkg.id}.rewrite${i}`;
    action.prompt.sections = Array.from({ length: 16 }, () => ({ kind: 'literal', text: '中'.repeat(4000) }));
    return action;
  });
});

console.log(JSON.stringify({ schema: fileURLToPath(new URL('docs/schemas/writing-action-package-v1.schema.json', root)),
  examples: names, negativeCases, passed: true }));
