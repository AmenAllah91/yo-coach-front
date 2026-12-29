import { Component, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { ProgramOverview } from '@shared/models/program-schedule';
import { CLIENT_OBJECTIVES, clientObjectives, clientObjectivesLabel } from '../../../models/client-objective';
import { CLIENT_SECTIONS, ClientProfileSaved, ClientSection, ClientSheet, ClientSheetService } from 'app/service/client-sheet.service';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { SignupAnswers } from '../../forms/services/submissions-api.service';
import { SignupAnswersComponent } from '../profil-client/signup-answers/signup-answers.component';
import { displayFullName } from '@shared/models/display-name';
import { arLocaleOr, enOrAr, rangeArrow } from '@shared/i18n/app-lang';

export type ClientHeaderStatus = 'ACTIVE' | 'ARCHIVED';

interface ProfileRow {
  icon: string;
  label: string;
  value: string;
  hint?: string;
  copy?: boolean;
  href?: string;
}

/**
 * Everything the coach should know about the client, out of the header: contact, personal details, goals and
 * follow-up. A panel on the right on a computer, a full-height sheet on a phone (the mobile app shows the same).
 */
@Component({
  selector: 'app-client-profile-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, SignupAnswersComponent],
  template: `
    <div class="cpp-backdrop" (click)="closed.emit()">
      <aside class="cpp" role="dialog" aria-modal="true" [attr.aria-label]="t('Profil du client', 'Client profile')" (click)="$event.stopPropagation()">
        <header class="cpp__bar">
          <span>{{ t('Profil du client', 'Client profile') }}</span>
          <button type="button" class="cpp__close" [attr.aria-label]="t('Fermer', 'Close')" (click)="closed.emit()">
            <i-feather name="x"></i-feather>
          </button>
        </header>

        <div class="cpp__body">
          <section class="cpp__hero">
            <span class="cpp__avatar" [attr.data-status]="status">
              <img *ngIf="photo && !photoFailed; else initialsTpl" [src]="photo" [alt]="name" (error)="photoFailed = true" />
              <ng-template #initialsTpl>{{ initials }}</ng-template>
            </span>
            <h2><span class="cpp__name">{{ name }}</span><span class="cpp-status" [attr.data-status]="status"><i></i>{{ statusLabel }}</span></h2>
            <!-- Fiche client lot B (2026-12-29): the day the client joined this coach, else the account's creation. -->
            <p class="cpp__meta" *ngIf="followedSince || clientSince">
              <span *ngIf="followedSince; else sinceAccount">{{ t('Suivi depuis le', 'Coached since') }} {{ followedSince }}</span>
              <ng-template #sinceAccount><span>{{ t('Client depuis', 'Client since') }} {{ clientSince }}</span></ng-template>
            </p>
            <!-- A former client (2026-12-24): the server sends the name and what was kept only. -->
            <p class="cpp__limited" *ngIf="limited">{{ limitedNote }}</p>
            <div class="cpp__actions">
              <button type="button" class="cpp-btn cpp-btn--dark" (click)="message.emit()">
                <i-feather name="message-circle"></i-feather>{{ t('Message', 'Message') }}
              </button>
              <a *ngIf="email" class="cpp-btn" [href]="'mailto:' + email">
                <i-feather name="mail"></i-feather>{{ t('E-mail', 'Email') }}
              </a>
              <a *ngIf="phone" class="cpp-btn" [href]="'tel:' + phone">
                <i-feather name="phone"></i-feather>{{ t('Appeler', 'Call') }}
              </a>
              <button *ngIf="canEdit && !editing" type="button" class="cpp-btn" (click)="startEdit()">
                <i-feather name="edit-2"></i-feather>{{ t('Modifier', 'Edit') }}
              </button>
            </div>
          </section>

          <!-- Fiche client lot B (2026-12-29): the coach corrects what the client typed at signup. -->
          <form *ngIf="editing" class="cpp-edit" (ngSubmit)="save()">
            <h3>{{ t('Modifier le profil', 'Edit profile') }}</h3>
            <p class="cpp-edit__hint">{{ t('Le client voit aussi ces changements dans son profil.', 'The client also sees these changes in their profile.') }}</p>
            <label class="cpp-field">
              <span>{{ t('Poids cible', 'Target weight') }} ({{ weightUnit }})</span>
              <input type="number" name="targetWeight" inputmode="decimal" step="0.1" min="1" [(ngModel)]="form.targetWeight" />
            </label>
            <fieldset class="cpp-field">
              <legend>{{ t('Objectifs', 'Goals') }}</legend>
              <div class="cpp-chips">
                <label *ngFor="let goal of goals" class="cpp-chip" [class.is-on]="form.goals.includes(goal.code)">
                  <input type="checkbox" [name]="'goal-' + goal.code" [checked]="form.goals.includes(goal.code)" (change)="toggleGoal(goal.code)" />
                  {{ fr ? goal.fr : enOrArText(goal.en) }}
                </label>
              </div>
            </fieldset>
            <label class="cpp-field">
              <span>{{ t('Téléphone', 'Phone') }}</span>
              <input type="tel" name="phoneNumber" maxlength="30" autocomplete="off" [(ngModel)]="form.phone" />
            </label>
            <label class="cpp-field">
              <span>{{ t('Date de naissance', 'Date of birth') }}</span>
              <input type="date" name="birthDate" [max]="maxBirthDate" [(ngModel)]="form.birthDate" />
            </label>
            <!-- Inscription du client (2026-12-29): the height, optional (calories, BMI). -->
            <label class="cpp-field">
              <span>{{ t('Taille', 'Height') }} (cm)</span>
              <input type="number" name="heightCm" inputmode="numeric" step="1" min="100" max="250" [(ngModel)]="form.heightCm" />
            </label>
            <p class="cpp-edit__error" *ngIf="saveError" role="alert">{{ saveError }}</p>
            <div class="cpp-edit__bar">
              <button type="button" class="cpp-btn" (click)="editing = false">{{ t('Annuler', 'Cancel') }}</button>
              <button type="submit" class="cpp-btn cpp-btn--dark" [disabled]="saving">{{ t('Enregistrer', 'Save') }}</button>
            </div>
          </form>

          <section class="cpp__weights" *ngIf="startWeight !== '--' || currentWeight !== '--' || goalWeight !== '--'">
            <div *ngIf="!limited || startWeight !== '--'"><small>{{ t('Départ', 'Start') }}</small><strong>{{ startWeight }}</strong></div>
            <div class="is-now" *ngIf="!limited || currentWeight !== '--'"><small>{{ t('Actuel', 'Current') }}</small><strong>{{ currentWeight }}</strong></div>
            <div *ngIf="!limited || goalWeight !== '--'"><small>{{ t('Cible', 'Goal') }}</small><strong>{{ goalWeight }}</strong></div>
          </section>

          <section *ngFor="let group of shownGroups" class="cpp-group">
            <h3>{{ group.title }}</h3>
            <div class="cpp-card">
              <div *ngFor="let row of group.rows" class="cpp-row" [class.is-empty]="!row.value">
                <span class="cpp-row__icon"><i-feather [name]="row.icon"></i-feather></span>
                <span class="cpp-row__label">{{ row.label }}</span>
                <span class="cpp-row__value">
                  <ng-container *ngIf="row.value; else emptyTpl">
                    <a *ngIf="row.href; else plainTpl" [href]="row.href">{{ row.value }}</a>
                    <ng-template #plainTpl>{{ row.value }}</ng-template>
                    <small *ngIf="row.hint">{{ row.hint }}</small>
                  </ng-container>
                  <ng-template #emptyTpl>{{ t('Non renseigné', 'Not provided') }}</ng-template>
                </span>
                <button
                  *ngIf="row.copy && row.value"
                  type="button"
                  class="cpp-row__copy"
                  [class.is-done]="copied === row.label"
                  [attr.aria-label]="t('Copier', 'Copy') + ' ' + row.label"
                  [title]="copied === row.label ? t('Copié', 'Copied') : t('Copier', 'Copy')"
                  (click)="copy(row)"
                >
                  <i-feather [name]="copied === row.label ? 'check' : 'copy'"></i-feather>
                </button>
              </div>
            </div>
          </section>

          <section *ngIf="bio" class="cpp-group">
            <h3>{{ t('À propos', 'About') }}</h3>
            <p class="cpp-card cpp-bio">{{ bio }}</p>
          </section>

          <!-- Fiche client lot B (2026-12-29): written in the strip on top of the profile, read here too. -->
          <section *ngIf="sheet && !limited" class="cpp-group">
            <h3>{{ t('Blessures et limites', 'Injuries and limits') }}</h3>
            <p class="cpp-card cpp-bio" [class.is-empty]="!limitsText">
              {{ limitsText || t('Aucune blessure ni limite notée', 'No injury or limit noted') }}
              <small *ngIf="sheet.limits?.fromSignup">{{ t('Réponse du client à l’inscription', 'The client’s answer at signup') }}</small>
            </p>
          </section>

          <!-- Fiche client D5 (2026-12-29): parts of the client's app turned off for this client only (as Everfit). -->
          <section *ngIf="sheet && !limited && (canEdit || hiddenSections.length)" class="cpp-group" data-test="client-sections">
            <h3>{{ t('Dans l’app du client', 'In the client’s app') }}</h3>
            <div class="cpp-card cpp-sections">
              <label *ngFor="let section of sections" class="cpp-switch" [class.is-off]="isHidden(section)">
                <span class="cpp-row__icon"><i-feather [name]="sectionIcon(section)"></i-feather></span>
                <span class="cpp-switch__text">
                  <b>{{ sectionLabel(section) }}</b>
                  <small>{{ isHidden(section) ? t('Coupé : le client ne le voit plus', 'Off: the client no longer sees it') : t('Visible par le client', 'Seen by the client') }}</small>
                </span>
                <input type="checkbox" role="switch" [attr.data-test]="'section-' + section"
                       [checked]="!isHidden(section)" [disabled]="!canEdit || sectionsSaving"
                       (change)="toggleSection(section)" [attr.aria-label]="sectionLabel(section)">
              </label>
              <p class="cpp-sections__hint">{{ t('Rien n’est supprimé : rallumé, tout revient. Les rappels de la partie coupée s’arrêtent aussi.', 'Nothing is deleted: switched back on, everything comes back. The reminders of a part turned off stop too.') }}</p>
              <p class="cpp-edit__error" *ngIf="sectionsError" role="alert">{{ sectionsError }}</p>
            </div>
          </section>

          <!-- Fiche client lot B (2026-12-29): the answers the coach reads before the first session, here too. -->
          <section *ngIf="signupAnswers?.rows?.length" class="cpp-group">
            <h3>{{ t('Réponses à l’inscription', 'Signup answers') }}</h3>
            <div class="cpp-card cpp-answers">
              <app-signup-answers [clientId]="clientId" [preloaded]="signupAnswers" [embedded]="true"></app-signup-answers>
            </div>
          </section>
          <section *ngIf="applicationAnswers?.rows?.length" class="cpp-group">
            <h3>{{ t('Candidature', 'Application') }}</h3>
            <div class="cpp-card cpp-answers">
              <app-signup-answers [clientId]="clientId" [preloaded]="applicationAnswers" [embedded]="true"></app-signup-answers>
            </div>
          </section>
        </div>
      </aside>
    </div>
  `,
  styles: [`
    :host { --ink: light-dark(#07152f, #e8edf7); --muted: light-dark(#66768d, #a4a9b2); --line: light-dark(#e6edf4, #213454); --brand: #0c86c8; }
    .cpp-backdrop { position: fixed; inset: 0; z-index: 2300; display: flex; justify-content: flex-end; background: rgba(7, 21, 47, .38); backdrop-filter: blur(2px); animation: cpp-fade .18s ease; }
    .cpp { width: min(440px, 100vw); height: 100%; display: flex; flex-direction: column; background: light-dark(#f7f9fc, #101829); box-shadow: -24px 0 60px rgba(7, 21, 47, .18); animation: cpp-in .24s cubic-bezier(.2, .8, .2, 1); font-family: inherit; color: var(--ink); }
    .cpp__bar { height: 56px; flex: 0 0 56px; padding-block: 0 0; padding-inline: 22px 12px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); background: light-dark(#fff, #121e32); font-size: 14px; font-weight: 700; }
    .cpp__close { width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 10px; background: transparent; color: var(--muted); cursor: pointer; }
    .cpp__close:hover { background: light-dark(#f1f5f9, #0c1526); color: var(--ink); }
    .cpp__close i-feather, .cpp-btn i-feather { width: 17px; height: 17px; }
    .cpp__body { flex: 1; overflow-y: auto; padding: 0 0 28px; }

    .cpp__hero { padding: 26px 22px 20px; display: flex; flex-direction: column; align-items: center; text-align: center; background: linear-gradient(180deg, light-dark(#fff, #121e32) 0%, light-dark(#f7f9fc, #101829) 100%); border-bottom: 1px solid var(--line); }
    .cpp__avatar { position: relative; width: 76px; height: 76px; display: grid; place-items: center; border-radius: 50%; background: linear-gradient(135deg, light-dark(#e0f2fe, #143446), light-dark(#bae6fd, #0a3a4e)); color: light-dark(#075985, #81c6f8); font-size: 24px; font-weight: 700; letter-spacing: .5px; box-shadow: 0 0 0 4px #fff, 0 6px 18px rgba(12, 134, 200, .18); }
    .cpp__avatar img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
    .cpp__hero h2 { max-width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; margin: 14px 0 6px; font-size: 20px; line-height: 26px; font-weight: 700; letter-spacing: -.2px; }
    .cpp__meta { margin: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; color: var(--muted); font-size: 12.5px; }
    .cpp__limited { margin: 12px 0 0; max-width: 340px; color: var(--muted); font-size: 12.5px; line-height: 1.5; }
    .cpp__actions { margin-top: 18px; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
    .cpp-btn { height: 38px; padding: 0 14px; display: inline-flex; align-items: center; gap: 7px; border: 1px solid var(--line); border-radius: 10px; background: light-dark(#fff, #121e32); color: var(--ink); font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; transition: border-color .15s, background .15s; }
    .cpp-btn:hover { border-color: light-dark(#b9dcf0, #2d4c5d); background: light-dark(#f5fbff, #10192a); }
    .cpp-btn--dark { border-color: #07142b; background: #07142b; color: #fff; }
    .cpp-btn--dark:hover { border-color: #0c86c8; background: #0c86c8; }

    .cpp__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cpp-status { flex: none; display: inline-flex; letter-spacing: 0; line-height: 18px; align-items: center; gap: 6px; padding-block: 3px 3px; padding-inline: 8px 10px; border-radius: 99px; font-size: 12px; font-weight: 700; background: light-dark(#e8f8f1, #1a352b); color: light-dark(#0b8a5f, #5cc596); }
    .cpp-status i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .cpp-status[data-status='ARCHIVED'] { background: light-dark(#eef2f6, #0e1625); color: light-dark(#5b6b80, #acb3bb); }

    .cpp__weights { margin: 16px 18px 0; display: grid; grid-auto-columns: 1fr; grid-auto-flow: column; border: 1px solid var(--line); border-radius: 14px; background: light-dark(#fff, #121e32); }
    .cpp__weights div { padding: 12px 10px; display: flex; flex-direction: column; align-items: center; gap: 2px; }
    .cpp__weights div + div { border-inline-start: 1px solid var(--line); }
    .cpp__weights small { color: var(--muted); font-size: 11.5px; }
    .cpp__weights strong { font-size: 15px; font-weight: 700; }
    .cpp__weights .is-now strong { color: var(--brand); }

    .cpp-group { margin: 20px 18px 0; }
    .cpp-sections { padding: 4px 0 10px; }
    .cpp-switch { display: grid; grid-template-columns: 34px 1fr auto; align-items: center; gap: 10px; padding: 10px 14px; cursor: pointer; }
    .cpp-switch + .cpp-switch { border-top: 1px solid var(--line); }
    .cpp-switch__text { display: flex; flex-direction: column; min-width: 0; }
    .cpp-switch__text b { font-size: 13.5px; font-weight: 600; }
    .cpp-switch__text small { color: var(--muted); font-size: 12px; }
    .cpp-switch.is-off .cpp-switch__text small { color: light-dark(#b45309, #f5b44a); }
    .cpp-switch input { appearance: none; width: 38px; height: 22px; margin: 0; border-radius: 99px; background: light-dark(#cbd5e1, #34425c); position: relative; cursor: pointer; transition: background .15s; }
    .cpp-switch input::after { content: ''; position: absolute; inset-block-start: 3px; inset-inline-start: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(7, 21, 47, .25); transition: inset-inline-start .15s; }
    .cpp-switch input:checked { background: #18aae8; }
    .cpp-switch input:checked::after { inset-inline-start: 19px; }
    .cpp-switch input:disabled { opacity: .55; cursor: default; }
    .cpp-switch input:focus-visible { outline: 2px solid #18aae8; outline-offset: 2px; }
    .cpp-sections__hint { margin: 4px 14px 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
    .cpp-group h3 { margin-block: 0 8px; margin-inline: 4px 0; color: light-dark(#8a99ad, #8f959e); font-size: 11px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; }
    .cpp-card { margin: 0; border: 1px solid var(--line); border-radius: 14px; background: light-dark(#fff, #121e32); overflow: hidden; }
    .cpp-row { min-height: 52px; padding-block: 9px 9px; padding-inline: 12px 10px; display: grid; grid-template-columns: 30px 128px minmax(0, 1fr) 30px; align-items: center; gap: 10px; }
    .cpp-row + .cpp-row { border-top: 1px solid light-dark(#eef2f6, #213352); }
    .cpp-row__icon { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; background: light-dark(#eef7fd, #1f313b); color: var(--brand); }
    .cpp-row__icon i-feather { width: 15px; height: 15px; }
    .cpp-row__label { color: var(--muted); font-size: 12.5px; }
    .cpp-row__value { min-width: 0; display: flex; flex-direction: column; font-size: 13.5px; font-weight: 600; overflow-wrap: anywhere; }
    .cpp-row__value a { color: var(--ink); text-decoration: none; }
    .cpp-row__value a:hover { color: var(--brand); text-decoration: underline; }
    .cpp-row__value small { color: var(--muted); font-size: 12px; font-weight: 400; }
    .cpp-row.is-empty .cpp-row__value { color: light-dark(#a3b0c0, #868d94); font-weight: 400; font-style: italic; }
    .cpp-row.is-empty .cpp-row__icon { background: light-dark(#f3f6f9, #0d1728); color: light-dark(#a3b0c0, #868d94); }
    .cpp-row__copy { width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 8px; background: transparent; color: light-dark(#9aa8ba, #899098); cursor: pointer; opacity: 0; transition: opacity .15s, background .15s; }
    .cpp-row:hover .cpp-row__copy, .cpp-row__copy:focus-visible, .cpp-row__copy.is-done { opacity: 1; }
    .cpp-row__copy:hover { background: light-dark(#f1f5f9, #0c1526); color: var(--ink); }
    .cpp-row__copy.is-done { color: light-dark(#0b8a5f, #5cc596); }
    .cpp-row__copy i-feather { width: 15px; height: 15px; }
    .cpp-bio { padding: 14px 16px; color: light-dark(#33445c, #ced4dd); font-size: 13.5px; line-height: 1.55; white-space: pre-line; }

    .cpp-bio.is-empty { color: var(--muted); }
    .cpp-bio small { display: block; margin-top: 6px; color: var(--muted); font-size: 12px; }
    .cpp-answers { padding: 12px 14px; }
    .cpp-edit { margin: 16px 18px 0; padding: 16px; display: grid; gap: 12px; border: 1px solid var(--line); border-radius: 14px; background: light-dark(#fff, #121e32); }
    .cpp-edit h3 { margin: 0; font-size: 15px; font-weight: 700; }
    .cpp-edit__hint { margin: -6px 0 0; color: var(--muted); font-size: 12.5px; }
    .cpp-field { margin: 0; padding: 0; border: 0; display: grid; gap: 6px; min-width: 0; }
    .cpp-field > span, .cpp-field legend { padding: 0; color: var(--muted); font-size: 12.5px; font-weight: 600; }
    .cpp-field input[type='number'], .cpp-field input[type='tel'], .cpp-field input[type='date'] { height: 40px; padding: 0 12px; border: 1px solid var(--line); border-radius: 10px; background: light-dark(#fff, #0d1626); color: var(--ink); font: inherit; font-size: 14px; }
    .cpp-field input:focus { outline: 2px solid #18aae8; outline-offset: 0; border-color: transparent; }
    .cpp-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .cpp-chip { display: inline-flex; align-items: center; height: 32px; padding: 0 12px; border: 1px solid var(--line); border-radius: 99px; font-size: 13px; cursor: pointer; user-select: none; }
    .cpp-chip input { position: absolute; opacity: 0; pointer-events: none; }
    .cpp-chip.is-on { border-color: #0c86c8; background: light-dark(#e8f5fd, #10304a); color: light-dark(#075985, #8fd1f6); font-weight: 600; }
    .cpp-chip:focus-within { outline: 2px solid #18aae8; outline-offset: 1px; }
    .cpp-edit__error { margin: 0; color: light-dark(#b42318, #f08a80); font-size: 13px; }
    .cpp-edit__bar { display: flex; justify-content: flex-end; gap: 8px; }
    .cpp-edit__bar .cpp-btn:disabled { opacity: .6; cursor: default; }

    @keyframes cpp-in { from { transform: translateX(calc(32px * var(--yc-dir, 1))); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes cpp-fade { from { opacity: 0; } to { opacity: 1; } }

    @media (max-width: 620px) {
      .cpp-backdrop { align-items: flex-end; }
      .cpp { width: 100vw; height: 94dvh; border-radius: 20px 20px 0 0; overflow: hidden; animation-name: cpp-up; }
      .cpp-row { grid-template-columns: 30px minmax(0, 1fr) 30px; row-gap: 0; }
      .cpp-row__label { grid-column: 2; grid-row: 1; font-size: 12px; }
      .cpp-row__value { grid-column: 2; grid-row: 2; }
      .cpp-row__icon { grid-row: 1 / 3; }
      .cpp-row__copy { grid-column: 3; grid-row: 1 / 3; opacity: 1; }
      @keyframes cpp-up { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    }
  `],
})
export class ClientProfilePanelComponent {
  @Input() client: any = null;
  @Input() status: ClientHeaderStatus = 'ACTIVE';
  @Input() photo = '';
  @Input() workout: ProgramOverview | null = null;
  @Input() nutrition: ProgramOverview | null = null;
  @Input() startWeight = '--';
  @Input() currentWeight = '--';
  @Input() goalWeight = '--';
  /** « Dernière activité » of the client list (fiche client 2026-12-29); null: the latest of the two programs. */
  @Input() lastActivityAt: string | null = null;
  @Input() fr = true;
  /** A former client: the empty lines are left out (no « Non renseigné » for data the server no longer sends). */
  @Input() limited = false;
  @Input() clientId = '';
  /** Fiche client lot B (2026-12-29): follow-up start, local time, language, injuries and limits. */
  @Input() sheet: ClientSheet | null = null;
  /** « Modifier »: the head coach, for an active client (never an assistant, a former or the example client). */
  @Input() canEdit = false;
  @Input() signupAnswers: SignupAnswers | null = null;
  @Input() applicationAnswers: SignupAnswers | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() message = new EventEmitter<void>();
  @Output() profileSaved = new EventEmitter<ClientProfileSaved>();
  /** Fiche client D5: the parts turned off for this client changed. */
  @Output() sectionsSaved = new EventEmitter<ClientSection[]>();

  private readonly sheets = inject(ClientSheetService);
  private readonly coachSettings = inject(CoachSettingsService);
  readonly goals = CLIENT_OBJECTIVES;
  editing = false;
  saving = false;
  saveError = '';
  form = { targetWeight: null as number | null, goals: [] as string[], phone: '', birthDate: '', heightCm: null as number | null };

  photoFailed = false;
  copied = '';
  readonly sections = CLIENT_SECTIONS;
  sectionsSaving = false;
  sectionsError = '';

  get hiddenSections(): ClientSection[] {
    return this.sheet?.hiddenSections || [];
  }

  isHidden(section: ClientSection): boolean {
    return this.hiddenSections.includes(section);
  }

  sectionLabel(section: ClientSection): string {
    switch (section) {
      case 'NUTRITION': return this.t('Nutrition', 'Nutrition');
      case 'TASKS': return this.t('Tâches et habitudes', 'Tasks and habits');
      default: return this.t('Photos de progression', 'Progress photos');
    }
  }

  sectionIcon(section: ClientSection): string {
    switch (section) {
      case 'NUTRITION': return 'coffee';
      case 'TASKS': return 'check-square';
      default: return 'camera';
    }
  }

  /** One switch: saved at once; the panel shows the server's answer, back as it was on a failure. */
  toggleSection(section: ClientSection): void {
    if (!this.canEdit || this.sectionsSaving || !this.clientId || !this.sheet) return;
    const clientId = this.clientId;
    const before = this.hiddenSections;
    const hidden = this.sections.filter((s) => (s === section ? !before.includes(s) : before.includes(s)));
    this.sectionsSaving = true;
    this.sectionsError = '';
    this.sheet = { ...this.sheet, hiddenSections: hidden };
    this.sheets.setSections(clientId, hidden).subscribe({
      next: (saved) => {
        this.sectionsSaving = false;
        if (clientId !== this.clientId || !this.sheet) return;
        const now = saved?.hidden || [];
        this.sheet = { ...this.sheet, hiddenSections: now };
        this.sectionsSaved.emit(now);
      },
      error: () => {
        this.sectionsSaving = false;
        if (clientId !== this.clientId || !this.sheet) return;
        this.sheet = { ...this.sheet, hiddenSections: before };
        this.sectionsError = this.t('Le changement n’a pas été enregistré. Réessayez.', 'The change was not saved. Try again.');
      },
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  t(fr: string, en: string): string {
    return this.fr ? fr : enOrAr(en);
  }

  get name(): string {
    return displayFullName(this.client?.firstName, this.client?.lastName) || this.email;
  }

  get initials(): string {
    return `${this.client?.firstName?.[0] || ''}${this.client?.lastName?.[0] || ''}`.toUpperCase() || '?';
  }

  get email(): string { return String(this.client?.email || '').trim(); }
  get phone(): string { return String(this.client?.phoneNumber || '').trim(); }
  get bio(): string { return String(this.client?.bio || '').trim(); }

  get statusLabel(): string {
    switch (this.status) {
      case 'ARCHIVED': return this.t('Archivé', 'Archived');
      default: return this.t('Actif', 'Active');
    }
  }

  get weightUnit(): string {
    return this.coachSettings.getWeightUnit();
  }

  /** At least 5 years old (as the server). */
  get maxBirthDate(): string {
    const today = new Date();
    return localDay(new Date(today.getFullYear() - 5, today.getMonth(), today.getDate()));
  }

  get limitsText(): string {
    return (this.sheet?.limits?.text || '').trim();
  }

  enOrArText(en: string): string {
    return enOrAr(en);
  }

  startEdit(): void {
    if (!this.canEdit) return;
    const target = this.coachSettings.convertWeightFromKg(this.client?.targetWeight);
    this.form = {
      targetWeight: target === null ? null : Math.round(target * 10) / 10,
      goals: clientObjectives(this.client),
      phone: this.phone,
      birthDate: /^\d{4}-\d{2}-\d{2}/.test(String(this.client?.birthDate || '')) ? String(this.client.birthDate).slice(0, 10) : '',
      heightCm: Number(this.client?.heightCm) > 0 ? Number(this.client.heightCm) : null,
    };
    this.saveError = '';
    this.editing = true;
  }

  toggleGoal(code: string): void {
    this.form.goals = this.form.goals.includes(code) ? this.form.goals.filter((goal) => goal !== code) : [...this.form.goals, code];
  }

  save(): void {
    if (!this.canEdit || this.saving || !this.clientId) return;
    const raw = this.form.targetWeight;
    const typed = raw === null || (raw as unknown) === '' ? null : Number(String(raw).replace(',', '.'));
    const targetKg = typed === null ? null : this.coachSettings.convertWeightToKg(typed);
    if (targetKg !== null && (!Number.isFinite(targetKg) || targetKg < 20 || targetKg > 400)) {
      this.saveError = this.t('Poids cible entre 20 et 400 kg.', 'Target weight between 20 and 400 kg.');
      return;
    }
    const rawHeight = this.form.heightCm;
    const height = rawHeight === null || (rawHeight as unknown) === '' ? 0 : Math.round(Number(String(rawHeight).replace(',', '.')));
    if (height !== 0 && (!Number.isFinite(height) || height < 100 || height > 250)) {
      this.saveError = this.t('Taille entre 100 et 250 cm.', 'Height between 100 and 250 cm.');
      return;
    }
    const clientId = this.clientId;
    this.saving = true;
    this.saveError = '';
    this.sheets.updateProfile(clientId, {
      targetWeight: targetKg === null ? null : Math.round(targetKg * 10) / 10,
      // The goals the client chose in the list, in the list's order.
      mainObjectives: this.goals.map((goal) => goal.code as string).filter((code) => this.form.goals.includes(code)),
      phoneNumber: this.form.phone.trim(),
      birthDate: this.form.birthDate || '',
      heightCm: height,
    }).subscribe({
      next: (saved) => {
        this.saving = false;
        if (clientId !== this.clientId) return;
        this.editing = false;
        this.profileSaved.emit(saved);
      },
      error: (err) => {
        this.saving = false;
        // The server answers the code alone (« INVALID_PHONE »), as text.
        const body = err?.error;
        const code = String((typeof body === 'string' ? body : body?.message || body?.detail) || '');
        this.saveError = code.includes('INVALID_PHONE')
          ? this.t('Ce numéro de téléphone n’est pas valide.', 'This phone number is not valid.')
          : code.includes('INVALID_BIRTH_DATE')
            ? this.t('Cette date de naissance n’est pas valide.', 'This date of birth is not valid.')
            : code.includes('INVALID_TARGET_WEIGHT')
              ? this.t('Poids cible entre 20 et 400 kg.', 'Target weight between 20 and 400 kg.')
              : code.includes('INVALID_HEIGHT')
                ? this.t('Taille entre 100 et 250 cm.', 'Height between 100 and 250 cm.')
                : this.t('Le profil n’a pas pu être enregistré. Réessayez.', 'The profile could not be saved. Try again.');
      },
    });
  }

  /** « 14 mars 2026 »: the day this coach's invitation was accepted. */
  get followedSince(): string {
    const date = this.date(this.sheet?.coachingSince);
    return date ? this.format(date, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  /** « 08:05 · Montréal » now, in the client's time zone (only when it differs from the coach's). */
  get localTime(): { value: string; hint?: string } {
    const zone = this.sheet?.timeZone;
    if (!zone) return { value: '' };
    try {
      const value = new Intl.DateTimeFormat(this.fr ? 'fr-FR' : arLocaleOr('en-GB'), { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date());
      const city = zone.split('/').pop()?.replace(/_/g, ' ') || zone;
      const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return { value: `${value} · ${city}`, hint: zone === mine ? this.t('Même heure que vous', 'Same time as you') : undefined };
    } catch {
      return { value: '' };
    }
  }

  get appLanguage(): string {
    const language = String(this.sheet?.language || '').toLowerCase();
    if (language.startsWith('fr')) return 'Français';
    if (language.startsWith('en')) return 'English';
    if (language.startsWith('ar')) return 'العربية';
    return '';
  }

  get clientSince(): string {
    const date = this.date(this.client?.createdDate);
    return date ? this.format(date, { month: 'long', year: 'numeric' }) : '';
  }

  get groups(): { title: string; rows: ProfileRow[] }[] {
    const birth = this.date(this.client?.birthDate);
    const age = birth ? this.age(birth) : null;
    return [
      {
        title: this.t('Coordonnées', 'Contact'),
        rows: [
          { icon: 'mail', label: this.t('E-mail', 'Email'), value: this.email, copy: true, href: this.email ? `mailto:${this.email}` : undefined },
          { icon: 'phone', label: this.t('Téléphone', 'Phone'), value: this.phone, copy: true, href: this.phone ? `tel:${this.phone}` : undefined },
        ],
      },
      {
        title: this.t('Informations personnelles', 'Personal details'),
        rows: [
          {
            icon: 'gift',
            label: this.t('Date de naissance', 'Date of birth'),
            value: birth ? this.format(birth, { day: 'numeric', month: 'long', year: 'numeric' }) : '',
            hint: age !== null ? this.t(`${age} ans`, `${age} years old`) : undefined,
          },
          { icon: 'user', label: this.t('Genre', 'Gender'), value: this.gender },
          { icon: 'maximize-2', label: this.t('Taille', 'Height'), value: Number(this.client?.heightCm) > 0 ? `${this.client.heightCm} cm` : '' },
          // Fiche client lot B (2026-12-29): when to write to the client, and in which language.
          ...(this.sheet && !this.limited ? [
            { icon: 'clock', label: this.t('Heure locale', 'Local time'), ...this.localTime },
            { icon: 'globe', label: this.t('Langue de l’app', 'App language'), value: this.appLanguage },
          ] : []),
        ],
      },
      {
        title: this.t('Objectifs', 'Goals'),
        rows: [
          { icon: 'target', label: this.t('Objectifs', 'Goals'), value: clientObjectivesLabel(this.client, this.fr) },
        ],
      },
      {
        title: this.t('Suivi', 'Follow-up'),
        rows: [
          { icon: 'activity', label: this.t('Entraînement', 'Training'), value: this.programValue(this.workout), hint: this.programDates(this.workout) },
          { icon: 'coffee', label: this.t('Nutrition', 'Nutrition'), value: this.programValue(this.nutrition), hint: this.programDates(this.nutrition) },
          { icon: 'clock', label: this.t('Dernière activité', 'Last activity'), value: this.lastActivity },
        ],
      },
    ];
  }

  /** Every line for a client; for a former client, only the lines with a value (and no empty group). */
  get shownGroups(): { title: string; rows: ProfileRow[] }[] {
    if (!this.limited) return this.groups;
    return this.groups.map((group) => ({ ...group, rows: group.rows.filter((row) => !!row.value) }))
      .filter((group) => group.rows.length > 0);
  }

  get limitedNote(): string {
    return this.client?.leftForAnotherCoach
      ? this.t('Ce client suit maintenant un autre coach : seules ses anciennes données avec vous restent visibles.',
        'This client now works with another coach: only their past data with you stays visible.')
      : this.t('Ce client n’est plus suivi par vous : seules ses anciennes données avec vous restent visibles.',
        'You no longer coach this client: only their past data with you stays visible.');
  }

  copy(row: ProfileRow): void {
    navigator.clipboard?.writeText(row.value).then(() => {
      this.copied = row.label;
      setTimeout(() => { if (this.copied === row.label) this.copied = ''; }, 1600);
    }).catch(() => {});
  }

  private get gender(): string {
    const gender = String(this.client?.gender || '').toUpperCase();
    if (gender.startsWith('M') || gender === 'HOMME') return this.t('Homme', 'Male');
    if (gender.startsWith('F')) return this.t('Femme', 'Female');
    return '';
  }

  private get lastActivity(): string {
    // The list's value (a moment: its day here), else the latest of the two programs (the workout's came first).
    const fromList = this.lastActivityAt ? localDay(new Date(this.lastActivityAt)) : '';
    const fromPrograms = [this.workout?.lastActivity, this.nutrition?.lastActivity].filter(Boolean).sort().pop() || '';
    const value = fromList || fromPrograms;
    const today = this.workout?.today || this.nutrition?.today || localDay(new Date());
    if (!value) return '';
    const days = Math.round((Date.parse(today) - Date.parse(value)) / 86_400_000);
    if (days <= 0) return this.t("Aujourd'hui", 'Today');
    if (days === 1) return this.t('Hier', 'Yesterday');
    return this.t(`Il y a ${days} jours`, `${days} days ago`);
  }

  private programValue(overview: ProgramOverview | null): string {
    const current = overview?.current;
    if (!current) return '';
    const week = current.weeks > 0 ? this.t(` · Semaine ${current.week} / ${current.weeks}`, ` · Week ${current.week} / ${current.weeks}`) : '';
    return `${current.program.name}${week}`;
  }

  private programDates(overview: ProgramOverview | null): string | undefined {
    const program = overview?.current?.program;
    const start = this.date(program?.startDate);
    if (!program || !start) return undefined;
    const end = this.date(program.endDate);
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
    return end ? `${this.format(start, options)} ${rangeArrow()} ${this.format(end, options)}` : this.format(start, options);
  }

  private date(value: unknown): Date | null {
    if (!value) return null;
    const text = String(value);
    // A plain day (yyyy-MM-dd) stays that day whatever the time zone.
    const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T12:00:00`) : new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private age(birth: Date): number | null {
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
    return age > 0 && age < 120 ? age : null;
  }

  private format(date: Date, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.fr ? 'fr-FR' : arLocaleOr('en-US'), options).format(date);
  }
}

/** « 2026-12-29 » of [date] in the browser's day. */
function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
