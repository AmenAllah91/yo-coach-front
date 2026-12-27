import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { FenkoGiftCelebrationComponent } from './fenko-gift-celebration.component';

/** « Cadeau de YoCoach » (2026-12-27): Fenko credits offered by an admin, celebrated once. */
describe('FenkoGiftCelebrationComponent', () => {
  let api: jasmine.SpyObj<YoMateService>;

  function create() {
    TestBed.configureTestingModule({
      imports: [FenkoGiftCelebrationComponent, TranslateModule.forRoot()],
      providers: [{ provide: YoMateService, useValue: api }],
    });
    const fixture = TestBed.createComponent(FenkoGiftCelebrationComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<YoMateService>('YoMateService', ['newGifts', 'giftsSeen', 'openChat']);
    api.giftsSeen.and.returnValue(of(undefined));
  });

  it('celebrates the credits offered, with the words of YoCoach, all gifts together', () => {
    api.newGifts.and.returnValue(of([
      { id: 'g1', credits: 100, note: 'Merci d\'être parmi les premiers !', givenAt: '2026-12-27T10:00:00Z' },
      { id: 'g2', credits: 50, note: null, givenAt: '2026-12-27T11:00:00Z' },
    ]));
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.fg-card')).toBeTruthy();
    expect(el.querySelector('.fg-amount')?.textContent).toContain('+150');
    expect(el.querySelectorAll('.fg-note').length).toBe(1);
    expect(el.querySelector('.fg-note')?.textContent).toContain('Merci d\'être parmi les premiers !');
    expect(api.giftsSeen).not.toHaveBeenCalled(); // not seen before it is closed
  });

  it('« Les utiliser avec Fenko » opens the chat and never shows the gift again', () => {
    api.newGifts.and.returnValue(of([{ id: 'g1', credits: 100, note: null, givenAt: '2026-12-27T10:00:00Z' }]));
    const fixture = create();

    (fixture.nativeElement.querySelector('.fg-button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(api.giftsSeen).toHaveBeenCalledTimes(1);
    expect(api.openChat).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.fg-card')).toBeNull();
  });

  it('« Plus tard » closes it, also seen', () => {
    api.newGifts.and.returnValue(of([{ id: 'g1', credits: 100, note: null, givenAt: '2026-12-27T10:00:00Z' }]));
    const fixture = create();

    (fixture.nativeElement.querySelector('.fg-later') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(api.giftsSeen).toHaveBeenCalledTimes(1);
    expect(api.openChat).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.fg-card')).toBeNull();
  });

  it('shows nothing without a gift, or when the gifts cannot be read', () => {
    api.newGifts.and.returnValue(of([]));
    expect(create().nativeElement.querySelector('.fg-card')).toBeNull();

    TestBed.resetTestingModule();
    api.newGifts.and.returnValue(throwError(() => ({ status: 403 })));
    expect(create().nativeElement.querySelector('.fg-card')).toBeNull();
  });
});
