import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { YoMateService } from 'app/service/yomate.service';
import { FenkoAskButtonComponent } from './fenko-ask-button.component';

describe('FenkoAskButtonComponent (2026-12-29)', () => {
  let on: boolean;
  let team: boolean;
  let yomate: { openChat: jasmine.Spy; available: ReturnType<typeof signal<boolean>> };

  function make() {
    yomate = { openChat: jasmine.createSpy('openChat'), available: signal(true) };
    TestBed.configureTestingModule({
      imports: [FenkoAskButtonComponent, TranslateModule.forRoot()],
      providers: [
        { provide: YoMateService, useValue: yomate },
        { provide: FeatureSwitchService, useValue: { isOn: (code: string) => code === 'ai.yomate' && on } },
        { provide: TeamSpaceService, useValue: { isTeamSpace: () => team } },
      ],
    });
    const fixture = TestBed.createComponent(FenkoAskButtonComponent);
    fixture.componentInstance.label = 'YOMATE.ASK_BRANDING';
    fixture.componentInstance.request = 'YOMATE.SUGGEST_BRANDING';
    fixture.detectChanges();
    return fixture;
  }

  it('opens Fenko with the request written in its box (nothing sent)', () => {
    on = true;
    team = false;
    const fixture = make();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.fenko-ask');
    expect(button.textContent).toContain('YOMATE.ASK_BRANDING');
    button.click();
    expect(yomate.openChat).toHaveBeenCalledWith('YOMATE.SUGGEST_BRANDING', null);
  });

  it('is a small round button without words when iconOnly, its words on hover (2026-12-29)', () => {
    on = true;
    team = false;
    const fixture = make();
    fixture.componentInstance.label = 'YOMATE.ASK_IMPROVE_PROGRAM';
    fixture.componentInstance.request = 'YOMATE.SUGGEST_IMPROVE_PROGRAM';
    fixture.componentInstance.iconOnly = true;
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.fenko-ask');
    expect(button.classList).toContain('fenko-ask--icon');
    expect(button.querySelector('span')).toBeNull();
    expect(button.getAttribute('title')).toBe('YOMATE.ASK_IMPROVE_PROGRAM');
    expect(button.getAttribute('aria-label')).toBe('YOMATE.ASK_IMPROVE_PROGRAM');
    button.click();
    expect(yomate.openChat).toHaveBeenCalledWith('YOMATE.SUGGEST_IMPROVE_PROGRAM', null);
  });

  it('is not shown when Fenko is off or in the space of a team', () => {
    on = false;
    team = false;
    expect(make().nativeElement.querySelector('.fenko-ask')).toBeNull();
    TestBed.resetTestingModule();
    on = true;
    team = true;
    expect(make().nativeElement.querySelector('.fenko-ask')).toBeNull();
  });

  it('offers several requests in a small menu and opens Fenko on the page (2026-12-29, lot 2)', () => {
    on = true;
    team = false;
    const fixture = make();
    const component = fixture.componentInstance;
    component.label = 'YOMATE.ASK_FENKO';
    component.choices = [
      { label: 'YOMATE.ASK_CLIENT_REVIEW', request: 'YOMATE.SUGGEST_CLIENT_REVIEW' },
      { label: 'YOMATE.ASK_CLIENT_MESSAGE', request: 'YOMATE.SUGGEST_CLIENT_MESSAGE_FOR' },
    ];
    component.place = { kind: 'CLIENT', id: 'client-1', label: 'Sami' };
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.fenko-ask').click();
    fixture.detectChanges();
    expect(yomate.openChat).not.toHaveBeenCalled();
    const items = fixture.nativeElement.querySelectorAll('.fenko-ask-menu button');
    expect(items.length).toBe(2);
    items[1].click();
    fixture.detectChanges();
    expect(yomate.openChat).toHaveBeenCalledWith('YOMATE.SUGGEST_CLIENT_MESSAGE_FOR', { kind: 'CLIENT', id: 'client-1', label: 'Sami' });
    expect(fixture.nativeElement.querySelector('.fenko-ask-menu')).toBeNull();
  });

  it('closes its menu on a click elsewhere (lot 2)', () => {
    on = true;
    team = false;
    const fixture = make();
    fixture.componentInstance.choices = [{ label: 'A', request: 'B' }];
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.fenko-ask').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.fenko-ask-menu')).toBeTruthy();
    document.body.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.fenko-ask-menu')).toBeNull();
  });

  it('closes its menu on a click inside a window that stops its clicks (lot 2)', () => {
    on = true;
    team = false;
    const fixture = make();
    fixture.componentInstance.choices = [{ label: 'A', request: 'B' }];
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.fenko-ask').click();
    fixture.detectChanges();
    const panel = document.createElement('div');
    panel.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(panel);
    panel.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.fenko-ask-menu')).toBeNull();
    panel.remove();
  });
});
