import { TranslateService } from '@ngx-translate/core';
import { ToastService } from 'app/service/toast.service';
import { Meal, MealDay } from '@shared/models/MealPlan';
import { DayCopy, copyMealToDay, mealCopyIndex } from '@shared/program-copy/program-day-copy';
import { NutritionCopyEditor, mealDayLocked } from './nutrition-day-copy';
import { nutritionMealHasContent } from './nutrition-draft-state';

const isEmptyMeal = (meal: Meal) => !nutritionMealHasContent(meal);

/**
 * « Copier ce repas vers d'autres jours » (2026-12-09), dans les plans « aliments » et « macros par repas ».
 * Sur chaque jour choisi, le repas du même nom est remplacé (sinon le repas vide à la même place, sinon il s'ajoute) ;
 * « Annuler » remet les jours comme avant.
 * Jamais sur un jour libre ni sur un jour déjà passé ou suivi par le client.
 */
export class NutritionMealCopy {
  /** Le repas copié : la fenêtre est ouverte tant qu'il est là. */
  meal: Meal | null = null;
  sourceIndex: number | null = null;
  /** Sa place sur son jour : sur un autre jour, le repas vide à cette place le reçoit. */
  private position = -1;
  filled: boolean[] = [];
  locked: boolean[] = [];

  constructor(
    private editor: NutritionCopyEditor,
    private recalc: (day: MealDay) => void,
    private toast: ToastService,
    private translate: TranslateService,
  ) {}

  /** Un repas rempli, d'un plan modifiable de plus d'un jour. */
  canCopy(meal: Meal | null | undefined): boolean {
    return !this.editor.draft.readOnly && this.editor.days.length > 1 && nutritionMealHasContent(meal);
  }

  open(meal: Meal): void {
    const source = this.editor.selectedDay;
    if (!source || !this.canCopy(meal)) return;
    const days = this.editor.days;
    this.sourceIndex = days.indexOf(source);
    this.position = (source.meals || []).indexOf(meal);
    this.filled = days.map((day) => {
      const at = mealCopyIndex(day, meal, this.position, isEmptyMeal);
      return at >= 0 && nutritionMealHasContent(day.meals[at]);
    });
    this.locked = days.map((day) => !!day.cheatMeal || mealDayLocked(this.editor.clientMode.active, day));
    this.meal = meal;
  }

  close(): void {
    this.meal = null;
  }

  confirm(copies: DayCopy[]): void {
    const meal = this.meal;
    this.meal = null;
    if (!meal || this.editor.draft.readOnly) return;
    const targets = copies
      .map((copy) => this.editor.days[copy.to])
      .filter((day): day is MealDay => !!day && day !== this.editor.selectedDay);
    if (!targets.length) return;
    const before = targets.map((day) => ({ day, meals: JSON.parse(JSON.stringify(day.meals || [])) as Meal[] }));
    targets.forEach((day) => {
      copyMealToDay(meal, day, this.position, isEmptyMeal);
      this.recalc(day);
    });
    const undo = () => {
      before.forEach(({ day, meals }) => {
        day.meals = meals;
        this.recalc(day);
      });
    };
    const count = targets.length;
    this.toast.show({
      type: 'success',
      title: this.translate.instant(count === 1 ? 'COPY_DAYS.MEAL_DONE_ONE' : 'COPY_DAYS.MEAL_DONE', { count, meal: meal.name }),
      message: this.translate.instant('COPY_DAYS.MEAL_DONE_HINT'),
      duration: 8000,
      actions: [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: undo, icon: 'fa-undo' }],
    });
  }
}
