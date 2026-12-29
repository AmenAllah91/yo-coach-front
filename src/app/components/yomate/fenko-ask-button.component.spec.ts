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
    expect(yomate.openChat).toHaveBeenCalledWith('YOMATE.SUGGEST_BRANDING');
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
});
