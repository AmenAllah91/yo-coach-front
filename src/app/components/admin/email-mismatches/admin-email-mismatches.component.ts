import { CommonModule, Location } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Observable } from 'rxjs';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { AdminEmailMismatchService, EmailMismatch, EmailMismatchPage } from '../../../service/admin-email-mismatch.service';
import { EmailRepair, accountName, canRepair, repairAddress, repairErrorKey } from './email-mismatch.rules';
import { goBackInApp } from '../../../service/back-navigation.service';
import { PaginationComponent } from '@shared/components/pagination/pagination.component';

/**
 * Admin only (2026-12-09): the accounts whose profile address is not the one used to sign in (before 2026-12-09,
 * Réglages › Compte changed the profile only). Nothing automatic: one account at a time, after a confirmation,
 * « Garder l'adresse de connexion » or « Utiliser l'adresse du profil ».
 */
@Component({
  selector: 'app-admin-email-mismatches',
  standalone: true,
  imports: [PaginationComponent, CommonModule, TranslateModule, FeatherModule],
  templateUrl: './admin-email-mismatches.component.html',
  styleUrl: './admin-email-mismatches.component.scss',
})
export class AdminEmailMismatchesComponent implements OnInit {
  readonly size = 50;
  page = 0;
  result: EmailMismatchPage | null = null;
  loading = true;
  error = false;
  /** The account being repaired (its buttons wait). */
  busyId: string | null = null;
  message: { key: string; params?: Record<string, unknown>; tone: 'success' | 'error' } | null = null;

  readonly accountName = accountName;
  readonly canRepair = canRepair;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private api: AdminEmailMismatchService,
    private confirmDialog: ConfirmDialogService,
    private location: Location,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.api.list(this.page, this.size).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.result = data;
        this.loading = false;
        // The last account of a page was repaired: back one page.
        if (!data.content.length && this.page > 0 && data.totalElements > 0) {
          this.page = Math.max(0, Math.ceil(data.totalElements / this.size) - 1);
          this.load();
        }
      },
      error: () => {
        this.result = null;
        this.loading = false;
        this.error = true;
      },
    });
  }

  refresh(): void {
    this.message = null;
    this.load();
  }

  back(): void {
    goBackInApp('/');
  }

  goTo(delta: number): void {
    this.page = Math.max(0, this.page + delta);
    this.message = null;
    this.load();
  }

  goToPage(page: number): void {
    this.page = page;
    this.message = null;
    this.load();
  }

  get pageCount(): number {
    return this.result ? Math.ceil(this.result.totalElements / this.size) : 0;
  }

  get lastPage(): boolean {
    return !this.result || (this.page + 1) * this.size >= this.result.totalElements;
  }

  roleKey(role: string): string {
    const known = ['ADMIN', 'COACH', 'CLIENT'];
    return known.includes(role) ? `ADMIN_EMAILS_ROLE_${role}` : '';
  }

  async repair(account: EmailMismatch, repair: EmailRepair): Promise<void> {
    if (this.busyId || !canRepair(account, repair)) return;
    const params = { name: accountName(account), email: repairAddress(account, repair) };
    const keep = repair === 'keep-login';
    const confirmed = await this.confirmDialog.ask({
      title: keep ? 'ADMIN_EMAILS_KEEP_LOGIN_TITLE' : 'ADMIN_EMAILS_USE_PROFILE_TITLE',
      text: keep ? 'ADMIN_EMAILS_KEEP_LOGIN_TEXT' : 'ADMIN_EMAILS_USE_PROFILE_TEXT',
      confirm: keep ? 'ADMIN_EMAILS_KEEP_LOGIN' : 'ADMIN_EMAILS_USE_PROFILE',
      params,
      icon: 'mail',
      tone: keep ? 'primary' : 'danger',
    });
    if (!confirmed) return;
    this.busyId = account.userId;
    this.message = null;
    const request: Observable<unknown> = keep
      ? this.api.keepLoginAddress(account.userId)
      : this.api.useProfileAddress(account.userId);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busyId = null;
        this.message = { key: 'ADMIN_EMAILS_DONE', params, tone: 'success' };
        this.load();
      },
      error: (error) => {
        this.busyId = null;
        this.message = { key: repairErrorKey(error), params, tone: 'error' };
      },
    });
  }
}
