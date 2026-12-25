import { SimpleChange } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { AddMealModalComponent } from './add-meal-modal.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '@config/auth.service';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { TranslateModule } from '@ngx-translate/core';
import { MealsService } from 'app/service/meals.service';
import { NutritionService } from 'app/service/nutrition.service';
import { defaultServingOf } from '@shared/models/nutrition-math';
import { TeamApiService } from 'app/service/team-api.service';
import { JPEG_PICTURE, jpegWithMetadata, textOf, until } from '@shared/image-metadata.test-files';

const auth = { extractRoles: () => Promise.resolve(['ROLE_COACH']) } as any;

/** A food chosen in the Add Food modal: one serving of its main unit. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function pick(component: AddMealModalComponent, food: any): void {
  const serving = defaultServingOf(food);
  component.onFoodPicked({ name: food.name, quantity: serving.size, unit: serving.unit, servingId: serving.id ?? null, serving, foodRef: food });
}

describe('Meals create and edit validation', () => {
  let component: AddMealModalComponent;
  let service: any;
  const food = { id: 'rice', name: 'Rice', servingSize: 100, imageUrl: 'rice.png' };

  beforeEach(() => {
    service = jasmine.createSpyObj('MealsService', ['createMeal', 'updateMeal', 'saveTemplate']);
    const nutrition = jasmine.createSpyObj('NutritionService', ['getFoodForClient', 'prefetchPickerFoods']);
    nutrition.getFoodForClient.and.returnValue(of({}));
    component = new AddMealModalComponent(nutrition, service, { instant: (key: string) => key } as any, auth);
    component.choose('recipe');
    component.name = ' Lunch ';
    pick(component, food);
  });

  it('requires a trimmed title, meal type, ingredients and servings >= 1', () => {
    expect(component.canSave).toBeTrue();
    component.name = ' '; expect(component.canSave).toBeFalse();
    component.name = 'x'.repeat(101); expect(component.canSave).toBeFalse();
    component.name = 'x'.repeat(100); expect(component.canSave).toBeTrue();
    component.mealType = ''; expect(component.canSave).toBeFalse();
    component.mealType = 'LUNCH'; component.servings = 0.5; expect(component.canSave).toBeFalse();
    component.servings = 1.5; expect(component.canSave).toBeTrue();
    component.ingredients = []; expect(component.canSave).toBeFalse();
  });

  it('requires positive finite quantities and an explicit unit in both formats', () => {
    for (const step of ['foods', 'recipe'] as const) {
      component.choose(step);
      for (const value of [null, 0, -1, NaN, Infinity]) {
        component.ingredients[0].quantity = value;
        expect(component.canSave).toBeFalse();
      }
      component.ingredients[0].quantity = 0.001;
      component.ingredients[0].unit = ' '; expect(component.canSave).toBeFalse();
      component.ingredients[0].unit = 'g'; expect(component.canSave).toBeTrue();
    }
  });

  it('prevents adding duplicate database foods and rejects renamed manual duplicates', () => {
    pick(component, { ...food }); expect(component.ingredients.length).toBe(1);
    component.addManualIngredient();
    Object.assign(component.ingredients[1], { name: ' RICE ', quantity: 1, unit: 'g' });
    expect(component.canSave).toBeFalse(); expect(component.canSaveDraft).toBeFalse();
  });

  it('allows incomplete drafts but rejects entered invalid values', () => {
    component.name = ''; component.mealType = ''; component.servings = null; component.ingredients = [];
    expect(component.canSave).toBeFalse(); expect(component.canSaveDraft).toBeTrue();
    component.addManualIngredient(); expect(component.canSaveDraft).toBeTrue();
    component.ingredients[0].quantity = -1; expect(component.canSaveDraft).toBeFalse();
    component.ingredients[0].quantity = null; component.ingredients[0].protein = -0.2;
    expect(component.canSaveDraft).toBeFalse();
    component.ingredients[0].protein = 0.2; expect(component.canSaveDraft).toBeTrue();
    component.choose('foods'); expect(component.canSaveDraft).toBeFalse();
  });

  it('trims the title and removes empty direction steps before saving', () => {
    service.saveTemplate.and.returnValue(of({}));
    component.directions = [' Mix ', '', '  ']; component.servings = 1.5;
    component.save();
    const payload = service.saveTemplate.calls.mostRecent().args[0];
    expect(payload.name).toBe('Lunch'); expect(payload.directions).toEqual(['Mix']); expect(payload.servings).toBe(1.5);
  });

  it('saves an incomplete draft without substituting missing values', () => {
    service.saveTemplate.and.returnValue(of({}));
    component.name = ''; component.ingredients = []; component.servings = null;
    component.save(true);
    expect(service.saveTemplate.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ name: '', draft: true, servings: null, foods: [] }));
  });

  it('blocks duplicate saves and allows retry after failure', () => {
    const request = new Subject<any>(); service.saveTemplate.and.returnValue(request);
    component.save(); component.save(); component.save(true);
    expect(service.saveTemplate).toHaveBeenCalledTimes(1);
    expect(component.canSave).toBeFalse(); expect(component.canSaveDraft).toBeFalse();
    request.error(new Error('Failed')); expect(component.canSave).toBeTrue();
  });

  it('validates edit snapshots without replacing missing quantities or units', () => {
    component.isVisible = true;
    component.meal = { id: 'meal', name: 'Lunch', template: true, mealType: '', servings: 0.5,
      foods: [{ foodRef: food, name: 'Rice', quantity: null, unit: '' }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    expect(component.canSave).toBeFalse(); expect(component.ingredients[0].quantity).toBeNull();
    expect(component.ingredients[0].unit).toBe('');
    component.mealType = 'LUNCH'; component.servings = 1; component.ingredients[0].quantity = 1; component.ingredients[0].unit = 'g';
    service.updateMeal.and.returnValue(of({})); component.save(); expect(service.updateMeal).toHaveBeenCalled();
  });

  it('rejects non JPG/PNG images and images over 5 MB', () => {
    for (const file of [{ type: 'image/gif', size: 1 }, { type: 'image/png', size: 5 * 1024 * 1024 + 1 }]) {
      component.onCoverImageSelected({ target: { files: [file], value: 'image' } } as any);
      expect(component.imageError).toBeTruthy(); expect(component.canSave).toBeFalse(); expect(component.canSaveDraft).toBeFalse();
      component.removeCoverImage(); expect(component.canSave).toBeTrue();
    }
  });

  it('checks image content and keeps save disabled during the file read', async () => {
    let reader: any;
    spyOn(window, 'FileReader').and.callFake(function () {
      reader = { result: '', readAsDataURL: () => {} };
      return reader;
    });
    // The photo is cleaned first (2026-12-25), then read: the reader starts a moment later.
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    const select = () => component.onCoverImageSelected({ target: { files: [{ type: 'image/png', size: 8, name: 'cover.png' }], value: '' } } as any);
    select(); expect(component.canSave).toBeFalse(); expect(component.canSaveDraft).toBeFalse();
    await settle(); expect(component.canSave).toBeFalse();
    reader.result = 'data:image/png;base64,YWJj'; reader.onload();
    expect(component.imageError).toBeTruthy(); expect(component.canSave).toBeFalse();
    select(); await settle(); reader.result = 'data:image/png;base64,iVBORw0KGgo='; reader.onload();
    expect(component.canSave).toBeTrue(); expect(component.coverImageName).toBe('cover.png');
    select(); component.removeCoverImage(); await settle(); reader.onload(); expect(component.coverImage).toBeNull();
  });

  // 2026-12-25: the cover is saved as a data URL in the meal; a light JPEG (not redrawn) kept the phone's GPS position.
  it('saves a light JPEG cover without its EXIF data (GPS position), the picture kept as it is', async () => {
    const photo = new File([jpegWithMetadata(6)], 'IMG_1234.jpg', { type: 'image/jpeg' });
    component.onCoverImageSelected({ target: { files: [photo], value: '' } } as unknown as Event);
    expect(component.canSave).toBeFalse();

    await until(() => component.coverImage !== null);

    const saved = atob(component.coverImage!.split(',')[1]);
    expect(saved.startsWith('\xff\xd8\xff')).toBeTrue();
    expect(saved).not.toContain('GPS');
    expect(saved.endsWith(textOf(JPEG_PICTURE))).toBeTrue();
    expect(component.coverImageName).toBe('IMG_1234.jpg');
    expect(component.canSave).toBeTrue();
  });

  it('keeps the cleaned cover when a big photo cannot be redrawn smaller', async () => {
    // Over 300 KB: the modal tries a smaller drawing; this picture cannot be drawn, so the read copy is kept.
    const big = new Uint8Array([...jpegWithMetadata().subarray(0, jpegWithMetadata().length - 2), ...new Array(310 * 1024).fill(0x11), 0xff, 0xd9]);
    const photo = new File([big], 'big.jpg', { type: 'image/jpeg' });
    component.onCoverImageSelected({ target: { files: [photo], value: '' } } as unknown as Event);

    await until(() => component.coverImage !== null);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const saved = atob(component.coverImage!.split(',')[1]);
    expect(saved.startsWith('\xff\xd8\xff')).toBeTrue();
    expect(saved).not.toContain('GPS');
    expect(saved).not.toContain('Taken at home');
  });

  it('saves a meal from typed macros only, as one manual line with computed kcal', () => {
    service.createMeal.and.returnValue(of({}));
    component.choose('foods'); component.ingredients = [];
    component.setNutritionSource('macros');
    expect(component.canSave).toBeFalse();
    expect(component.macrosError).toBe('MEAL_MACROS_REQUIRED');
    component.quickMacros.protein = 30; component.quickMacros.carbs = 40; component.quickMacros.fat = 10;
    expect(component.canSave).toBeTrue();
    expect(component.nutritionTotal('calories')).toBe(370);
    component.save();
    const payload = service.createMeal.calls.mostRecent().args[0];
    expect(payload.macrosOnly).toBeTrue();
    expect(payload.foods).toEqual([jasmine.objectContaining({
      name: 'Lunch', manual: true, quantity: 1, unit: 'portion', calories: 370, protein: 30, carbohydrates: 40, fat: 10,
    })]);
  });

  it('types recipe macros per serving and stores the whole recipe, then reopens them per serving', () => {
    service.saveTemplate.and.returnValue(of({}));
    component.servings = 4;
    component.setNutritionSource('macros');
    // Prefilled from the foods already added (one rice line without values): calories stay computed.
    expect(component.quickMacros).toEqual({ calories: null, protein: 0, carbs: 0, fat: 0 });
    component.quickMacros = { calories: 500, protein: 25, carbs: 60, fat: 15 };
    component.save();
    const line = service.saveTemplate.calls.mostRecent().args[0].foods[0];
    expect(line).toEqual(jasmine.objectContaining({ quantity: 4, calories: 2000, protein: 100, carbohydrates: 240, fat: 60 }));

    component.isVisible = true;
    component.meal = { id: 'r1', name: 'Bowl', template: true, mealType: 'LUNCH', servings: 4, macrosOnly: true, foods: [{ ...line }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    expect(component.macrosMode).toBeTrue();
    expect(component.ingredients).toEqual([]);
    expect(component.quickMacros).toEqual({ calories: 500, protein: 25, carbs: 60, fat: 15 });
    expect(component.hasUnsavedChanges()).toBeFalse();
  });

  it('computes calories and macro shares until the coach types the calories, and recalculates on demand', () => {
    component.setNutritionSource('macros');
    component.quickMacros = { calories: null, protein: 30, carbs: 40, fat: 10 };
    expect(component.caloriesTyped).toBeFalse();
    expect([component.macroShare('protein'), component.macroShare('carbs'), component.macroShare('fat')]).toEqual([32, 43, 24]);
    component.editCalories();
    expect(component.caloriesTyped).toBeTrue();
    expect(component.quickMacros.calories).toBe(370);
    component.quickMacros.calories = 400;
    expect(component.nutritionTotal('calories')).toBe(400);
    component.resetCalories();
    expect(component.caloriesTyped).toBeFalse();
    expect(component.nutritionTotal('calories')).toBe(370);
  });

  it('reopens calories that match the macros as computed', () => {
    component.isVisible = true;
    component.meal = { id: 'm2', name: 'Plate', mealType: 'LUNCH', macrosOnly: true,
      foods: [{ manual: true, name: 'Plate', quantity: 1, unit: 'portion', calories: 370, protein: 30, carbohydrates: 40, fat: 10 }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    expect(component.caloriesTyped).toBeFalse();
    expect(component.hasUnsavedChanges()).toBeFalse();
  });

  it('keeps the foods when switching back from typed macros', () => {
    component.setNutritionSource('macros');
    component.setNutritionSource('foods');
    expect(component.ingredients.length).toBe(1);
    expect(component.canSave).toBeTrue();
  });
});

describe('Meal ingredient servings', () => {
  let component: AddMealModalComponent;
  let meals: any;
  let nutrition: any;
  const initial = { id: 'initial', size: 100, unit: 'Grams', energy: 143, protein: 12.6, carbohydrates: 0.7, fat: 9.5 };
  const egg = { id: 'egg', size: 1, unit: 'œuf', energy: 72, protein: 6.3, carbohydrates: 0.4, fat: 4.8 };
  const eggs = () => ({ id: 'eggs', name: 'Œufs', imageUrl: 'eggs.png', defaultServingId: 'initial', servings: [initial, egg] });
  const select = (value: string) => ({ value } as HTMLSelectElement);

  beforeEach(() => {
    meals = jasmine.createSpyObj('MealsService', ['createMeal', 'updateMeal', 'saveTemplate']);
    nutrition = jasmine.createSpyObj('NutritionService', ['getFoodForClient', 'addFoodServing', 'prefetchPickerFoods']);
    nutrition.getFoodForClient.and.returnValue(of({}));
    component = new AddMealModalComponent(nutrition, meals, { instant: (key: string) => (key === 'FOOD_UNIT_PIECE' ? 'pièce' : key) } as any, auth);
    component.choose('foods');
    component.name = 'Petit-déjeuner';
    pick(component, eggs());
  });

  it('starts on the main serving and switches to another one with its own values', () => {
    const row = component.ingredients[0];
    expect(row.servingId).toBe('initial');
    expect(row.quantity).toBe(1);
    expect(row.unit).toBe('g');
    component.onServingChange(row, select('egg'));
    expect(row.servingId).toBe('egg');
    expect(row.quantity).toBe(1);
    expect(row.unit).toBe('œuf');
    row.quantity = 2;
    expect(component.ingredientTotal(row, 'calories')).toBe(144);
  });

  it('opens the new serving form without changing the current selection', () => {
    const row = component.ingredients[0];
    const element = select(component.newServingOption);
    component.onServingChange(row, element);
    expect(component.servingFormRowId).toBe(row.id);
    expect(element.value).toBe('initial');
    expect(row.servingId).toBe('initial');
  });

  it('creates a serving on the food and selects it right away', () => {
    const box = { id: 'box', size: 6, unit: 'œufs', energy: 430, protein: 37.8, carbohydrates: 2.4, fat: 28.5 };
    nutrition.addFoodServing.and.returnValue(of({ ...eggs(), servings: [initial, egg, box] }));
    const row = component.ingredients[0];
    component.openServingForm(row);
    component.createServing(row, { size: 6, unit: ' œufs ', energy: 430, protein: 37.8, carbohydrates: 2.4, fat: 28.5 });
    expect(nutrition.addFoodServing).toHaveBeenCalledWith('eggs', jasmine.objectContaining({ size: 6 }));
    expect(row.servingId).toBe('box');
    expect(row.quantity).toBe(1);
    expect(component.servingOptions(row).map((s) => s.id)).toEqual(['initial', 'egg', 'box']);
    expect(component.servingFormRowId).toBeNull();
  });

  it('explains why a serving could not be added', () => {
    nutrition.addFoodServing.and.returnValue(throwError(() => ({ status: 403 })));
    const row = component.ingredients[0];
    component.openServingForm(row);
    component.createServing(row, { size: 6, unit: 'œufs', energy: 1, protein: 1, carbohydrates: 1, fat: 1 });
    expect(component.servingError).toBe('MEAL_SERVING_NOT_OWNED');
    expect(component.servingFormRowId).toBe(row.id);
  });

  it('counts portions of the chosen unit and saves the resulting amount', () => {
    const four = { id: 'four', size: 4, unit: 'oeufs', energy: 300, protein: 100, carbohydrates: 50, fat: 50 };
    const row = component.ingredients[0];
    row.foodRef = { ...row.foodRef, servings: [initial, egg, four] };
    component.onServingChange(row, select('four'));
    expect(row.quantity).toBe(1);
    expect(component.ingredientTotal(row, 'calories')).toBe(300);
    row.quantity = 1.5;
    expect(component.ingredientTotal(row, 'calories')).toBe(450);
    meals.createMeal.and.returnValue(of({}));
    component.save();
    expect(meals.createMeal.calls.mostRecent().args[0].foods[0]).toEqual(jasmine.objectContaining({ servingId: 'four', quantity: 6, unit: 'oeufs' }));
  });

  it('shows an existing line as portions and keeps its amount', () => {
    component.isVisible = true;
    component.meal = { id: 'meal', name: 'Snack', mealType: 'SNACK', foods: [{ id: 'line', name: 'Œufs', quantity: 150, unit: 'g', foodRef: eggs(), servingId: 'initial' }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    expect(component.ingredients[0].quantity).toBe(1.5);
    meals.updateMeal.and.returnValue(of({}));
    component.save();
    expect(meals.updateMeal.calls.mostRecent().args[1].foods[0]).toEqual(jasmine.objectContaining({ quantity: 150, unit: 'g' }));
  });

  it('offers a new unit on a catalog food to admins only', () => {
    expect(component.canAddServing(component.ingredients[0])).toBeTrue();
    nutrition.getFoodForClient.and.returnValue(of({ general: true }));
    component.isVisible = true;
    component.meal = { id: 'meal', name: 'Snack', mealType: 'SNACK', foods: [{ id: 'line', name: 'Œufs', quantity: 1, unit: 'œuf', foodRef: eggs(), servingId: 'egg' }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    const row = component.ingredients[0];
    expect(row.foodRef.general).toBeTrue();
    expect(component.canAddServing(row)).toBeFalse();
    component.isAdmin = true;
    expect(component.canAddServing(row)).toBeTrue();
  });

  it('keeps the copy of a serving that no longer exists on the food', () => {
    component.isVisible = true;
    component.meal = { id: 'meal', name: 'Snack', mealType: 'SNACK', foods: [{
      id: 'line', name: 'Œufs', quantity: 2, unit: 'pot', foodRef: eggs(), servingId: 'gone',
      serving: { id: 'gone', size: 1, unit: 'pot', energy: 90, protein: 10, carbohydrates: 5, fat: 3 },
    }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    const row = component.ingredients[0];
    expect(component.servingOptions(row).map((s) => s.id)).toEqual(['gone', 'initial', 'egg']);
    expect(component.ingredientTotal(row, 'calories')).toBe(180);
  });

  it('refreshes the servings of loaded foods and sends the chosen serving id', () => {
    const pot = { id: 'pot', size: 1, unit: 'pot', energy: 90, protein: 10, carbohydrates: 5, fat: 3 };
    nutrition.getFoodForClient.and.returnValue(of({ ...eggs(), servings: [initial, egg, pot] }));
    component.isVisible = true;
    component.meal = { id: 'meal', name: 'Snack', mealType: 'SNACK', foods: [{ id: 'line', name: 'Œufs', quantity: 2, unit: 'œuf', foodRef: eggs(), servingId: 'egg' }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    expect(nutrition.getFoodForClient).toHaveBeenCalledWith('eggs');
    expect(component.servingOptions(component.ingredients[0]).map((s) => s.id)).toEqual(['initial', 'egg', 'pot']);
    meals.updateMeal.and.returnValue(of({}));
    component.save();
    expect(meals.updateMeal.calls.mostRecent().args[1].foods[0]).toEqual(jasmine.objectContaining({ servingId: 'egg', quantity: 2, unit: 'œuf' }));
  });
});

describe('Meals validation messages after interaction', () => {
  let fixture: ComponentFixture<AddMealModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddMealModalComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        { provide: MealsService, useValue: {} },
        { provide: TeamApiService, useValue: { authors: () => of([]) } },
        { provide: NutritionService, useValue: { prefetchPickerFoods: () => {} } },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AddMealModalComponent);
    fixture.componentInstance.isVisible = true;
    fixture.detectChanges();
  });

  it('opens foods without errors and shows a required title after blur', async () => {
    fixture.componentInstance.choose('foods'); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.ingredient-validation')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('TITLE_REQUIRED');
    // Save stays clickable: an incomplete meal shows what to fix instead of a disabled button.
    expect(fixture.nativeElement.querySelector('.button--primary').disabled).toBeFalse();
    fixture.nativeElement.querySelector('.field--name input').dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('TITLE_REQUIRED');
  });

  it('keeps new ingredient fields quiet until each field is edited', async () => {
    fixture.componentInstance.choose('recipe'); fixture.componentInstance.addManualIngredient();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inline-error')).toBeNull();
    const quantity = fixture.nativeElement.querySelector('.manual-ingredient__fields input');
    quantity.value = '-1'; quantity.dispatchEvent(new Event('input'));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('MEAL_QUANTITY_POSITIVE');
    expect(fixture.nativeElement.textContent).not.toContain('MEAL_UNIT_REQUIRED');
  });
});

describe('Closing the meal editor', () => {
  let component: AddMealModalComponent;
  let dialog: jasmine.SpyObj<any>;
  let closed: number;

  beforeEach(() => {
    const nutrition = jasmine.createSpyObj('NutritionService', ['getFoodForClient', 'prefetchPickerFoods']);
    nutrition.getFoodForClient.and.returnValue(of({}));
    dialog = jasmine.createSpyObj('ConfirmDialogService', ['ask']);
    component = new AddMealModalComponent(nutrition, {} as any, { instant: (key: string) => key } as any, auth, undefined, undefined, dialog);
    component.isVisible = true;
    component.ngOnChanges({ isVisible: new SimpleChange(false, true, true) });
    closed = 0;
    component.closed.subscribe(() => closed++);
  });

  it('closes at once when nothing was typed', async () => {
    await component.close();
    expect(dialog.ask).not.toHaveBeenCalled();
    expect(closed).toBe(1);
  });

  it('asks before losing what was typed, and keeps it on « Continuer l’édition »', async () => {
    component.choose('foods');
    component.name = 'Lunch';
    dialog.ask.and.returnValue(Promise.resolve(false));
    await component.close();
    expect(dialog.ask).toHaveBeenCalled();
    expect(closed).toBe(0);
    expect(component.name).toBe('Lunch');

    dialog.ask.and.returnValue(Promise.resolve(true));
    await component.close();
    expect(closed).toBe(1);
    expect(component.hasUnsavedChanges()).toBeFalse();
  });

  it('does not count the food details loaded after opening a meal as a change', () => {
    component.meal = { id: 'm1', name: 'Rice bowl', mealType: 'LUNCH', foods: [{ id: 'l1', quantity: 100, unit: 'g', foodRef: { id: 'rice', name: 'Rice' } }] };
    component.ngOnChanges({ meal: new SimpleChange(null, component.meal, false) });
    component.ingredients[0].foodRef = { ...component.ingredients[0].foodRef, imageUrl: 'rice.png', servings: [] };
    expect(component.hasUnsavedChanges()).toBeFalse();
    component.ingredients[0].quantity = 2;
    expect(component.hasUnsavedChanges()).toBeTrue();
  });
});
