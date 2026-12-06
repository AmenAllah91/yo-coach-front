import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrModule } from 'ngx-toastr';
import { ChatService } from 'app/service/chat.service';

import { ProfilClientComponent } from './profil-client.component';

/** The client profile opens with the app's real services, the server left unanswered (2026-12-03: was missing its setup). */
describe('ProfilClientComponent', () => {
  let component: ProfilClientComponent;
  let fixture: ComponentFixture<ProfilClientComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfilClientComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons), ToastrModule.forRoot()],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations(),
        // The chat opens a websocket with the signed-in user: not needed to open the page.
        { provide: ChatService, useValue: jasmine.createSpyObj('ChatService', ['openPanelWithClient']) },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(ProfilClientComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => TestBed.inject(HttpTestingController).match(() => true));

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /** 2026-12-03: the « Planifiés » cards are gone; their end, reminder and « stop » live in the automatic send window. */
  it('the automatic send window shows its end and reminder, and can stop it', () => {
    component.selectedSchedule = {
      id: 's1', kind: 'PLANNED', formId: 'f1', formTitle: 'Bilan hebdo', dueAt: '2026-12-08T08:00:00',
      createdAt: '2026-11-01T08:00:00', stopAt: null, reminderEnabled: true, reminderTime: '07:30:00',
      schedule: { frequency: 'WEEKLY', time: '08:00', daysOfWeek: ['MONDAY'] },
    } as any;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('SCHED.NO_END');
    expect(el.textContent).toContain('SCHED.REMINDER_AT');

    el.querySelector<HTMLButtonElement>('.btn-stop-schedule')!.click();
    fixture.detectChanges();

    expect(component.confirmScheduledDeleteOpen).toBeTrue();
    expect(el.querySelector('.pc-confirm-modal')).not.toBeNull();
  });
});

/** What the coach reads in the profile, checked on the getters alone (the page needs the whole app to be created). */
describe('ProfilClientComponent (names and dates shown)', () => {
  const getter = (name: string) => Object.getOwnPropertyDescriptor(ProfilClientComponent.prototype, name)!.get!;

  it('shows the client name with a capital on each word, the client data unchanged', () => {
    const client = { firstName: 'khalil', lastName: "arfaoui-ben o'neil" };
    expect(getter('fullName').call({ client })).toBe("Khalil Arfaoui-Ben O'Neil");
    expect(client.firstName).toBe('khalil');
    expect(getter('fullName').call({ client: { firstName: 'Anna', lastName: 'McDonald' } })).toBe('Anna McDonald');
    expect(getter('fullName').call({ client: undefined })).toBe('');
  });

  it('the next automatic send shows its year when it is not this one', () => {
    const year = new Date().getFullYear();
    const sendDate = ProfilClientComponent.prototype.plannedSendDate;
    const next = sendDate.call({ currentLang: 'fr' }, { dueAt: `${year + 1}-07-20T09:00:00` } as any);
    expect(next).toContain(String(year + 1));
    const soon = sendDate.call({ currentLang: 'fr' }, { dueAt: `${year}-06-15T09:00:00` } as any);
    expect(soon).not.toContain(String(year));
  });
});
