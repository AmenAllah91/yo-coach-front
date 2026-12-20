import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';

import { Client, ClientService } from 'app/service/client.service';
import { CoachBillingService } from 'app/service/coach-billing.service';
import { CoachSubscriptionStateService } from 'app/service/coach-subscription-state.service';
import { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';
import { CHECKOUT_PATH } from 'app/template/layout/sidebar/sidebar.component';

/**
 * Test 15 (2026-12-19): « Continuer gratuitement ». The trial or the paid period ended without payment: the account is
 * on the free plan, which allows fewer active clients than the coach has. The coach ticks the ones they keep (at most
 * the limit); the others are archived (nothing is erased, they can be reactivated later). Or a plan keeps them all.
 */
@Component({
  selector: 'app-free-plan-keep-clients',
  standalone: true,
  imports: [CommonModule, TranslateModule, FeatherModule],
  templateUrl: './free-plan-keep-clients.component.html',
  styleUrl: './free-plan-keep-clients.component.scss',
})
export class FreePlanKeepClientsComponent implements OnInit, OnDestroy {
  loading = true;
  loadError = false;
  saving = false;
  saveError = false;
  state: CoachSubscriptionState | null = null;
  clients: (Client & { id: string })[] = [];
  readonly kept = new Set<string>();
  private destroy$ = new Subject<void>();

  constructor(
    private clientService: ClientService,
    private billing: CoachBillingService,
    private states: CoachSubscriptionStateService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const coachId = sessionStorage.getItem('userId') || '';
    forkJoin({
      state: this.states.refresh(),
      clients: this.clientService.getActiveClientsForAssignment(coachId).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ state, clients }) => {
        this.loading = false;
        if (!state || !clients) {
          this.loadError = true;
          return;
        }
        this.state = state;
        this.clients = clients.filter((c) => !c.demo);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Active clients the free plan allows. */
  get max(): number {
    return this.state?.maxActiveClients ?? 0;
  }

  /** Something to do: on the free plan with more active clients than it allows. */
  get overLimit(): boolean {
    return !!this.state?.freePlanOverLimit;
  }

  get archivedCount(): number {
    return this.clients.length - this.kept.size;
  }

  isKept(client: Client & { id: string }): boolean {
    return this.kept.has(client.id);
  }

  /** A box can be ticked while the limit is not reached; a ticked one can always be unticked. */
  canTick(client: Client & { id: string }): boolean {
    return this.isKept(client) || this.kept.size < this.max;
  }

  toggle(client: Client & { id: string }): void {
    if (this.isKept(client)) {
      this.kept.delete(client.id);
    } else if (this.kept.size < this.max) {
      this.kept.add(client.id);
    }
  }

  nameOf(client: Client): string {
    return `${client.firstName ?? ''} ${client.lastName ?? ''}`.trim() || client.email || '';
  }

  keep(): void {
    if (this.saving || this.kept.size > this.max) return;
    this.saving = true;
    this.saveError = false;
    this.billing
      .keepClientsOnFreePlan([...this.kept])
      .pipe(switchMap(() => this.states.refresh()), takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.saving = false;
          void this.router.navigate(['/clients']);
        },
        error: () => {
          this.saving = false;
          this.saveError = true;
        },
      });
  }

  choosePlan(): void {
    void this.router.navigate([CHECKOUT_PATH]);
  }

  back(): void {
    void this.router.navigate(['/clients']);
  }
}
