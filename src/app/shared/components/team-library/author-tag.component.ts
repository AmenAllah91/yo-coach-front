import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { TeamLibraryItem, TeamLibraryService } from 'app/service/team-library.service';

/** « Créé par Sami » under the name of a model made by somebody else of the team (2026-12-24); nothing otherwise. */
@Component({
  selector: 'app-author-tag',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `<span class="author-tag" *ngIf="library.authorName(item) as name">{{ 'TEAM_LIBRARY.CREATED_BY' | translate: { name } }}</span>`,
  styles: [`
    :host { display: contents; }
    .author-tag { display: inline-block; font-size: 12px; line-height: 1.4; font-weight: 500; color: light-dark(#64748b, #a3abb2); }
  `],
})
export class AuthorTagComponent implements OnInit {
  @Input() item: TeamLibraryItem | null | undefined;
  readonly library = inject(TeamLibraryService);

  ngOnInit(): void {
    this.library.load();
  }
}
