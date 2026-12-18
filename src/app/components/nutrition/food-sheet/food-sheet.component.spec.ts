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

  it('shows the calories and the details of the main serving, catalog foods included, without edit', () => {
    show(chicken);
    expect(el.querySelector('.fs-hero__kcal strong')?.textContent?.trim()).toBe('120');
    expect(el.querySelectorAll('.fs-row').length).toBeGreaterThan(4);
    expect(el.querySelector('.fs__foot')).toBeNull();
    expect(el.textContent).toContain('FOOD_SHEET.CATEGORY.POULTRY');
  });

  it('changes every value when another serving is picked', () => {
    show(chicken);
    (el.querySelectorAll('.fs__servings button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.fs-hero__kcal strong')?.textContent?.trim()).toBe('326');
  });

  it('vitamins and minerals open on demand', () => {
    show(chicken);
    expect(el.textContent).not.toContain('FOOD_SHEET.POTASSIUM');
    (el.querySelector('.fs-block__toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('FOOD_SHEET.POTASSIUM');
  });

  it('own food: edit and delete; old food without servings still reads', () => {
    show({ id: 'm', name: 'Ma galette', isGeneral: false, servingSize: 50, servingUnit: 'g', calories: 180, protein: 6, carbs: 30, fat: 4 }, true);
    expect(el.querySelector('.fs-hero__kcal strong')?.textContent?.trim()).toBe('180');
    let edited = false;
    fixture.componentInstance.edit.subscribe(() => (edited = true));
    (el.querySelector('.fs-btn--primary') as HTMLButtonElement).click();
    expect(edited).toBeTrue();
  });
});
