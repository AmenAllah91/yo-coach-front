import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { TeamSpaceService } from 'app/service/team-space.service';
import { ClientSection } from 'app/service/client-sheet.service';
import { ClientAppPreviewComponent } from './client-app-preview.component';

/* The client's screens are not under test here: stand-ins with the same names. */
@Component({ selector: 'app-client-dashboard', standalone: true, template: '<p class="home">home</p>' })
class HomeStub {
  @Input() previewMode = false; @Input() previewClientId = ''; @Input() previewFirstName = '';
  @Input() hideNutrition = false; @Input() hideTasks = false;
}
@Component({ selector: 'app-client-workouts', standalone: true, template: '<p class="workouts">workouts</p>' })
class WorkoutsStub { @Input() previewClientId = ''; @Input() previewMode = false; @Input() startTab = ''; }
@Component({ selector: 'app-client-nutrition', standalone: true, template: '<p class="nutrition">nutrition</p>' })
class NutritionStub { @Input() previewClientId = ''; @Input() previewMode = false; @Input() startTab = ''; }
@Component({ selector: 'app-my-tasks', standalone: true, template: '<p class="tasks">tasks</p>' })
class TasksStub { @Input() previewClientId = ''; @Input() previewMode = false; }
@Component({ selector: 'app-my-assignments', standalone: true, template: '<p class="checkins">checkins</p>' })
class CheckinsStub { @Input() previewClientId = ''; @Input() previewMode = false; }
@Component({ selector: 'app-body-measurements', standalone: true, template: '<p class="measurements">measurements</p>' })
class MeasurementsStub { @Input() clientId = ''; @Input() allowAdd = true; @Input() allowDelete = true; }
@Component({ selector: 'app-progress-pictures', standalone: true, template: '<p class="pictures">pictures</p>' })
class PicturesStub { @Input() clientId = ''; @Input() allowAddPicture = true; }

@Component({
  standalone: true,
  imports: [ClientAppPreviewComponent],
  template: `<app-client-app-preview clientId="c1" firstName="Sara" fullName="Sara Ben Ali" [language]="language"
    [hiddenSections]="hidden" [start]="start" (closed)="closed = closed + 1">
    <ng-template #previewChat><p class="chat">chat</p></ng-template></app-client-app-preview>`,
})
class HostComponent {
  language: string | null = 'fr';
  hidden: ClientSection[] = [];
  start: 'home' | 'workouts' | 'nutrition' = 'home';
  closed = 0;
}

