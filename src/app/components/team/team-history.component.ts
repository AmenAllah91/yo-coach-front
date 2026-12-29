import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { firstValueFrom } from 'rxjs';
import { TeamActivityItem, TeamActivityPerson, TeamApiService, TeamMember } from '../../service/team-api.service';
import { intlLocale } from '../../shared/i18n/app-lang';

export interface HistoryClient {
  id: string;
  name: string;
}

/** A person of the filter « who »: a member of the team, or (former) an assistant who has left it. */
export interface HistoryPerson {
  userId: string;
  firstName: string;
  lastName: string;
  former: boolean;
}

/**
 * Équipe 2026-12-29: the filter « who » lists the current members (those with an account) first, then the people of
 * the history who are no longer in the team (GET /api/team/activity/people), each once.
 */
export function historyPeople(members: TeamMember[] | null | undefined,
                              seen: TeamActivityPerson[] | null | undefined): HistoryPerson[] {
  const people: HistoryPerson[] = [];
  const ids = new Set<string>();
  for (const member of members ?? []) {
    if (!member?.userId || ids.has(member.userId)) continue;
    ids.add(member.userId);
    people.push({ userId: member.userId, firstName: member.firstName ?? '', lastName: member.lastName ?? '', former: false });
  }
  for (const person of seen ?? []) {
    if (!person?.userId || ids.has(person.userId)) continue;
    ids.add(person.userId);
    people.push({ userId: person.userId, firstName: person.firstName ?? '', lastName: person.lastName ?? '', former: true });
  }
  return people;
}

const PAGE_SIZE = 30;
/** Modules a change can belong to, in the order of the filter. */
const HISTORY_MODULES = ['TRAINING', 'NUTRITION', 'TRACKING', 'PHOTOS', 'NOTES', 'CLIENTS', 'TEAM'];

/**
 * Team of coaches (TEAM-16, 2026-11-29): who changed what in the head coach's space, newest first. Every change is kept
 * by the server (his own once he has a team, and his assistants'); this page lists them for one person, one client or
 * one module.
 */
@Component({
  selector: 'app-team-history',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, FeatherModule],
  template: `
    <section class="history" aria-labelledby="team-history-title">
      <header class="history-head">
        <span class="history-icon"><i-feather name="clock" aria-hidden="true"></i-feather></span>
        <div class="history-heading">
          <h2 id="team-history-title" tabindex="-1">{{ 'COACH_TEAM_HISTORY_TITLE' | translate }}</h2>
          <p>{{ 'COACH_TEAM_HISTORY_HINT' | translate }}</p>
        </div>
      </header>

      <div class="filters">
        <label class="select">
          <i-feather class="lead" name="user" aria-hidden="true"></i-feather>
          <select [(ngModel)]="actorId" (ngModelChange)="load(true)" [attr.aria-label]="'COACH_TEAM_HISTORY_WHO' | translate">
            <option [ngValue]="null">{{ 'COACH_TEAM_HISTORY_ALL_PEOPLE' | translate }}</option>
            <option *ngIf="ownerId" [ngValue]="ownerId">{{ 'COACH_TEAM_HISTORY_YOU' | translate }}</option>
            <option *ngFor="let m of people; trackBy: byUserId" [ngValue]="m.userId">{{ m.firstName }} {{ m.lastName }}<ng-container *ngIf="m.former"> {{ 'COACH_TEAM_HISTORY_FORMER' | translate }}</ng-container></option>
          </select>
          <i-feather class="chevron" name="chevron-down" aria-hidden="true"></i-feather>
        </label>
        <label class="select">
          <i-feather class="lead" name="users" aria-hidden="true"></i-feather>
          <select [(ngModel)]="clientId" (ngModelChange)="load(true)" [attr.aria-label]="'COACH_TEAM_HISTORY_CLIENT' | translate">
            <option [ngValue]="null">{{ 'COACH_TEAM_HISTORY_ALL_CLIENTS' | translate }}</option>
            <option *ngFor="let c of clients" [ngValue]="c.id">{{ c.name }}</option>
          </select>
          <i-feather class="chevron" name="chevron-down" aria-hidden="true"></i-feather>
        </label>
        <label class="select">
          <i-feather class="lead" name="layers" aria-hidden="true"></i-feather>
          <select [(ngModel)]="module" (ngModelChange)="load(true)" [attr.aria-label]="'COACH_TEAM_HISTORY_MODULE' | translate">
            <option [ngValue]="null">{{ 'COACH_TEAM_HISTORY_ALL_MODULES' | translate }}</option>
            <option *ngFor="let m of modules" [ngValue]="m">{{ moduleLabel(m) | translate }}</option>
          </select>
          <i-feather class="chevron" name="chevron-down" aria-hidden="true"></i-feather>
        </label>
      </div>

      <ol class="items" *ngIf="items.length">
        <li *ngFor="let item of items">
          <span class="avatar" [ngClass]="'tone-' + tone(item.actorId)" aria-hidden="true">{{ initials(item.actorName) }}</span>
          <div class="what">
            <p class="sentence">
              <strong>{{ item.actorName || ('COACH_TEAM_HISTORY_SOMEONE' | translate) }}</strong>
              <span class="badge" *ngIf="item.assistant">{{ 'COACH_TEAM_ROLE_ASSISTANT' | translate }}</span>
              {{ sentenceKey(item) | translate:{ member: item.targetName || '', client: item.clientName || '' } }}<ng-container *ngIf="item.resource !== 'TEAM_MEMBER'">
                {{ ('COACH_TEAM_RESOURCE_' + item.resource) | translate }}<span class="name" *ngIf="item.targetName"> « {{ item.targetName }} »</span></ng-container>
            </p>
            <p class="meta">
              <span class="chip" *ngIf="moduleLabel(item.module) as label">{{ label | translate }}</span>
              <a class="client" *ngIf="item.clientId && item.resource !== 'TEAM_MEMBER'"
                 [routerLink]="['/clients/profil-client', item.clientId]">
                <i-feather name="user" aria-hidden="true"></i-feather>{{ item.clientName || ('COACH_TEAM_HISTORY_A_CLIENT' | translate) }}
              </a>
              <time class="when" [attr.datetime]="item.at">{{ when(item.at) }}</time>
            </p>
          </div>
        </li>
      </ol>
      <div class="empty" *ngIf="!loading && !items.length && !failed">
        <i-feather name="clock" aria-hidden="true"></i-feather>
        <p>{{ 'COACH_TEAM_HISTORY_EMPTY' | translate }}</p>
      </div>
      <p class="error" *ngIf="failed" role="alert">{{ 'COACH_TEAM_ERR_GENERIC' | translate }}</p>
      <div class="more" *ngIf="items.length < total">
        <button type="button" (click)="load(false)" [disabled]="loading">{{ 'COACH_TEAM_HISTORY_MORE' | translate }}</button>
      </div>
    </section>`,
  styleUrls: ['./team-history.component.scss'],
})
export class TeamHistoryComponent implements OnChanges {
  /** The members of the team (filter « who »). */
  @Input() members: TeamMember[] = [];
  @Input() clients: HistoryClient[] = [];
  /** The head coach (« You » in the filter). */
  @Input() ownerId: string | null = null;
  /** Opened on one client (from the client's page). */
  @Input() initialClientId: string | null = null;
  /** Équipe 2026-12-29: opened on one person (« Voir ce qu'a fait … » of the team page, or ?historyPerson=). */
  @Input() initialActorId: string | null = null;
  /** Changes when the team page changed something: the newest events are read again. */
  @Input() version = 0;

