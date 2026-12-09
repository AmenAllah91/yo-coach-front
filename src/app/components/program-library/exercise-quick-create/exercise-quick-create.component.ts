import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { Exercise } from '@shared/models/exercice.models';
import { ExerciseService } from 'app/service/exercise.service';
import {
  QuickExerciseDraft,
  exerciseTypeHintKey,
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
  @Output() created = new EventEmitter<Exercise>();
  @Output() cancelled = new EventEmitter<void>();

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  draft: QuickExerciseDraft = { name: '', type: 'MUSCULATION', muscle: '', equipment: '' };
  types = TYPES;
  muscles = MUSCLES;
  equipmentList = EQUIPMENT;
  tried = false;
  saving = false;
  /** Error of the whole form (the name already used, the save refused). */
  error = '';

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
  }

  /** Saved as a coach exercise (the library's rule: never twice the same name among his exercises), then added. */
  async save(): Promise<void> {
    if (this.saving) return;
    this.tried = true;
    this.error = '';
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    try {
      const name = this.draft.name.trim().toLowerCase();
      let page = 0;
      let totalPages = 1;
      do {
        const response = await firstValueFrom(this.exerciseService.getMyExercises(page, 100));
        if ((response?.content || []).some((exercise) => (exercise.name || '').trim().toLowerCase() === name)) {
          this.error = 'EX_VALID_DUPLICATE';
          return;
        }
        totalPages = response?.totalPages || 1;
        page++;
      } while (page < totalPages);
      const exercise = await firstValueFrom(this.exerciseService.createExercise(quickExercisePayload(this.draft) as Exercise));
      this.created.emit(exercise);
    } catch (error: any) {
      this.error = error?.status === 409 ? 'EX_VALID_DUPLICATE' : 'EXERCISE_QUICK_CREATE_ERROR';
    } finally {
      this.saving = false;
    }
  }
}
