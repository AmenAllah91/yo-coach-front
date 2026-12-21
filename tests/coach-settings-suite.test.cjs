// Coach settings of 2026-12-09: days before « inactif », rest of a new exercise, length of a new program.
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

const d = load('src/app/shared/models/coach-defaults.ts');
const model = load('src/app/models/coach-dashboard.model.ts');
const DAY = 86_400_000;

test('never chosen (or an older server): the rules from before', () => {
  assert.equal(d.inactiveDaysOf(undefined), 7);
  assert.equal(d.restSecondsOf(undefined), 60);
  assert.equal(d.restSecondsOf(null), 60);
  assert.equal(d.restSecondsOf(''), 60);
  assert.equal(d.programWeeksOf(undefined), 4);
  assert.deepEqual({ ...d.restParts(d.restSecondsOf(undefined)) }, { restMin: 1, restSec: 0 });
});

test('the coach\'s choices are read, unknown values fall back', () => {
  for (const days of [3, 5, 7, 14]) assert.equal(d.inactiveDaysOf(days), days);
  assert.equal(d.inactiveDaysOf(6), 7);
  assert.equal(d.inactiveDaysOf('14'), 14);
  assert.equal(d.restSecondsOf(0), 0, 'no rest is a real choice');
  assert.equal(d.restSecondsOf(90), 90);
  assert.equal(d.restSecondsOf(601), 60);
  assert.equal(d.restSecondsOf(-15), 60);
  assert.equal(d.programWeeksOf(8), 8);
  assert.equal(d.programWeeksOf(13), 4);
  assert.equal(d.programWeeksOf(0), 4);
  assert.equal(d.programWeeksOf(7), 4, 'not offered by the creation windows');
  assert.equal(d.programWeeksOf('12'), 12);
  assert.ok(d.PROGRAM_WEEK_CHOICES.includes(d.DEFAULT_PROGRAM_WEEKS));
  assert.ok(d.INACTIVE_DAY_CHOICES.includes(d.DEFAULT_INACTIVE_DAYS));
});

test('a rest is stored on a set as minutes + seconds', () => {
  assert.deepEqual({ ...d.restParts(90) }, { restMin: 1, restSec: 30 });
  assert.deepEqual({ ...d.restParts(45) }, { restMin: 0, restSec: 45 });
  assert.deepEqual({ ...d.restParts(0) }, { restMin: 0, restSec: 0 });
  assert.deepEqual({ ...d.restParts(600) }, { restMin: 10, restSec: 0 });
});

test('the client list\'s red date follows the coach\'s number of days', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const fourDaysAgo = new Date(now - 4 * DAY).toISOString();
  assert.equal(d.inactiveSince(fourDaysAgo, 7, now), false);
  assert.equal(d.inactiveSince(fourDaysAgo, 3, now), true);
  assert.equal(d.inactiveSince(new Date(now - 7 * DAY).toISOString(), 7, now), true);
  assert.equal(d.inactiveSince(null, 14, now), true, 'never active');
  assert.equal(d.inactiveSince(fourDaysAgo, 99, now), false, 'unknown number: 7');
});

test('« Clients inactifs » names the coach\'s days, the other categories keep their texts', () => {
  assert.equal(model.alertTextKey('INACTIVE', 'SHORT'), 'CDASH.ALERT.INACTIVE.SHORT_DAYS');
  assert.equal(model.alertTextKey('INACTIVE', 'HINT'), 'CDASH.ALERT.INACTIVE.HINT_DAYS');
  assert.equal(model.alertTextKey('ENDING_SOON', 'SHORT'), 'CDASH.ALERT.ENDING_SOON.SHORT');
});

test('the new texts exist in the three languages, with the number of days', () => {
  for (const lang of ['fr', 'en', 'ar']) {
    const t = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'i18n', `${lang}.json`), 'utf8'));
    for (const key of ['CLIENT_INACTIVE_ALERT_SINCE', 'CLIENT_INACTIVE_DAYS_LABEL', 'CLIENT_INACTIVE_DAYS_HINT',
      'WORKING_HOURS_QUIET_NOTIFICATIONS', 'WORKING_HOURS_QUIET_NOTIFICATIONS_HINT', 'COACH_SETTINGS_PROGRAM_WEEKS',
      'COACH_SETTINGS_PROGRAM_WEEKS_HINT', 'COACH_SETTINGS_REST_SECONDS', 'COACH_SETTINGS_AUTO_FILL_HINT_REST']) {
      assert.ok(t[key], `${lang}: ${key}`);
    }
    assert.match(t.CLIENT_INACTIVE_DAYS_OPTION, /\{\{count\}\}/, lang);
    assert.match(t.CDASH.KPI.TO_WATCH_RULE_DAYS, /\{\{days\}\}/, lang);
    assert.match(t.CDASH.ALERT.INACTIVE.SHORT_DAYS, /\{\{days\}\}/, lang);
    assert.match(t.CDASH.ALERT.INACTIVE.HINT_DAYS, /\{\{days\}\}/, lang);
  }
});

test('« Durée d\'un nouveau programme » also from the client file and the client calendar (workout and nutrition)', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const body = (source, start) => {
    const from = source.indexOf(start);
    assert.ok(from >= 0, start);
    return source.slice(from, source.indexOf('\n  }\n', from));
  };
  const profile = read('src/app/components/clients/profil-client/profil-client.component.ts');
  for (const [method, field] of [['openClientWorkoutCreateModal(): void {', 'clientWorkoutDurationWeeks'],
    ['openClientNutritionCreateModal(): void {', 'clientNutritionDurationWeeks']]) {
    assert.ok(body(profile, method).includes(`this.${field} = this.coachSettingsService.getProgramWeeks();`), method);
  }
  assert.doesNotMatch(profile, /client(Workout|Nutrition)DurationWeeks = 4;/, 'no window starts at 4 weeks by itself');
  assert.ok(profile.includes('readonly workoutDurationOptions = PROGRAM_WEEK_CHOICES;'));

  const calendar = read('src/app/components/calendar/calendar-clients/calendar-clients.component.ts');
  assert.ok(body(calendar, 'openCreateProgramModal(dateStr: string): void {')
    .includes('this.createProgramDurationWeeks = this.coachSettingsService.getProgramWeeks();'));
  assert.doesNotMatch(calendar, /createProgramDurationWeeks = 4;/);
  assert.ok(calendar.includes('readonly createProgramDurationOptions = PROGRAM_WEEK_CHOICES;'));

  // Nowhere else does a creation window start at 4 weeks by itself.
  const walk = (dir, found = []) => {
    for (const entry of fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(file, found);
      else if (file.endsWith('.ts') && !file.endsWith('.spec.ts')) {
        for (const line of read(file).split('\n')) {
          if (/this\.\w*(Duration|duration)Weeks = 4;/.test(line)) found.push(`${file}: ${line.trim()}`);
        }
      }
    }
    return found;
  };
  assert.deepEqual(walk('src/app'), []);
});
