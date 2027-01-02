import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../config/auth.service';
import { APP_STORE_URL, PLAY_STORE_URL } from '../../config/app-store-links';
import { TeamApiService, TeamInvitationView } from '../../service/team-api.service';
import { TeamSpaceService } from '../../service/team-space.service';

type Step = 'loading' | 'form' | 'login' | 'accept' | 'done' | 'joined' | 'expired' | 'used' | 'notFound' | 'client' | 'mismatch';
/** « Demander un nouveau lien » (expired link): not asked yet, on its way, sent, refused (429) or failed. */
type AskState = 'idle' | 'sending' | 'sent' | 'tooMany' | 'failed';

/**
 * Team of coaches (TEAM-09): the page of the invitation link `/team/join?token=…`. Without account the person
 * creates one here; with a coach account he signs in, comes back here and accepts.
 */
@Component({
  selector: 'app-team-join',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  template: `<main class="team-join"><section>
    <ng-container [ngSwitch]="step">
      <p *ngSwitchCase="'loading'" class="muted">…</p>

      <ng-container *ngSwitchCase="'form'">
        <h1>{{ 'COACH_TEAM_JOIN_TITLE' | translate:{ name: owner } }}</h1>
        <p class="muted">{{ 'COACH_TEAM_JOIN_INTRO' | translate }}</p>
        <form (ngSubmit)="create()" #f="ngForm">
          <label>{{ 'COACH_TEAM_FIELD_EMAIL' | translate }}<input [value]="invitation?.email" disabled></label>
          <label>{{ 'COACH_TEAM_FIELD_FIRST_NAME' | translate }}<input name="firstName" [(ngModel)]="firstName" required maxlength="100"></label>
          <label>{{ 'COACH_TEAM_FIELD_LAST_NAME' | translate }}<input name="lastName" [(ngModel)]="lastName" required maxlength="100"></label>
          <label>{{ 'COACH_TEAM_JOIN_PASSWORD' | translate }}<input name="password" type="password" [(ngModel)]="password" required minlength="12" maxlength="128" autocomplete="new-password"></label>
          <p class="error" *ngIf="error">{{ error | translate }}</p>
          <button type="submit" [disabled]="busy || f.invalid">{{ 'COACH_TEAM_JOIN_CREATE' | translate }}</button>
        </form>
      </ng-container>

      <ng-container *ngSwitchCase="'login'">
        <h1>{{ 'COACH_TEAM_JOIN_TITLE' | translate:{ name: owner } }}</h1>
        <p>{{ 'COACH_TEAM_JOIN_HAS_ACCOUNT' | translate }}</p>
        <button type="button" (click)="signIn()">{{ 'COACH_TEAM_JOIN_LOGIN' | translate }}</button>
      </ng-container>

      <ng-container *ngSwitchCase="'accept'">
        <h1>{{ 'COACH_TEAM_JOIN_TITLE' | translate:{ name: owner } }}</h1>
        <p class="error" *ngIf="error">{{ error | translate }}</p>
        <button type="button" (click)="accept()" [disabled]="busy">{{ 'COACH_TEAM_JOIN_ACCEPT' | translate }}</button>
      </ng-container>

      <ng-container *ngSwitchCase="'mismatch'">
        <h1>{{ 'COACH_TEAM_JOIN_TITLE' | translate:{ name: owner } }}</h1>
        <p class="error">{{ 'COACH_TEAM_JOIN_MISMATCH' | translate:{ email: invitation?.email } }}</p>
        <button type="button" (click)="logout()">{{ 'ACCOUNT_ACCESS_LOGOUT' | translate }}</button>
      </ng-container>

      <ng-container *ngSwitchCase="'done'">
        <h1>{{ 'COACH_TEAM_JOIN_DONE_TITLE' | translate }}</h1>
        <p>{{ 'COACH_TEAM_JOIN_DONE_EMAIL' | translate:{ email: invitation?.email } }}</p>
        <button type="button" (click)="signIn('/')">{{ 'COACH_TEAM_JOIN_DONE_WEB' | translate }}</button>
        <p class="muted stores-title">{{ 'COACH_TEAM_JOIN_DONE_STORES' | translate }}</p>
        <div class="stores" *ngIf="appStoreUrl || playStoreUrl; else search">
          <a *ngIf="appStoreUrl" [href]="appStoreUrl" target="_blank" rel="noopener">App Store</a>
          <a *ngIf="playStoreUrl" [href]="playStoreUrl" target="_blank" rel="noopener">Google Play</a>
        </div>
        <ng-template #search><p class="muted">{{ 'COACH_TEAM_JOIN_STORES_SEARCH' | translate }}</p></ng-template>
      </ng-container>

      <ng-container *ngSwitchCase="'joined'">
        <h1>{{ 'COACH_TEAM_JOIN_DONE_TITLE' | translate }}</h1>
        <button type="button" (click)="openSpace()">{{ 'COACH_TEAM_JOIN_OPEN_SPACE' | translate }}</button>
      </ng-container>

      <!-- Équipe 2026-12-29: an expired link asks the head coach for a new one (he gets an e-mail). -->
      <ng-container *ngSwitchCase="'expired'">
        <p class="error">{{ 'COACH_TEAM_JOIN_EXPIRED' | translate }}</p>
        <p class="sent" *ngIf="askState === 'sent'; else askButton" role="status">{{ 'COACH_TEAM_JOIN_ASK_AGAIN_SENT' | translate:{ name: owner } }}</p>
        <ng-template #askButton>
          <p class="error" *ngIf="askState === 'tooMany' || askState === 'failed'" role="alert">
            {{ (askState === 'tooMany' ? 'COACH_TEAM_JOIN_ASK_AGAIN_TOO_MANY' : 'COACH_TEAM_JOIN_ASK_AGAIN_FAILED') | translate }}
          </p>
          <button type="button" (click)="askAgain()" [disabled]="askState === 'sending'">{{ 'COACH_TEAM_JOIN_ASK_AGAIN' | translate }}</button>
        </ng-template>
      </ng-container>
      <p *ngSwitchCase="'used'" class="error">{{ 'COACH_TEAM_JOIN_USED' | translate }}</p>
      <p *ngSwitchCase="'notFound'" class="error">{{ 'COACH_TEAM_JOIN_NOT_FOUND' | translate }}</p>
      <ng-container *ngSwitchCase="'client'">
        <p class="error">{{ 'COACH_TEAM_JOIN_CLIENT' | translate }}</p>
        <p class="muted">{{ 'COACH_TEAM_JOIN_GMAIL_TIP' | translate }}</p>
      </ng-container>
    </ng-container>
  </section></main>`,
  styles: [`.team-join{min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#f8fafc,#10192a);color:light-dark(#020c20,#e9eff9)}
    section{width:100%;max-width:480px;background:light-dark(white,#121e32);border:1px solid light-dark(#e2e8f0,#24344c);border-radius:16px;padding:36px 28px}
    h1{font-size:22px;margin-bottom:12px}.muted{color:light-dark(#64748b,#a5abb4);line-height:1.6}
    form{display:grid;gap:14px;margin-top:18px}label{display:grid;gap:6px;font-size:14px;font-weight:500}
    input{border:1px solid light-dark(#cbd5e1,#273d62);border-radius:8px;padding:10px 12px;font-size:15px;background:light-dark(white,#0e1625);color:inherit}
    button{border:0;background:#020c20;color:white;border-radius:8px;padding:12px 18px;margin-top:8px;cursor:pointer;font-weight:600}
    button:disabled{opacity:.5}button:focus-visible,a:focus-visible{outline:2px solid #0ea5e9;outline-offset:3px}
    .error{color:#b42318;line-height:1.6}.sent{color:light-dark(#067647,#6ce9a6);line-height:1.6;margin-top:12px}.stores{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px}.stores-title{margin-top:22px}
    .stores a{border:1px solid light-dark(#cbd5e1,#273d62);border-radius:8px;padding:10px 14px;color:inherit;text-decoration:none;font-weight:600}
    @media (max-width:420px){.team-join{padding:16px}section{padding:28px 20px}h1{font-size:20px}}`],
})
export class TeamJoinComponent implements OnInit {
  step: Step = 'loading';
  invitation: TeamInvitationView | null = null;
  firstName = '';
  lastName = '';
  password = '';
  error = '';
  busy = false;
  askState: AskState = 'idle';
  private token = '';
  private ownerId: string | null = null;
  readonly appStoreUrl = APP_STORE_URL;
  readonly playStoreUrl = PLAY_STORE_URL;

