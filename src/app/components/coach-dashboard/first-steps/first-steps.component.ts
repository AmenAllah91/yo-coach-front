import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import {
  CoachGuideDiscoverStep,
  CoachGuideService,
  CoachGuideStartStep,
  CoachGuideStatus,
  CoachGuideStep,
} from '../../../service/coach-guide.service';
import { AddClientModalComponent } from '../../clients/add-client-modal/add-client-modal.component';
import { FeatureSwitchService } from 'app/service/feature-switch.service';
import { ShowMeService } from 'app/components/show-me/show-me.service';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

/**
 * What the dashboard opens for a « start for real » step (2026-12-20): the nutrition chooser of « Nouveau », or the
 * client picker (real clients only) before the profile's own « Assigner » or check-in window.
 */
export type FirstStepsAction = 'nutrition-plan' | 'assign-workout' | 'assign-nutrition' | 'checkin';

/**
 * "First steps" checklist of the coach dashboard. Part 1 (while the example client exists): discover the app on him.
 * Part 2: start for real (photo, workout program, nutrition plan, invite, assign, check-in); those steps tick
 * themselves from the coach's real data. The example client can be removed, or brought back, from here at any time.
 */
@Component({
  selector: 'app-first-steps',
  standalone: true,
  imports: [DeleteDialogComponent, CommonModule, TranslateModule, AddClientModalComponent],
  templateUrl: './first-steps.component.html',
  styleUrl: './first-steps.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstStepsComponent implements OnInit {
  /** The example client was removed or brought back: the dashboard reads its numbers again. */
  @Output() exampleChanged = new EventEmitter<void>();
  /** A step the dashboard opens with its own windows (nutrition chooser, client picker). */
  @Output() startAction = new EventEmitter<FirstStepsAction>();

  status: CoachGuideStatus | null = null;
  busy = false;
  confirmRemove = false;
  showAddClient = false;
  failed = false;

  constructor(private readonly guide: CoachGuideService, private readonly router: Router, private readonly cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.load();
    // 2026-12-29: the guides read, so a step whose guide cannot be done here shows no « Montre-moi ».
    void this.guides.load().then(() => this.cdr.markForCheck());
  }

  load(): void {
    this.guide.load().subscribe({
      next: (status) => { this.status = status; this.cdr.markForCheck(); },
      error: () => undefined, // the dashboard works without the guide
    });
  }

  /** Coaches who never went through the welcome screen (accounts older than the guide) do not get the checklist. */
  get visible(): boolean {
    return !!this.status?.started && !this.status.hidden;
  }

  get exampleName(): string {
    return (this.status?.example.clientName || '').split(' ')[0] || '';
  }

  /** Feature switches (2026-12-11): the AI step goes away while the admin turned the AI off. */
  private readonly switches = inject(FeatureSwitchService);
  private readonly guides = inject(ShowMeService);

  get discoverSteps(): CoachGuideStep<string>[] {
    const steps = this.status?.discover ?? [];
    return this.switches.isOff('ai.workout') ? steps.filter((step) => step.key !== 'AI_PROGRAM') : steps;
  }

  get startSteps(): CoachGuideStep<string>[] {
    return this.status?.start ?? [];
  }

  /** The invitation is sent (or a client is there): a waiting step then waits for the client to join. */
  get invited(): boolean {
    return !!this.status?.start.find((step) => step.key === 'INVITE')?.done;
  }

  get steps(): CoachGuideStep<string>[] {
    return [...this.discoverSteps, ...this.startSteps.filter((step) => !step.optional)];
  }

  get doneCount(): number {
    return this.steps.filter((step) => step.done).length;
  }

  get progress(): number {
    return this.steps.length ? Math.round((this.doneCount / this.steps.length) * 100) : 0;
  }

  get allDone(): boolean {
    return !!this.status && this.status.completed && this.discoverSteps.every((step) => step.done);
  }

  openDiscover(step: CoachGuideDiscoverStep): void {
    const clientId = this.status?.example.clientId;
    if (!clientId) return;
    // REPLY_MESSAGE and AI_PROGRAM are read by the server (a message sent, the AI program generated).
    if (step !== 'REPLY_MESSAGE' && step !== 'AI_PROGRAM') {
      this.guide.visit(step).subscribe({ next: (status) => (this.status = status), error: () => undefined });
    }
    switch (step) {
      case 'OPEN_CLIENT': void this.router.navigate(['/clients/profil-client', clientId]); break;
      case 'VIEW_PROGRAM': void this.router.navigate(['/clients/profil-client', clientId], { queryParams: { tab: 'workouts' } }); break;
      case 'AI_PROGRAM': // IA-51: the profile opens the creation window; the first AI program is free (D2)
        void this.router.navigate(['/clients/profil-client', clientId], {
          queryParams: { tab: 'workouts', openAssign: this.status?.discover.find((s) => s.key === step)?.done ? 'ai' : 'ai-example' },
        });
        break;
      case 'REVIEW_CHECKIN': void this.router.navigate(['/clients/profil-client', clientId], { queryParams: { tab: 'checkins' } }); break;
      case 'REPLY_MESSAGE': void this.router.navigate(['/chat'], { queryParams: { clientId } }); break;
    }
  }

  openStart(step: CoachGuideStartStep): void {
    switch (step) {
      // The photo and the presentation the clients see: Réglages › Ma présentation (2026-12-09).
      case 'PROFILE': void this.router.navigate(['/configuration'], { queryParams: { tab: 'publicProfile' } }); break;
      case 'WORKOUT_PROGRAM':
        void this.router.navigate(['/workout/create-workout'], { queryParams: { returnUrl: '/coach-dashboard' } });
        break;
      case 'NUTRITION_PLAN': this.startAction.emit('nutrition-plan'); break;
      case 'INVITE': this.showAddClient = true; break;
      case 'ASSIGN': this.startAction.emit(this.assignNutrition ? 'assign-nutrition' : 'assign-workout'); break;
      case 'CHECKIN': this.startAction.emit('checkin'); break;
    }
  }

  /** « Montre-moi » (2026-12-28): the guide of the step, shown on the page. */
  showMe(step: CoachGuideStartStep): void {
    void this.guides.show(this.guideOf(step), null, 'first-steps');
  }

  /**
   * 2026-12-29: the button only while the guide can be done (the questionnaires out of the offer: no « Montre-moi » for
   * that step). Guides not read yet: shown, the guide says if it cannot be done.
   */
  showMeHere(step: CoachGuideStartStep): boolean {
    const guide = this.guides.guide(this.guideOf(step));
    return !guide || this.guides.isAvailable(guide);
  }

  private guideOf(step: CoachGuideStartStep): string {
    const guides: Record<CoachGuideStartStep, string> = {
      PROFILE: 'profile-photo',
      WORKOUT_PROGRAM: 'create-program',
      NUTRITION_PLAN: 'create-meal-plan',
      INVITE: 'invite-client',
      ASSIGN: this.assignNutrition ? 'assign-meal-plan' : 'assign-program',
      CHECKIN: 'send-questionnaire',
    };
    return guides[step];
  }

  /**
   * « Assigner »: a nutrition plan when the coach made one and no workout program yet, or when the workout step is
   * optional (a nutrition coach); a workout program otherwise.
   */
  private get assignNutrition(): boolean {
    const workout = this.status?.start.find((step) => step.key === 'WORKOUT_PROGRAM');
    const nutrition = this.status?.start.find((step) => step.key === 'NUTRITION_PLAN');
    if (nutrition?.done && !workout?.done) return true;
    return !!workout?.optional && !workout.done;
  }

  removeExample(): void {
    this.changeExample('SCRATCH');
  }

  restoreExample(): void {
    this.changeExample('EXAMPLE');
  }

  setHidden(hidden: boolean): void {
    this.guide.setHidden(hidden).subscribe({
      next: (status) => { this.status = status; this.cdr.markForCheck(); },
      error: () => undefined,
    });
  }

  onInviteClosed(): void {
    this.showAddClient = false;
    this.load();
  }

  private changeExample(choice: 'EXAMPLE' | 'SCRATCH'): void {
    if (this.busy) return;
    this.busy = true;
    this.failed = false;
    this.guide.start(choice).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({
      next: (status) => {
        this.status = status;
        this.confirmRemove = false;
        this.exampleChanged.emit();
      },
      error: () => (this.failed = true),
    });
  }
}
