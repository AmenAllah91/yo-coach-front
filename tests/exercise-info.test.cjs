// Fiche d'un exercice (2026-12-11) : clic sur son nom dans l'éditeur de séances (exercise-info-modal/exercise-info.ts).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, console, require: () => ({}) });
  return exports;
}

const { exerciseInfoOf, mergeLibraryInfo, libraryIdOf, youTubeIdOf } =
  load('src/app/components/program-library/exercise-info-modal/exercise-info.ts');
const plain = value => JSON.parse(JSON.stringify(value));

test('an exercise loaded with its program: its own fields, else the library copy kept with it', () => {
  const info = exerciseInfoOf({
    name: 'Rowing barre', type: 'STRENGTH', videoLink: 'null',
    exerciseRef: { id: 'ref-1', muscle: 'BACK', equipment: 'BARBELL', description: 'Dos droit', videoLink: 'https://youtu.be/abcdefghijk' },
  });
  assert.deepEqual(plain(info), {
    name: 'Rowing barre', type: 'STRENGTH', muscle: 'BACK', equipment: 'BARBELL',
    description: 'Dos droit', videoLink: 'https://youtu.be/abcdefghijk', imageUrl: '',
  });
});

test('the library sheet, up to date, wins: a description added later shows', () => {
  const info = exerciseInfoOf({ name: 'Crunch', type: 'MUSCULATION', description: '' });
  const merged = mergeLibraryInfo(info, { name: 'Crunch (lib)', description: 'Allongé sur le dos', muscle: 'CORE', videoLink: 'v.mp4' });
  assert.equal(merged.name, 'Crunch');
  assert.equal(merged.description, 'Allongé sur le dos');
  assert.equal(merged.muscle, 'CORE');
  assert.equal(merged.type, 'MUSCULATION');
  assert.equal(merged.videoLink, 'v.mp4');
  assert.deepEqual(plain(mergeLibraryInfo(info, null)), plain(info));
});

test('the library id: added during the session, loaded from the server, or none', () => {
  assert.equal(libraryIdOf({ id: 'uuid', sourceExerciseId: 'lib-7' }), 'lib-7');
  assert.equal(libraryIdOf({ id: 'x', exerciseRef: { id: 'ref-2' } }), 'ref-2');
  assert.equal(libraryIdOf({ id: 'x', exerciseRef: 'ref-3' }), 'ref-3');
  assert.equal(libraryIdOf({ id: 'x' }), '');
  assert.equal(libraryIdOf(null), '');
});

test('YouTube links of every shape; a file sent to our server is not YouTube', () => {
  assert.equal(youTubeIdOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youTubeIdOf('https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youTubeIdOf('https://youtu.be/dQw4w9WgXcQ?t=3'), 'dQw4w9WgXcQ');
  assert.equal(youTubeIdOf('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youTubeIdOf('https://files.yo-coach.app/videos/crunch.mp4?X-Amz-Signature=1'), '');
  assert.equal(youTubeIdOf(''), '');
});
