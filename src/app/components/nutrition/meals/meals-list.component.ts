import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { ShowMeHintComponent } from 'app/components/show-me/show-me-hint.component';
import { intlLocale } from '@shared/i18n/app-lang';
import { goBackInApp } from '../../../service/back-navigation.service';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FeatherModule } from 'angular-feather';
import { MealKindFilter, MealsService } from 'app/service/meals.service';
import { DeleteMealModalComponent } from './delete-meal-modal/delete-meal-modal.component';
import { AddMealModalComponent } from './add-meal-modal.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { totalMacros } from '@shared/models/nutrition-math';
import { ToastService } from 'app/service/toast.service';
import { LeavesUnsavedChanges, warnBeforeUnload } from '@config/guard/unsaved-changes.guard';
import { isRowOpen } from '@shared/row-click';
import { AuthorTagComponent } from '@shared/components/team-library/author-tag.component';
import { MineFilterComponent } from '@shared/components/team-library/mine-filter.component';
import { TeamLibraryService } from 'app/service/team-library.service';

@Component({
  selector: 'app-meals-list',
  standalone: true,
  imports: [WriteActionDirective, ShowMeHintComponent, 
    CommonModule,
    FormsModule,
    RouterModule,
    FeatherModule,
    DeleteMealModalComponent,
    AddMealModalComponent,
    TranslateModule,
    AuthorTagComponent,
    MineFilterComponent,
  ],
  templateUrl: './meals-list.component.html',
  styleUrls: ['./meals-list.component.scss'],
})
export class MealsListComponent implements OnInit, OnDestroy, LeavesUnsavedChanges {
  @ViewChild(AddMealModalComponent) private mealEditor?: AddMealModalComponent;
  meals: any[] = [];
  search = '';
  /** Recipes and meals with foods share the page: the coach can show one kind only. */
  kind: MealKindFilter = 'all';
  readonly kinds: { value: MealKindFilter; label: string }[] = [
    { value: 'all', label: 'MEALS_FILTER_ALL' },
    { value: 'recipe', label: 'MEALS_FILTER_RECIPES' },
    { value: 'meal', label: 'MEALS_FILTER_MEALS' },
  ];
  activeMealMenuId: string | null = null;
  loading = false;

  currentPage = 0;
  pageSize = 10;
  totalElements = 0;
  totalPages = 0;
  pagesArray: number[] = [];

  showDeleteModal = false;
  mealToDelete: any = null;

  showAddMealModal = false;
  mealToEdit: any | null = null;
  loadingMealToEdit = false;

