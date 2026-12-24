import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { BodyFilterComponent } from './body-filter.component';
import {
  BODY_MAP_EQUIPMENT, BodyFilter, BodyMapExercise, EMPTY_BODY_FILTER, MUSCLE_MENU_ORDER, countBy, hasBodyFilter,
  matchesBodyFilter, muscleMenuChosen, muscleMenuCounts, toggleCardio, toggleMenuEquipment, toggleMenuMuscle,
} from './body-map-rules';

type Menu = '' | 'muscles' | 'equipment';

/**
 * Rangée de filtres des listes d'exercices (2026-12-19) : « Corps » (la fenêtre avec la silhouette, inchangée),
 * « Muscles » et « Matériel » (menus à cocher, avec le nombre d'exercices de chaque choix), « Mes exercices ».
 * Avant, le matériel n'était trouvable qu'en ouvrant « Corps ». La même rangée dans la bibliothèque et dans l'ajout
 * d'exercice de l'éditeur ; sous elle, les choix faits en étiquettes à retirer.
 *
 * `exercises` : la liste après la recherche et « Mes exercices », avant ce filtre (pour les nombres).
 */
@Component({
  selector: 'app-exercise-filter-bar',
  standalone: true,
  imports: [CommonModule, TranslateModule, BodyFilterComponent],
  templateUrl: './exercise-filter-bar.component.html',
  styleUrls: ['./exercise-filter-bar.component.scss'],
})
export class ExerciseFilterBarComponent implements OnChanges {
  @Input() exercises: BodyMapExercise[] = [];
  @Input() filter: BodyFilter = { ...EMPTY_BODY_FILTER };
  @Input() mine = false;
  /** Le nombre d'exercices du coach ; null : pas de bouton « Mes exercices ». */
  @Input() mineCount: number | null = null;
  /** Dans une équipe (2026-12-24), ces exercices sont ceux de toute l'équipe ; « Les miens » dit autre chose. */
  @Input() team = false;
  @Output() filterChange = new EventEmitter<BodyFilter>();
  @Output() mineChange = new EventEmitter<boolean>();

  readonly muscles = MUSCLE_MENU_ORDER;
  readonly equipmentList = BODY_MAP_EQUIPMENT;

  open: Menu = '';
  showBody = false;
  muscleCounts: Record<string, number> = {};
  equipmentCounts: Record<string, number> = {};
  resultCount = 0;

  constructor(private host: ElementRef<HTMLElement>) {}

  ngOnChanges(): void {
    this.count();
  }

  get muscleChosen(): number {
    return muscleMenuChosen(this.filter);
  }

  get bodyActive(): boolean {
    return hasBodyFilter(this.filter);
  }

  get mineLabel(): string {
    return this.team ? 'TEAM_LIBRARY.TEAM' : 'EXERCISE_FILTER_MINE';
  }

  get hasChoice(): boolean {
    return this.bodyActive || this.mine;
  }

  toggleMenu(menu: Menu): void {
    this.open = this.open === menu ? '' : menu;
    this.count();
  }

  openBody(): void {
    this.open = '';
    this.showBody = true;
  }

  onBody(filter: BodyFilter): void {
    this.showBody = false;
    this.change(filter);
  }

  toggleCardio(): void {
    this.change(toggleCardio(this.filter));
  }

  toggleMuscle(muscle: string): void {
    this.change(toggleMenuMuscle(this.filter, muscle));
  }

  toggleEquipment(equipment: string): void {
    this.change(toggleMenuEquipment(this.filter, equipment));
  }

  /** « Tout décocher » du menu ouvert : ses cases seulement. */
  clearMenu(): void {
    if (this.open === 'muscles') {
      this.change({ ...this.filter, type: this.filter.type === 'CARDIO' ? '' : this.filter.type, muscles: [] });
    } else if (this.open === 'equipment') {
      this.change({ ...this.filter, equipment: [] });
    }
  }

  removeType(): void {
    this.change({ ...this.filter, type: '' });
  }

  removeMuscle(muscle: string): void {
    this.change({ ...this.filter, muscles: this.filter.muscles.filter((m) => m !== muscle) });
  }

  removeEquipment(equipment: string): void {
    this.change({ ...this.filter, equipment: this.filter.equipment.filter((e) => e !== equipment) });
  }

  setMine(mine: boolean): void {
    this.mineChange.emit(mine);
  }

  /** « Effacer » : tous les filtres de la rangée, « Mes exercices » compris. */
  clearAll(): void {
    this.open = '';
    this.change({ ...EMPTY_BODY_FILTER, muscles: [], equipment: [] });
    if (this.mine) this.mineChange.emit(false);
  }

  /** Un clic hors de la rangée ferme le menu ouvert. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open) return;
    const row = this.host.nativeElement.querySelector('.xf-row');
    if (row && event.target instanceof Node && !row.contains(event.target)) this.open = '';
  }

  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.open = '';
  }

  trackCode = (index: number, code: string) => code;

  private change(filter: BodyFilter): void {
    this.filter = filter;
    this.count();
    this.filterChange.emit(filter);
  }

  private count(): void {
    const list = this.exercises ?? [];
    this.muscleCounts = muscleMenuCounts(list, this.filter);
    this.equipmentCounts = countBy(list, this.filter, 'equipment');
    this.resultCount = list.filter((exercise) => matchesBodyFilter(exercise, this.filter)).length;
  }
}
