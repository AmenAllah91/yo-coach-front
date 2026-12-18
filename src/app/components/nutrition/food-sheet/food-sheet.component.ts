import { Component, EventEmitter, HostListener, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FoodServing } from '@shared/models/MealPlan';
import { defaultServingOf, servingsOf } from '@shared/models/nutrition-math';
import { ServingUnitPipe } from '../food-servings/serving-unit.pipe';
import {
  FoodMacroSplit, FoodSheetRow, allergensOf, caloriesOf, categoryOf, detailRows, dietTagsOf, macroSplit, microRows,
  readableAmount,
} from './food-sheet-rules';

/**
 * Food sheet (2026-12-18): opens on a click on any food of the list, catalog foods included. Name, family, allergens,
 * serving choice, calories with the macro split, then the details and the vitamins and minerals of that serving.
 * Edit / delete stay for the foods the coach may change.
 */
@Component({
  selector: 'app-food-sheet',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, ServingUnitPipe],
  templateUrl: './food-sheet.component.html',
  styleUrls: ['./food-sheet.component.scss'],
})
export class FoodSheetComponent implements OnChanges {
  @Input({ required: true }) food: any;
  /** Shows « Modifier » and « Supprimer » (or « Archiver » for an admin on a catalog food). */
  @Input() canManage = false;
  @Input() isAdmin = false;
  /** Font Awesome icon of the list (fa-egg, fa-fish...) when the food has no picture. */
  @Input() icon = '';
  @Output() closed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();

  servings: FoodServing[] = [];
  selected = 0;
  microsOpen = false;
  imageFailed = false;

  constructor(private translate: TranslateService) {}

  ngOnChanges(): void {
    this.servings = servingsOf(this.food);
    const main = defaultServingOf(this.food);
    this.selected = Math.max(0, this.servings.indexOf(main));
    this.microsOpen = false;
    this.imageFailed = false;
  }

  get serving(): FoodServing { return this.servings[this.selected] ?? this.servings[0]; }
  get calories(): number { return Math.round(caloriesOf(this.serving)); }
  get macros(): FoodMacroSplit[] { return macroSplit(this.serving); }
  get details(): FoodSheetRow[] { return detailRows(this.serving); }
  get micros(): FoodSheetRow[] { return microRows(this.serving); }
  get allergens(): string[] { return allergensOf(this.food); }
  get dietTags(): string[] { return dietTagsOf(this.food); }
  get category(): string | null { return categoryOf(this.food); }
  get isCatalog(): boolean { return !!this.food?.isGeneral; }
  /** The base catalog comes from USDA FoodData Central (it is the only one with families). */
  get fromUsda(): boolean { return this.isCatalog && !!this.category; }
  get hasMacros(): boolean { return this.macros.some((m) => m.grams > 0); }

  amount(value: number): string {
    return readableAmount(value, this.translate.currentLang || 'fr');
  }

  pick(index: number): void { this.selected = index; }

  @HostListener('document:keydown.escape')
  close(): void { this.closed.emit(); }
}
