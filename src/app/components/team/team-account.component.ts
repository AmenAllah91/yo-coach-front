import { Component, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';

import { AuthService } from 'app/config/auth.service';
import { UsersService } from 'app/service/users.service';
import { LanguageService } from 'app/service/language.service';
import { TeamMe, TeamSpaceService } from 'app/service/team-space.service';
import { TeamApiService } from 'app/service/team-api.service';
import { TeamRightsWatchService } from 'app/service/team-rights-watch.service';
import { ToastService } from 'app/service/toast.service';
import { DeleteDialogComponent } from '@shared/components/delete-dialog/delete-dialog.component';
import { firstValueFrom } from 'rxjs';
import {
  PasswordField,
  emailChangeCode,
  emailChangeErrorText,
  emailFieldError,
  passwordChangeRefusal,
  passwordFormErrors,
} from '@shared/account-form-rules';
import { goBackInApp } from '../../service/back-navigation.service';

/**
 * « Mon compte » of an assistant in a head coach's space (audit équipe 2026-12-28, point 1). Réglages are the head
 * coach's there, so the assistant had nowhere to change his password or e-mail, nor to delete his account (Apple 5.1.1(v)).
 * Same look and same checks as Réglages › Compte. Every call is one of the account itself (« SOI » in the server's
 * team-routes.tsv: the team header is ignored): /api/users/me/change-password, /api/users/me/email-code,
 * /api/users/me/email and DELETE /api/users/me. The language is the header's globe.
 *
 * Équipe 2026-12-29: the first and last name can be changed (PUT /api/users/me/names, the account itself), and the
 * assistant can leave the team he works in (DELETE /api/team/me/{ownerId}). No photo: an assistant has none. Also shown
 * inside « L'espace de … n'est pas disponible » ([embedded]) when the head coach's account is blocked.
 */
@Component({
  selector: 'app-team-account',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, FeatherModule, DeleteDialogComponent],
  templateUrl: './team-account.component.html',
  // The settings page's own styles: the same cards, fields, buttons and windows.
  styleUrls: ['../configuration-coachng/configuration-coachng.component.scss'],
})
export class TeamAccountComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  private readonly languages = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly location = inject(Location);
  private readonly teamApi = inject(TeamApiService);
  readonly teamSpace = inject(TeamSpaceService);
  /** Inside another page (the head coach's space unavailable): « ← » goes back to it instead of the browser history. */
  @Input() embedded = false;
  @Output() back = new EventEmitter<void>();

  username = '';
  /** The names saved, and the ones in the fields. */
  savedFirstName = '';
  savedLastName = '';
  firstName = '';
  lastName = '';
  namesServerError = '';
  savingNames = false;
  /** « Quitter l'équipe de … »: the question window, and the call on its way. */
  showLeaveModal = false;
  leaving = false;
  leaveError = '';
  /** The address in use, and the one in the field. */
  savedEmail = '';
  email = '';
  emailServerError = '';
  sendingCode = false;
  /** The code sent to the new address (same window as Réglages); null when no change is waiting. */
  emailChange: { email: string; code: string; error: string; notice: string; busy: 'sending' | 'confirming' | null } | null = null;
  emailChangeResendIn = 0;
  private emailChangeTimer: ReturnType<typeof setInterval> | null = null;

  passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
  passwordError = '';
  passwordSuccess = '';
  isChangingPassword = false;
  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;
  currentPasswordServerError = '';
  passwordFieldTouched: Record<PasswordField, boolean> = { oldPassword: false, newPassword: false, confirmPassword: false };

  showDeleteAccountModal = false;
  isDeletingAccount = false;

  async ngOnInit(): Promise<void> {
    const account = await this.auth.getCurrentUserDetails();
    if (!account) return;
    this.username = account.username;
    this.savedFirstName = this.firstName = account.firstName;
    this.savedLastName = this.lastName = account.lastName;
    this.savedEmail = account.email;
    this.email = account.email;
  }

  ngOnDestroy(): void {
    this.stopEmailChangeCountdown();
  }

  get ownerName(): string {
    return this.teamSpace.active()?.ownerName || '…';
  }

  goBack(): void {
    if (this.embedded) this.back.emit();
    else goBackInApp('/');
  }

  // ── Names (Équipe 2026-12-29): PUT /api/users/me/names, then the menu shows the new name ──

  get namesChanged(): boolean {
    return this.firstName.trim() !== this.savedFirstName.trim() || this.lastName.trim() !== this.savedLastName.trim();
  }

  /** Same rule as the server: a first name, and at most 100 characters each. */
  get namesError(): string {
    if (this.namesServerError) return this.namesServerError;
    if (!this.namesChanged) return '';
    const first = this.firstName.trim();
    return !first || first.length > 100 || this.lastName.trim().length > 100
      ? this.translate.instant('COACH_TEAM_ACCOUNT_NAMES_INVALID') : '';
  }

  cancelNames(): void {
    this.firstName = this.savedFirstName;
    this.lastName = this.savedLastName;
    this.namesServerError = '';
  }

  saveNames(): void {
    if (!this.namesChanged || this.savingNames || this.namesError) return;
    this.savingNames = true;
    this.namesServerError = '';
    this.users.updateMyNames(this.firstName.trim(), this.lastName.trim()).subscribe({
      next: (user) => {
        this.savingNames = false;
        this.savedFirstName = this.firstName = (user?.firstName ?? this.firstName.trim()) || '';
        this.savedLastName = this.lastName = (user?.lastName ?? this.lastName.trim()) || '';
        this.teamSpace.accountName.set([this.savedFirstName, this.savedLastName].filter(Boolean).join(' ') || this.username);
        // The sign-in token carries the names: a new one is asked so the other pages read them too.
        void this.auth.keycloak.updateToken(-1).catch(() => false);
        this.toast.success(this.translate.instant('COACH_TEAM_ACCOUNT_NAMES_SAVED'));
      },
      error: (error) => {
        this.savingNames = false;
        this.namesServerError = this.translate.instant(error?.error?.code === 'ACCOUNT_NAMES_INVALID'
          ? 'COACH_TEAM_ACCOUNT_NAMES_INVALID' : 'COACH_TEAM_ACCOUNT_NAMES_ERROR');
      },
    });
  }

  // ── Leaving the team (Équipe 2026-12-29): DELETE /api/team/me/{ownerId}, then another space ──

  /** In a team space only: the team he works in right now. */
  get canLeave(): boolean {
    return !!this.teamSpace.ownerId();
  }

  requestLeave(): void {
    if (this.leaving) return;
    this.leaveError = '';
    this.showLeaveModal = true;
  }

  closeLeaveModal(): void {
    if (!this.leaving) this.showLeaveModal = false;
  }

  async confirmLeave(): Promise<void> {
    const ownerId = this.teamSpace.ownerId();
    if (!ownerId || this.leaving) return;
    this.leaving = true;
    this.leaveError = '';
    try {
      await firstValueFrom(this.teamApi.leave(ownerId), { defaultValue: undefined });
    } catch (error: any) {
      // Already out of the team (404): the same as a success.
      if (error?.status !== 404) {
        this.leaving = false;
        this.leaveError = this.translate.instant('COACH_TEAM_LEAVE_ERROR');
        return;
      }
    }
    let me: TeamMe | null = null;
    try {
      me = await firstValueFrom(this.teamApi.me());
      this.teamSpace.setMe(me);
    } catch {
      me = null; // the page load decides (teamSpaceGuard): own space, first team, or « no team »
    }
    const next = me?.teams.find((team) => team.ownerId !== ownerId) ?? null;
    if (me && !me.ownSpace && !next) {
      this.teamSpace.open(null, '/team/none');
      return;
    }
    TeamRightsWatchService.noticeAfterReload('COACH_TEAM_LEFT_DONE');
    this.teamSpace.open(me && !me.ownSpace && next ? next.ownerId : null, '/');
  }

  // ── E-mail: a code goes to the new address, the window changes it once the code is typed (as in Réglages) ──

  get emailChanged(): boolean {
    return this.email.trim().toLowerCase() !== this.savedEmail.trim().toLowerCase();
  }

  get emailError(): string {
    return this.emailServerError || (this.emailChanged ? emailFieldError(this.email, this.translate) ?? '' : '');
  }

  cancelEmail(): void {
    this.email = this.savedEmail;
    this.emailServerError = '';
  }

  requestEmailChange(): void {
    const email = this.email.trim();
    if (!this.emailChanged || this.sendingCode || emailFieldError(email, this.translate)) return;
    this.sendingCode = true;
    this.emailServerError = '';
    this.users.sendEmailChangeCode(email, this.languages.getCurrentLanguage()).subscribe({
      next: () => {
        this.sendingCode = false;
        this.openEmailChange(email);
      },
      error: (error) => {
        this.sendingCode = false;
        if (emailChangeCode(error) === 'EMAIL_CODE_TOO_SOON') {
          // A code left for this address less than a minute ago: it is still the one to type.
          this.openEmailChange(email, Number(error?.error?.retryAfter) || 60);
          return;
        }
        this.emailServerError = emailChangeErrorText(error, this.translate);
      },
    });
  }

  private openEmailChange(email: string, resendIn = 60): void {
    this.emailChange = { email, code: '', error: '', notice: '', busy: null };
    this.startEmailChangeCountdown(resendIn);
  }

  resendEmailChangeCode(): void {
    const step = this.emailChange;
    if (!step || step.busy || this.emailChangeResendIn > 0) return;
    step.busy = 'sending';
    step.error = '';
    step.notice = '';
    this.users.sendEmailChangeCode(step.email, this.languages.getCurrentLanguage()).subscribe({
      next: () => {
        step.busy = null;
        step.code = '';
        step.notice = this.translate.instant('EMAIL_CODE_RESENT');
        this.startEmailChangeCountdown(60);
      },
      error: (error) => {
        step.busy = null;
        if (emailChangeCode(error) === 'EMAIL_CODE_TOO_SOON') {
          this.startEmailChangeCountdown(Number(error?.error?.retryAfter) || 60);
          return;
        }
        step.error = emailChangeErrorText(error, this.translate);
      },
    });
  }

  confirmEmailChange(): void {
    const step = this.emailChange;
    if (!step || step.busy) return;
    const code = step.code.replace(/\s/g, '');
    step.notice = '';
    if (!/^\d{6}$/.test(code)) {
      step.error = this.translate.instant('EMAIL_CODE_REQUIRED');
      return;
    }
    step.busy = 'confirming';
    step.error = '';
    this.users.confirmEmailChange(step.email, code).subscribe({
      next: (user) => {
        const email = (user?.email || step.email).trim();
        this.savedEmail = email;
        this.email = email;
        this.closeEmailChange(false);
        this.toast.success(this.translate.instant('ACCOUNT_EMAIL_CHANGED'));
      },
      error: (error) => {
        step.busy = null;
        const serverCode = emailChangeCode(error);
        if (serverCode === 'EMAIL_CODE_INVALID') {
          const left = Number(error?.error?.attemptsLeft);
          step.error = this.translate.instant('EMAIL_CODE_INVALID', { count: Number.isFinite(left) ? left : 1 });
          return;
        }
        if (serverCode === 'EMAIL_CODE_EXPIRED' || serverCode === 'EMAIL_CODE_REQUIRED') step.code = '';
        step.error = emailChangeErrorText(error, this.translate);
      },
    });
  }

  /** « Annuler » also puts the current address back in the field. */
  closeEmailChange(restoreAddress = true): void {
    if (this.emailChange?.busy === 'confirming') return;
    this.emailChange = null;
    this.stopEmailChangeCountdown();
    if (restoreAddress) this.cancelEmail();
  }

  private startEmailChangeCountdown(seconds: number): void {
    this.stopEmailChangeCountdown();
    this.emailChangeResendIn = Math.max(0, Math.ceil(seconds));
    if (!this.emailChangeResendIn) return;
    this.emailChangeTimer = setInterval(() => {
      this.emailChangeResendIn = Math.max(0, this.emailChangeResendIn - 1);
      if (!this.emailChangeResendIn) this.stopEmailChangeCountdown();
    }, 1000);
  }

  private stopEmailChangeCountdown(): void {
    if (this.emailChangeTimer) clearInterval(this.emailChangeTimer);
    this.emailChangeTimer = null;
  }

  // ── Password: the checks and the refusals of Réglages › Compte ──

  get hasPasswordChanges(): boolean {
    return Object.values(this.passwordFormModel).some((value) => Boolean(value));
  }

  get passwordValidationErrors(): Partial<Record<PasswordField, string>> {
    return passwordFormErrors(this.passwordFormModel, this.currentPasswordServerError, this.translate);
  }

  get passwordSaveDisabled(): boolean {
    return this.isChangingPassword || Object.keys(this.passwordValidationErrors).length > 0;
  }

  onPasswordInput(field: PasswordField): void {
    this.passwordFieldTouched[field] = true;
    this.passwordError = '';
    this.passwordSuccess = '';
    if (field === 'oldPassword') this.currentPasswordServerError = '';
  }

  cancelPassword(): void {
    this.passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
    this.passwordError = '';
    this.passwordSuccess = '';
    this.currentPasswordServerError = '';
    this.passwordFieldTouched = { oldPassword: false, newPassword: false, confirmPassword: false };
  }

  changePassword(): void {
    if (this.passwordSaveDisabled) return;
    this.passwordError = '';
    this.passwordSuccess = '';
    this.currentPasswordServerError = '';
    this.isChangingPassword = true;
    this.users.updateMyPassword(this.passwordFormModel).subscribe({
      next: () => {
        this.isChangingPassword = false;
        this.passwordSuccess = this.translate.instant('PASSWORD_CHANGED_SUCCESSFULLY');
        this.passwordFormModel = { oldPassword: '', newPassword: '', confirmPassword: '' };
        this.passwordFieldTouched = { oldPassword: false, newPassword: false, confirmPassword: false };
      },
      error: (error) => {
        this.isChangingPassword = false;
        const refusal = passwordChangeRefusal(error, this.translate);
        if (refusal.currentPassword) this.currentPasswordServerError = refusal.currentPassword;
        else this.passwordError = refusal.message ?? '';
      },
    });
  }

  // ── Deleting the account (same window as Réglages), then signing out ──

  requestDeleteAccount(): void {
    if (!this.isDeletingAccount) this.showDeleteAccountModal = true;
  }

  closeDeleteAccountModal(): void {
    if (!this.isDeletingAccount) this.showDeleteAccountModal = false;
  }

  confirmDeleteAccount(): void {
    if (this.isDeletingAccount) return;
    this.isDeletingAccount = true;
    this.users.deleteMyAccount().subscribe({
      // The sign-out also forgets the team space and the account's data kept in the browser (clearSignedInData).
      next: () => this.auth.logout(),
      error: () => {
        this.isDeletingAccount = false;
        this.showDeleteAccountModal = false;
        this.toast.error(this.translate.instant('COACH_TEAM_ACCOUNT_DELETE_ERROR'));
      },
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.emailChange) this.closeEmailChange();
  }
}
