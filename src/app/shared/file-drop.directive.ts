import { Directive, EventEmitter, HostBinding, HostListener, Input, Output } from '@angular/core';
import { droppedFile } from '@shared/models/program-file-check';

/**
 * « Déposez votre fichier ici » that really takes the file (audit PDF/Excel 2026-12-23): the browser no longer opens
 * the dropped file in the tab, the zone lights up while a file is over it, and the file goes to the same checks as
 * the file picker (the host gets it in {@link fileDropped}).
 */
@Directive({
  selector: '[appFileDrop]',
  standalone: true,
})
export class FileDropDirective {
  /** No drop while the file is being sent. */
  @Input() fileDropDisabled = false;
  @Output() fileDropped = new EventEmitter<File>();

  @HostBinding('class.is-drag-over') over = false;
  private depth = 0;

  @HostListener('dragenter', ['$event'])
  onEnter(event: DragEvent): void {
    event.preventDefault();
    if (this.fileDropDisabled) return;
    this.depth += 1;
    this.over = true;
  }

  @HostListener('dragover', ['$event'])
  onOver(event: DragEvent): void {
    // Without this the browser opens the file instead of dropping it here.
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.fileDropDisabled ? 'none' : 'copy';
  }

  @HostListener('dragleave', ['$event'])
  onLeave(event: DragEvent): void {
    event.preventDefault();
    this.depth = Math.max(0, this.depth - 1);
    if (!this.depth) this.over = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.depth = 0;
    this.over = false;
    if (this.fileDropDisabled) return;
    const file = droppedFile(event);
    if (file) this.fileDropped.emit(file);
  }
}
