import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProfilClientComponent } from './profil-client.component';

describe('ProfilClientComponent', () => {
  let component: ProfilClientComponent;
  let fixture: ComponentFixture<ProfilClientComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfilClientComponent]
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(ProfilClientComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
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

  it('the next check-in send shows its year when it is not this one', () => {
    const year = new Date().getFullYear();
    const next = getter('nextPlannedSend').call({ currentLang: 'fr', plannedItems: [{ dueAt: `${year + 1}-07-20T09:00:00` }] });
    expect(next).toContain(String(year + 1));
    const soon = getter('nextPlannedSend').call({ currentLang: 'fr', plannedItems: [{ dueAt: `${year}-06-15T09:00:00` }] });
    expect(soon).not.toContain(String(year));
  });
});
