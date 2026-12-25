/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { NutritionService } from 'app/service/nutrition.service';
import { MealsService } from 'app/service/meals.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { defaultServingOf, lineServing, servingsOf } from '@shared/models/nutrition-math';
import { FoodServing } from '@shared/models/MealPlan';
import { amountOf, editableUnit, portionsOf, servingKey } from '../food-servings/food-serving-rules';
import { FoodServingFormComponent } from '../food-servings/food-serving-form.component';
import { ServingUnitPipe } from '../food-servings/serving-unit.pipe';
import { AuthService } from '@config/auth.service';
import { AddedFood, AddFoodModalComponent } from '../add-food-modal/add-food-modal.component';
import { MealTotalsComponent } from '../meal-totals/meal-totals.component';
import { MacroChartComponent } from '@shared/components/macro-chart/macro-chart.component';
import { ToastService } from 'app/service/toast.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { LEAVE_UNSAVED, LeavesUnsavedChanges, SavedContent } from '@config/guard/unsaved-changes.guard';
import { TeamLibraryService } from 'app/service/team-library.service';
import { cleanImageFile } from '@shared/image-metadata';

type BuilderStep = 'choice' | 'foods' | 'recipe';
type NutritionView = 'whole' | 'serving';
type MacroKey = 'calories' | 'protein' | 'carbs' | 'fat';
/** foods: macros computed from the foods. macros: the coach types them (a photo and its macros are enough). */
type NutritionSource = 'foods' | 'macros';
type QuickMacros = Record<MacroKey, number | null>;
/** Unit of the single line that carries typed macros: one serving of the meal. */
const MACROS_LINE_UNIT = 'portion';

interface IngredientRow {
  id: string;
  name: string;
  category?: string;
  quantity: number | null;
  unit: string;
  foodRef?: any;
  servingId?: string | null;
  servingSize?: number | null;
  serving?: FoodServing | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  manual: boolean;
}

@Component({
  selector: 'app-add-meal-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule, FoodServingFormComponent, ServingUnitPipe, AddFoodModalComponent, MealTotalsComponent, MacroChartComponent],
  templateUrl: './add-meal-modal.component.html',
  styleUrls: ['./add-meal-modal.component.scss', '../_nutrition-foods.scss'],
})
export class AddMealModalComponent implements OnChanges, OnInit, LeavesUnsavedChanges {
  @Input() isVisible = false;
  @Input() meal: any | null = null;

  @Output() closed = new EventEmitter<void>();
  /** The saved meal as returned by the server (the list shows it without reloading). */
  @Output() saved = new EventEmitter<any>();

  step: BuilderStep = 'choice';
  name = '';
  mealType = 'BREAKFAST';
  servings: number | null = 1;
  totalTimeMinutes: number | null = null;
  coverImage: string | null = null;
  coverImageName = '';

  ingredients: IngredientRow[] = [];
  directions: string[] = [''];

  ingredientPickerOpen = false;

  nutritionView: NutritionView = 'whole';
  nutritionSource: NutritionSource = 'foods';
  /** Typed macros of one serving (the whole meal when it has one serving). */
  quickMacros: QuickMacros = this.emptyMacros();
  /** The coach chose to type the calories instead of the value computed from the macros. */
  editingCalories = false;
  readonly macroRows: { key: 'protein' | 'carbs' | 'fat'; label: string }[] = [
    { key: 'protein', label: 'PROTEIN' },
    { key: 'carbs', label: 'CARBS' },
    { key: 'fat', label: 'FAT' },
  ];
  coverDragOver = false;
  saving = false;
  saveError = '';
  imageError = '';
  submitted = false;
  foodsTouched = false;
  imageReading = false;
  fieldErrors: Record<string, string> = {};
  private coverReadVersion = 0;
  /** The meal as opened (or the empty form): closing with something else asks first. */
  private readonly savedContent = new SavedContent();

  draggedIngredientIndex: number | null = null;
  draggedDirectionIndex: number | null = null;

  readonly units = ['g', 'ml', 'oz', 'cup', 'tbsp', 'tsp', 'piece', 'slice'];
  readonly newServingOption = '__new_serving__';
  servingFormRowId: string | null = null;
  servingSaving = false;
  servingError = '';
  readonly mealTypes = [
    { value: 'BREAKFAST', label: 'BREAKFAST' },
    { value: 'LUNCH', label: 'LUNCH' },
    { value: 'DINNER', label: 'DINNER' },
    { value: 'SNACK', label: 'SNACK' },
    { value: 'PRE_WORKOUT', label: 'PRE_WORKOUT' },
    { value: 'POST_WORKOUT', label: 'POST_WORKOUT' },
  ];

