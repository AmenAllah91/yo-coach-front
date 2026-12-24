import { Injectable, computed, inject, signal } from '@angular/core';
import { TeamApiService, TeamAuthor } from './team-api.service';
import { TeamSpaceService } from './team-space.service';

/** Anything of the library: who made it (null or absent: the head coach himself). */
export interface TeamLibraryItem {
  authorId?: string | null;
}

/**
 * The library a team shares (2026-12-24): « Créé par Sami », « Les miens », and what an assistant without
 * « Peut modifier la bibliothèque » cannot change (he assigns and duplicates it; the server refuses the rest).
 * A coach who works alone sees nothing of this.
 */
@Injectable({ providedIn: 'root' })
export class TeamLibraryService {
  private readonly space = inject(TeamSpaceService);
  private readonly api = inject(TeamApiService);
  private readonly authors = signal<TeamAuthor[]>([]);
  private asked = false;

  /** Several people write in this library: names and « Les miens » are worth showing. */
  readonly shared = computed(() => this.authors().length > 1);

  /** Asked once per visit (opening another space loads the whole app again). */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    this.api.authors().subscribe({
      next: (authors) => this.authors.set(Array.isArray(authors) ? authors : []),
      error: () => (this.asked = false), // an older server: no names, as before
    });
  }

  /** The signed-in person as an author: null for the head coach in his own space. */
  private me(): string | null {
    return this.space.isTeamSpace() ? sessionStorage.getItem('actorId') : null;
  }

  isMine(item: TeamLibraryItem | null | undefined): boolean {
    return (item?.authorId ?? null) === this.me();
  }

  /** The item can be used and copied, not changed. */
  locked(item: TeamLibraryItem | null | undefined): boolean {
    return !!item && this.space.isTeamSpace() && this.space.active()?.libraryEdit === false && !this.isMine(item);
  }

  /**
   * Removing is stricter than changing: only the head coach and the person who created the item, even with the right to
   * change the library (a model removed by mistake is missing to the whole team). An older server: as before.
   */
  removable(item: TeamLibraryItem | null | undefined): boolean {
    if (!this.space.isTeamSpace() || typeof this.space.active()?.libraryEdit !== 'boolean') return true;
    return !!item && this.isMine(item);
  }

  /** « Modèle de Sami », or « Modèle de votre équipe » while (or if) the name is not known. */
  lockedTitleKey(item: TeamLibraryItem | null | undefined): string {
    return this.authorName(item) ? 'TEAM_LIBRARY.READ_ONLY_TITLE' : 'TEAM_LIBRARY.READ_ONLY_TITLE_TEAM';
  }

  /** The name for « Créé par … »; null for one's own items, and when nobody else writes here. */
  authorName(item: TeamLibraryItem | null | undefined): string | null {
    if (!item || !this.shared() || this.isMine(item)) return null;
    const id = item.authorId ?? null;
    return this.authors().find((author) => (id === null ? author.owner : author.id === id))?.name || null;
  }
}
