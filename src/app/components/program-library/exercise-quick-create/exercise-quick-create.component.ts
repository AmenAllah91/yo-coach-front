import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { Exercise } from '@shared/models/exercice.models';
import { ExerciseService } from 'app/service/exercise.service';
import {
  QuickExerciseDraft,
  exerciseExistsError,
  exerciseTypeHintKey,
  findSameExercise,
  sameExerciseName,
  quickExerciseErrors,
  quickExercisePayload,
} from '../../exercise-library/exercise-library-rules';

/** The lists of the server (/api/enum), in case they cannot be read: the same as the panel's filters. */
const TYPES = ['MUSCULATION', 'STRENGTH', 'CARDIO'];
const MUSCLES = ['CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS', 'FOREARMS', 'QUADRICEPS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'CORE', 'ARMS', 'LEGS'];
const EQUIPMENT = ['BARBELL', 'DUMBBELL', 'KETTLEBELL', 'CABLE', 'MACHINE', 'BAND', 'PULL_UP_BAR', 'BODYWEIGHT', 'OTHER'];

/**
 * « Créer « squat bulgare » » in the editor's exercise panel (2026-12-09), like « Créer « riz maison » » for a food:
 * the name typed, a type, a muscle and an equipment; saved in the coach's exercises, then added where the panel adds.
 * The video, the image and the description are added later in « Exercices », if the coach wants.
 */
@Component({
  selector: 'app-exercise-quick-create',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './exercise-quick-create.component.html',
  styleUrls: ['./exercise-quick-create.component.scss'],
})
export class ExerciseQuickCreateComponent implements OnInit, AfterViewInit {
  @Input() name = '';
  /** The panel's filters, when chosen: the new exercise starts with them. */
  @Input() type = '';
  @Input() muscle = '';
  @Input() equipment = '';
  /** 2026-12-23: the whole library of the panel (YoCoach's and the coach's): a name already there is not created twice. */
  @Input() library: Exercise[] = [];
  @Output() created = new EventEmitter<Exercise>();
  /** « Utiliser cet exercice »: the exercise of the same name, added instead of a copy. */
  @Output() useExisting = new EventEmitter<Exercise>();
  @Output() cancelled = new EventEmitter<void>();

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  draft: QuickExerciseDraft = { name: '', type: 'MUSCULATION', muscle: '', equipment: '' };
  types = TYPES;
  muscles = MUSCLES;
  equipmentList = EQUIPMENT;
  tried = false;
  saving = false;
  /** Error of the whole form (the save refused). */
  error = '';
  /** The server found an exercise of the same name (409 EXERCISE_EXISTS) that the panel's list does not hold. */
  serverExisting: { id: string; name: string } | null = null;

  constructor(private exerciseService: ExerciseService) {}

  ngOnInit(): void {
    this.draft = {
      name: (this.name || '').trim(),
      type: this.type || 'MUSCULATION',
      muscle: this.muscle || '',
      equipment: this.equipment || '',
    };
    this.exerciseService.getEnums().subscribe({
      next: (enums) => {
        if (enums?.typeExercise?.length) this.types = enums.typeExercise;
        if (enums?.muscleGroup?.length) this.muscles = enums.muscleGroup;
        if (enums?.equipment?.length) this.equipmentList = enums.equipment;
      },
      error: () => undefined,
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  get errors(): Record<string, string> {
    return quickExerciseErrors(this.draft);
  }

  fieldError(field: string): string {
    return this.tried ? this.errors[field] || '' : '';
  }

  get typeHintKey(): string {
    return exerciseTypeHintKey(this.draft.type);
  }

  changed(): void {
    this.error = '';
    this.serverExisting = null;
  }

  /** « Squat existe déjà »: the exercise of the library with the name typed (accents and case ignored). */
  get existing(): Exercise | null {
    return findSameExercise(this.draft.name, this.library);
  }

  /** The name shown in « … existe déjà ». */
  get existingName(): string {
    return this.existing?.name || this.serverExisting?.name || '';
  }

  use(): void {
    const exercise = this.existing ?? (this.serverExisting ? this.library.find((item) => item.id === this.serverExisting!.id) : null);
    if (exercise) this.useExisting.emit(exercise);
  }

  get canUse(): boolean {
    return !!this.existing || (!!this.serverExisting && this.library.some((item) => item.id === this.serverExisting!.id));
  }

  /** Saved as a coach exercise (the library's rule: never twice the same name among his exercises), then added. */
  async save(): Promise<void> {
    if (this.saving) return;
    this.tried = true;
    this.error = '';
    if (Object.keys(this.errors).length || this.existing) return;
    this.saving = true;
    try {
      const name = this.draft.name.trim();
      let page = 0;
      let totalPages = 1;
      do {
        const response = await firstValueFrom(this.exerciseService.getMyExercises(page, 100));
        const same = (response?.content || []).find((exercise) => sameExerciseName(exercise.name, name));
        if (same) {
          this.serverExisting = { id: String(same.id ?? ''), name: same.name || name };
          return;
        }
        totalPages = response?.totalPages || 1;
        page++;
      } while (page < totalPages);
      const exercise = await firstValueFrom(this.exerciseService.createExercise(quickExercisePayload(this.draft) as Exercise));
      this.created.emit(exercise);
    } catch (error: any) {
      const exists = exerciseExistsError(error);
      if (exists) this.serverExisting = { id: exists.id, name: exists.name || this.draft.name.trim() };
      else this.error = error?.status === 409 ? 'EX_VALID_DUPLICATE' : 'EXERCISE_QUICK_CREATE_ERROR';
    } finally {
      this.saving = false;
    }
  }
}
