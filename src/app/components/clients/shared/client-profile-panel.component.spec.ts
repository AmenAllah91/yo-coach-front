import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ClientProfilePanelComponent } from './client-profile-panel.component';
import { ClientSheetService } from 'app/service/client-sheet.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';

/**
 * Fiche client lot B (2026-12-29): « Modifier » in the profile (target weight in the coach's unit, goals, phone, date
 * of birth), « Suivi depuis le … », the client's local time and language.
 */
describe('ClientProfilePanelComponent (lot B)', () => {
  function setup(unit: 'kg' | 'lbs' = 'kg') {
    const answer = new Subject<any>();
    const sheets = {
      updateProfile: jasmine.createSpy('updateProfile').and.returnValue(answer),
      setSections: jasmine.createSpy('setSections').and.returnValue(answer),
    };
    const factor = unit === 'lbs' ? 2.2046226218 : 1;
    const settings = {
      getWeightUnit: () => unit,
      convertWeightFromKg: (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v) * factor),
      convertWeightToKg: (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v) / factor),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ClientSheetService, useValue: sheets },
        { provide: CoachSettingsService, useValue: settings },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new ClientProfilePanelComponent());
    c.fr = true;
    c.clientId = 'c1';
    c.canEdit = true;
    c.client = { id: 'c1', targetWeight: 70, mainObjectives: ['BUILD_MUSCLE'], phoneNumber: '+216 20 000 000', birthDate: '1990-04-12' };
    const saved: any[] = [];
    c.profileSaved.subscribe((value) => saved.push(value));
    return { c, sheets, answer, saved };
  }

  it('« Modifier » starts from what the client typed, the weight in the coach\'s unit', () => {
    const { c } = setup('lbs');
    c.startEdit();
    expect(c.editing).toBeTrue();
    expect(c.form.targetWeight).toBe(154.3);
    expect(c.form.goals).toEqual(['BUILD_MUSCLE']);
    expect(c.form.phone).toBe('+216 20 000 000');
    expect(c.form.birthDate).toBe('1990-04-12');
  });

  it('saves in kg, the goals in the list\'s order, and tells the profile', () => {
    const { c, sheets, answer, saved } = setup('lbs');
    c.startEdit();
    c.form.targetWeight = 150;
    c.toggleGoal('LOSE_WEIGHT');
    c.save();
    const change = sheets.updateProfile.calls.mostRecent().args[1];
    expect(sheets.updateProfile.calls.mostRecent().args[0]).toBe('c1');
    expect(change.targetWeight).toBe(68);
    expect(change.mainObjectives).toEqual(['LOSE_WEIGHT', 'BUILD_MUSCLE']);
    answer.next({ targetWeight: 68, mainObjectives: ['LOSE_WEIGHT', 'BUILD_MUSCLE'] });
    expect(c.editing).toBeFalse();
    expect(saved.length).toBe(1);
  });

  it('an empty target weight clears it; an impossible one is refused before asking the server', () => {
    const { c, sheets } = setup();
    c.startEdit();
    c.form.targetWeight = 5;
    c.save();
    expect(sheets.updateProfile).not.toHaveBeenCalled();
    expect(c.saveError).toContain('20');

    c.form.targetWeight = null;
    c.save();
    expect(sheets.updateProfile.calls.mostRecent().args[1].targetWeight).toBeNull();
  });

  it('the server\'s refusal of a phone number is said in words, the form stays open', () => {
    const { c, answer } = setup();
    c.startEdit();
    c.save();
    answer.error({ status: 400, error: 'INVALID_PHONE' });
    expect(c.editing).toBeTrue();
    expect(c.saving).toBeFalse();
    expect(c.saveError).toContain('téléphone');
  });

  it('the height (2026-12-29): shown, corrected, empty clears it (0), impossible refused before the server', () => {
    const { c, sheets } = setup();
    c.client = { ...c.client, heightCm: 178 };
    expect(JSON.stringify(c.groups)).toContain('178 cm');
    c.startEdit();
    expect(c.form.heightCm).toBe(178);
    c.form.heightCm = 30;
    c.save();
    expect(sheets.updateProfile).not.toHaveBeenCalled();
    expect(c.saveError).toContain('250');
    c.form.heightCm = 181;
    c.save();
    expect(sheets.updateProfile.calls.mostRecent().args[1].heightCm).toBe(181);
    c.saving = false;
    c.form.heightCm = null;
    c.save();
    expect(sheets.updateProfile.calls.mostRecent().args[1].heightCm).toBe(0);
  });

  it('no « Modifier » for whoever may not edit', () => {
    const { c, sheets } = setup();
    c.canEdit = false;
    c.startEdit();
    expect(c.editing).toBeFalse();
    c.save();
    expect(sheets.updateProfile).not.toHaveBeenCalled();
  });

  it('« Suivi depuis le … », the client\'s local time and the app language come from the sheet', () => {
    const { c } = setup();
    c.sheet = { coachingSince: '2026-03-14', timeZone: 'America/Montreal', language: 'ar', limits: null };
    expect(c.followedSince).toContain('2026');
    expect(c.followedSince).toContain('mars');
    expect(c.localTime.value).toContain('Montreal');
    expect(c.appLanguage).toBe('العربية');

    c.sheet = null;
    expect(c.followedSince).toBe('');
    expect(c.localTime.value).toBe('');
  });

  it('D5: a switch turns a part of the client\'s app off at once, back as it was when it fails', () => {
    const { c, sheets, answer } = setup();
    c.sheet = { coachingSince: null, timeZone: null, language: null, limits: null, hiddenSections: ['PHOTOS'] };
    const told: any[] = [];
    c.sectionsSaved.subscribe((value) => told.push(value));
    expect(c.isHidden('PHOTOS')).toBeTrue();

    c.toggleSection('NUTRITION');
    expect(sheets.setSections).toHaveBeenCalledWith('c1', ['NUTRITION', 'PHOTOS']);
    expect(c.isHidden('NUTRITION')).toBeTrue();
    c.toggleSection('TASKS'); // while it is saved: nothing
    expect(sheets.setSections).toHaveBeenCalledTimes(1);
    answer.next({ hidden: ['NUTRITION', 'PHOTOS'] });
    expect(told).toEqual([['NUTRITION', 'PHOTOS']]);

    const failing = new Subject<any>();
    sheets.setSections.and.returnValue(failing);
    c.toggleSection('PHOTOS');
    expect(c.isHidden('PHOTOS')).toBeFalse();
    failing.error({ status: 500 });
    expect(c.isHidden('PHOTOS')).toBeTrue();
    expect(c.sectionsError).toContain('pas été enregistré');

    c.canEdit = false;
    c.toggleSection('TASKS');
    expect(sheets.setSections).toHaveBeenCalledTimes(2);
  });
});
