// Picture taken from an exercise video (shared/media/video-poster.ts, 2026-12-07): its name, when, and how it is recognised.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const sandbox = {};
const source = fs.readFileSync(path.join(__dirname, '..', 'src/app/shared/media/video-poster.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: sandbox, console, require: () => ({}) });
const { posterName, isVideoPoster, posterTime } = sandbox;

test('the picture is named after the video, without accents or spaces', () => {
  assert.equal(posterName('Barbell Squat.mp4'), 'barbell-squat-from-video.jpg');
  assert.equal(posterName('Développé Incliné (Haltères).MOV'), 'developpe-incline-halteres-from-video.jpg');
  assert.equal(posterName('.mp4'), 'exercise-from-video.jpg');
});

test('a picture taken from a video is recognised, even as a signed link', () => {
  assert.equal(isVideoPoster('https://files.example/bucket/custom-exercises/u/1/squat-from-video.jpg?X-Amz-Signature=abc'), true);
  assert.equal(isVideoPoster('https://files.example/bucket/custom-exercises/u/1/my-photo.jpg?X-Amz-Signature=abc'), false);
  assert.equal(isVideoPoster('https://img.youtube.com/vi/abc/hqdefault.jpg'), false);
  assert.equal(isVideoPoster(''), false);
  assert.equal(isVideoPoster(null), false);
});

test('taken at 1 s, earlier in a very short video', () => {
  assert.equal(posterTime(18), 1);
  assert.equal(posterTime(1.5), 0.5);
  assert.equal(posterTime(0), 0);
  assert.equal(posterTime(NaN), 0);
});
