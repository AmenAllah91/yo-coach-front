import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AccountAccessService } from '../../service/account-access.service';
import { AuthService } from '../../config/auth.service';
import { TeamSpaceService } from '../../service/team-space.service';
import { TeamAccountComponent } from '../team/team-account.component';

/**
 * Équipe 2026-12-29: in a team space the access checked is the head coach's (the server works as him). An assistant was
 * told « Votre compte est bloqué » when it was the head coach's account: he is now told that this space is unavailable
 * for now, and offered « Mon compte » (his own account, inside this page: the others are closed) and the other spaces.
 */
@Component({selector:'app-account-unavailable',standalone:true,imports:[CommonModule,TranslateModule,TeamAccountComponent],
  template:`<ng-container *ngIf="access.state$ | async as state">
    <main class="account-unavailable account-unavailable--account" *ngIf="showAccount; else notice">
      @defer { <app-team-account [embedded]="true" (back)="showAccount = false"></app-team-account> }
    </main>
    <ng-template #notice><main class="account-unavailable" role="alert">
    <section><div class="lock" aria-hidden="true">&#128274;</div>
      <ng-container *ngIf="headCoachSpace(state.status); else ownAccount">
        <h1>{{ 'COACH_TEAM_SPACE_UNAVAILABLE_TITLE' | translate:{ name: ownerName } }}</h1>
        <p>{{ 'COACH_TEAM_SPACE_UNAVAILABLE_TEXT' | translate }}</p>
      </ng-container>
      <ng-template #ownAccount>
        <h1>{{ ('ACCOUNT_ACCESS_' + state.status + '_TITLE') | translate }}</h1>
        <p>{{ ('ACCOUNT_ACCESS_' + state.status + '_MESSAGE') | translate }}</p>
        <p class="reason" *ngIf="state.status === 'BLOCKED' && reasons.includes(state.reason || '')">{{ 'COACH_BLOCK_REASON' | translate }}: {{ ('COACH_REASON_' + state.reason) | translate }}</p>
      </ng-template>
      <div><button type="button" (click)="retry()" [disabled]="checking">{{ (checking ? 'ACCOUNT_ACCESS_CHECKING_TITLE' : 'ACCOUNT_ACCESS_RECHECK') | translate }}</button>
      <ng-container *ngIf="teamSpace.isTeamSpace()">
        <button type="button" class="secondary" (click)="showAccount = true">{{ 'COACH_TEAM_ACCOUNT_MENU' | translate }}</button>
        <button type="button" class="secondary" *ngIf="otherSpace !== undefined" (click)="openOtherSpace()">{{ 'COACH_TEAM_OTHER_SPACE' | translate }}</button>
      </ng-container>
      <button type="button" class="secondary" (click)="logout()">{{ 'ACCOUNT_ACCESS_LOGOUT' | translate }}</button></div>
    </section></main></ng-template>
  </ng-container>`,
  styles:[`.account-unavailable{min-height:100vh;display:grid;place-items:center;padding:24px;background:light-dark(#f8fafc, #10192a);color:light-dark(#020c20, #e9eff9)}.account-unavailable--account{display:block;padding:24px 16px}section{max-width:540px;text-align:center;background:light-dark(white, #121e32);border:1px solid light-dark(#e2e8f0, #24344c);border-radius:16px;padding:40px 28px}.lock{font-size:36px;margin-bottom:20px}h1{font-size:25px;margin-bottom:18px}p{color:light-dark(#64748b, #a5abb4);line-height:1.7}.reason{background:light-dark(#fff8e6, #372c0c);padding:12px;border-radius:8px}button{border:0;background:#020c20;color:white;border-radius:8px;padding:12px 18px;margin:16px 4px 0;cursor:pointer}.secondary{background:light-dark(#eef2f7, #0e1625);color:light-dark(#334155, #d1d7e0)}button:disabled{opacity:.5}button:focus-visible{outline:2px solid #0ea5e9;outline-offset:3px}`]})
export class AccountUnavailableComponent implements OnInit {
  checking=false;
  /** « Mon compte » of an assistant, shown in this page (Équipe 2026-12-29). */
  showAccount=false;
  readonly reasons=['MANUAL_ADMIN_BLOCK','SUBSCRIPTION_EXPIRED','PAYMENT_PROBLEM','OTHER'];
  readonly teamSpace=inject(TeamSpaceService);
  constructor(public access:AccountAccessService,private auth:AuthService,private router:Router) {}
  ngOnInit() { if(this.access.state$.value.status === 'ACTIVE') {this.access.state$.next({status:'CHECKING'});void this.retry();} }
  async retry() { if(this.checking)return; this.checking=true; try { if(await this.access.refresh()) await this.router.navigateByUrl('/coach-dashboard'); } finally {this.checking=false;} }
  logout() { this.auth.logout(); }

  /** Blocked or closed while working in a head coach's space: it is his account, not the assistant's. */
  headCoachSpace(status: string): boolean {
    return this.teamSpace.isTeamSpace() && (status === 'BLOCKED' || status === 'DISABLED');
  }

  get ownerName(): string {
    return this.teamSpace.active()?.ownerName || '…';
  }

  /** The space offered instead: one's own, else another team; undefined when there is none. */
  get otherSpace(): string | null | undefined {
    const me = this.teamSpace.me();
    const current = this.teamSpace.ownerId();
    if (!me || !current) return undefined;
    if (me.ownSpace) return null;
    return me.teams.find((team) => team.ownerId !== current)?.ownerId;
  }

  openOtherSpace(): void {
    const space = this.otherSpace;
    if (space !== undefined) this.teamSpace.open(space, '/');
  }
}
