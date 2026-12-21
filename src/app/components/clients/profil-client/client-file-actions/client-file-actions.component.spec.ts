import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ClientService } from 'app/service/client.service';
import { ToastService } from 'app/service/toast.service';
import { CoachGuideService } from 'app/service/coach-guide.service';
import { ClientFileActionsComponent } from './client-file-actions.component';

/** 2026-12-20: the example client can be deleted from its file, even once « Premiers pas » is hidden. */
describe('ClientFileActionsComponent (example client)', () => {
  let clients: jasmine.SpyObj<ClientService>;
  let guide: jasmine.SpyObj<CoachGuideService>;

  function create(demo: boolean): ClientFileActionsComponent {
    clients = jasmine.createSpyObj('ClientService', ['deleteClient', 'updateClientStatus']);
    clients.deleteClient.and.returnValue(of(undefined as any));
    guide = jasmine.createSpyObj('CoachGuideService', ['start']);
    guide.start.and.returnValue(of({} as any));
    TestBed.configureTestingModule({
      imports: [ClientFileActionsComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        { provide: ClientService, useValue: clients },
        { provide: CoachGuideService, useValue: guide },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['success', 'error']) },
      ],
    });
    const component = TestBed.createComponent(ClientFileActionsComponent).componentInstance;
    component.client = { id: 'c1', firstName: 'Sam', demo } as any;
    component.clientId = 'c1';
    return component;
  }

  it('deletes the example client with its sample data, not as a real client', () => {
    const component = create(true);
    const removed = spyOn(component.removed, 'emit');
    component.askRemove();
    expect(component.removeOpen).toBeTrue();
    component.remove();
    expect(guide.start).toHaveBeenCalledWith('SCRATCH');
    expect(clients.deleteClient).not.toHaveBeenCalled();
    expect(removed).toHaveBeenCalled();
  });

  it('still removes a real client from the list as before', () => {
    const component = create(false);
    component.askRemove();
    component.remove();
    expect(clients.deleteClient).toHaveBeenCalledWith('c1');
    expect(guide.start).not.toHaveBeenCalled();
  });
});
