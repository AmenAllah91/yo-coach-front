import { TestBed } from '@angular/core/testing';
import { CheckinCardComponent } from './checkin-card.component';

describe('CheckinCardComponent', () => {
  function render(inputs: Partial<CheckinCardComponent>): HTMLElement {
    const fixture = TestBed.createComponent(CheckinCardComponent);
    Object.assign(fixture.componentInstance, inputs);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  beforeEach(() => TestBed.configureTestingModule({ imports: [CheckinCardComponent] }));

  it('shows the date as a tile (weekday, day, month) with the status tone', () => {
    const element = render({ lang: 'en', date: '2026-09-10T09:00:00', title: 'Weekly check-in', status: 'To review', tone: 'warning' });
    expect(element.querySelector('.ci-tile-day')!.textContent!.trim()).toBe('10');
    expect(element.querySelector('.ci-tile')!.textContent).toContain('Thu');
    expect(element.querySelector('.ci-tile')!.textContent).toContain('Sep');
    expect(element.querySelector('.ci-card')!.getAttribute('data-tone')).toBe('warning');
    expect(element.querySelector('.ci-chip')!.textContent!.trim()).toBe('To review');
  });

  it('writes September with 3 letters in English, like the other months', () => {
    const element = render({ lang: 'en', date: '2026-09-30T09:00:00', title: 'Form' });
    expect(element.querySelector('.ci-tile')!.textContent).toContain('Sep');
    expect(element.querySelector('.ci-tile')!.textContent).not.toContain('Sept');
  });

  it('stands out when something waits for the coach', () => {
    const element = render({ date: '2026-09-30T09:00:00', title: 'Form', emphasis: true });
    expect(element.querySelector('.ci-card')!.classList).toContain('ci-card--emphasis');
  });

  it('keeps a placeholder tile without date', () => {
    const element = render({ date: null, title: 'Form' });
    expect(element.querySelector('.ci-tile-day')!.textContent!.trim()).toBe('--');
    expect(element.querySelector('.ci-chip')).toBeNull();
  });

  it('shows no avatar without client', () => {
    const element = render({ date: null, title: 'Form' });
    expect(element.querySelector('.ci-avatar')).toBeNull();
  });

  it("shows the client's photo before the name", () => {
    const element = render({ date: null, title: 'Julie', initials: 'JM', avatarUrl: 'https://example.com/julie.jpg', avatarTone: 2 });
    const avatar = element.querySelector('.ci-avatar')!;
    expect(avatar.getAttribute('data-tone')).toBe('2');
    expect(avatar.querySelector('img')!.getAttribute('src')).toBe('https://example.com/julie.jpg');
  });

  it('shows the initials without photo', () => {
    for (const avatarUrl of [null, 'not found']) {
      const element = render({ date: null, title: 'Julie', initials: 'JM', avatarUrl });
      const avatar = element.querySelector('.ci-avatar')!;
      expect(avatar.querySelector('img')).toBeNull();
      expect(avatar.textContent!.trim()).toBe('JM');
    }
  });

  it('falls back to the initials when the photo does not load', () => {
    const fixture = TestBed.createComponent(CheckinCardComponent);
    Object.assign(fixture.componentInstance, { title: 'Julie', initials: 'JM', avatarUrl: 'https://example.com/broken.jpg' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.ci-avatar img').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ci-avatar img')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ci-avatar').textContent.trim()).toBe('JM');
  });
});
