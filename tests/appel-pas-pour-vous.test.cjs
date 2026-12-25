// Audit des tâches du coach 2026-12-25, n° 30 : un assistant refusé dans un appel qui n'est pas le sien
// (CALL_NOT_FOR_YOU) voit un message clair.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const rx = require('rxjs');

/** A file of the site without Angular: decorators do nothing, imports are empty stand-ins unless given in `modules`. */
function load(file, modules = {}) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, { exports, console, setTimeout, clearTimeout, setInterval, clearInterval, require: (name) => modules[name] || stand });
  return exports;
}

const { VideoCallOverlayComponent } = load('src/app/components/chat/video-call/video-call-overlay.component.ts',
  { rxjs: rx });

test('appel refusé à un assistant (CALL_NOT_FOR_YOU) : message clair, sans « Réessayer »', async () => {
  const c = Object.create(VideoCallOverlayComponent.prototype);
  Object.assign(c, {
    mode: 'join', conversationId: 'conv-julie', closing: false, state: 'connecting', errorMessage: '', attempt: 0, tone: { stop() {} },
    errorKey: 'VIDEO_CALL_ERROR',
    videoCallService: { token: () => rx.throwError(() => ({ status: 409, error: { code: 'CALL_NOT_FOR_YOU' } })) },
  });

  await c.connect();

  assert.equal(c.state, 'error');
  assert.equal(c.errorKey, 'VIDEO_CALL_NOT_FOR_YOU');
  const html = fs.readFileSync(path.join(__dirname,
    '../src/app/components/chat/video-call/video-call-overlay.component.html'), 'utf8');
  assert.match(html, /\*ngIf="state === 'error' && errorKey !== 'VIDEO_CALL_NOT_FOR_YOU'"/);

  c.videoCallService = { token: () => rx.throwError(() => ({ status: 500 })) };
  await c.connect();
  assert.equal(c.errorKey, 'VIDEO_CALL_ERROR');
});

test('le message de refus existe en français (vous), anglais et arabe', () => {
  const read = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, `../src/assets/i18n/${lang}.json`), 'utf8'));
  const fr = read('fr').VIDEO_CALL_NOT_FOR_YOU;
  assert.match(fr, /^Vous ne faites pas partie de cet appel/);
  assert.doesNotMatch(fr, /\btu\b|\bton\b|\bta\b/);
  assert.ok(read('en').VIDEO_CALL_NOT_FOR_YOU);
  assert.ok(read('ar').VIDEO_CALL_NOT_FOR_YOU);
});