  readonly modules = HISTORY_MODULES;
  items: TeamActivityItem[] = [];
  total = 0;
  loading = false;
  failed = false;
  actorId: string | null = null;
  clientId: string | null = null;
  module: string | null = null;
  private page = 0;
  private request = 0;
  /** Équipe 2026-12-29: everyone seen in the history (removed assistants too); empty until read or when it fails. */
  private seenPeople: TeamActivityPerson[] = [];
  private peopleAsked = false;

  // TranslateService optional: tests build the component by hand (French dates then).
  constructor(private api: TeamApiService, private translate?: TranslateService) {}

  /** Day and time in the language of the app (Arabic with digits 0-9, as everywhere in the app). */
  when(at: string): string {
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(intlLocale(this.translate?.currentLang),
      { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
  }

  /**
   * People who can have changed something: the members with an account (an invitation not accepted yet has none),
   * then the assistants who have left the team, marked « (ancien membre) ».
   */
  get people(): HistoryPerson[] {
    return historyPeople(this.members, this.seenPeople);
  }

  byUserId(_index: number, person: HistoryPerson): string {
    return person.userId;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialClientId'] && this.initialClientId) this.clientId = this.initialClientId;
    if (changes['initialActorId'] && this.initialActorId) this.actorId = this.initialActorId;
    if (changes['version'] || changes['initialClientId'] || changes['initialActorId']) void this.load(true);
    // Read once, then again when the team page changed something (an assistant removed is now a former member).
    if (changes['version'] || !this.peopleAsked) void this.loadPeople();
  }

  /**
   * Équipe 2026-12-29: « Voir ce qu'a fait … » of the team page: everything this person did, for every client and
   * module (the other filters are cleared), read again even when the person was already chosen.
   */
  showPerson(userId: string): void {
    this.actorId = userId;
    this.clientId = null;
    this.module = null;
    void this.load(true);
  }

  /** GET /api/team/activity/people; when it fails, the filter keeps the current members only. */
  async loadPeople(): Promise<void> {
    this.peopleAsked = true;
    try {
      const people = await firstValueFrom(this.api.activityPeople());
      this.seenPeople = Array.isArray(people) ? people : [];
    } catch {
      /* the current members stay */
    }
  }

  async load(fresh: boolean): Promise<void> {
    const request = ++this.request;
    const page = fresh ? 0 : this.page + 1;
    this.loading = true;
    this.failed = false;
    try {
      const result = await firstValueFrom(this.api.activity({
        actorId: this.actorId, clientId: this.clientId, module: this.module, page, size: PAGE_SIZE,
      }));
      if (request !== this.request) return; // a newer filter was asked meanwhile
      this.items = fresh ? result.items : [...this.items, ...result.items];
      this.total = result.total;
      this.page = page;
    } catch {
      if (request === this.request) this.failed = true;
    } finally {
      if (request === this.request) this.loading = false;
    }
  }

  initials(name: string | null | undefined): string {
    const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
    return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
  }

  /** Same pastel tone as the person's avatar on the team page. */
  tone(id: string | null | undefined): number {
    let hash = 0;
    for (const char of id ?? '') hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return Math.abs(hash) % 5;
  }

  /** The verb of the sentence: a team event names its member, a change names what it changed. */
  sentenceKey(item: TeamActivityItem): string {
    return item.resource === 'TEAM_MEMBER' ? `COACH_TEAM_EVENT_${item.action}` : `COACH_TEAM_ACTION_${item.action}`;
  }

  moduleLabel(module: string | null): string | null {
    switch (module) {
      case 'TRAINING': case 'NUTRITION': case 'TRACKING': case 'PHOTOS': case 'CHAT': case 'NOTES': return `COACH_TEAM_MODULE_${module}`;
      case 'CLIENTS': return 'COACH_TEAM_HISTORY_MODULE_CLIENTS';
      case 'TEAM': return 'COACH_TEAM_MENU';
      default: return null;
    }
  }
}
