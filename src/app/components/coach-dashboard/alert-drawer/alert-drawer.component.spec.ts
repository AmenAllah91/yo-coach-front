import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SimpleChange } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of, throwError } from 'rxjs';
import { AlertDrawerComponent } from './alert-drawer.component';
import { CoachDashboardService } from '../../../service/coach-dashboard.service';
import { DashboardAlertItem } from '../../../models/coach-dashboard.model';
import { ChatService } from '../../../service/chat.service';

describe('AlertDrawerComponent', () => {
  let fixture: ComponentFixture<AlertDrawerComponent>;
  let component: AlertDrawerComponent;
  let dashboard: jasmine.SpyObj<CoachDashboardService>;
  let router: Router;
  let chat: jasmine.SpyObj<ChatService>;

  const item = (id: string): DashboardAlertItem => ({
    clientId: id,
    clientName: `Client ${id}`,
    programId: `p-${id}`,
    programName: 'Strength',
    programEndDate: '2026-10-10',
    days: 10,
    conversationId: `conv-${id}`,
  });

  function open(type: AlertDrawerComponent['type']): void {
    component.type = type;
    component.ngOnChanges({ type: new SimpleChange(null, type, true) });
    fixture.detectChanges();
  }

  beforeEach(() => {
    dashboard = jasmine.createSpyObj<CoachDashboardService>('CoachDashboardService', ['getAlerts', 'snooze', 'unsnooze']);
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['broadcastToClients']);
    TestBed.configureTestingModule({
      imports: [AlertDrawerComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([]),
        { provide: CoachDashboardService, useValue: dashboard },
        { provide: ChatService, useValue: chat },
      ],
    });
    fixture = TestBed.createComponent(AlertDrawerComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the category on demand and pages with "Load more"', () => {
    dashboard.getAlerts.and.returnValues(
      of({ items: [item('a'), item('b')], page: 0, size: 20, total: 3 }),
      of({ items: [item('c')], page: 1, size: 20, total: 3 }),
    );
    open('EXPIRED_PROGRAMS');
    expect(dashboard.getAlerts).toHaveBeenCalledWith('EXPIRED_PROGRAMS', 0, 20);
    expect(fixture.nativeElement.querySelectorAll('.drow').length).toBe(2);
    expect(component.hasMore).toBeTrue();

    component.loadMore();
    fixture.detectChanges();
    expect(dashboard.getAlerts).toHaveBeenCalledWith('EXPIRED_PROGRAMS', 1, 20);
    expect(fixture.nativeElement.querySelectorAll('.drow').length).toBe(3);
    expect(component.hasMore).toBeFalse();
  });

  it('shows an error with retry instead of an empty list', () => {
    dashboard.getAlerts.and.returnValue(throwError(() => new Error('down')));
    open('INACTIVE');
    expect(component.status).toBe('error');
    expect(fixture.nativeElement.textContent).toContain('CDASH.WIDGET_ERROR');
  });

  it('starts the profile assignment flow with the client selected, and closes', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [item('a')], page: 0, size: 20, total: 1 }));
    const closed = jasmine.createSpy('closed');
    component.closed.subscribe(closed);
    open('EXPIRED_PROGRAMS');

    component.assignProgram(item('a'));
    expect(router.navigate).toHaveBeenCalledWith(['/clients/profil-client', 'a'], { queryParams: { tab: 'workouts', openAssign: 'workout' } });
    expect(closed).toHaveBeenCalled();

    component.assignNutrition(item('a'));
    expect(router.navigate).toHaveBeenCalledWith(['/clients/profil-client', 'a'], { queryParams: { tab: 'nutrition', openAssign: 'nutrition' } });
  });

  it('opens the existing conversation of an inactive client', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [item('a')], page: 0, size: 20, total: 1 }));
    open('INACTIVE');
    component.message(item('a'));
    expect(router.navigate).toHaveBeenCalledWith(['/chat'], { queryParams: { conversationId: 'conv-a' } });
    component.message({ ...item('b'), conversationId: undefined });
    expect(router.navigate).toHaveBeenCalledWith(['/chat'], { queryParams: { clientId: 'b' } });
  });

  it('opens a check-in in the review page', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [], page: 0, size: 20, total: 0 }));
    open('CHECK_INS_TO_REVIEW');
    component.review({ clientId: 'a', clientName: 'A', assignmentId: 'as1' });
    expect(router.navigate).toHaveBeenCalledWith(['/forms/manage-checkins'], { queryParams: { assignmentId: 'as1' } });
  });

  // ---- Accueil lot A (2026-12-28)

  it('shows the workouts done and the percentage of a client with a low adherence', () => {
    dashboard.getAlerts.and.returnValue(of({
      items: [{ clientId: 'a', clientName: 'Sami', done: 1, planned: 4, rate: 25, programName: 'Strength' }], page: 0, size: 20, total: 1,
    }));
    open('LOW_ADHERENCE');
    const meta: string = fixture.nativeElement.querySelector('.meta').textContent;
    expect(meta).toContain('CDASH.LOW_ADHERENCE_DETAIL');
    expect(meta).toContain('25 %');
    expect(fixture.nativeElement.textContent).toContain('CDASH.MESSAGE');
  });

  it('« Fait » takes the client off the list for 3 days, « Annuler » brings them back, the owner only', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [item('a'), item('b')], page: 0, size: 20, total: 2 }));
    dashboard.snooze.and.returnValue(of({ clientId: 'a', type: 'INACTIVE', until: '2026-12-31T10:00:00Z' }));
    dashboard.unsnooze.and.returnValue(of(undefined));
    const changed = jasmine.createSpy('changed');
    component.changed.subscribe(changed);

    open('INACTIVE');
    expect(fixture.nativeElement.querySelector('.btn--done')).withContext('team space: no « Fait »').toBeNull();

    // OnPush: an input set as the parent does, so the rows are drawn again.
    fixture.componentRef.setInput('ownerActions', true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.btn--done').click();
    fixture.detectChanges();
    expect(dashboard.snooze).toHaveBeenCalledWith('INACTIVE', 'a');
    expect(component.doneState(item('a'))).toBe('done');
    expect(component.remaining).toBe(1);
    expect(fixture.nativeElement.querySelector('.drawer-count').textContent.trim()).toBe('1');
    expect(fixture.nativeElement.textContent).toContain('CDASH.DONE.OUT_FOR_3_DAYS');
    expect(changed).toHaveBeenCalledTimes(1);

    fixture.nativeElement.querySelector('.row-done .link-btn').click();
    fixture.detectChanges();
    expect(dashboard.unsnooze).toHaveBeenCalledWith('INACTIVE', 'a');
    expect(component.doneState(item('a'))).toBeUndefined();
    expect(component.remaining).toBe(2);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('keeps the row and says so when « Fait » fails; no « Fait » on check-ins', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [item('a')], page: 0, size: 20, total: 1 }));
    dashboard.snooze.and.returnValue(throwError(() => new Error('down')));
    component.ownerActions = true;
    open('NO_PROGRAM');
    component.markDone(item('a'));
    fixture.detectChanges();
    expect(component.doneState(item('a'))).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('CDASH.DONE.FAILED');

    open('CHECK_INS_TO_REVIEW');
    expect(component.canMarkDone).toBeFalse();
    expect(component.canWriteGroup).toBeFalse();
  });

  it('writes to every client of the list (all pages, once each, without those marked « Fait »)', () => {
    dashboard.getAlerts.and.returnValues(
      of({ items: [item('a'), item('b')], page: 0, size: 20, total: 3 }),
      of({ items: [item('a'), item('b'), item('c')], page: 0, size: 50, total: 3 }),
    );
    dashboard.snooze.and.returnValue(of({ clientId: 'b', type: 'INACTIVE', until: '2026-12-31T10:00:00Z' }));
    chat.broadcastToClients.and.returnValue(of({ sent: 2, skipped: 0, failed: 0 }));
    component.ownerActions = true;
    open('INACTIVE');
    component.markDone(item('b'));
    fixture.detectChanges();
    expect(component.groupCount).toBe(2);

    component.openGroup();
    expect(dashboard.getAlerts).toHaveBeenCalledWith('INACTIVE', 0, 50);
    expect(component.groupRecipients).toEqual(['a', 'c']);
    component.groupText = '  Bonjour {prénom}, on reprend lundi ?  ';
    component.sendGroup();
    fixture.detectChanges();

    const request = chat.broadcastToClients.calls.mostRecent().args[0];
    expect(request.content).toBe('Bonjour {prénom}, on reprend lundi ?');
    expect(request.clientIds).toEqual(['a', 'c']);
    expect(request.requestId).toBeTruthy();
    expect(component.group).toBe('sent');
    expect(fixture.nativeElement.textContent).toContain('BROADCAST_DONE');
  });

  it('sends again with the same request after a failure (never twice), and no group message in a team space', () => {
    dashboard.getAlerts.and.returnValue(of({ items: [item('a')], page: 0, size: 20, total: 1 }));
    chat.broadcastToClients.and.returnValue(throwError(() => ({ status: 503 })));
    open('LOW_ADHERENCE');
    expect(component.canWriteGroup).withContext('team space').toBeFalse();

    component.ownerActions = true;
    component.openGroup();
    component.groupText = 'On se reprend ?';
    component.sendGroup();
    expect(component.group).toBe('error');
    expect(component.groupErrorKey).toBe('BROADCAST_ERROR');
    const first = chat.broadcastToClients.calls.mostRecent().args[0].requestId;

    chat.broadcastToClients.and.returnValue(of({ sent: 1, skipped: 0, failed: 0 }));
    component.sendGroup();
    expect(chat.broadcastToClients.calls.mostRecent().args[0].requestId).toBe(first);
    expect(component.group).toBe('sent');
  });
});
