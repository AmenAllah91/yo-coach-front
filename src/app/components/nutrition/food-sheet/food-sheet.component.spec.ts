import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { FoodSheetComponent } from './food-sheet.component';

const chicken = {
  id: 'c1', name: 'Blanc de poulet, cru', isGeneral: true, category: 'POULTRY', tags: ['MEAT'],
  defaultServingId: 's100',
  servings: [
    { id: 's100', size: 100, unit: 'g', energy: 120, protein: 22.5, carbohydrates: 0, fat: 2.62, saturatedFat: 0.56, sodium: 0.11, cholesterol: 73, potassium: 334, iron: 0.37 },
    { id: 'p', size: 1, unit: 'pièce (272 g)', energy: 326, protein: 61.2, carbohydrates: 0, fat: 7.13, saturatedFat: 1.53, sodium: 0.31, cholesterol: 199, potassium: 908, iron: 1 },
  ],
};

describe('FoodSheetComponent', () => {
  let fixture: ComponentFixture<FoodSheetComponent>;
  let el: HTMLElement;

  function show(food: any, canManage = false) {
    fixture = TestBed.createComponent(FoodSheetComponent);
    fixture.componentRef.setInput('food', food);
    fixture.componentRef.setInput('canManage', canManage);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  beforeEach(() => TestBed.configureTestingModule({
    imports: [FoodSheetComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
  }));

  const grams = () => Array.from(el.querySelectorAll('.fs-tile__g')).map((g) => g.textContent?.trim());

  it('shows the calories, protein, carbs and fat of the main serving and nothing else, without edit', () => {
    show(chicken);
    expect(el.querySelector('.fs-main__kcal strong')?.textContent?.trim()).toBe('120');
    expect(grams()).toEqual(['22,5 g', '0 g', '2,6 g']);
    expect(el.querySelectorAll('.fs-row').length).toBe(0);
    expect(el.textContent).not.toContain('FOOD_SHEET.DETAILS');
    expect(el.textContent).not.toContain('FOOD_SHEET.MICROS');
    expect(el.textContent).not.toContain('FOOD_SHEET.CHOLESTEROL');
    expect(el.querySelector('.fs__foot')).toBeNull();
    expect(el.textContent).toContain('FOOD_SHEET.CATEGORY.POULTRY');
  });

  it('changes every value when another serving is picked', () => {
    show(chicken);
    (el.querySelectorAll('.fs__servings button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.fs-main__kcal strong')?.textContent?.trim()).toBe('326');
    expect(grams()).toEqual(['61,2 g', '0 g', '7,1 g']);
  });

  it('own food: edit and delete; old food without servings still reads', () => {
    show({ id: 'm', name: 'Ma galette', isGeneral: false, servingSize: 50, servingUnit: 'g', calories: 180, protein: 6, carbs: 30, fat: 4 }, true);
    expect(el.querySelector('.fs-main__kcal strong')?.textContent?.trim()).toBe('180');
    let edited = false;
    fixture.componentInstance.edit.subscribe(() => (edited = true));
    (el.querySelector('.fs-btn--primary') as HTMLButtonElement).click();
    expect(edited).toBeTrue();
  });
});
