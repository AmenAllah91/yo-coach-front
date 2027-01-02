import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrModule } from 'ngx-toastr';

import { of } from 'rxjs';
import Swal from 'sweetalert2';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { AssignmentsApiService } from '../services/assignments-api.service';
import { FormsApiService } from '../services/forms-api.service';
import { Router } from '@angular/router';
import { CheckinRow, ManageCheckinsComponent } from './manage-checkins.component';

/** The check-in inbox opens with the app's real services, the server left unanswered (2026-12-03: was missing its setup). */
describe('ManageCheckinsComponent', () => {
  let component: ManageCheckinsComponent;
  let fixture: ComponentFixture<ManageCheckinsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManageCheckinsComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons), ToastrModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations()],
    })
    .compileComponents();

    fixture = TestBed.createComponent(ManageCheckinsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => TestBed.inject(HttpTestingController).match(() => true));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  const DAY = 24 * 60 * 60 * 1000;
  const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString();
  let nextId = 0;
  const row = (status: CheckinRow['status'], dueDaysAgo: number, extra: Partial<CheckinRow> = {}): CheckinRow => ({
    id: 'a' + nextId++, clientId: 'c1', name: 'Amine', formId: 'f1', formName: 'Hebdo', status,
    tab: status === 'missed' ? 'overdue' : (status === 'to_review' || status === 'overdue' || status === 'reviewed' ? status : 'pending'),
    dueAt: daysAgo(dueDaysAgo), days: 0, ...extra,
  });

  it('counts the late check-ins a client let pass since their last answer', () => {
    const late = row('overdue', 3);
    const older = row('missed', 10);
    const beforeAnswer = row('missed', 30);
    component.rows = [late, older, row('reviewed', 20), beforeAnswer];
    expect(component.missedInARow(late)).toBe(2);
    expect(component.missedInARow(older)).toBe(2);
    expect(component.missedInARow(beforeAnswer)).toBe(0);
  });

  it('shows nothing for a single late check-in, nor for another check-in or client', () => {
    const late = row('overdue', 3);
    component.rows = [late, row('missed', 10, { formId: 'f2' }), row('missed', 12, { clientId: 'c2' })];
    expect(component.missedInARow(late)).toBe(0);
  });

  it('sums up what waits on the coach, and opens the missed fold from its part', () => {
    component.rows = [row('to_review', 1), row('overdue', 3), row('overdue', 4), row('missed', 10)];
    expect(component.summaryParts.map(p => [p.key, p.n])).toEqual([
      ['CHK_SUMMARY_TO_REVIEW_ONE', 1], ['CHK_SUMMARY_OVERDUE', 2], ['CHK_SUMMARY_MISSED_ONE', 1],
    ]);
    component.openSummaryPart(component.summaryParts[2]);
    expect(component.activeTab).toBe('overdue');
    expect(component.missedOpen).toBeTrue();
  });

  it('leaves out the empty parts', () => {
    component.rows = [row('reviewed', 5)];
    expect(component.summaryParts).toEqual([]);
  });
  it('« Remind all » covers the late list not reminded today, without the missed fold', async () => {
    const fresh = row('overdue', 2);
    const done = row('overdue', 3, { nudgedAt: new Date().toISOString() });
    const old = row('missed', 12, { clientId: 'c3' });
    component.rows = [fresh, done, old, row('to_review', 1)];
    component.activeTab = 'overdue';
    expect(component.remindAllRows.map(r => r.id)).toEqual([fresh.id]);

    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as any);
    const nudge = spyOn(TestBed.inject(AssignmentsApiService), 'nudge').and.returnValue(of({ nudgedAt: new Date().toISOString() } as any));
    await component.remindAll();
    expect(nudge.calls.allArgs()).toEqual([[fresh.id]]);
    expect(component.remindAllRows).toEqual([]);
    expect(component.selectedIds.size).toBe(0);
  });

  // « Programmés » (2026-12-09): the sends not made yet, every client.
  const planned = (id: string, inDays: number, extra: Partial<CheckinRow> = {}): CheckinRow => ({
    id, clientId: 'c1', name: 'Julie', formId: 'f1', formName: 'Bilan hebdo', status: 'scheduled', tab: 'scheduled',
    dueAt: new Date(Date.now() + inDays * DAY).toISOString(), days: inDays,
    planned: { kind: 'PLANNED', id, assigneeId: 'c1', formId: 'f1', formTitle: 'Bilan hebdo', source: 'FORM_SCHEDULE',
      schedule: { frequency: 'WEEKLY', daysOfWeek: ['MONDAY'], time: '08:00:00' }, dueAt: '', createdAt: '' },
    ...extra,
  });

  it('lists the sends to come on their own tab, soonest first, outside the work to do', () => {
    const later = planned('p-later', 6);
    const soon = planned('p-soon', 1);
    component.rows = [later, row('to_review', 1), soon];
    expect(component.counts.scheduled).toBe(2);
    expect(component.summaryParts.map(p => p.key)).toEqual(['CHK_SUMMARY_TO_REVIEW_ONE']);
    component.setTab('scheduled');
    expect(component.filteredRows.map(r => r.id)).toEqual(['p-soon', 'p-later']);
    expect(component.canSelect).toBeFalse();
    expect(component.timing(soon)).toBe('CHK_SENDS_ON');
    expect(component.rhythm(soon)).toContain('CIWHEN.L_WEEKLY');
  });

  it('a send to come opens its client’s check-ins (it has no answers yet)', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.openCheckIn(planned('p1', 2));
    expect(navigate).toHaveBeenCalledWith(['/clients/profil-client', 'c1'], { queryParams: { tab: 'checkins' } });
    expect(component.selected).toBeNull();
  });

  it('« Arrêter » asks first, then removes the send', async () => {
    const send = planned('p1', 2);
    component.rows = [send];
    const remove = spyOn(TestBed.inject(FormsApiService), 'deleteClientScheduleItem').and.returnValue(of(undefined));
    const ask = spyOn(TestBed.inject(ConfirmDialogService), 'ask').and.resolveTo(false);
    await component.stopScheduled(send);
    expect(remove).not.toHaveBeenCalled();
    expect(component.rows.length).toBe(1);

    ask.and.resolveTo(true);
    await component.stopScheduled(send);
    expect(remove).toHaveBeenCalledWith('p1');
    expect(component.rows).toEqual([]);
  });

  it('offers « Remind all » on the late tab only', () => {
    component.rows = [row('overdue', 2)];
    component.activeTab = 'to_review';
    expect(component.remindAllRows).toEqual([]);
  });
});
