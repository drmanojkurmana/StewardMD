import './helpers/json-import-attr.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { resolveChecklistId, getChecklist } = await import('../functions/api/research/_checklists.js');

const repo = fileURLToPath(new URL('../', import.meta.url));

test('resolveChecklistId handles underscore, hyphen, case, and alias variants', () => {
  const cases = [
    ['consort2025', 'consort2025'],
    ['consort_2025', 'consort2025'],
    ['consort-2025', 'consort2025'],
    ['CONSORT_2025', 'consort2025'],
    ['consort', 'consort2025'],
    ['consort2010', 'consort2010'],
    ['consort_2010', 'consort2010'],
    ['stard2015', 'stard2015'],
    ['stard_2015', 'stard2015'],
    ['stard', 'stard2015'],
    ['prisma2020', 'prisma2020'],
    ['prisma_2020', 'prisma2020'],
    ['prisma', 'prisma2020'],
    ['strobe', 'strobe'],
    ['care', 'care'],
    ['spirit', 'spirit'],
    ['tripod', 'tripod']
  ];
  for (const [input, expected] of cases) {
    assert.equal(resolveChecklistId(input), expected, `resolveChecklistId(${input})`);
  }
  assert.equal(resolveChecklistId(''), null);
  assert.equal(resolveChecklistId('nonexistent_9999'), null);
});

test('getChecklist responds 200 with canonical checklist for underscore alias ids', async () => {
  for (const id of ['consort_2025', 'stard_2015', 'prisma_2020']) {
    let status = 0;
    let payload = null;
    const ctx = {
      requestId: 'contract_test',
      api: {
        json(body, code = 200) {
          status = code;
          payload = body;
          return body;
        },
        err(code, codeStr, msg) {
          status = code;
          payload = { error: codeStr, message: msg };
          return payload;
        }
      }
    };
    await getChecklist(ctx, id);
    assert.equal(status, 200, `getChecklist(${id}) should return 200`);
    assert.ok(payload && payload.checklist && Array.isArray(payload.checklist.sections), `checklist payload valid for ${id}`);
  }
});

test('every /v1/ API path used in client research*.js matches a backend route in [[path]].js', () => {
  const serverSrc = fs.readFileSync(path.join(repo, 'functions/api/research/[[path]].js'), 'utf8');
  const exactRoutes = new Set();
  const regexRoutes = [];

  for (const m of serverSrc.matchAll(/path\s*===\s*"([^"]+)"/g)) {
    exactRoutes.add(m[1]);
  }
  for (const m of serverSrc.matchAll(/path\.match\(\s*\/(\^\\\/v1[^\n]+?\$)\/\s*\)/g)) {
    regexRoutes.push(new RegExp(m[1]));
  }

  function matchesServer(candidatePath) {
    if (exactRoutes.has(candidatePath)) return true;
    return regexRoutes.some((re) => re.test(candidatePath));
  }

  const clientFiles = fs.readdirSync(repo).filter((f) => /^research.*\.js$/.test(f));
  const concretePaths = new Set();

  for (const file of clientFiles) {
    const src = fs.readFileSync(path.join(repo, file), 'utf8');
    // Normalize `base +` per file according to what `base` is initialized to in that file.
    const baseIsStudies = /var\s+base\s*=\s*"\/v1\/projects\/"[^;\n]*\/studies\//.test(src);
    const baseSub = baseIsStudies ? '"/v1/projects/sample_id/studies/"' : '"/v1/projects/sample_id"';
    const expanded = src.replace(/\bbase\s*\+/g, baseSub + ' +');
    const callRe = /(?:request|apiRequest|api|upload)\s*\(\s*(?:"(?:GET|POST|PUT|PATCH|DELETE)"\s*,\s*)?([^\n;]+)/g;
    for (const m of expanded.matchAll(callRe)) {
      const expr = m[1];
      if (!expr.includes('/v1/')) continue;
      let arg = '';
      let depth = 0;
      for (let i = 0; i < expr.length; i++) {
        const ch = expr[i];
        if (ch === '(' || ch === '{' || ch === '[') depth++;
        else if (ch === ')' || ch === '}' || ch === ']') {
          if (depth === 0) break;
          depth--;
        } else if (ch === ',' && depth === 0) break;
        arg += ch;
      }
      if (!arg.includes('/v1/')) continue;
      let built = '';
      for (const part of arg.split('+')) {
        const t = part.trim();
        const sm = t.match(/^"([^"]*)"$/) || t.match(/^'([^']*)'$/);
        if (sm) built += sm[1];
        else built += 'sample_id';
      }
      const clean = built.split('?')[0];
      if (clean.startsWith('/v1/') && !clean.endsWith('/') && !clean.startsWith('/v1/internal/')) {
        concretePaths.add(`${file}: ${clean}`);
      }
    }
  }

  assert.ok(concretePaths.size >= 40, `Expected >= 40 client /v1/ API call sites, found ${concretePaths.size}`);
  const missing = [];
  for (const entry of concretePaths) {
    const route = entry.split(': ')[1];
    if (!matchesServer(route)) missing.push(entry);
  }
  assert.deepEqual(missing, [], `Unmatched client -> backend API routes:\n${missing.join('\n')}`);
});
