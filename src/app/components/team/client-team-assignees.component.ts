import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../config/auth.service';
import { TeamApiService, TeamMember } from '../../service/team-api.service';
import { TeamSpaceService } from '../../service/team-space.service';

/**
 * Team of coaches (TEAM-09): « Assigné à » (« Suivi par » until 2026-12-29) on a client's overview, for the head coach. He ticks the coaches of his
 * team who follow this client; one who sees all clients is shown ticked and fixed. Nothing when he has no team.
 */
@Component({
  selector: 'app-client-team-assignees',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  template: `
    <article class="ov-card assignees" *ngIf="visible && members.length">
      <header class="ov-head ov-head--main">
        <span class="ov-tile ov-tile--slate"><i class="fas fa-user-group"></i></span>
        <span class="ov-head__titles">
          <h3>{{ 'COACH_TEAM_ASSIGNEES_TITLE' | translate }}</h3>
          <small>{{ 'COACH_TEAM_ASSIGNEES_HINT' | translate }}</small>
        </span>
      </header>
      <label class="assignee" *ngFor="let m of members">
        <input type="checkbox" [checked]="m.scope === 'ALL' || selected.has(m.id)"
               [disabled]="m.scope === 'ALL' || busy" (change)="toggle(m, $event)">
        <span class="assignee__name">{{ m.firstName }} {{ m.lastName }}</span>
        <small class="assignee__note" *ngIf="m.scope === 'ALL'">{{ 'COACH_TEAM_ASSIGNEES_ALL' | translate }}</small>
        <small class="assignee__note" *ngIf="m.status !== 'ACTIVE'">{{ ('COACH_TEAM_STATUS_' + m.status) | translate }}</small>
      </label>
      <p class="assignee__error" *ngIf="failed">{{ 'COACH_TEAM_ERR_GENERIC' | translate }}</p>
      <!-- TEAM-16: who changed what for this client. -->
      <a class="assignee__history" routerLink="/team" [queryParams]="{ historyClient: clientId }">{{ 'COACH_TEAM_HISTORY_OF_CLIENT' | translate }}</a>
    </article>`,
  styles: [`.assignees{gap:8px}.assignee{display:flex;align-items:center;gap:10px;font-size:14px;cursor:pointer}
    .assignee input{width:16px;height:16px}.assignee__note{color:light-dark(#64748b,#a5abb4);font-size:12px}
    .assignee__error{color:#b42318;font-size:13px;margin:0}
    .assignee__history{font-size:13px;color:light-dark(#0369a1,#7dd3fc);text-decoration:none;margin-top:4px}
    .assignee__history:hover{text-decoration:underline}`],
})
export class ClientTeamAssigneesComponent implements OnChanges {
  @Input() clientId: string | null = null;
  members: TeamMember[] = [];
  selected = new Set<string>();
  visible = false;
  busy = false;
  failed = false;
  private readonly api = inject(TeamApiService);
  private readonly space = inject(TeamSpaceService);
  private readonly auth = inject(AuthService);

  async ngOnChanges(): Promise<void> {
    this.visible = !this.space.isTeamSpace() && (await this.auth.extractRoles()).includes('ROLE_COACH');
    if (!this.visible || !this.clientId) return;
    try {
      const team = await firstValueFrom(this.api.team(true));
      const clientId = this.clientId;
      this.members = team.members.filter((m) => m.status !== 'REMOVED');
      this.selected = new Set(this.members.filter((m) => m.assignedClientIds.includes(clientId)).map((m) => m.id));
    } catch {
      this.members = [];
    }
  }

  async toggle(member: TeamMember, event?: Event): Promise<void> {
    const box = event?.target as HTMLInputElement | undefined;
    if (!this.clientId) return;
    const next = new Set(this.selected);
    if (next.has(member.id)) next.delete(member.id);
    else next.add(member.id);
    this.busy = true;
    this.failed = false;
    try {
      const result = await firstValueFrom(this.api.setAssignees(this.clientId, [...next]));
      this.selected = new Set(result.memberIds);
    } catch {
      this.failed = true;
      // Équipe 2026-12-29 (audit 11): the box goes back to what is saved (it stayed ticked after a failure).
      if (box) box.checked = this.selected.has(member.id);
    } finally {
      this.busy = false;
    }
  }
}
