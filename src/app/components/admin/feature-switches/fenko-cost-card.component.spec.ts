import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { environment } from '@env/environment';
import { FenkoCostCardComponent, FenkoCosts } from './fenko-cost-card.component';

/** Admin (2026-12-27): what each answer of Fenko really cost, on the page « Fonctions ». */
describe('FenkoCostCardComponent', () => {
  const url = `${environment.baseApiUrl}/api/admin/yomate-costs`;
  let http: HttpTestingController;

  const costs: FenkoCosts = {
    days: 30, creditValueUsd: 0.032, answers: 2, credits: 54, costUsd: 0.49, earnedUsd: 1.238,
    byAction: [
      { action: 'BRANDING', answers: 1, failed: 0, avgCredits: 52, avgCostUsd: 0.4, maxCostUsd: 0.4, costPerCreditUsd: 0.0077, earnedUsd: 1.264, losses: 0 },
      { action: 'MESSAGE', answers: 1, failed: 0, avgCredits: 2, avgCostUsd: 0.09, maxCostUsd: 0.09, costPerCreditUsd: 0.045, earnedUsd: -0.026, losses: 1 },
    ],
    rows: [
      { id: 'a1', at: '2026-12-27T14:00:00Z', coachId: 'c1', coachName: 'Sami Ben Ali', main: 'BRANDING', items: ['MESSAGE', 'BRANDING'], success: true, credits: 52, costUsd: 0.4, calls: 3, earnedUsd: 1.264 },
      { id: 'a2', at: '2026-12-27T13:00:00Z', coachId: 'c2', coachName: null, main: 'MESSAGE', items: ['MESSAGE', 'FILE', 'FILE'], success: true, credits: 12, costUsd: 0.09, calls: 1, earnedUsd: -0.026 },
    ],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FenkoCostCardComponent, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', {
      FENKO_COST: { A_MESSAGE: 'Simple message', A_BRANDING: "Couleurs de l'app", FILES: '{{count}} fichiers', ONE_FILE: '1 fichier' },
    });
    translate.use('fr');
  });

  afterEach(() => http.verify());

  it('shows each answer with its credits, its real cost and whether we earned or lost', () => {
    const fixture = TestBed.createComponent(FenkoCostCardComponent);
    fixture.detectChanges();
    http.expectOne((r) => r.url === url && r.params.get('days') === '30').flush(costs);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('tr.group-row').length).toBe(2);
    const rows = el.querySelectorAll('tr.answer-row');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Sami Ben Ali');
    expect(rows[0].textContent).toContain("Couleurs de l'app");
    expect(rows[0].textContent).toContain('+1.26');
    expect(rows[1].textContent).toContain('c2'); // no name: the coach's id
    expect(rows[1].textContent).toContain('Simple message + 2 fichiers');
    expect(rows[1].querySelector('.earned.lost')?.textContent).toContain('−0.03');
  });

  it('reads another period', () => {
    const fixture = TestBed.createComponent(FenkoCostCardComponent);
    fixture.detectChanges();
    http.expectOne((r) => r.url === url).flush(costs);

    fixture.componentInstance.load(7);
    http.expectOne((r) => r.url === url && r.params.get('days') === '7').flush({ ...costs, days: 7, answers: 0, rows: [], byAction: [] });
    fixture.detectChanges();

    expect(fixture.componentInstance.days).toBe(7);
    expect(fixture.nativeElement.querySelectorAll('tr.answer-row').length).toBe(0);
  });

  it('says so when the cost cannot be read', () => {
    const fixture = TestBed.createComponent(FenkoCostCardComponent);
    fixture.detectChanges();
    http.expectOne((r) => r.url === url).flush('down', { status: 500, statusText: 'Server Error' });
    expect(fixture.componentInstance.loadError).toBeTrue();
  });
});
