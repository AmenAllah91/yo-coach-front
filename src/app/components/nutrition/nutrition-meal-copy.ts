import { TranslateService } from '@ngx-translate/core';
import { ToastService } from 'app/service/toast.service';
import { Meal, MealDay } from '@shared/models/MealPlan';
import { DayCopy, copyMealToDay, mealCopyIndex } from '@shared/program-copy/program-day-copy';
import { NutritionCopyEditor, mealDayLocked } from './nutrition-day-copy';
import { nutritionMealHasContent } from './nutrition-draft-state';
import { isDefaultMealName, mealDisplayName } from '@shared/models/meal-name';

/**
 * « Copier ce repas vers d'autres jours » (2026-12-09), dans les plans « aliments » et « macros par repas ».
 * Sur chaque jour choisi (mealCopyIndex) : un repas nommé par le coach remplace le repas du même nom, sinon il est ajouté ;
 * un « Repas N » remplace le « Repas N » du jour s'il n'a pas de nom non plus, sinon il est ajouté à la fin. Jamais un
 * repas nommé autrement. La fenêtre dit quel repas sera remplacé. « Annuler » remet les jours comme avant.
 * Jamais sur un jour libre ni sur un jour déjà passé ou suivi par le client.
 */
export class NutritionMealCopy {
  /** Le repas copié : la fenêtre est ouverte tant qu'il est là. */
  meal: Meal | null = null;
  sourceIndex: number | null = null;
  /** Son nom tel que le coach le voit (« Repas 2 », jamais « New Meal »). */
  mealName = '';
  /** Sa place sur son jour (pour un « Repas N », le repas à cette place est remplacé). */
  private position = -1;
  /** Le repas copié a un nom donné par le coach : il remplace le repas du même nom. */
  named = false;
  /** Par jour : le repas rempli que la copie remplacerait (son nom tel que le coach le voit), sinon vide. */
  replaced: string[] = [];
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
    this.mealName = mealDisplayName(meal, this.position, this.translate);
    this.named = !isDefaultMealName(meal.name);
    this.replaced = days.map((day) => {
      const at = mealCopyIndex(day, meal, this.position);
      return at >= 0 && nutritionMealHasContent(day.meals[at]) ? mealDisplayName(day.meals[at], at, this.translate) : '';
    });
    this.filled = this.replaced.map(Boolean);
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
      copyMealToDay(meal, day, this.position);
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
      title: this.translate.instant(count === 1 ? 'COPY_DAYS.MEAL_DONE_ONE' : 'COPY_DAYS.MEAL_DONE', { count, meal: this.mealName }),
      message: this.translate.instant('COPY_DAYS.MEAL_DONE_HINT'),
      duration: 8000,
      actions: [{ label: this.translate.instant('COPY_DAYS.UNDO'), run: undo, icon: 'fa-undo' }],
    });
  }
}
