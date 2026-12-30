import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of, throwError } from 'rxjs';
import { YoMateService } from 'app/service/yomate.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { ShowMeStats, ShowMeStatsService } from 'app/service/show-me-stats.service';
import { ShowMeService } from 'app/components/show-me/show-me.service';
import { AdminShowMeComponent } from './admin-show-me.component';

const STATS: ShowMeStats = {
  days: 30,
  since: '2026-11-29T10:00:00Z',
  runs: 5,
  done: 2,
  people: 3,
  sources: { LIST: { runs: 2, done: 0 }, FENKO: { runs: 1, done: 0 }, FIRST_STEPS: { runs: 1, done: 1 }, PAGE: { runs: 1, done: 1 } },
  guides: [
    {
      guide: 'create-meal', runs: 4, done: 1, closed: 1, people: 3, sources: { LIST: 2, PAGE: 1, FENKO: 1 },
      stops: [{ step: 'meals.create', count: 2 }, { step: 'menu:/nutrition/meals', count: 1 }],
      missing: [{ step: 'meal.kind-foods', count: 2 }, { step: 'empty:meal.kind-foods', count: 1 }],
    },
    { guide: 'invite-client', runs: 1, done: 1, closed: 0, people: 1, sources: { FIRST_STEPS: 1 }, stops: [], missing: [] },
  ],
  searches: [{ text: 'creer une offre', count: 3, people: 2, pages: ['/clients', '/payments'] }],
};

/** « Guides » of the admin (2026-12-29): the figures per guide, in the guides' own words. */
describe('AdminShowMeComponent', () => {
  let fixture: ComponentFixture<AdminShowMeComponent>;
  let stats: jasmine.Spy;

  async function open(answer = of(STATS)) {
    stats = jasmine.createSpy('stats').and.returnValue(answer);
    await TestBed.configureTestingModule({
      imports: [AdminShowMeComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ShowMeStatsService, useValue: { stats } },
        { provide: YoMateService, useValue: { open: signal(false), available: signal(false), openChat: () => undefined } },
        { provide: TeamSpaceService, useValue: { isTeamSpace: () => false } },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      CREATE_MEAL: 'Créer un repas',
      SHOW_ME_STATS: {
        STEP: 'Étape {{number}}', MENU: 'Le menu de gauche', UNKNOWN_STEP: 'Étape inconnue', EMPTY: 'Aucun guide',
        EMPTY_STEP: 'Liste vide · {{step}}', FAILED_STEP: 'Message d’erreur · {{step}}', SEARCH_LINE: '{{count}} fois · {{people}} coach(s)',
        SEARCHES_EMPTY: 'Aucune recherche',
      },
    });
    translate.use('fr');
    fixture = TestBed.createComponent(AdminShowMeComponent);
    fixture.detectChanges();
    await TestBed.inject(ShowMeService).load();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows each guide with its title, how many finish, and where the coaches stop in the guide\'s own words', async () => {
    await open();
    const page = fixture.componentInstance;
    expect(stats).toHaveBeenCalledWith(30);
    expect(page.rows.map((row) => row.title)).toEqual(['Créer un repas', 'Inviter un client']);
    expect(page.rows[0].rate).toBe(25);
    expect(page.rows[0].stops).toEqual([
      { label: 'Étape 1 · Cliquez sur Créer un repas.', count: 2 },
      { label: 'Le menu de gauche', count: 1 },
    ]);
    expect(page.rows[0].missing[0].label).toContain('Étape 2 · ');
    expect(page.sources.find((s) => s.id === 'PAGE')).toEqual({ id: 'PAGE', runs: 1, done: 1 });
    expect(page.never).not.toContain('Créer un repas');
    expect(page.never.length).toBe(TestBed.inject(ShowMeService).guides().length - 2);
    const table = (fixture.nativeElement as HTMLElement).querySelector('.sms-table')!;
    expect(table.textContent).toContain('Étape 1 · Cliquez sur Créer un repas.');
  });

  it('changes the period, and says when the figures cannot be loaded', async () => {
    await open();
    fixture.componentInstance.setDays(7);
    expect(stats).toHaveBeenCalledWith(7);
    stats.and.returnValue(throwError(() => new Error('down')));
    fixture.componentInstance.setDays(90);
    expect(fixture.componentInstance.error).toBeTrue();
  });

  it('an unknown step keeps its marker; a step without marker says so', async () => {
    await open();
    expect(fixture.componentInstance.stepLabel('create-meal', 'old.button')).toBe('old.button');
    expect(fixture.componentInstance.stepLabel('create-meal', '')).toBe('Étape inconnue');
  });

  it('says an empty list or a red message in the guide\'s words, and where « Sur cette page » opened guides (2026-12-30)', async () => {
    await open();
    const page = fixture.componentInstance;
    expect(page.rows[0].missing[1].label).toMatch(/^Liste vide · Étape 2 · /);
    expect(page.stepLabel('create-meal', 'failed:meals.create')).toBe('Message d’erreur · Étape 1 · Cliquez sur Créer un repas.');
    expect(page.stepLabel('create-meal', 'failed:old.button')).toBe('Message d’erreur · old.button');
    expect(page.sources.map((s) => s.id)).toEqual(['LIST', 'HERE', 'FENKO', 'FIRST_STEPS', 'PAGE']);
    expect(page.sources.find((s) => s.id === 'HERE')).toEqual({ id: 'HERE', runs: 0, done: 0 });
  });

  it('lists the searches without a guide, most first: the guides to write next (2026-12-30)', async () => {
    await open();
    const box = (fixture.nativeElement as HTMLElement).querySelector('.sms-searches')!;
    expect(box.textContent).toContain('« creer une offre »');
    expect(box.textContent).toContain('3 fois · 2 coach(s)');
    expect(box.textContent).toContain('/clients · /payments');
    // An older server sends none: the section says so.
    await TestBed.resetTestingModule();
    await open(of({ ...STATS, searches: undefined }));
    expect((fixture.nativeElement as HTMLElement).querySelector('.sms-searches')!.textContent).toContain('Aucune recherche');
  });
});
