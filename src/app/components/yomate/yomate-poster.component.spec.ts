import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { YoMatePoster, YoMateService } from 'app/service/yomate.service';
import { YoMatePosterComponent, wrap } from './yomate-poster.component';

/** YoMate posters (2026-12-26): the picture with the coach's texts over it, ready to download. */
describe('YoMatePosterComponent', () => {
  let fixture: ComponentFixture<YoMatePosterComponent>;
  let component: YoMatePosterComponent;
  let api: jasmine.SpyObj<YoMateService>;

  const poster = (over: Partial<YoMatePoster> = {}): YoMatePoster => ({
    id: 'p1', format: 'STORY', title: 'Défi 30 jours', subtitle: 'Avec Coach Sami', price: '99 DT', action: 'Écris-moi',
    color: '#18abe9', textPlace: 'BOTTOM', logo: true, createdAt: '2026-12-26T10:00:00Z', ...over,
  });

  async function picture(w: number, h: number): Promise<Blob> {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.fillRect(0, 0, w, h);
    return new Promise((resolve) => c.toBlob((b) => resolve(b!), 'image/png'));
  }

  beforeEach(async () => {
    api = jasmine.createSpyObj<YoMateService>('YoMateService', ['poster', 'posterImage', 'posterLogo']);
    await TestBed.configureTestingModule({
      imports: [YoMatePosterComponent, TranslateModule.forRoot()],
      providers: [{ provide: YoMateService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(YoMatePosterComponent);
    component = fixture.componentInstance;
  });

  it('draws a story poster at 1080×1920 with the texts and shows it', async () => {
    await component.draw(poster(), await picture(64, 96), await picture(20, 10));
    const canvas: HTMLCanvasElement = component.canvas.nativeElement;
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(component.preview).toMatch(/^data:image\/jpeg/);
  });

  it('loads the poster, its picture and the logo, then shows the download button', async () => {
    api.poster.and.returnValue(of(poster({ format: 'SQUARE', logo: false })));
    api.posterImage.and.returnValue(of(await picture(64, 64)));
    api.posterLogo.and.returnValue(of(null));
    component.posterId = 'p1';
    component.ngOnChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 300));
    fixture.detectChanges();
    expect(api.poster).toHaveBeenCalledWith('p1');
    expect(component.failed).toBeFalse();
    expect(fixture.nativeElement.querySelector('.ymp-img')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ym-action')).toBeTruthy();
  });

  it('cuts a long title into lines that fit', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = '40px sans-serif';
    const lines = wrap(ctx, 'Programme complet de remise en forme pour toute la famille', 300);
    expect(lines.length).toBeGreaterThan(1);
    lines.forEach((l) => expect(ctx.measureText(l).width).toBeLessThanOrEqual(300 + 1e-6 + (l.includes(' ') ? 0 : 1000)));
  });
});
