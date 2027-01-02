import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { WebsiteLeadsComponent } from './website-leads.component';
import { CoachWebsiteLead, CoachWebsiteLeadSummary, WebsiteService } from 'app/service/website.service';
import { InvitationService } from 'app/service/invitation.service';
import { FeatureSwitchService } from 'app/service/feature-switch.service';

const DAY = 86400000;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

function lead(id: string, createdAt: number, extra: Partial<CoachWebsiteLead> = {}): CoachWebsiteLead {
  return {
    id, websiteId: 'w', coachId: 'c', slug: 's', firstName: `Lead ${id}`, email: `${id}@mail.test`,
    sourceType: 'CONTACT_FORM', status: 'NEW', createdAt: new Date(createdAt).toISOString(), ...extra,
  };
}

describe('WebsiteLeadsComponent', () => {
  let fixture: ComponentFixture<WebsiteLeadsComponent>;
  let component: WebsiteLeadsComponent;
  let leads: CoachWebsiteLead[];
  let summary: CoachWebsiteLeadSummary;
  let queryParams: Record<string, string>;

  async function create(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [WebsiteLeadsComponent, FeatherModule.pick(allIcons), TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: WebsiteService,
          useValue: {
            getMyLeads: () => of({ content: leads, totalElements: leads.length, totalPages: 1, size: 20, number: 0, first: true, last: true }),
            getMyLeadsSummary: () => of(summary),
            updateLeadStatus: (id: string, status: any) => of({ ...leads.find((l) => l.id === id)!, status }),
          },
        },
        { provide: InvitationService, useValue: {} },
        { provide: FeatureSwitchService, useValue: { isOn: () => true } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WebsiteLeadsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    const today = startOfToday();
    leads = [
      lead('a', today + 3600000),
      lead('b', today - DAY + 3600000, { email: '', phone: '22 333 444' }),
      lead('c', today - 3 * DAY),
      lead('d', today - 20 * DAY, { status: 'DECLINED' }),
    ];
    summary = { total: 4, newCount: 3, invited: 0, declined: 1, website: 0, contactForm: 4 };
    queryParams = {};
  });

  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('puts the leads under today, yesterday, the last 7 days and older, in the order of the server', async () => {
    await create();
    expect(component.groups.map((g) => g.key)).toEqual(['today', 'yesterday', 'week', 'older']);
    expect(component.groups.map((g) => g.leads.map((l) => l.id))).toEqual([['a'], ['b'], ['c'], ['d']]);
    const titles = Array.from(fixture.nativeElement.querySelectorAll('.lead-group__title')).map((el: any) => el.textContent.trim());
    expect(titles).toEqual(['LEADS_GROUP_TODAY', 'LEADS_GROUP_YESTERDAY', 'LEADS_GROUP_WEEK', 'LEADS_GROUP_OLDER']);
  });

  it('opens any lead from its line, even one without an application, and goes to the next and back', async () => {
    await create();
    const open: HTMLButtonElement = fixture.nativeElement.querySelector('#lead-b .lead-row__open');
    open.click();
    fixture.detectChanges();
    expect(component.openedLead?.id).toBe('b');
    expect(fixture.nativeElement.querySelector('.lead-dialog')).not.toBeNull();
    // Only a phone: the window says why the invitation waits.
    expect(fixture.nativeElement.querySelector('.lead-dialog__hint')?.textContent).toContain('LEAD_INVITE_NEEDS_EMAIL');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(component.openedLead?.id).toBe('c');

    component.openSibling(-1);
    component.openSibling(-1);
    component.openSibling(-1);
    fixture.detectChanges();
    expect(component.openedLead?.id).toBe('a');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(component.openedLead).toBeNull();
    expect(fixture.nativeElement.querySelector('.lead-dialog')).toBeNull();
  });

  it('does not open the lead when a button of its line is used', async () => {
    await create();
    fixture.nativeElement.querySelector('#lead-a .lead-menu .icon-action').click();
    fixture.detectChanges();
    expect(component.openMenuId).toBe('a');
    expect(component.openedLead).toBeNull();
  });

  it('shows the source choice only when leads come from both the form and the website', async () => {
    await create();
    expect(fixture.nativeElement.querySelector('.segmented')).toBeNull();

    component.summary = { ...summary, website: 2, contactForm: 2 };
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.segmented')).not.toBeNull();
  });

  it('opens the lead named in the link of the e-mail', async () => {
    queryParams = { leadId: 'c' };
    await create();
    expect(component.openedLead?.id).toBe('c');
  });

  it('keeps the new status and the counts after declining from the window', async () => {
    await create();
    component.openLead(leads[0]);
    component.setLeadStatus(leads[0], 'DECLINED');
    fixture.detectChanges();
    expect(component.openedLead?.status).toBe('DECLINED');
    expect(component.summary?.newCount).toBe(2);
    expect(component.summary?.declined).toBe(2);
  });
});
