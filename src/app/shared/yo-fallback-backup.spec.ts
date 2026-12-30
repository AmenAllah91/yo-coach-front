import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { YO_PLACEHOLDER, YoFallbackDirective } from './yo-fallback.directive';

@Component({
  standalone: true,
  imports: [YoFallbackDirective],
  template: `
    <img id="plain" appYoFallback src="/nope/a.jpg" />
    <img id="backup" [appYoFallback]="backup" src="/nope/b.jpg" />
  `,
})
class HostComponent {
  backup = '/assets/images/workout-bg.jpg';
}

/** 2026-12-30: a picture that fails tries the library's picture of the same exercise before the « yo ». */
describe('YoFallbackDirective · image de secours', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { plain: el.querySelector('#plain') as HTMLImageElement, backup: el.querySelector('#backup') as HTMLImageElement };
  }

  it('shows the « yo » at once when no other picture is given', () => {
    const { plain } = render();
    plain.dispatchEvent(new Event('error'));
    expect(plain.src).toContain(YO_PLACEHOLDER);
    expect(plain.classList).toContain('yo-img');
  });

  it('tries the other picture first, then the « yo » if it fails too', () => {
    const { backup } = render();
    backup.dispatchEvent(new Event('error'));
    expect(backup.src).toContain('/assets/images/workout-bg.jpg');
    expect(backup.classList).not.toContain('yo-img');
    backup.dispatchEvent(new Event('error'));
    expect(backup.src).toContain(YO_PLACEHOLDER);
    expect(backup.classList).toContain('yo-img');
  });

  it('never loops when the « yo » itself fails', () => {
    const { plain } = render();
    plain.dispatchEvent(new Event('error'));
    plain.dispatchEvent(new Event('error'));
    expect(plain.src).toContain(YO_PLACEHOLDER);
  });
});
