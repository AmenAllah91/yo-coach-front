import { Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { BODY_BACK_PARTS, BODY_FRONT_PARTS, BodyPart } from './body-map-paths';
import {
  BODY_MAP_EQUIPMENT, BodyFilter, BodyMapExercise, BodyTypeGroup, countBy, matchesBodyFilter, muscleShade,
} from './body-map-rules';

type Step = 'type' | 'muscles' | 'equipment';

/**
 * Fenêtre « Corps » de la bibliothèque d'exercices (2026-12-18, comme l'app mobile) : 1. le type (Musculation,
 * Cardio, Tous), 2. les muscles sur la silhouette face et dos, 3. le matériel. Chaque choix dit son nombre
 * d'exercices ; « Voir N exercices » rend le filtre. Choisir Cardio montre tout de suite tous les exercices de cardio
 * (2026-12-18) : ils sont peu nombreux, souvent sans muscle ni matériel précis.
 */
@Component({
  selector: 'app-body-filter',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './body-filter.component.html',
  styleUrls: ['./body-filter.component.scss'],
})
export class BodyFilterComponent implements OnInit, OnDestroy {
  @Input() exercises: BodyMapExercise[] = [];
  @Input() filter: BodyFilter = { type: '', muscles: [], equipment: [] };
  @Output() apply = new EventEmitter<BodyFilter>();
  @Output() closed = new EventEmitter<void>();

  readonly front = BODY_FRONT_PARTS;
  readonly back = BODY_BACK_PARTS;
  readonly equipmentList = BODY_MAP_EQUIPMENT;
  readonly types: { value: BodyTypeGroup; label: string; icon: string }[] = [
    { value: 'MUSCULATION', label: 'EXERCISE_TYPE_MUSCULATION', icon: 'muscu' },
    { value: 'CARDIO', label: 'EXERCISE_TYPE_CARDIO', icon: 'cardio' },
    { value: '', label: 'BODY_FILTER.ALL_TYPES', icon: 'all' },
  ];

  step: Step = 'type';
  draft: BodyFilter = { type: '', muscles: [], equipment: [] };
  hovered = '';

  constructor(private host: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    this.draft = { type: this.filter.type, muscles: [...this.filter.muscles], equipment: [...this.filter.equipment] };
    // Au-dessus de tout (2026-12-19) : ouverte depuis le panneau de l'éditeur, la fenêtre restait sous l'en-tête du site.
    document.body.appendChild(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.host.nativeElement.remove();
  }

  get steps(): Step[] {
    return this.draft.type === 'CARDIO' ? ['type'] : ['type', 'muscles', 'equipment'];
  }

  stepNumber(step: Step): number {
    return this.steps.indexOf(step) + 1;
  }

  get typeCounts(): Record<string, number> { return countBy(this.exercises, this.draft, 'type'); }
  get muscleCounts(): Record<string, number> { return countBy(this.exercises, this.draft, 'muscles'); }
  get equipmentCounts(): Record<string, number> { return countBy(this.exercises, this.draft, 'equipment'); }

  get resultCount(): number {
    return this.exercises.filter((exercise) => matchesBodyFilter(exercise, this.draft)).length;
  }

  chooseType(type: BodyTypeGroup): void {
    this.draft.type = type;
    // Cardio : tous les exercices de cardio tout de suite, sans muscle ni matériel (ils en cacheraient).
    if (type === 'CARDIO') {
      this.draft.muscles = [];
      this.draft.equipment = [];
      this.done();
      return;
    }
    this.goTo('muscles');
  }

  toggleMuscle(muscle: string): void {
    if (!muscle) return;
    this.draft.muscles = this.draft.muscles.includes(muscle)
      ? this.draft.muscles.filter((m) => m !== muscle)
      : [...this.draft.muscles, muscle];
  }

  toggleEquipment(equipment: string): void {
    this.draft.equipment = this.draft.equipment.includes(equipment)
      ? this.draft.equipment.filter((e) => e !== equipment)
      : [...this.draft.equipment, equipment];
  }

  goTo(step: Step): void {
    this.step = step;
    this.hovered = '';
  }

  next(): void {
    const at = this.steps.indexOf(this.step);
    if (at < this.steps.length - 1) this.goTo(this.steps[at + 1]);
    else this.done();
  }

  previous(): void {
    const at = this.steps.indexOf(this.step);
    if (at > 0) this.goTo(this.steps[at - 1]);
  }

  clearStep(): void {
    if (this.step === 'muscles') this.draft.muscles = [];
    if (this.step === 'equipment') this.draft.equipment = [];
  }

  done(): void {
    this.apply.emit({ type: this.draft.type, muscles: [...this.draft.muscles], equipment: [...this.draft.equipment] });
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }

  partFill(part: BodyPart): string {
    if (!part.muscle) return 'var(--bm-body)';
    if (this.draft.muscles.includes(part.muscle)) return 'var(--bm-selected)';
    const counts = this.muscleCounts;
    const max = Math.max(0, ...Object.entries(counts).filter(([k]) => k).map(([, v]) => v));
    const shade = muscleShade(counts[part.muscle] ?? 0, max);
    return shade ? `rgba(30, 162, 210, ${shade.toFixed(2)})` : 'var(--bm-empty)';
  }

  trackPart = (index: number, part: BodyPart) => `${index}-${part.muscle}`;
}
