import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';
import { ClientService } from 'app/service/client.service';
import { TeamSpaceService } from 'app/service/team-space.service';
import { ChoiceClient, PickedClient, clientLabel, otherClients, togglePicked } from './task-several-clients.rules';

/**
 * « Assigner à plusieurs clients » in the creation of a task or a habit (2026-12-09): the client of the file always
 * gets it; the coach ticks the other active clients who get it too. Not in a team space (the owner's whole list).
 */
@Component({
  selector: 'app-task-other-clients',
  standalone: true,
  imports: [CommonModule, FormsModule, FeatherModule, TranslateModule],
  template: `
    <div class="toc" *ngIf="!teamSpace.isTeamSpace()">
      <button type="button" class="toc__toggle" [attr.aria-expanded]="open" (click)="toggle()">
        <i-feather name="users"></i-feather>
        <span>{{ 'TASKS_SEVERAL_CLIENTS' | translate }}</span>
        <em *ngIf="picked.length">{{ 'TASKS_SEVERAL_COUNT' | translate: { count: picked.length + 1 } }}</em>
        <i-feather name="chevron-down" class="toc__chevron" [class.open]="open"></i-feather>
      </button>
      <div class="toc__panel" *ngIf="open">
        <p class="toc__hint">{{ 'TASKS_SEVERAL_HINT' | translate: { name: currentClientName } }}</p>
        <input type="search" class="toc__search" [(ngModel)]="search" [ngModelOptions]="{ standalone: true }"
               [placeholder]="'TASKS_SEVERAL_SEARCH' | translate" [attr.aria-label]="'TASKS_SEVERAL_SEARCH' | translate" />
        <p class="toc__note" *ngIf="status === 'loading'">{{ 'LOADING' | translate }}</p>
        <p class="toc__note toc__note--error" *ngIf="status === 'error'" role="alert">
          {{ 'TASKS_SEVERAL_LOAD_ERROR' | translate }}
          <button type="button" (click)="load()">{{ 'RETRY' | translate }}</button>
        </p>
        <ul class="toc__list" *ngIf="status === 'ready' && shown.length">
          <li *ngFor="let client of shown">
            <label>
              <input type="checkbox" [checked]="isPicked(client.id)" (change)="pick(client)" />
              <span>{{ label(client) }}</span>
            </label>
          </li>
        </ul>
        <p class="toc__note" *ngIf="status === 'ready' && !shown.length">
          {{ (search.trim() ? 'NO_CLIENTS_FOUND' : 'TASKS_SEVERAL_NONE') | translate }}
        </p>
      </div>
    </div>
  `,
  styles: [`
    .toc { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid light-dark(#e2e8f0, #34393f); border-radius: 10px; }
    .toc__toggle { display: flex; align-items: center; gap: 8px; padding: 0; border: 0; background: none; color: inherit; font-size: 13px; font-weight: 700; text-align: start; cursor: pointer; }
    .toc__toggle > span { flex: 1; }
    .toc__toggle em { padding: 1px 8px; border-radius: 99px; background: light-dark(#e0f2fe, #10303f); color: light-dark(#0369a1, #5cbaea); font-size: 11.5px; font-style: normal; }
    .toc__toggle i-feather { width: 16px; height: 16px; }
    .toc__chevron { transition: transform .15s; }
    .toc__chevron.open { transform: rotate(180deg); }
    .toc__hint, .toc__note { margin: 0; color: light-dark(#64748b, #a5abb4); font-size: 12.5px; }
    .toc__note--error { color: light-dark(#b91c1c, #ff8275); }
    .toc__note button { margin-inline-start: 6px; padding: 0; border: 0; background: none; color: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
    .toc__search { width: 100%; min-height: 36px; padding: 6px 10px; border: 1px solid light-dark(#dbe3ea, #373d45); border-radius: 8px; background: light-dark(#fff, #171a1f); color: inherit; font-size: 13px; }
    .toc__list { max-height: 180px; margin: 0; padding: 0; overflow: auto; list-style: none; }
    .toc__list label { display: flex; align-items: center; gap: 8px; padding: 6px 2px; font-size: 13px; cursor: pointer; }
    .toc__list input { width: 16px; height: 16px; flex: 0 0 auto; }
  `],
})
export class TaskOtherClientsComponent {
  @Input() currentClientId = '';
  @Input() currentClientName = '';
  @Input() picked: PickedClient[] = [];
  @Output() pickedChange = new EventEmitter<PickedClient[]>();

  readonly teamSpace = inject(TeamSpaceService);
  private readonly clients = inject(ClientService);

  open = false;
  search = '';
  status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  private all: (ChoiceClient & { id: string })[] = [];

  get shown(): ChoiceClient[] {
    return otherClients(this.all, this.currentClientId, this.search);
  }

  label(client: ChoiceClient): string {
    return clientLabel(client);
  }

  toggle(): void {
    this.open = !this.open;
    if (this.open && this.status !== 'ready') this.load();
  }

  load(): void {
    this.status = 'loading';
    this.clients.getActiveClientsForAssignment(sessionStorage.getItem('userId') || '', true).subscribe({
      next: (clients) => {
        this.all = clients;
        this.status = 'ready';
      },
      error: () => (this.status = 'error'),
    });
  }

  isPicked(id: string): boolean {
    return this.picked.some((client) => client.id === id);
  }

  pick(client: ChoiceClient): void {
    this.picked = togglePicked(this.picked, { id: client.id, name: clientLabel(client) });
    this.pickedChange.emit(this.picked);
  }
}
