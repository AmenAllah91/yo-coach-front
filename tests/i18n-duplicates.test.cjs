// A text name written twice in a language file: the second one silently hides the first (2026-12-07, REPLACE_FOOD).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function duplicates(text) {
  const found = [];
  JSON.parse(text);
  // JSON.parse keeps the last value: the names are read again from the text, object by object. Whole strings are
  // read as one token, so the braces of « {{name}} » in a text are not taken for objects.
  const stack = [new Set()];
  for (const [token, string, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}]/g)) {
    if (token === '{') stack.push(new Set());
    else if (token === '}') stack.pop();
    else if (colon) {
      const name = JSON.parse(string);
      const seen = stack[stack.length - 1];
      if (seen.has(name)) found.push(name);
      seen.add(name);
    }
  }
  return found;
}

for (const lang of ['fr', 'en', 'ar']) {
  test(`${lang}.json: each text name once per block`, () => {
    const file = path.join(__dirname, '..', 'src', 'assets', 'i18n', `${lang}.json`);
    assert.deepEqual(duplicates(fs.readFileSync(file, 'utf8')), []);
  });
}
