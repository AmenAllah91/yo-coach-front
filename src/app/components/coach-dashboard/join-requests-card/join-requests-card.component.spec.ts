import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of, throwError } from 'rxjs';
import { JoinRequestsCardComponent } from './join-requests-card.component';
import { CoachJoinRequest, JoinRequestService } from '../../../service/join-request.service';
import { ToastService } from '../../../service/toast.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';

const request = (id: string, name: string): CoachJoinRequest => ({
  id, clientId: 'c-' + id, clientName: name, email: id + '@example.com', message: null, source: 'LINK',
  waitlisted: false, createdAt: new Date().toISOString(), expiresAt: null,
});

/** 2027-01-01: the join requests answered from the Accueil. */
describe('JoinRequestsCardComponent', () => {
  let service: jasmine.SpyObj<JoinRequestService>;
  let toast: jasmine.SpyObj<ToastService>;
  let confirm: { ask: jasmine.Spy };

  beforeEach(async () => {
    service = jasmine.createSpyObj('JoinRequestService', ['getRequests', 'accept', 'decline']);
    service.getRequests.and.returnValue(of({ requests: [request('1', 'Sami Ben Ali'), request('2', 'Lina T')], limit: null, current: 0, full: false }));
    toast = jasmine.createSpyObj('ToastService', ['success', 'error']);
    confirm = { ask: jasmine.createSpy('ask').and.resolveTo(true) };
    await TestBed.configureTestingModule({
      imports: [JoinRequestsCardComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideRouter([]),
        { provide: JoinRequestService, useValue: service },
        { provide: ToastService, useValue: toast },
        { provide: ConfirmDialogService, useValue: confirm },
      ],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(JoinRequestsCardComponent);
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    return fixture;
  }

  it('lists the waiting people with Accepter / Refuser on each', () => {
    const fixture = create();
    const rows = fixture.nativeElement.querySelectorAll('.jreq-row');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Sami Ben Ali');
    expect(rows[0].querySelectorAll('button').length).toBe(2);
  });

  it('shows nothing when nobody waits', () => {
    service.getRequests.and.returnValue(of({ requests: [], limit: null, current: 0, full: false }));
    const fixture = create();
    expect(fixture.nativeElement.querySelector('.jreq')).toBeNull();
  });

  it('accepting takes the person off the list and tells the Accueil', () => {
    service.accept.and.returnValue(of(undefined));
    const fixture = create();
    const changed = spyOn(fixture.componentInstance.changed, 'emit');
    fixture.componentInstance.accept(fixture.componentInstance.requests[0]);
    fixture.detectChanges();
    expect(service.accept).toHaveBeenCalledWith('1');
    expect(fixture.componentInstance.requests.map((r) => r.id)).toEqual(['2']);
    expect(toast.success).toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
  });

  it('refusing asks first, then takes the person off the list', async () => {
    service.decline.and.returnValue(of(undefined));
    const fixture = create();
    await fixture.componentInstance.decline(fixture.componentInstance.requests[1]);
    expect(confirm.ask).toHaveBeenCalled();
    expect(service.decline).toHaveBeenCalledWith('2');
    expect(fixture.componentInstance.requests.map((r) => r.id)).toEqual(['1']);
  });

  it('nothing is refused when the coach says no to the question', async () => {
    confirm.ask.and.resolveTo(false);
    const fixture = create();
    await fixture.componentInstance.decline(fixture.componentInstance.requests[0]);
    expect(service.decline).not.toHaveBeenCalled();
  });

  it('a full plan leaves the message to the upgrade notice', () => {
    service.accept.and.returnValue(throwError(() => ({ error: { code: 'CLIENT_LIMIT_REACHED' } })));
    const fixture = create();
    fixture.componentInstance.accept(fixture.componentInstance.requests[0]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(service.getRequests).toHaveBeenCalledTimes(2);
  });
});