  private documentClickHandler = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (!target.closest('.dropdown')) this.activeMealMenuId = null;
  };

  constructor(private mealsService: MealsService, private translate: TranslateService, private toast: ToastService) {}

  ngOnInit(): void {
    this.load();
    document.addEventListener('click', this.documentClickHandler);
  }

  ngOnDestroy(): void {
    document.removeEventListener('click', this.documentClickHandler);
  }

  goBack(): void {
    goBackInApp('/coach-dashboard');
  }

  /** The library a team shares (2026-12-24): « Créé par Sami », « Les miens », and what an assistant only uses and copies. */
  readonly teamLibrary = inject(TeamLibraryService);
  mineOnly = false;

  setMineOnly(mine: boolean): void {
    this.mineOnly = mine;
    this.currentPage = 0;
    this.load();
  }

  /** The meal editor open over the list, with something typed. */
  hasUnsavedChanges(): boolean {
    return !!this.mealEditor?.hasUnsavedChanges();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  openAddMealModal(): void {
    this.mealToEdit = null;
    this.showAddMealModal = true;
  }

  closeAddMealModal(): void {
    this.showAddMealModal = false;
    this.mealToEdit = null;
  }

  /** The saved meal is shown at once (first on the page when new), then the page is refreshed quietly. */
  onMealSaved(meal?: any): void {
    this.closeAddMealModal();
    if (meal?.id) {
      const index = this.meals.findIndex((item) => item.id === meal.id);
      if (index >= 0) this.meals[index] = { ...this.meals[index], ...meal };
      else if (this.currentPage === 0 && this.matchesKind(meal)) {
        this.meals = [meal, ...this.meals].slice(0, this.pageSize);
        this.totalElements++;
      }
    }
    this.load(true);
  }

  /** quiet: refresh after a change, the list stays on screen (no skeleton). */
  load(quiet = false): void {
    this.loading = !quiet;
    this.mealsService.getMeals(this.currentPage, this.pageSize, this.search, this.kind, this.mineOnly).subscribe({
      next: (response: any) => {
        this.meals = Array.isArray(response) ? response : response?.content || [];
        this.totalElements = Array.isArray(response)
          ? this.meals.length
          : response?.totalElements || 0;
        this.totalPages = Array.isArray(response) ? 1 : response?.totalPages || 0;
        this.currentPage = Array.isArray(response)
          ? 0
          : response?.number ?? this.currentPage;
        this.pagesArray = Array.from({ length: this.totalPages }, (_, index) => index);
        this.loading = false;
      },
      error: () => {
        this.meals = [];
        this.loading = false;
      },
    });
  }

  onSearch(): void {
    this.currentPage = 0;
    this.load();
  }

  setKind(kind: MealKindFilter): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.currentPage = 0;
    this.load();
  }

  isRecipe(meal: any): boolean {
    return meal?.template === true;
  }

  private matchesKind(meal: any): boolean {
    return this.kind === 'all' || this.isRecipe(meal) === (this.kind === 'recipe');
  }

  /** The meal photo, else the photo of its first food; the row shows an initial otherwise. */
  mealImage(meal: any): string | null {
    const food = (meal?.foods || []).find((item: any) => item?.foodRef?.imageUrl);
    return meal?.coverImage || food?.foodRef?.imageUrl || null;
  }

  onPageChange(page: number): void {
    if (page < 0 || page >= this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.load();
  }

  previousPage(): void {
    this.onPageChange(this.currentPage - 1);
  }

  nextPage(): void {
    this.onPageChange(this.currentPage + 1);
  }

  toggleDropdown(id: string, event: Event): void {
    event.stopPropagation();
    this.activeMealMenuId = this.activeMealMenuId === id ? null : id;
  }

  /** Clic (ou Entrée) sur la ligne : comme « Actions ▾ → Modifier » (pas pendant un enregistrement). */
  openMeal(meal: any, event?: Event): void {
    if (!meal?.id || meal.pending || !isRowOpen(event)) return;
    this.editMeal(meal);
  }

  editMeal(meal: any): void {
    this.activeMealMenuId = null;
    this.mealToEdit = meal;
    this.showAddMealModal = true;
    this.mealsService.getMeal(meal.id).subscribe({
      next: (fullMeal: any) => {
        this.mealToEdit = fullMeal || meal;
      },
      error: () => {
        this.mealToEdit = meal;
      },
    });
  }

  /** The copy appears right under the original at once; the server answer replaces it. */
  duplicateMeal(meal: any): void {
    const placeholder = {
      ...meal,
      id: `pending-${Date.now()}`,
      name: `${meal.name || ''} ${this.translate.instant('MEAL_COPY_SUFFIX')}`.trim(),
      pending: true,
      createdAt: new Date().toISOString(),
    };
    const index = this.meals.indexOf(meal);
    this.meals = [...this.meals.slice(0, index + 1), placeholder, ...this.meals.slice(index + 1)];
    this.mealsService.duplicateMeal(meal.id).subscribe({
      next: (copy: any) => {
        this.meals = this.meals.map((item) => (item === placeholder ? (copy?.id ? copy : { ...placeholder, pending: false }) : item));
        this.totalElements++;
        this.toast.success(this.translate.instant('MEAL_DUPLICATED'));
        if (!copy?.id) this.load(true);
      },
      error: () => {
        this.meals = this.meals.filter((item) => item !== placeholder);
        this.toast.error(this.translate.instant('MEAL_DUPLICATE_ERROR'));
      },
    });
  }

  /** Kept while the modal slides out, so its text does not empty during the animation. */
  mealToDeleteName = '';

  deleteMeal(meal: any): void {
    this.mealToDelete = meal;
    this.mealToDeleteName = meal?.name || '';
    this.showDeleteModal = true;
  }

  /** The meal leaves the list at once; it comes back if the server refuses. */
  confirmDeleteMeal(): void {
    const meal = this.mealToDelete;
    if (!meal) return;
    const index = this.meals.indexOf(meal);
    this.meals = this.meals.filter((item) => item !== meal);
    this.totalElements = Math.max(0, this.totalElements - 1);
    this.showDeleteModal = false;
    this.mealToDelete = null;
    this.mealsService.deleteMeal(meal.id).subscribe({
      next: () => {
        this.toast.success(this.translate.instant('MEAL_DELETED'));
        if (!this.meals.length && this.currentPage > 0) this.onPageChange(this.currentPage - 1);
      },
      error: () => {
        const meals = [...this.meals];
        meals.splice(Math.min(index, meals.length), 0, meal);
        this.meals = meals;
        this.totalElements++;
        this.toast.error(this.translate.instant('MEAL_DELETE_ERROR'));
      },
    });
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.mealToDelete = null;
  }

  mealMacros(meal: any): { protein: number; carbs: number; fat: number; calories: number } {
    const targets = meal?.mealTargets;
    if (targets) {
      return {
        protein: this.round1(targets.proteinG),
        carbs: this.round1(targets.carbsG),
        fat: this.round1(targets.fatG),
        calories: Math.round(Number(targets.calories) || 0),
      };
    }

    const { protein, carbs, fat, calories } = totalMacros(meal?.foods);

    return {
      protein: this.round1(protein),
      carbs: this.round1(carbs),
      fat: this.round1(fat),
      calories: Math.round(calories),
    };
  }

  formatDate(date: string): string {
    if (!date) return '';
    return new Date(date).toLocaleDateString(intlLocale(this.translate.currentLang, 'en-US'), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private round1(value: unknown): number {
    return Math.round((Number(value) || 0) * 10) / 10;
  }
}
