import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import {
  NUTRITION_CHOICE_ICONS,
  NUTRITION_CHOICE_TEXTS,
  NUTRITION_CHOICE_TITLES,
  NutritionPlanChoice,
  NutritionStartChoice,
  nutritionChoices,
  onlyChoice,
} from './plan-type-choices';

export type { NutritionPlanChoice } from './plan-type-choices';

import { NutritionAiDialogComponent } from '../nutrition-ai-dialog/nutrition-ai-dialog.component';
import { AiQuotaComponent } from 'app/components/ai-quota/ai-quota.component';
import { NutritionAiDraft } from 'app/service/nutrition-ai.service';
import { IfFeatureOnDirective } from '@shared/feature-switch/if-feature-on.directive';

@Component({
  selector: 'app-choose-plan-type-modal',
  standalone: true,
  imports: [IfFeatureOnDirective, CommonModule, FormsModule, FeatherModule, TranslateModule, NutritionAiDialogComponent, AiQuotaComponent],
  templateUrl: './choose-plan-type-modal.component.html',
  styleUrls: ['./choose-plan-type-modal.component.scss'],
})
export class ChoosePlanTypeModalComponent implements OnChanges {
  @Input() isVisible = false;
  @Input() isAssign = false;
  @Input() idClient: string = null;
  @Input() returnUrl: string | null = null;
  @Input() assignAfterCreate = false;
  @Input() presetProgramName = '';
  @Input() presetDurationWeeks: number | null = null;
  @Input() presetStartDate = '';
  @Input() presetEndDate = '';
  @Input() skipDurationStep = false;
  @Input() selectOnly = false;
  /** Admin on the « Modèles YoCoach » tab: the new plan is a YoCoach template (the editor ticks it). */
  @Input() asTemplate = false;
  /**
   * The page can import a PDF / Excel: « Importer un fichier » is the 4th card (2026-12-09, when files are on in
   * Settings). Chosen, {@link importFile} is emitted and the page opens its own import window (it hides this one).
   */
  @Input() fileOption = false;

  @Output() onClose = new EventEmitter<void>();
  @Output() planTypeSelected = new EventEmitter<NutritionPlanChoice>();
  @Output() importFile = new EventEmitter<void>();

  readonly choiceTitles = NUTRITION_CHOICE_TITLES;
  readonly choiceTexts = NUTRITION_CHOICE_TEXTS;
  readonly choiceIcons = NUTRITION_CHOICE_ICONS;

  showDurationModal = false;
  nutritionDurationWeeks = 4;
  nutritionProgramName = '';
  readonly nutritionDurationOptions = [1, 2, 3, 4, 5, 6, 8, 10, 12];
  selectedPlanType: NutritionPlanChoice | null = null;

  constructor(
    private router: Router,
    private coachSettingsService: CoachSettingsService,
    private translate: TranslateService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isVisible']?.currentValue === true) {
      this.showDurationModal = false;
      this.nutritionProgramName = this.presetProgramName || '';
      // Settings › Preferences › « Durée d'un nouveau programme » (2026-12-09), unless the caller gives one.
      this.nutritionDurationWeeks = this.coachSettingsService.getProgramWeeks();
      this.nutritionDurationWeeks = this.normalizedPresetDurationWeeks;
      this.selectedPlanType = null;

      setTimeout(() => this.applyAutoSelectionRules());
    }

