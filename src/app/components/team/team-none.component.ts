import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../config/auth.service';
import { UsersService } from '../../service/users.service';
import { ToastService } from '../../service/toast.service';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';

/**
 * Team of coaches (TEAM-10): an assistant without coach account of his own and without any team left.
 * Audit équipe 2026-12-28: he can also delete his account here (DELETE /api/users/me, the account itself; no team
 * space is open on this page), as from « Mon compte » in a team.
 */
@Component({
  selector: 'app-team-none',
  standalone: true,
  imports: [CommonModule, TranslateModule, DeleteDialogComponent],
  template: `<main class="team-none" role="alert"><section>
      <h1>{{ 'COACH_TEAM_NONE_TITLE' | translate }}</h1>
      <p>{{ 'COACH_TEAM_NONE_TEXT' | translate }}</p>
      <button type="button" (click)="logout()">{{ 'ACCOUNT_ACCESS_LOGOUT' | translate }}</button>
      <button type="button" class="team-none__delete" [disabled]="deleting" (click)="askDelete = true">
        {{ (deleting ? 'DELETING' : 'DELETE_ACCOUNT') | translate }}
      </button>
    </section></main>
    <app-delete-dialog
      *ngIf="askDelete"
      [title]="'DELETE_ACCOUNT_MODAL_TITLE' | translate"
      [text]="'DELETE_ACCOUNT_MODAL_DESCRIPTION' | translate"
      [warning]="'DELETE_ACCOUNT_MODAL_WARNING' | translate"
      [confirmLabel]="'DELETE_ACCOUNT' | translate"
      [busy]="deleting"
      (confirmed)="deleteAccount()"
      (cancelled)="askDelete = deleting"
    ></app-delete-dialog>`,
  styles: [`.team-none{min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#f8fafc,#10192a);color:light-dark(#020c20,#e9eff9)}
    section{max-width:520px;text-align:center;background:light-dark(white,#121e32);border:1px solid light-dark(#e2e8f0,#24344c);border-radius:16px;padding:40px 28px}
    h1{font-size:24px;margin-bottom:16px}p{color:light-dark(#64748b,#a5abb4);line-height:1.7}
    button{border:0;background:#020c20;color:white;border-radius:8px;padding:12px 18px;margin-top:16px;cursor:pointer}
    button:focus-visible{outline:2px solid #0ea5e9;outline-offset:3px}
    .team-none__delete{display:block;margin:14px auto 0;padding:6px 10px;background:transparent;color:light-dark(#e11d48,#ff7e86);font-size:14px}
    .team-none__delete:disabled{opacity:.55;cursor:not-allowed}
    @media (max-width:420px){.team-none{padding:16px}section{padding:32px 20px}h1{font-size:21px}}`],
})
export class TeamNoneComponent {
  private readonly users = inject(UsersService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  askDelete = false;
  deleting = false;

  constructor(private auth: AuthService) {}

  logout(): void {
    this.auth.logout();
  }

  deleteAccount(): void {
    if (this.deleting) return;
    this.deleting = true;
    this.users.deleteMyAccount().subscribe({
      next: () => this.auth.logout(),
      error: () => {
        this.deleting = false;
        this.askDelete = false;
        this.toast.error(this.translate.instant('COACH_TEAM_ACCOUNT_DELETE_ERROR'));
      },
    });
  }
}