  isAdmin = false;

  constructor(
    private nutritionService: NutritionService,
    private mealsService: MealsService,
    private translate: TranslateService,
    private authService: AuthService,
    private toast?: ToastService,
    private host?: ElementRef<HTMLElement>,
    private confirmDialog?: ConfirmDialogService,
    private teamLibrary?: TeamLibraryService,
  ) {}

  /** A meal of the team an assistant may not change (2026-12-24): shown, never saved. */
  get locked(): boolean {
    return this.isEditing && !!this.teamLibrary?.locked(this.meal);
  }

  async ngOnInit(): Promise<void> {
    this.isAdmin = (await this.authService.extractRoles()).includes('ROLE_ADMIN');
  }

  canAddServing(item: IngredientRow): boolean {
    return this.isAdmin || (!(item.foodRef?.general ?? item.foodRef?.isGeneral) && !this.teamLibrary?.locked(item.foodRef));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isVisible']?.currentValue === true) {
      this.meal ? this.loadMeal(this.meal) : this.reset();
    }

    if (changes['meal'] && this.isVisible && this.meal) {
      this.loadMeal(this.meal);
    }
  }

  get hasManualIngredient(): boolean {
    return this.ingredients.some((row) => row.manual);
  }

  get isRecipe(): boolean {
    return this.step === 'recipe';
  }

  get isEditing(): boolean {
    return Boolean(this.meal?.id);
  }

  get modalTitle(): string {
    if (this.step === 'choice') return this.translate.instant('MEAL_CHOICE_TITLE');
    if (this.isRecipe) return this.translate.instant(this.isEditing ? 'EDIT_MEAL_RECIPE' : 'ADD_MEAL_RECIPE');
    return this.translate.instant(this.isEditing ? 'EDIT_MEAL' : 'CREATE_MEAL');
  }

  get modalSubtitle(): string {
    if (this.step === 'choice') {
      return this.translate.instant('MEAL_CHOICE_SUBTITLE');
    }
    if (this.isRecipe) return this.translate.instant('MEAL_RECIPE_SUBTITLE');
    return this.translate.instant('MEAL_WITH_FOODS_SUBTITLE');
  }

  get canSave(): boolean {
    return this.formIsValid && !this.saving;
  }

  get nameError(): string {
    return !this.name.trim() ? 'TITLE_REQUIRED'
      : this.name.trim().length > 100 ? 'MEAL_TITLE_MAX_LENGTH' : '';
  }

  get macrosMode(): boolean {
    return this.nutritionSource === 'macros';
  }

  /** Number of servings the typed macros are multiplied by (a meal with foods has one). */
  get servingCount(): number {
    return this.isRecipe ? Math.max(1, Number(this.servings) || 1) : 1;
  }

  /** Calories from the macros (4 kcal/g of protein and carbs, 9 kcal/g of fat): used when the coach leaves kcal empty. */
  get computedCalories(): number {
    const { protein, carbs, fat } = this.quickMacros;
    return Math.round((Number(protein) || 0) * 4 + (Number(carbs) || 0) * 4 + (Number(fat) || 0) * 9);
  }

  get caloriesTyped(): boolean {
    return this.editingCalories || this.quickMacros.calories != null;
  }

  /** Typed calories start from the computed value; the field gets the focus. */
  editCalories(): void {
    if (this.saving) return;
    this.editingCalories = true;
    if (this.quickMacros.calories == null) this.quickMacros.calories = this.computedCalories;
    setTimeout(() => this.host?.nativeElement.querySelector<HTMLInputElement>('#qm-kcal')?.select());
  }

  resetCalories(): void {
    if (this.saving) return;
    this.editingCalories = false;
    this.quickMacros.calories = null;
  }

  /** Share of a macro in the calories coming from the macros (protein and carbs 4 kcal/g, fat 9 kcal/g). */
  macroShare(key: 'protein' | 'carbs' | 'fat'): number {
    const kcal = (k: 'protein' | 'carbs' | 'fat') => Math.max(0, Number(this.quickMacros[k]) || 0) * (k === 'fat' ? 9 : 4);
    const total = kcal('protein') + kcal('carbs') + kcal('fat');
    return total > 0 ? Math.round((kcal(key) * 100) / total) : 0;
  }

  get macrosError(): string {
    const keys: MacroKey[] = ['calories', 'protein', 'carbs', 'fat'];
    if (keys.some((key) => this.numericError(this.quickMacros[key]))) return 'MEAL_NUMBER_NON_NEGATIVE';
    return keys.some((key) => Number(this.quickMacros[key]) > 0) ? '' : 'MEAL_MACROS_REQUIRED';
  }

  /**
   * Switching to typed macros starts from what the foods add up to; the foods stay in memory (not saved)
   * so switching back keeps them.
   */
  setNutritionSource(source: NutritionSource): void {
    if (this.saving || source === this.nutritionSource) return;
    this.clearServerErrors();
    this.nutritionSource = source;
    const typed = (['calories', 'protein', 'carbs', 'fat'] as MacroKey[]).some((key) => this.quickMacros[key] != null);
    if (source === 'macros' && !typed && this.ingredients.length) {
      const perServing = (key: MacroKey) => Math.round((this.foodsTotal(key) / this.servingCount) * 10) / 10;
      this.quickMacros = {
        protein: perServing('protein'),
        carbs: perServing('carbs'),
        fat: perServing('fat'),
        calories: null,
      };
      const calories = Math.round(this.foodsTotal('calories') / this.servingCount);
      if (calories !== this.computedCalories) this.quickMacros.calories = calories;
    }
  }

  setMealType(value: string): void {
    if (this.saving) return;
    this.clearServerErrors();
    this.mealType = value;
  }

  changeServings(delta: number): void {
    if (this.saving) return;
    const current = Number(this.servings);
    this.servings = Math.max(1, Math.min(99, Math.round((Number.isFinite(current) && current >= 1 ? current : 1) + delta)));
  }

  /** Enter on a step adds the next one (or moves to it), so the coach types the recipe without the mouse. */
  onDirectionEnter(index: number, event: Event): void {
    event.preventDefault();
    if (index === this.directions.length - 1) this.addStep();
    setTimeout(() => {
      const inputs = this.host?.nativeElement.querySelectorAll<HTMLInputElement>('.direction-row input');
      inputs?.[index + 1]?.focus();
    });
  }

  get mealTypeError(): string {
    return this.mealType.trim() ? '' : 'MEAL_TYPE_REQUIRED';
  }

  get servingsError(): string {
    return this.isRecipe && (this.servings == null || !Number.isFinite(Number(this.servings))
      || Number(this.servings) < 1) ? 'MEAL_SERVINGS_MIN' : '';
  }

  quantityError(value: number | null): string {
    return value == null || !Number.isFinite(Number(value)) || Number(value) <= 0
      ? 'MEAL_QUANTITY_POSITIVE' : '';
  }

  numericError(value: number | null): string {
    return value != null && (!Number.isFinite(Number(value)) || Number(value) < 0)
      ? 'MEAL_NUMBER_NON_NEGATIVE' : '';
  }

  duplicateIngredient(item: IngredientRow): boolean {
    return this.ingredients.some(other => other !== item && (
      (item.foodRef?.id != null && String(other.foodRef?.id) === String(item.foodRef.id))
      || (!!item.name.trim() && other.name.trim().toLowerCase() === item.name.trim().toLowerCase())
    ));
  }

  foodAlreadyAdded(food: any): boolean {
    return this.ingredients.some(item =>
      (food.id != null && String(item.foodRef?.id) === String(food.id))
      || (!!food.name?.trim() && item.name.trim().toLowerCase() === food.name.trim().toLowerCase()));
  }

  get canSaveDraft(): boolean {
    return this.isRecipe && !this.saving && this.validFields(true);
  }

  get formIsValid(): boolean {
    return this.validFields(false);
  }

  private validFields(draft: boolean): boolean {
    if (this.imageReading || this.imageError || Object.keys(this.fieldErrors).length) return false;
    if ((!draft && (this.nameError || this.mealTypeError || (!this.macrosMode && !this.ingredients.length)))
      || this.name.trim().length > 100) return false;
    if (this.isRecipe && ((!draft || this.servings != null) && this.servingsError
      || this.numericError(this.totalTimeMinutes))) return false;
    if (this.macrosMode) {
      const error = this.macrosError;
      return !error || (draft && error === 'MEAL_MACROS_REQUIRED');
    }
    return this.ingredients.every(item => !this.duplicateIngredient(item)
      && (draft || (!!item.name.trim() && !!item.unit.trim()))
      && ((draft && item.quantity == null) || !this.quantityError(item.quantity))
      && (!item.manual || (['calories', 'protein', 'carbs', 'fat'] as MacroKey[])
        .every(key => !this.numericError(item[key]))));
  }

  clearServerErrors(): void {
    this.fieldErrors = {};
  }

  choose(step: 'foods' | 'recipe'): void {
    if (this.saving) return;
    this.step = step;
    this.nutritionService.prefetchPickerFoods();
    this.ingredientPickerOpen = false;
    this.submitted = false;
  }

  async backToChoice(): Promise<void> {
    if (this.saving) return;
    if (this.isEditing) {
      await this.close();
      return;
    }
    if (await this.mayDiscard()) this.reset();
  }

  /** ✕, « Annuler », the backdrop: what was typed is lost, so it is asked first. */
  async close(): Promise<void> {
    if (this.saving || !(await this.mayDiscard())) return;
    this.reset();
    this.closed.emit();
  }

  hasUnsavedChanges(): boolean {
    return this.isVisible && this.savedContent.changed(this.content());
  }

  private async mayDiscard(): Promise<boolean> {
    return !this.hasUnsavedChanges() || !this.confirmDialog || this.confirmDialog.ask(LEAVE_UNSAVED);
  }

  /** What the coach types, without the food details loaded afterwards (photo, servings of the food). */
  private content(): string {
    return JSON.stringify({
      name: this.name,
      mealType: this.mealType,
      servings: this.servings,
      totalTimeMinutes: this.totalTimeMinutes,
      coverImage: this.coverImage,
      directions: this.directions,
      nutritionSource: this.nutritionSource,
      quickMacros: this.macrosMode ? this.quickMacros : null,
      ingredients: this.ingredients.map((row) => row.manual
        ? { name: row.name, quantity: row.quantity, unit: row.unit, calories: row.calories, protein: row.protein, carbs: row.carbs, fat: row.fat }
        : { food: row.foodRef?.id ?? null, quantity: row.quantity, unit: row.unit, serving: row.servingId ?? null }),
    });
  }

  /** Opens the Add Food modal shared with the meal plans (servings x unit, nutrition values). */
  openIngredientPicker(): void {
    if (this.saving) return;
    this.ingredientPickerOpen = true;
  }

  /** Foods of the meal: shown in the modal, but not addable twice. */
  get addedFoodIds(): string[] {
    return this.ingredients.filter((row) => !row.manual && row.foodRef?.id).map((row) => String(row.foodRef.id));
  }

  /** A food chosen in the modal, with the servings and the unit picked there. */
  onFoodPicked(line: AddedFood): void {
    const food = line.foodRef;
    if (!food || this.foodAlreadyAdded(food) || this.saving) return;
    this.clearServerErrors();
    const row: IngredientRow = {
      id: this.newId(),
      name: food.name || line.name || '',
      category: food.category || food.foodGroup || this.translate.instant('FOOD'),
      quantity: null,
      unit: '',
      foodRef: food,
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      manual: false,
    };
    this.applyServing(row, line.serving ?? defaultServingOf(food));
    row.quantity = portionsOf(line.quantity, row.servingSize) ?? 1;
    this.ingredients.push(row);
    this.closeIngredientPicker();
  }

  closeIngredientPicker(): void {
    this.foodsTouched = true;
    this.ingredientPickerOpen = false;
  }

  addManualIngredient(): void {
    this.ingredients.push({
      id: this.newId(),
      name: '',
      category: this.translate.instant('MANUAL_INGREDIENT'),
      quantity: null,
      unit: '',
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      manual: true,
    });
    this.closeIngredientPicker();
  }

  removeIngredient(index: number): void {
    this.foodsTouched = true;
    this.clearServerErrors();
    const [removed] = this.ingredients.splice(index, 1);
    if (removed?.id === this.servingFormRowId) this.closeServingForm();
  }

  addStep(): void {
    this.directions.push('');
  }

  removeStep(index: number): void {
    if (this.directions.length === 1) {
      this.directions[0] = '';
      return;
    }
    this.directions.splice(index, 1);
  }

  onIngredientDragStart(index: number): void {
    this.draggedIngredientIndex = index;
  }

  onIngredientDrop(index: number): void {
    if (this.draggedIngredientIndex === null || this.draggedIngredientIndex === index) {
      this.draggedIngredientIndex = null;
      return;
    }
    const [moved] = this.ingredients.splice(this.draggedIngredientIndex, 1);
    this.ingredients.splice(index, 0, moved);
    this.draggedIngredientIndex = null;
  }

  onDirectionDragStart(index: number): void {
    this.draggedDirectionIndex = index;
  }

  onDirectionDrop(index: number): void {
    if (this.draggedDirectionIndex === null || this.draggedDirectionIndex === index) {
      this.draggedDirectionIndex = null;
      return;
    }
    const [moved] = this.directions.splice(this.draggedDirectionIndex, 1);
    this.directions.splice(index, 0, moved);
    this.draggedDirectionIndex = null;
  }

  onCoverImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.readCover(file);
  }

  /** A photo dropped on the photo area. */
  onCoverDrop(event: DragEvent): void {
    event.preventDefault();
    this.coverDragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.readCover(file);
  }

  private readCover(file: File): void {
    if (this.saving) return;
    this.clearServerErrors();
    this.imageError = '';

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      this.imageError = this.translate.instant('IMAGE_FORMAT_ERROR');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.imageError = this.translate.instant('COVER_IMAGE_SIZE_ERROR');
      return;
    }

    this.imageReading = true;
    const version = ++this.coverReadVersion;
    // 2026-12-25: the cover is saved as it is read (a data URL in the meal), so it is cleaned first: without its EXIF
    // data (GPS position included), XMP and comments. Before, a light JPEG (not redrawn below) kept the phone's position.
    void cleanImageFile(file).then((clean) => {
      if (version !== this.coverReadVersion) return;
      this.readCleanCover(clean, file, version);
    });
  }

  private readCleanCover(clean: Blob, file: File, version: number): void {
    const reader = new FileReader();
    reader.onload = () => {
      if (version !== this.coverReadVersion) return;
      this.imageReading = false;
      const data = String(reader.result || '');
      try {
        const header = atob(data.split(',')[1] || '').slice(0, 8);
        const valid = file.type === 'image/png'
          ? header === '\x89PNG\r\n\x1a\n'
          : header.startsWith('\xff\xd8\xff');
        if (!valid) throw new Error('Invalid image');
      } catch {
        this.imageError = this.translate.instant('IMAGE_FORMAT_ERROR');
        return;
      }
      this.coverImage = data;
      this.coverImageName = file.name;
      // 2026-11-23: a big photo is redrawn at 1024 px, JPEG 0.8: it is copied into every plan day using the meal.
      // The copy kept when the drawing is not smaller is the cleaned one.
      if ((clean.size ?? file.size) > 300 * 1024) {
        void this.shrinkCover(data).then((small) => {
          if (version === this.coverReadVersion && this.coverImage === data) this.coverImage = small;
        });
      }
    };
    reader.onerror = () => {
      if (version !== this.coverReadVersion) return;
      this.imageReading = false;
      this.imageError = this.translate.instant('IMAGE_READ_ERROR');
    };
    reader.readAsDataURL(clean);
  }

  private shrinkCover(data: string): Promise<string> {
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => {
        const side = Math.max(image.naturalWidth || 1, image.naturalHeight || 1);
        const scale = Math.min(1, 1024 / side);
        const width = Math.max(1, Math.round((image.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) return resolve(data);
        context.fillStyle = '#fff'; // a transparent PNG gets a white background
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        try {
          const small = canvas.toDataURL('image/jpeg', 0.8);
          resolve(small.length < data.length ? small : data);
        } catch {
          resolve(data);
        }
      };
      image.onerror = () => resolve(data);
      image.src = data;
    });
  }

  removeCoverImage(): void {
    if (this.saving) return;
    ++this.coverReadVersion;
    this.imageReading = false;
    this.clearServerErrors();
    this.coverImage = null;
    this.coverImageName = '';
    this.imageError = '';
  }

  ingredientTotal(item: IngredientRow, key: MacroKey): number {
    const value = Number(item[key]);
    if (!Number.isFinite(value)) return 0;
    if (item.manual) return value;

    return value * (Number(item.quantity) || 0);
  }

  nutritionTotal(key: MacroKey): number {
    const total = this.macrosMode ? this.typedTotal(key) : this.foodsTotal(key);

    if (this.isRecipe && this.nutritionView === 'serving') {
      return total / Math.max(1, Number(this.servings) || 1);
    }
    return total;
  }

  private foodsTotal(key: MacroKey): number {
    return this.ingredients.reduce((sum, ingredient) => sum + this.ingredientTotal(ingredient, key), 0);
  }

  /** Typed macros for the whole meal (every serving); empty kcal are computed from the macros. */
  private typedTotal(key: MacroKey): number {
    const value = key === 'calories' && this.quickMacros.calories == null ? this.computedCalories : Number(this.quickMacros[key]) || 0;
    return value * this.servingCount;
  }

  save(asDraft = false): void {
    if (this.saving) return;
    this.submitted = true;
    this.saveError = '';
    if (asDraft ? !this.canSaveDraft : !this.canSave) {
      this.foodsTouched = true;
      this.toast?.error(this.translate.instant('MEAL_FIX_ERRORS'));
      this.focusFirstError();
      return;
    }

    this.saving = true;
    const payload = this.buildPayload(asDraft);
    const request = this.isEditing
      ? this.mealsService.updateMeal(this.meal.id, payload)
      : this.isRecipe
        ? this.mealsService.saveTemplate(payload)
        : this.mealsService.createMeal(payload);

    const recipe = this.isRecipe;
    request.subscribe({
      next: (result: any) => {
        this.saving = false;
        this.toast?.success(this.translate.instant(recipe ? 'RECIPE_SAVED' : 'MEAL_SAVED'));
        // Saved: nothing left to lose when the page then leaves the editor.
        this.reset();
        this.saved.emit(result);
        this.closed.emit();
      },
      error: (error: any) => {
        this.saving = false;
        this.fieldErrors = error?.error?.errors || {};
        this.saveError =
          error?.error?.message || error?.message || this.translate.instant('MEAL_SAVE_ERROR');
      },
    });
  }

  /** Brings the first field to fix into view (after the error messages are rendered). */
  private focusFirstError(): void {
    setTimeout(() => {
      const root = this.host?.nativeElement;
      const target = root?.querySelector<HTMLElement>(
        '.field-control--invalid, .is-invalid, .inline-error, .ingredient-validation, small[class*="error"]',
      );
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.focus({ preventScroll: true });
    });
  }

  trackByIngredient(_index: number, ingredient: IngredientRow): string {
    return ingredient.id;
  }

  trackByFood(_index: number, food: any): string {
    return food?.id || food?.name;
  }

  trackByDirection(index: number): number {
    return index;
  }

  private buildPayload(asDraft: boolean): any {
    return {
      name: this.name.trim(),
      mealType: this.mealType,
      servings: this.isRecipe ? (this.servings == null ? null : Number(this.servings)) : 1,
      totalTimeMinutes: this.isRecipe && this.totalTimeMinutes != null
        ? Math.max(0, Number(this.totalTimeMinutes) || 0)
        : null,
      coverImage: this.coverImage,
      directions: this.isRecipe
        ? this.directions.map((step) => step.trim()).filter(Boolean)
        : [],
      template: this.isRecipe,
      draft: this.isRecipe ? asDraft : false,
      macrosOnly: this.macrosMode,
      foods: this.macrosMode ? this.macrosLines(asDraft) : this.ingredients.map((ingredient) => ({
        id: ingredient.id,
        name: ingredient.name.trim(),
        quantity: ingredient.quantity == null ? null
          : ingredient.manual ? Number(ingredient.quantity) : amountOf(ingredient.quantity, ingredient.servingSize),
        unit: ingredient.unit.trim(),
        manual: ingredient.manual,
        foodRef: ingredient.manual || !ingredient.foodRef?.id
          ? undefined
          : { id: ingredient.foodRef.id },
        servingId: ingredient.manual ? undefined : ingredient.servingId ?? undefined,
        calories: ingredient.manual ? this.nullableNumber(ingredient.calories) : undefined,
        protein: ingredient.manual ? this.nullableNumber(ingredient.protein) : undefined,
        carbohydrates: ingredient.manual ? this.nullableNumber(ingredient.carbs) : undefined,
        fat: ingredient.manual ? this.nullableNumber(ingredient.fat) : undefined,
      })),
    };
  }

  /**
   * Typed macros travel as one manual line holding the whole meal (every serving): plans add, scale and total
   * it like any meal. An empty draft keeps no line.
   */
  private macrosLines(asDraft: boolean): any[] {
    const keys: MacroKey[] = ['calories', 'protein', 'carbs', 'fat'];
    if (asDraft && keys.every((key) => this.quickMacros[key] == null)) return [];
    const total = (key: MacroKey) => Math.round(this.typedTotal(key) * 10) / 10;
    return [{
      id: this.newId(),
      name: this.name.trim() || this.translate.instant('MEAL_MACROS_LINE'),
      quantity: this.servingCount,
      unit: MACROS_LINE_UNIT,
      manual: true,
      calories: Math.round(this.typedTotal('calories')),
      protein: total('protein'),
      carbohydrates: total('carbs'),
      fat: total('fat'),
    }];
  }

  private loadMeal(meal: any): void {
    this.reset();
    this.nutritionService.prefetchPickerFoods();
    this.meal = meal;
    this.step = meal?.template ? 'recipe' : 'foods';
    this.name = meal?.name || meal?.title || '';
    this.mealType = meal?.mealType ?? '';
    this.servings = meal?.servings ?? null;
    this.totalTimeMinutes = meal?.totalTimeMinutes ?? null;
    this.coverImage = meal?.coverImage || null;
    this.coverImageName = this.coverImage ? 'Current cover image' : '';
    this.directions = Array.isArray(meal?.directions) && meal.directions.length
      ? [...meal.directions]
      : [''];
    const typedLine = meal?.macrosOnly && (meal?.foods || []).length <= 1 ? meal?.foods?.[0] : undefined;
    if (meal?.macrosOnly && (typedLine === undefined || typedLine?.manual)) {
      this.nutritionSource = 'macros';
      const perServing = (value: unknown) => value == null ? null : Math.round((Number(value) / this.servingCount) * 10) / 10;
      this.quickMacros = {
        calories: typedLine?.calories == null ? null : Math.round(Number(typedLine.calories) / this.servingCount),
        protein: perServing(typedLine?.protein),
        carbs: perServing(typedLine?.carbohydrates ?? typedLine?.carbs),
        fat: perServing(typedLine?.fat),
      };
      // Saved calories equal to the macros (give or take rounding) were computed: they stay computed.
      if (this.quickMacros.calories != null && Math.abs(this.quickMacros.calories - this.computedCalories) <= 1) this.quickMacros.calories = null;
      this.savedContent.remember(this.content());
      return;
    }
    this.ingredients = (meal?.foods || []).map((food: any) => {
      const ref = food?.foodRef;
      const manual = Boolean(food?.manual) || !ref;
      const serving = manual ? null : lineServing(food);
      return {
        id: food?.id || this.newId(),
        name: food?.name || ref?.name || '',
        category: manual ? this.translate.instant('MANUAL_INGREDIENT') : ref?.category || ref?.foodGroup || this.translate.instant('FOOD'),
        quantity: manual ? food?.quantity ?? null : portionsOf(food?.quantity, serving?.size),
        unit: food?.unit ? this.normalizeUnit(food.unit) : '',
        foodRef: ref,
        servingId: manual ? null : food?.servingId ?? serving?.id ?? null,
        servingSize: serving ? this.positiveNumber(serving.size, 100) : null,
        serving,
        calories: manual ? food?.calories ?? null : this.nutrient(serving, 'energy', 'calories'),
        protein: manual ? food?.protein ?? null : this.nutrient(serving, 'protein'),
        carbs: manual ? food?.carbohydrates ?? food?.carbs ?? null : this.nutrient(serving, 'carbohydrates', 'carbs'),
        fat: manual ? food?.fat ?? null : this.nutrient(serving, 'fat'),
        manual,
      } as IngredientRow;
    });
    this.loadFoodDetails(new Set(this.ingredients.filter((row) => !row.manual && row.foodRef?.id).map((row) => row.foodRef.id)));
    this.savedContent.remember(this.content());
  }

  get unitSuggestions(): string[] {
    return String(this.translate.instant('FOOD_UNIT_SUGGESTIONS')).split(',').map((unit) => unit.trim()).filter(Boolean);
  }

  servingOptions(item: IngredientRow): FoodServing[] {
    const options = servingsOf(item.foodRef);
    if (item.servingId && item.serving && !options.some((serving) => serving.id === item.servingId)) {
      return [item.serving, ...options];
    }
    return options;
  }

  onServingChange(item: IngredientRow, select: HTMLSelectElement): void {
    if (select.value === this.newServingOption) {
      select.value = item.servingId ?? '';
      this.openServingForm(item);
      return;
    }
    const serving = this.servingOptions(item).find((option) => option.id === select.value);
    if (serving) this.applyServing(item, serving);
  }

  openServingForm(item: IngredientRow): void {
    if (this.saving || !item.foodRef?.id) return;
    this.servingFormRowId = item.id;
    this.servingError = '';
  }

  closeServingForm(): void {
    this.servingFormRowId = null;
    this.servingError = '';
  }

  createServing(item: IngredientRow, serving: FoodServing): void {
    const foodId = item.foodRef?.id;
    if (!foodId || this.servingSaving) return;
    this.servingSaving = true;
    this.servingError = '';
    this.nutritionService.addFoodServing(foodId, serving).subscribe({
      next: (food: any) => {
        this.servingSaving = false;
        this.ingredients
          .filter((row) => row.foodRef?.id === foodId)
          .forEach((row) => (row.foodRef = { ...row.foodRef, servings: food?.servings, defaultServingId: food?.defaultServingId }));
        const created = servingsOf(food).find((option) => servingKey(option.size, option.unit) === servingKey(serving.size, serving.unit));
        if (created) this.applyServing(item, created);
        this.closeServingForm();
      },
      error: (error) => {
        this.servingSaving = false;
        this.servingError = error?.status === 403 ? 'MEAL_SERVING_NOT_OWNED' : 'MEAL_SERVING_SAVE_FAILED';
      },
    });
  }

  private applyServing(item: IngredientRow, serving: FoodServing): void {
    item.servingId = serving.id ?? null;
    item.serving = serving;
    item.servingSize = this.positiveNumber(serving.size, 100);
    item.quantity = 1;
    item.unit = this.normalizeUnit(editableUnit(serving.unit, this.translate.instant('FOOD_UNIT_PIECE')));
    item.calories = this.nutrient(serving, 'energy', 'calories');
    item.protein = this.nutrient(serving, 'protein');
    item.carbs = this.nutrient(serving, 'carbohydrates', 'carbs');
    item.fat = this.nutrient(serving, 'fat');
  }

  private loadFoodDetails(refresh: Set<string> = new Set()): void {
    const wanted = new Set<string>();
    for (const row of this.ingredients) {
      const id = row.foodRef?.id;
      if (row.manual || !id) continue;
      if (refresh.has(id) || (!row.foodRef.image && !row.foodRef.imageUrl)) wanted.add(id);
    }
    wanted.forEach((id) => {
      this.nutritionService.getFoodForClient(id).subscribe({
        next: (detail: any) => {
          this.ingredients
            .filter((row) => row.foodRef?.id === id)
            .forEach((row) => {
              row.foodRef = {
                ...row.foodRef,
                imageUrl: row.foodRef.imageUrl || detail?.imageUrl,
                servings: detail?.servings ?? row.foodRef.servings,
                defaultServingId: detail?.defaultServingId ?? row.foodRef.defaultServingId,
                general: detail?.general ?? row.foodRef.general,
              };
            });
        },
        error: () => {},
      });
    });
  }

  private reset(): void {
    this.step = 'choice';
    this.name = '';
    this.mealType = 'BREAKFAST';
    this.servings = 1;
    this.totalTimeMinutes = null;
    this.coverImage = null;
    this.coverImageName = '';
    this.ingredients = [];
    this.closeServingForm();
    this.directions = [''];
    this.ingredientPickerOpen = false;
    this.nutritionView = 'whole';
    this.nutritionSource = 'foods';
    this.quickMacros = this.emptyMacros();
    this.editingCalories = false;
    this.coverDragOver = false;
    this.saving = false;
    this.saveError = '';
    this.imageError = '';
    this.submitted = false;
    this.imageReading = false;
    this.foodsTouched = false;
    this.fieldErrors = {};
    ++this.coverReadVersion;
    this.draggedIngredientIndex = null;
    this.draggedDirectionIndex = null;
    this.savedContent.remember(this.content());
  }

  private emptyMacros(): QuickMacros {
    return { calories: null, protein: null, carbs: null, fat: null };
  }

  private nutrient(source: any, ...keys: string[]): number {
    for (const key of keys) {
      if (source?.[key] != null) return Number(source[key]) || 0;
    }
    return 0;
  }

  private nullableNumber(value: unknown): number | null {
    if (value === '' || value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  private positiveNumber(value: unknown, fallback: number): number {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
  }

  private normalizeUnit(unit: string): string {
    const normalized = String(unit || '').trim().toLowerCase();
    if (this.units.includes(normalized)) return normalized;
    if (normalized.includes('gram')) return 'g';
    if (normalized.includes('millil')) return 'ml';
    return normalized;
  }

  private newId(): string {
    return globalThis.crypto?.randomUUID?.()
      || `meal-row-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}
