import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';
import { CoachContactForm, ContactFormService } from 'app/service/contact-form.service';
import { PublicContactFormComponent } from './public-contact-form.component';

/** The coach chooses whether the contact form asks for a phone number, and whether it is required. */
describe('PublicContactFormComponent phone', () => {
  let submitLead: jasmine.Spy;

  const baseForm: CoachContactForm = {
    slug: 'coach', coachName: 'Julie Martin', message: '', language: 'fr', published: true,
  };

  async function create(form: CoachContactForm) {
    submitLead = jasmine.createSpy('submitLead').and.returnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [PublicContactFormComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ slug: 'coach' }) } } },
        { provide: ContactFormService, useValue: { getPublic: () => of(form), submitLead } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PublicContactFormComponent);
    fixture.detectChanges();
    return fixture;
  }

  function fill(component: PublicContactFormComponent) {
    component.lead.fullName = 'Jane Doe';
    component.lead.email = 'jane@example.com';
    component.answers['message'] = 'Bonjour';
    component.lead.termsAccepted = true;
  }

  it('has no phone field when the coach does not ask for it, and sends no phone', async () => {
    const fixture = await create(baseForm);
    expect(fixture.nativeElement.querySelector('#phone')).toBeNull();
    const component = fixture.componentInstance;
    fill(component);
    component.lead.phone = '22333444';
    component.submit();
    expect(submitLead.calls.mostRecent().args[1].phone).toBeUndefined();
  });

  it('optional phone may stay empty, and is sent when given', async () => {
    const fixture = await create({ ...baseForm, phoneShown: true });
    expect(fixture.nativeElement.querySelector('#phone')).not.toBeNull();
    const component = fixture.componentInstance;
    fill(component);
    expect(component.canSubmit).toBeTrue();
    component.lead.phone = 'abc';
    expect(component.phoneError).toBe('CONTACT_ERROR_PHONE_INVALID');
    component.lead.phone = ' +216 22 333 444 ';
    component.submit();
    expect(submitLead.calls.mostRecent().args[1].phone).toBe('+216 22 333 444');
  });

  it('required phone blocks sending until it is given', async () => {
    const fixture = await create({ ...baseForm, phoneShown: true, phoneRequired: true });
    const component = fixture.componentInstance;
    fill(component);
    expect(component.phoneError).toBe('CONTACT_ERROR_PHONE_REQUIRED');
    component.submit();
    expect(submitLead).not.toHaveBeenCalled();
    component.lead.phone = '22333444';
    component.submit();
    expect(submitLead).toHaveBeenCalled();
  });
});
