// A failed call says what happened in plain words (2026-12-09: « Failed to save step (500) » shown at sign-up).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const exports_ = {};
const source = fs.readFileSync(path.join(__dirname, '..', 'src/app/shared/models/http-error-message.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: exports_, console });
const { httpErrorKey } = exports_;

test('no network, server down, data refused, anything else', () => {
  assert.equal(httpErrorKey({ status: 0 }), 'HTTP_ERROR.NETWORK');
  assert.equal(httpErrorKey({ status: 500, error: { error: 'Failed to save step (500)' } }), 'HTTP_ERROR.SERVER');
  assert.equal(httpErrorKey({ status: 503 }), 'HTTP_ERROR.SERVER');
  assert.equal(httpErrorKey({ status: 400, error: { message: 'birthDate is invalid.' } }), 'HTTP_ERROR.INVALID');
  assert.equal(httpErrorKey({ status: 404 }), 'HTTP_ERROR.OTHER');
  assert.equal(httpErrorKey({ status: 404 }, 'ONBOARDING_SAVE_ERROR'), 'ONBOARDING_SAVE_ERROR');
  assert.equal(httpErrorKey(undefined, 'ONBOARDING_SAVE_ERROR'), 'ONBOARDING_SAVE_ERROR');
});