  constructor(private route: ActivatedRoute, private api: TeamApiService, private auth: AuthService,
              private space: TeamSpaceService) {}

  get owner(): string {
    return this.invitation?.ownerName || 'YoCoach';
  }

  async ngOnInit(): Promise<void> {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!this.token) {
      this.step = 'notFound';
      return;
    }
    try {
      this.invitation = await firstValueFrom(this.api.viewInvitation(this.token));
    } catch {
      this.step = 'notFound';
      return;
    }
    this.firstName = this.invitation.firstName ?? '';
    this.lastName = this.invitation.lastName ?? '';
    if (this.invitation.state === 'EXPIRED') this.step = 'expired';
    else if (this.invitation.state === 'USED') this.step = 'used';
    else if (this.auth.isLoggedIn()) this.step = 'accept';
    else this.step = this.invitation.accountExists ? 'login' : 'form';
  }

  async create(): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.api.acceptWithNewAccount(this.token, {
        firstName: this.firstName.trim(), lastName: this.lastName.trim(), password: this.password,
      }));
      this.step = 'done';
    } catch (failure: any) {
      this.handle(failure?.error?.code);
    } finally {
      this.busy = false;
    }
  }

  async accept(): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      const member = await firstValueFrom(this.api.acceptSignedIn(this.token));
      this.ownerId = member.ownerId ?? null;
      this.step = 'joined';
    } catch (failure: any) {
      this.handle(failure?.error?.code);
    } finally {
      this.busy = false;
    }
  }

  /**
   * Équipe 2026-12-29: the link has expired; the head coach gets an e-mail asking him to send the invitation again.
   * An unknown link (404) shows « not valid »; too many requests (429) and other failures say so, the button stays.
   */
  async askAgain(): Promise<void> {
    if (!this.token || this.askState === 'sending' || this.askState === 'sent') return;
    this.askState = 'sending';
    try {
      await firstValueFrom(this.api.askAgain(this.token));
      this.askState = 'sent';
    } catch (failure: any) {
      if (failure?.status === 404) {
        this.askState = 'idle';
        this.step = 'notFound';
      } else {
        this.askState = failure?.status === 429 ? 'tooMany' : 'failed';
      }
    }
  }

  /** Signs in, then comes back to this page to accept. */
  signIn(path?: string): void {
    const back = path ? window.location.origin + path : window.location.href;
    void this.auth.login(back, this.invitation?.email);
  }

  logout(): void {
    this.auth.logout();
  }

  /** The new team's space; the team guard opens it when the account has no space of its own. */
  openSpace(): void {
    TeamSpaceService.clear();
    this.space.open(this.ownerId, '/clients');
  }

  private handle(code: string | undefined): void {
    switch (code) {
      case 'TEAM_INVITATION_EXPIRED': this.step = 'expired'; break;
      case 'TEAM_INVITATION_USED': case 'TEAM_MEMBER_EXISTS': this.step = 'used'; break;
      case 'TEAM_INVITATION_NOT_FOUND': this.step = 'notFound'; break;
      case 'TEAM_EMAIL_IS_CLIENT': this.step = 'client'; break;
      case 'TEAM_LOGIN_REQUIRED': this.step = 'login'; break;
      case 'TEAM_EMAIL_MISMATCH': this.step = 'mismatch'; break;
      default: this.error = 'COACH_TEAM_ERR_GENERIC';
    }
  }
}
