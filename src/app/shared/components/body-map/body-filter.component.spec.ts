import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { BodyFilterComponent } from './body-filter.component';
import { BodyFilter } from './body-map-rules';

describe('BodyFilterComponent', () => {
  it('Cardio : tous les exercices de cardio tout de suite, sans muscle ni matériel', async () => {
    await TestBed.configureTestingModule({ imports: [BodyFilterComponent, TranslateModule.forRoot()] }).compileComponents();
    const fixture = TestBed.createComponent(BodyFilterComponent);
    const window = fixture.componentInstance;
    window.filter = { type: '', muscles: ['CHEST'], equipment: ['BARBELL'] };
    fixture.detectChanges();
    let applied: BodyFilter | null = null;
    window.apply.subscribe((f) => (applied = f));
    window.chooseType('CARDIO');
    expect(applied as BodyFilter | null).toEqual({ type: 'CARDIO', muscles: [], equipment: [] });
  });

  it('Musculation : passe aux muscles', async () => {
    await TestBed.configureTestingModule({ imports: [BodyFilterComponent, TranslateModule.forRoot()] }).compileComponents();
    const fixture = TestBed.createComponent(BodyFilterComponent);
    fixture.detectChanges();
    fixture.componentInstance.chooseType('MUSCULATION');
    expect(fixture.componentInstance.step).toBe('muscles');
  });
});