    if (changes['isVisible']?.currentValue === false) {
      this.showDurationModal = false;
      this.selectedPlanType = null;
    }
  }

  get canCreateFullMealPlan(): boolean {
    return this.coachSettingsService.canCreateFullMealPlan();
  }

  get canCreateMacroDailyPlan(): boolean {
    return this.coachSettingsService.canCreateMacroDailyPlan();
  }

  get canCreateMacroEachMealPlan(): boolean {
    return this.coachSettingsService.canCreateMacroEachMealPlan();
  }

  get canCreateAnyMacroPlan(): boolean {
    return this.canCreateMacroDailyPlan || this.canCreateMacroEachMealPlan;
  }

  get enabledMacroCount(): number {
    let count = 0;

    if (this.canCreateMacroDailyPlan) count++;
    if (this.canCreateMacroEachMealPlan) count++;

    return count;
  }

  get enabledPlanCount(): number {
    let count = 0;

    if (this.canCreateFullMealPlan) count++;
    if (this.canCreateMacroDailyPlan) count++;
    if (this.canCreateMacroEachMealPlan) count++;

    return count;
  }

  get hasAnyPlanType(): boolean {
    return this.canCreateFullMealPlan || this.canCreateAnyMacroPlan;
  }

  /** The cards of the first step, the types switched off in Settings left out. */
  get choices(): NutritionStartChoice[] {
    const config = this.coachSettingsService.getConfig();
    return nutritionChoices(
      {
        fullMealPlan: this.canCreateFullMealPlan,
        macroPlanDaily: this.canCreateMacroDailyPlan,
        macroPlanMeal: this.canCreateMacroEachMealPlan,
        nutritionFileEnabled: config.nutrition?.nutritionFileEnabled,
      },
      this.fileOption && !this.asTemplate,
    );
  }

  choose(choice: NutritionStartChoice): void {
    if (choice === 'file') {
      this.showDurationModal = false;
      this.selectedPlanType = null;
      this.importFile.emit();
      return;
    }
    this.selectPlanType(choice);
  }

  get shouldShowMainModal(): boolean {
    return this.isVisible && !this.showDurationModal && !this.aiOpen;
  }

  get shouldShowDurationModal(): boolean {
    return this.isVisible && this.showDurationModal && !!this.selectedPlanType && !this.aiOpen;
  }

  /** IA-43: the AI meal plan, from the details of a full meal plan (same duration, same client and dates). */
  @ViewChild(NutritionAiDialogComponent) nutritionAi?: NutritionAiDialogComponent;
  aiOpen = false;
  private aiDone = false;

  get aiLanguage(): 'fr' | 'en' | 'ar' {
    const lang = (this.translate.currentLang || 'fr').slice(0, 2);
    return lang === 'en' || lang === 'ar' ? lang : 'fr';
  }

  openNutritionAi(): void {
    this.aiOpen = true;
    this.aiDone = false;
    this.nutritionAi?.open({ weeks: this.normalizedDurationWeeks, clientId: this.isAssign ? this.idClient : null });
  }

  /** The editor opens with the draft (nothing saved until the coach saves it). */
  openNutritionAiDraft(draft: NutritionAiDraft): void {
    this.aiDone = true;
    const queryParams: any = {
      type: 'each',
      assignAfterCreate: this.assignAfterCreate,
      durationWeeks: draft.plan.durationWeeks || this.normalizedDurationWeeks,
    };
    this.addPresetSchedule(queryParams);
    if (this.returnUrl) queryParams.returnUrl = this.returnUrl;
    const route = this.isAssign ? [`/clients/create-full-plan/${this.idClient}`] : ['/nutrition/create-full-plan'];
    this.aiOpen = false;
    this.closeModal();
    void this.router.navigate(route, { queryParams, state: { aiDraft: draft } });
  }

  onNutritionAiClosed(): void {
    if (this.aiDone) return;
    this.aiOpen = false; // back to the details window
  }

  closeModal(): void {
    this.showDurationModal = false;
    this.selectedPlanType = null;
    this.onClose.emit();
  }

  createFullMealPlan(): void {
    if (!this.canCreateFullMealPlan) return;

    this.selectPlanType('full');
  }

  createMacroTotalPlan(): void {
    if (!this.canCreateMacroDailyPlan) return;

    this.selectPlanType('macro-total');
  }

  createMacroEachMealPlan(): void {
    if (!this.canCreateMacroEachMealPlan) return;

    this.selectPlanType('macro-each');
  }

  private selectPlanType(type: NutritionPlanChoice): void {
    this.selectedPlanType = type;

    if (this.selectOnly) {
      this.planTypeSelected.emit(type);
      return;
    }

    if (this.skipDurationStep) {
      this.confirmNutritionPlanDetails();
      return;
    }

    this.showDurationModal = true;
  }

  closeDurationModal(): void {
    this.showDurationModal = false;
    this.selectedPlanType = null;
  }

  confirmNutritionPlanDetails(): void {
    if (!this.nutritionProgramName.trim()) return;

    if (this.selectedPlanType === 'full') {
      this.navigateToFullMealPlan();
      return;
    }

    if (this.selectedPlanType === 'macro-total') {
      this.navigateToMacroDaily();
      return;
    }

    if (this.selectedPlanType === 'macro-each') {
      this.navigateToMacroEachMeal();
    }
  }

  private navigateToFullMealPlan(): void {
    this.closeModal();
    const queryParams: any = {
      type: 'each',
      assignAfterCreate: this.assignAfterCreate,
      durationWeeks: this.normalizedDurationWeeks,
      name: this.nutritionProgramName.trim(),
    };
    this.addPresetSchedule(queryParams);

    if (this.returnUrl) {
      queryParams.returnUrl = this.returnUrl;
    }

    if (this.isAssign) {
      this.router.navigate([`/clients/create-full-plan/${this.idClient}`], { queryParams });
      return;
    }

    this.router.navigate(['/nutrition/create-full-plan'], { queryParams });
  }

  /** A single card left (the others switched off in Settings): it is taken at once. */
  private applyAutoSelectionRules(): void {
    if (!this.isVisible) return;

    const single = onlyChoice(this.choices);
    if (single) this.choose(single);
  }

  private navigateToMacroDaily(): void {
    if (!this.canCreateMacroDailyPlan) return;

    this.closeModal();

    const queryParams: any = {
      type: 'total',
      assignAfterCreate: this.assignAfterCreate,
      durationWeeks: this.normalizedDurationWeeks,
      name: this.nutritionProgramName.trim(),
    };
    this.addPresetSchedule(queryParams);

    if (this.returnUrl) {
      queryParams.returnUrl = this.returnUrl;
    }

    if (this.isAssign) {
      this.router.navigate([
        `/clients/create-macro-plan-total-day/${this.idClient}`,
      ], { queryParams });
      return;
    }

    this.router.navigate(['/nutrition/create-macro-plan-total-day'], {
      queryParams,
    });
  }

  private navigateToMacroEachMeal(): void {
    if (!this.canCreateMacroEachMealPlan) return;

    this.closeModal();

    const queryParams: any = {
      type: 'each',
      assignAfterCreate: this.assignAfterCreate,
      durationWeeks: this.normalizedDurationWeeks,
      name: this.nutritionProgramName.trim(),
    };
    this.addPresetSchedule(queryParams);

    if (this.returnUrl) {
      queryParams.returnUrl = this.returnUrl;
    }

    if (this.isAssign) {
      this.router.navigate([`/clients/create-macro-plan/${this.idClient}`], { queryParams });
      return;
    }

    this.router.navigate(['/nutrition/create-macro-plan'], {
      queryParams,
    });
  }

  get selectedPlanTypeLabel(): string {
    if (this.selectedPlanType === 'full') return this.translate.instant('FULL_MEAL_PLAN');
    if (this.selectedPlanType === 'macro-total') return this.translate.instant('MACRO_TOTAL_DAY_PLAN');
    if (this.selectedPlanType === 'macro-each') return this.translate.instant('MACRO_EACH_MEAL_PLAN');
    return this.translate.instant('NUTRITION_PLAN');
  }

  get normalizedDurationWeeks(): number {
    const value = Number(this.presetDurationWeeks || this.nutritionDurationWeeks) || 4;
    return Math.max(1, Math.min(value, 12));
  }

  private get normalizedPresetDurationWeeks(): number {
    const value = Number(this.presetDurationWeeks || this.nutritionDurationWeeks) || 4;
    return Math.max(1, Math.min(value, 12));
  }

  private addPresetSchedule(queryParams: any): void {
    if (this.asTemplate && !this.isAssign) {
      queryParams.template = '1';
    }

    if (this.presetStartDate) {
      queryParams.startDate = this.presetStartDate;
    }

    if (this.presetEndDate) {
      queryParams.endDate = this.presetEndDate;
    }
  }
}
