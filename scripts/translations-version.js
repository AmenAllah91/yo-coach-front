// Run by the Dockerfile before « ng build » (2026-12-24): one version per content of the translations, so a browser
// keeps them between visits and downloads them again only when a text changed (before: on every visit, 128 KB).
const { createHash } = require('crypto');
const { readdirSync, readFileSync, writeFileSync } = require('fs');
const { join } = require('path');

const dir = join(__dirname, '..', 'src', 'assets', 'i18n');
const hash = createHash('sha1');
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  hash.update(file).update(readFileSync(join(dir, file)));
}
const version = hash.digest('hex').slice(0, 12);
writeFileSync(
  join(__dirname, '..', 'src', 'app', 'translations-version.ts'),
  `/** Written by scripts/translations-version.js at build time; empty while developing (a new version per load). */\nexport const TRANSLATIONS_BUILD_VERSION = '${version}';\n`,
);
console.log('Translations version', version);
