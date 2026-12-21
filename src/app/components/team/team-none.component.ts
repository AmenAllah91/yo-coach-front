import { Component } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../config/auth.service';

/** Team of coaches (TEAM-10): an assistant without coach account of his own and without any team left. */
@Component({
  selector: 'app-team-none',
  standalone: true,
  imports: [TranslateModule],
  template: `<main class="team-none" role="alert"><section>
      <h1>{{ 'COACH_TEAM_NONE_TITLE' | translate }}</h1>
      <p>{{ 'COACH_TEAM_NONE_TEXT' | translate }}</p>
      <button type="button" (click)="logout()">{{ 'ACCOUNT_ACCESS_LOGOUT' | translate }}</button>
    </section></main>`,
  styles: [`.team-none{min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#f8fafc,#171a1f);color:light-dark(#020c20,#e9eff9)}
    section{max-width:520px;text-align:center;background:light-dark(white,#1d2125);border:1px solid light-dark(#e2e8f0,#34393f);border-radius:16px;padding:40px 28px}
    h1{font-size:24px;margin-bottom:16px}p{color:light-dark(#64748b,#a5abb4);line-height:1.7}
    button{border:0;background:#020c20;color:white;border-radius:8px;padding:12px 18px;margin-top:16px;cursor:pointer}
    button:focus-visible{outline:2px solid #0ea5e9;outline-offset:3px}
    @media (max-width:420px){.team-none{padding:16px}section{padding:32px 20px}h1{font-size:21px}}`],
})
export class TeamNoneComponent {
  constructor(private auth: AuthService) {}

  logout(): void {
    this.auth.logout();
  }
}
