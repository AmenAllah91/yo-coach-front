import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { environment } from '../../../environments/environment';
import {
  LibraryCopiesBanner,
  LibraryCopyClient,
  libraryCopiesBanner,
} from '../../components/program-library/create-workout/library-copies';

/**
 * Plan nutrition de la bibliothèque (2026-12-15) : « Utilisé par Julie, Karim… » comme pour les programmes, chaque nom
 * ouvrant le plan du client. Rien si personne ne l'a ; un serveur sans la liste : l'ancienne phrase générale.
 */
@Component({
  selector: 'app-nutrition-copies',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  template: `
    <p class="np-copies-note np-copies" *ngIf="banner.count" role="note">
      <span aria-hidden="true">ℹ</span>
      {{ (banner.count === 1 ? 'LIBRARY_COPIES_SHORT_ONE' : 'LIBRARY_COPIES_SHORT_MANY') | translate: { count: banner.count } }}
      <a class="np-copies__link" *ngFor="let copy of banner.shown" [routerLink]="copy.link"
         [title]="'LIBRARY_COPIES_OPEN' | translate: { name: copy.name }">{{ copy.name || ('CLIENT' | translate) }}</a>
      <span class="np-copies__more" *ngIf="banner.more">{{ 'LIBRARY_COPIES_MORE' | translate: { count: banner.more } }}</span>
    </p>
    <p class="np-copies-note" *ngIf="unknown" role="note"><span aria-hidden="true">ℹ</span> {{ 'LIBRARY_COPIES_NUTRITION' | translate }}</p>
  `,
  styles: [`
    .np-copies-note { margin: 0 0 14px; padding: 10px 14px; font-size: 13px; border: 1px solid light-dark(#e1e8f0, #33393f);
      border-inline-start: 3px solid #44b4df; border-radius: 8px; background: light-dark(#fff, #1d2125); color: inherit; }
    .np-copies { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .np-copies__link { padding: 2px 10px; border-radius: 999px; background: light-dark(#e8f6fc, #1f3640); color: light-dark(#0b86b8, #5cc4ef);
      font-weight: 600; text-decoration: none; }
    .np-copies__link:hover { text-decoration: underline; }
    .np-copies__more { color: light-dark(#64748b, #a5abb4); }
  `],
})
export class NutritionCopiesComponent implements OnChanges {
  private readonly http = inject(HttpClient);

  /** Le plan de la bibliothèque. */
  @Input() planId: string | null | undefined;
  /** L'éditeur du client : 'clients/create-full-plan', 'clients/create-macro-plan'… */
  @Input() editorPath = 'clients/create-full-plan';

  banner: LibraryCopiesBanner = libraryCopiesBanner([]);
  /** Le serveur ne donne pas encore la liste : on garde la phrase générale. */
  unknown = false;
  private asked: string | null = null;

  ngOnChanges(): void {
    const id = this.planId || null;
    if (id === this.asked) return;
    this.asked = id;
    this.banner = libraryCopiesBanner([]);
    this.unknown = false;
    if (!id) return;
    this.http
      .get<LibraryCopyClient[]>(`${environment.baseApiUrl}/api/meal-plan/${id}/client-copies/clients`, { headers: { 'X-Skip-Loader': 'true' } })
      .subscribe({
        next: (clients) => {
          if (this.asked !== id) return;
          const banner = libraryCopiesBanner(Array.isArray(clients) ? clients : []);
          const base = '/' + this.editorPath.replace(/^\/+/, '');
          banner.shown = banner.shown.map((copy, i) => {
            const client = (clients || []).filter((c) => !!c?.clientId && !!c?.planId)[i];
            return { ...copy, link: [base, client.clientId, 'edit', client.planId] };
          });
          this.banner = banner;
        },
        error: () => {
          if (this.asked === id) this.unknown = true;
        },
      });
  }
}
