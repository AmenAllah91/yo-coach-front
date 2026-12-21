import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subscription } from 'rxjs';
import { Exercise } from '@shared/models/exercice.models';
import { ExerciseInfo, exerciseInfoOf, libraryIdOf, mergeLibraryInfo, youTubeIdOf } from './exercise-info';
import { ExerciseService } from 'app/service/exercise.service';
import { DocumentService } from 'app/service/document.service';
import { YoFallbackDirective } from 'app/shared/yo-fallback.directive';

/**
 * Fiche d'un exercice, ouverte en cliquant sur son nom dans l'éditeur de séances :
 * nom, vidéo (lue ici), type, muscle, matériel et description de la bibliothèque d'exercices.
 */
@Component({
  selector: 'app-exercise-info-modal',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule, YoFallbackDirective],
  templateUrl: './exercise-info-modal.component.html',
  styleUrls: ['./exercise-info-modal.component.scss'],
})
export class ExerciseInfoModalComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() exercise: Exercise | null = null;
  @Output() closed = new EventEmitter<void>();
  @ViewChild('closeBtn') private closeBtn?: ElementRef<HTMLButtonElement>;

  private exercises = inject(ExerciseService);
  private documents = inject(DocumentService);
  private sanitizer = inject(DomSanitizer);
  private translate = inject(TranslateService);

  info: ExerciseInfo = exerciseInfoOf(null);
  /** Lien lisible de la vidéo envoyée (fichier) ; '' tant qu'il n'est pas prêt. */
  videoSrc = '';
  videoFailed = false;
  youTubeUrl: SafeResourceUrl | null = null;

  private libSub?: Subscription;
  private videoSub?: Subscription;
  private shownVideo = '';

  ngOnChanges(): void {
    this.libSub?.unsubscribe();
    this.info = exerciseInfoOf(this.exercise);
    this.showVideo();
    const id = libraryIdOf(this.exercise);
    if (!id) return;
    // La bibliothèque peut avoir été complétée depuis l'ajout dans le programme : sa fiche à jour, sans écran de chargement.
    this.libSub = this.exercises.getExerciseById(id, true).subscribe({
      next: (lib) => {
        this.info = mergeLibraryInfo(this.info, lib as any);
        this.showVideo();
      },
      error: () => {},
    });
  }

  /** Le clavier arrive dans la fiche (Échap ou Entrée la ferment) ; au départ, il revient où il était. */
  private before: HTMLElement | null = null;
  ngAfterViewInit(): void {
    this.before = document.activeElement as HTMLElement | null;
    this.closeBtn?.nativeElement.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    this.before?.focus?.({ preventScroll: true });
    this.libSub?.unsubscribe();
    this.videoSub?.unsubscribe();
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }

  get thumbnail(): string {
    if (this.info.imageUrl) return this.documents.freshUrl(this.info.imageUrl);
    const yt = youTubeIdOf(this.info.videoLink);
    return yt ? `https://img.youtube.com/vi/${yt}/hqdefault.jpg` : '';
  }

  /** « Force », « Poitrine », « Haltère »… ; une valeur sans texte traduit s'affiche telle quelle, lisible. */
  label(kind: 'TYPE' | 'MUSCLE' | 'EQUIPMENT', value: string): string {
    if (!value) return '';
    const key = `EXERCISE_${kind}_${value}`;
    const shown = this.translate.instant(key);
    return shown && shown !== key ? shown : value.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
  }

  private showVideo(): void {
    const link = this.info.videoLink;
    if (link === this.shownVideo) return;
    this.shownVideo = link;
    this.videoSub?.unsubscribe();
    this.videoSrc = '';
    this.videoFailed = false;
    this.youTubeUrl = null;
    if (!link) return;
    const yt = youTubeIdOf(link);
    if (yt) {
      this.youTubeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${yt}?playsinline=1&rel=0`);
      return;
    }
    // Vidéo envoyée sur notre serveur : un lien valable maintenant, demandé une fois (la lecture ne recommence pas).
    this.videoSub = this.documents.playableUrl(link).subscribe((url) => (this.videoSrc = url));
  }
}
