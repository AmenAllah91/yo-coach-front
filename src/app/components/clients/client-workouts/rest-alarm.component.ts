import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Fin du repos du mode guidé, pour le client qui a posé l'écran plus loin (comme dans l'appli mobile) : tout l'écran
 * passe au rouge et pulse, un cadre blanc clignote, un grand réveil ⏰ sonne, « C'est reparti ! 💪 » et la série qui
 * vient. Elle reste jusqu'à ce que le client touche ou clique n'importe où (pas de bouton à viser avec des mains moites).
 */
@Component({
  selector: 'app-rest-alarm',
  standalone: true,
  template: `
    <div class="wp-alarm" role="alertdialog" aria-modal="true" aria-live="assertive" [attr.aria-label]="label" (click)="dismiss.emit()">
      <div class="wp-alarm__content">
        <span class="wp-alarm__clock" aria-hidden="true"><span>⏰</span></span>
        <p class="wp-alarm__kicker">{{ t('REST’S OVER!', 'REPOS TERMINÉ !') }}</p>
        <h2 class="wp-alarm__title">{{ t('Back to it!', 'C’est reparti !') }} <span aria-hidden="true">💪</span></h2>
        <p class="wp-alarm__next">{{ next }}</p>
      </div>
      <p class="wp-alarm__hint"><span aria-hidden="true">👆</span> {{ t('Tap or click to continue', 'Touchez ou cliquez pour continuer') }}</p>
    </div>
  `,
  styleUrl: './rest-alarm.component.scss',
})
export class RestAlarmComponent {
  @Input() fr = false;
  /** « Série 2 sur 3 · Squat ». */
  @Input() next = '';
  @Output() dismiss = new EventEmitter<void>();

  t(en: string, fr: string): string { return this.fr ? fr : en; }

  get label(): string { return `${this.t('Rest’s over! Back to it!', 'Repos terminé ! C’est reparti !')} ${this.next}`; }
}
