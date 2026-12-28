import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExerciseFilterBarComponent } from './exercise-filter-bar.component';
import { BodyFilter } from './body-map-rules';

/** Rangée « Corps / Muscles / Matériel / Mes exercices » (2026-12-19). */
describe('ExerciseFilterBarComponent', () => {
  const exercises = [
    { muscle: 'CHEST', equipment: 'BARBELL', type: 'MUSCULATION' },
    { muscle: 'CHEST', equipment: 'DUMBBELL', type: 'MUSCULATION' },
    { muscle: 'QUADRICEPS', equipment: 'BARBELL', type: 'STRENGTH' },
    { muscle: null, equipment: 'MACHINE', type: 'CARDIO' },
  ];

  const make = async (filter: BodyFilter = { type: '', muscles: [], equipment: [] }, mineCount: number | null = 3) => {
    await TestBed.configureTestingModule({ imports: [ExerciseFilterBarComponent, TranslateModule.forRoot()] }).compileComponents();
    const fixture = TestBed.createComponent(ExerciseFilterBarComponent);
    const bar = fixture.componentInstance;
    fixture.componentRef.setInput('exercises', exercises);
    fixture.componentRef.setInput('filter', filter);
    fixture.componentRef.setInput('mineCount', mineCount);
    fixture.detectChanges();
    const changes: BodyFilter[] = [];
    bar.filterChange.subscribe((f) => changes.push(f));
    const el = fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('.xf-row > .xf-btn'));
    return { fixture, bar, changes, el, buttons };
  };

  it('quatre boutons : Corps, Muscles, Matériel, Mes exercices (sans ce dernier quand il n\'y a pas de nombre)', async () => {
    const { buttons } = await make();
    expect(buttons().length).toBe(4);
    TestBed.resetTestingModule();
    const without = await make(undefined, null);
    expect(without.buttons().length).toBe(3);
  });

  it('Muscles : le menu montre Cardio puis les muscles, avec leurs nombres ; cocher Cardio enlève les muscles', async () => {
    const { fixture, bar, changes, el, buttons } = await make({ type: '', muscles: ['CHEST'], equipment: [] });
    buttons()[1].click();
    fixture.detectChanges();
    const options = Array.from(el.querySelectorAll<HTMLButtonElement>('.xf-opt'));
    expect(options.length).toBe(12);
    expect(options[0].querySelector('.xf-opt__n')!.textContent!.trim()).toBe('1');
    expect(bar.muscleCounts['CHEST']).toBe(2);
    options[0].click();
    expect(changes.pop()).toEqual({ type: 'CARDIO', muscles: [], equipment: [] });
    expect(bar.resultCount).toBe(1);
  });

  it('Matériel : plusieurs cases, la liste suit chaque case', async () => {
    const { fixture, bar, changes, el, buttons } = await make();
    buttons()[2].click();
    fixture.detectChanges();
    const options = Array.from(el.querySelectorAll<HTMLButtonElement>('.xf-opt'));
    expect(options.length).toBe(9);
    options[0].click(); // haltère (DUMBBELL, first of the list)
    options[1].click(); // barre (BARBELL)
    expect(changes.pop()).toEqual({ type: '', muscles: [], equipment: ['DUMBBELL', 'BARBELL'] });
    expect(bar.resultCount).toBe(3);
  });

  it('Mes exercices : un bouton qui s\'allume ; « Effacer » enlève tout', async () => {
    const { fixture, bar, changes, buttons } = await make({ type: 'MUSCULATION', muscles: ['CHEST'], equipment: [] });
    const mine: boolean[] = [];
    bar.mineChange.subscribe((m) => mine.push(m));
    buttons()[3].click();
    expect(mine).toEqual([true]);
    fixture.componentRef.setInput('mine', true);
    fixture.detectChanges();
    bar.clearAll();
    expect(changes.pop()).toEqual({ type: '', muscles: [], equipment: [] });
    expect(mine).toEqual([true, false]);
  });

  it('Corps : la fenêtre s\'ouvre au-dessus de toute la page et s\'en va quand on la ferme', async () => {
    const { fixture, buttons } = await make();
    buttons()[0].click();
    fixture.detectChanges();
    const window = document.body.querySelector(':scope > app-body-filter');
    expect(window).not.toBeNull();
    fixture.componentInstance.showBody = false;
    fixture.detectChanges();
    expect(document.body.querySelector(':scope > app-body-filter')).toBeNull();
  });

  it('un clic hors de la rangée ferme le menu', async () => {
    const { fixture, bar, buttons } = await make();
    buttons()[1].click();
    expect(bar.open).toBe('muscles');
    document.body.click();
    expect(bar.open).toBe('');
    fixture.destroy();
  });

  /** 2026-12-28 : dans la colonne de 404 px de la bibliothèque, « My exercises » tombait seul sur une 2e ligne. */
  it('dans une colonne étroite, les 4 boutons font 2 × 2 à largeur égale, sans texte coupé', async () => {
    const english = { 'BODY_FILTER.BUTTON': 'Body', 'BODY_FILTER.STEP_MUSCLES': 'Muscles', 'BODY_FILTER.STEP_EQUIPMENT': 'Equipment', EXERCISE_FILTER_MINE: 'My exercises' };
    const check = async (mineCount: number | null) => {
      const { fixture, el, buttons } = await make(undefined, mineCount);
      TestBed.inject(TranslateService).setTranslation('en', english);
      TestBed.inject(TranslateService).use('en');
      const column = document.createElement('div');
      column.style.width = '404px';
      column.appendChild(el);
      document.body.appendChild(column);
      fixture.detectChanges();
      const boxes = buttons().map((b) => b.getBoundingClientRect());
      const clipped = buttons().filter((b) => Array.from(b.querySelectorAll<HTMLElement>('.xf-label')).some((l) => l.scrollWidth > l.clientWidth + 1));
      column.remove();
      fixture.destroy();
      TestBed.resetTestingModule();
      return { boxes, clipped };
    };

    const four = await check(7);
    const [body, muscles, equipment, mine] = four.boxes;
    expect(muscles.top).toBe(body.top);
    expect(equipment.top).toBeGreaterThan(body.top);
    expect(mine.top).toBe(equipment.top);
    expect(Math.round(equipment.left)).toBe(Math.round(body.left));
    for (const box of four.boxes) expect(Math.round(box.width)).toBe(Math.round(body.width));
    expect(four.clipped.length).toBe(0);

    const three = await check(null);
    expect(new Set(three.boxes.map((b) => Math.round(b.top))).size).toBe(1);
    expect(three.clipped.length).toBe(0);
  });
});