/** « Voir comme mon client » (2026-12-30): the client's app as his phone or his website shows it, read only. */
describe('ClientAppPreviewComponent', () => {
  let readable: Record<string, boolean>;

  async function open(setup: Partial<HostComponent> = {}): Promise<{ fixture: ComponentFixture<HostComponent>; preview: ClientAppPreviewComponent; el: HTMLElement }> {
    readable = readable || {};
    await TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [{ provide: TeamSpaceService, useValue: { canRead: (module: string) => readable[module] !== false, isTeamSpace: () => false } }],
    }).overrideComponent(ClientAppPreviewComponent, {
      set: { imports: [CommonModule, TranslateModule, FeatherModule, HomeStub, WorkoutsStub, NutritionStub, TasksStub, CheckinsStub, MeasurementsStub, PicturesStub] },
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { CLIENT_APP_PREVIEW: { LANGUAGE_NOTE: 'Son app est en {{language}}.' } });
    translate.use('fr');
    const fixture = TestBed.createComponent(HostComponent);
    Object.assign(fixture.componentInstance, setup);
    fixture.detectChanges();
    const preview = fixture.debugElement.query(By.directive(ClientAppPreviewComponent)).componentInstance as ClientAppPreviewComponent;
    return { fixture, preview, el: fixture.nativeElement as HTMLElement };
  }

  const tabs = (el: HTMLElement) => Array.from(el.querySelectorAll('[data-test^="tab-"]')).map((tab) => tab.getAttribute('data-test'));
  const menu = (el: HTMLElement) => Array.from(el.querySelectorAll('[data-test^="menu-"]')).map((item) => item.getAttribute('data-test'));

  beforeEach(() => { readable = {}; });
  afterEach(() => { document.body.style.overflow = ''; });

  it('opens on the client\'s Home, in a phone with the bar of his app', async () => {
    const { el } = await open();
    expect(el.querySelector('[data-test="phone"]')).not.toBeNull();
    expect(el.querySelector('.home')).not.toBeNull();
    expect(tabs(el)).toEqual(['tab-home', 'tab-workouts', 'tab-nutrition', 'tab-chat', 'tab-more']);
    expect(el.querySelector('[data-test="tab-home"]')!.classList).toContain('active');
  });

  it('« Plus » holds the tasks, the check-ins, the progress and the settings; a screen opened there goes back to it', async () => {
    const { fixture, el, preview } = await open();
    (el.querySelector('[data-test="tab-more"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const rows = Array.from(el.querySelectorAll('[data-test^="more-"]')).map((row) => row.getAttribute('data-test'));
    expect(rows).toEqual(['more-tasks', 'more-checkins', 'more-measurements', 'more-pictures', 'more-settings']);

    (el.querySelector('[data-test="more-tasks"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.tasks')).not.toBeNull();
    expect(preview.fromMore).toBeTrue();
    expect(el.querySelector('[data-test="tab-more"]')!.classList).toContain('active');
    (el.querySelector('.cap-phone__back') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-test="more"]')).not.toBeNull();
  });

  it('on the phone, the parts turned off for this client are left out, as in his app', async () => {
    const { fixture, el } = await open({ hidden: ['NUTRITION', 'TASKS'] });
    expect(tabs(el)).toEqual(['tab-home', 'tab-workouts', 'tab-chat', 'tab-more']);
    const home = fixture.debugElement.query(By.directive(HomeStub)).componentInstance as HomeStub;
    expect(home.hideNutrition).toBeTrue();
    expect(home.hideTasks).toBeTrue();
    (el.querySelector('[data-test="tab-more"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-test="more-tasks"]')).toBeNull();
    expect(el.querySelector('[data-test="more-checkins"]')).not.toBeNull();
  });

  it('on a computer, the client\'s website: « Mon plan », « Mon suivi », messages and settings on top', async () => {
    const { fixture, el, preview } = await open();
    (el.querySelector('[data-test="device-computer"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-test="computer"]')).not.toBeNull();
    expect(menu(el)).toEqual(['menu-home', 'menu-workouts', 'menu-nutrition', 'menu-tasks', 'menu-checkins', 'menu-measurements']);
    expect(el.querySelector('[data-test="menu-home"]')!.classList).toContain('active');

    (el.querySelector('[data-test="top-chat"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.chat')).not.toBeNull();
    (el.querySelector('[data-test="top-settings"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(preview.section).toBe('settings');

    // « Progression »: one entry, two tabs.
    (el.querySelector('[data-test="menu-measurements"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.cap-web__tabs button').length).toBe(2);
    preview.open('pictures');
    fixture.detectChanges();
    expect(el.querySelector('[data-test="menu-measurements"]')!.classList).toContain('active');
  });

  it('leaves « Plus » for the Home when the coach goes to the computer', async () => {
    const { fixture, el, preview } = await open();
    preview.open('more');
    (el.querySelector('[data-test="device-computer"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(preview.section).toBe('home');
  });

  it('an assistant sees only the parts of his modules (Équipe 2026-12-29)', async () => {
    readable = { NUTRITION: false, CHAT: false, PHOTOS: false };
    const { fixture, el, preview } = await open({ start: 'nutrition' });
    expect(preview.section).toBe('home');
    expect(tabs(el)).toEqual(['tab-home', 'tab-workouts', 'tab-more']);
    (el.querySelector('[data-test="device-computer"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(menu(el)).not.toContain('menu-nutrition');
    expect(el.querySelector('[data-test="top-chat"]')).toBeNull();
  });

  it('a card of the Home opens its part (Tâches, from « Plus » on the phone)', async () => {
    const { fixture, el, preview } = await open();
    preview.openFromHome('tasks');
    fixture.detectChanges();
    expect(el.querySelector('.tasks')).not.toBeNull();
    expect(preview.phoneTab).toBe('more');
  });

  it('says when the client reads his app in another language', async () => {
    const { preview } = await open({ language: 'en' });
    expect(preview.languageNote).toContain('English');
    expect(preview.languageFlag.text).toBe('English');
    preview.language = 'fr';
    expect(preview.languageNote).toBe('');
    preview.language = null;
    expect(preview.languageFlag.text).toBe('Français');
  });

  it('« Quitter », the backdrop and Échap close it; the page does not scroll behind', async () => {
    const { fixture, el } = await open();
    expect(document.body.style.overflow).toBe('hidden');
    (el.querySelector('[data-test="preview-exit"]') as HTMLButtonElement).click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (el.querySelector('.cap-backdrop') as HTMLElement).click();
    expect(fixture.componentInstance.closed).toBe(3);
    (el.querySelector('.cap-modal') as HTMLElement).click();
    expect(fixture.componentInstance.closed).toBe(3);
  });
});
