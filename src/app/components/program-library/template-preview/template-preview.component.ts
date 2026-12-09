import { Component, EventEmitter, HostListener, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { WorkoutPlan } from '@shared/models/workout.models';
import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { TemplatePreview, templatePreview } from './template-preview';

/**
 * « Voir » a YoCoach template (2026-12-09): its weeks, days and exercises, read only, with « Copier dans mes
 * programmes » at the bottom. Nothing is copied until the coach clicks it.
 */
@Component({
  selector: 'app-template-preview',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule, WriteActionDirective],
  templateUrl: './template-preview.component.html',
  styleUrls: ['./template-preview.component.scss'],
})
export class TemplatePreviewComponent implements OnChanges {
  @Input({ required: true }) plan!: WorkoutPlan;
  /** The copy is being made: the button waits. */
  @Input() copying = false;
  @Output() closed = new EventEmitter<void>();
  @Output() copy = new EventEmitter<void>();

  preview: TemplatePreview = { weeks: [], sessions: 0 };

  ngOnChanges(): void {
    this.preview = templatePreview(this.plan?.workoutDays);
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }
}
