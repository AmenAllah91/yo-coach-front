import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { TeamLibraryService } from 'app/service/team-library.service';

/** « Les miens » above a library list (2026-12-24): only what the person made. Shown when a team shares the library. */
@Component({
  selector: 'app-mine-filter',
  standalone: true,
  imports: [CommonModule, FeatherModule, TranslateModule],
  template: `
    <button type="button" class="mine-filter" *ngIf="library.shared()" [class.active]="mine" [attr.aria-pressed]="mine"
            (click)="mineChange.emit(!mine)">
      <i-feather name="user" aria-hidden="true"></i-feather>{{ 'TEAM_LIBRARY.MINE' | translate }}
    </button>
  `,
  styles: [`
    :host { display: contents; }
    .mine-filter { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 14px; border-radius: 10px;
      border: 1px solid light-dark(#e2e8f0, #34393f); background: light-dark(#fff, #1d2125); color: light-dark(#475569, #bfc5ce);
      font-size: 13px; font-weight: 700; white-space: nowrap; cursor: pointer; flex-shrink: 0; }
    .mine-filter ::ng-deep svg { width: 16px; height: 16px; }
    .mine-filter.active { border-color: light-dark(#bae6fd, #254d60); background: light-dark(#eaf8ff, #1a323c); color: light-dark(#0369a1, #29b1f6); }
    .mine-filter:focus-visible { outline: 2px solid #18abe9; outline-offset: 2px; }
  `],
})
export class MineFilterComponent implements OnInit {
  @Input() mine = false;
  @Output() mineChange = new EventEmitter<boolean>();
  readonly library = inject(TeamLibraryService);

  ngOnInit(): void {
    this.library.load();
  }
}
