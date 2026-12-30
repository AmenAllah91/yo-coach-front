import { Component, HostListener, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { YoMateService } from 'app/service/yomate.service';
import { YoMateMarkComponent } from '../yomate/yomate-mark.component';
import { FenkoLine, fenkoLine } from '../yomate/yomate-links';
import type { ShowMeGuide, ShowMeText, ShowMeThemeInfo } from './show-me.model';
import { ShowMeService } from './show-me.service';

/**
 * « Comment faire ? » (2026-12-28): the guides of the website, top right like Fenko. Searched as the coach types (no AI,
 * no credit), one guide's steps, then « Montre-moi » (the tour on the page), « Ouvrir la page » or « Fenko le fait ».
 */
@Component({
  selector: 'app-show-me-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, YoMateMarkComponent],
  templateUrl: './show-me-panel.component.html',
  styleUrls: ['./show-me-panel.component.scss'],
})
export class ShowMePanelComponent {
  readonly show = inject(ShowMeService);
  private readonly fenko = inject(YoMateService);

  query = '';
  /** The guides this coach can follow here, read when the list opens. */
  open: ShowMeGuide[] = [];
  /** 2026-12-30: the guides of the page the coach is on (« Sur cette page »), and the page's name. */
  here: ShowMeGuide[] = [];
  pageName = '';
  /** Every guide, folded under the guides of this page (open when the page has none). */
  allOpen = false;
  /** The guide on screen was chosen in « Sur cette page » (the admin's figures say so). */
  private fromHere = false;

  constructor() {
    effect(() => {
      if (this.show.panelOpen()) {
        untracked(() => {
          this.open = this.show.available();
          this.here = this.show.pageGuides();
          this.pageName = this.here.length ? this.show.pageName() : '';
          this.allOpen = !this.here.length;
          this.query = '';
        });
      }
    });
    // Fenko opens in the same corner: the list makes room.
    effect(() => {
      if (this.fenko.open()) untracked(() => this.show.closePanel());
    }, { allowSignalWrites: true });
  }

  get guide(): ShowMeGuide | undefined {
    return this.show.guide(this.show.selected());
  }

  get results(): ShowMeGuide[] {
    return this.query.trim() ? this.show.search(this.query, 6).filter((g) => this.open.includes(g)) : [];
  }

  guidesOf(theme: ShowMeThemeInfo): ShowMeGuide[] {
    return this.open.filter((g) => g.theme === theme.id);
  }

  get themes(): ShowMeThemeInfo[] {
    return this.show.themes().filter((t) => this.guidesOf(t).length);
  }

  /** The steps of the guide as a list: through the left menu first, then each written step. */
  get steps(): FenkoLine[] {
    const guide = this.guide;
    return guide ? this.show.cardSteps(guide).map((text) => fenkoLine(text)) : [];
  }

  line(text: Partial<ShowMeText> | undefined): FenkoLine {
    return fenkoLine(this.show.say(text));
  }

  select(id: string | null, fromHere = false): void {
    this.fromHere = fromHere;
    this.show.hovered.set(null);
    this.show.selected.set(id);
    this.show.notHere.set(false);
  }

  /** The guide under the mouse (or the keyboard) in « Sur cette page »: its button lights up on the page. */
  hover(guide: ShowMeGuide | null): void {
    this.show.hovered.set(guide?.id ?? null);
  }

  showSpots(): void {
    this.show.showSpots();
  }

  showMe(): void {
    const guide = this.guide;
    if (guide) void this.show.show(guide.id, null, this.fromHere ? 'here' : 'list');
  }

  openPage(): void {
    const guide = this.guide;
    if (guide) void this.show.openPage(guide);
  }

  askFenko(): void {
    const guide = this.guide;
    if (guide) this.show.askFenko(guide);
  }

  /** Nothing found: the question goes to Fenko, written in its box (the coach sends it, or not). */
  askFenkoQuestion(): void {
    const question = this.query.trim();
    this.show.closePanel();
    this.fenko.openChat(question);
  }

  get fenkoHere(): boolean {
    return this.show.fenkoHere();
  }

  close(): void {
    this.show.closePanel();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.show.panelOpen()) this.close();
  }

  /** A title in the screen's language. */
  title(text: Partial<ShowMeText>): string {
    return this.show.say(text);
  }
}
