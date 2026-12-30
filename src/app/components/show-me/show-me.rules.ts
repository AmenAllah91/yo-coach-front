import type { TeamLevel, TeamModule } from 'app/service/team-space.service';
import type { ShowMeGuide, ShowMeLang, ShowMeNeed, ShowMeText, ShowMeTourStep } from './show-me.model';

/**
 * « Montre-moi » (2026-12-28): the rules without the browser (search, texts, steps), checked by tests/show-me.test.cjs.
 */

/** The language of the screen, as the guides are written (English for any other). */
export function showMeLang(lang: string | null | undefined): ShowMeLang {
  const code = (lang || '').toLowerCase();
  if (code.startsWith('fr')) return 'fr';
  if (code.startsWith('ar')) return 'ar';
  return 'en';
}

/** The text in the screen's language (another one if it is missing, never nothing). */
export function textIn(text: Partial<ShowMeText> | null | undefined, lang: ShowMeLang): string {
  return (text?.[lang] || text?.en || text?.fr || '').trim();
}

/**
 * `{KEY}` becomes the label of that button, in bold, as the screen shows it (`label` reads the translation).
 * A key without text keeps its name, so a test sees it.
 */
export function fillLabels(text: string, label: (key: string) => string): string {
  return text.replace(/\{([A-Z0-9_.]+)\}/g, (_, key: string) => `**${(label(key) || key).replace(/\*/g, '').trim()}**`);
}

/** The keys a text names with `{KEY}`. */
export function labelKeys(text: string): string[] {
  return [...text.matchAll(/\{([A-Z0-9_.]+)\}/g)].map((m) => m[1]);
}

// ------------------------------------------------------------------ offered or not

/** What decides whether a guide can be done here (2026-12-29), read from the page by ShowMeService. */
export interface ShowMeHere {
  teamSpace: boolean;
  /** The assistant's level for a part of the account (« EDIT » in one's own space). */
  level(module: TeamModule): TeamLevel;
  /** A switch of the admin is on. */
  switchOn(code: string): boolean;
  /** The coach's offer does not include this feature (unknown = not locked: the server checks anyway). */
  planLocked(code: string): boolean;
  has(need: ShowMeNeed): boolean;
  /** The page is in the left menu now (the menu hides what the switches, the settings or a team space close). */
  inMenu(route: string): boolean;
}

/**
 * A guide is offered only where it can be done: what the admin turned off, what the offer does not include, what the
 * assistant may not do in the head coach's space, a page of the account owner in a team space: none of them.
 */
export function guideOpen(guide: ShowMeGuide, here: ShowMeHere): boolean {
  if (guide.ownerOnly && here.teamSpace) return false;
  if (guide.feature && !here.switchOn(guide.feature)) return false;
  if (guide.plan && here.planLocked(guide.plan)) return false;
  if (guide.needs && !here.has(guide.needs)) return false;
  if (guide.team && here.teamSpace) {
    const level = here.level(guide.team.module);
    if (level === 'NONE' || (level === 'READ' && !guide.team.read)) return false;
  }
  return !!guide.noMenu || !!guide.anywhere || here.inMenu(guide.route);
}

// ------------------------------------------------------------------ search, free (no AI)

/** Lower case, no accents; Arabic without its short vowels, and one form of alif, ya and ta marbuta. */
export function plain(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0621-\u064A]+/g, ' ')
    .trim();
}

/** Words that say nothing about the task (« comment je fais pour… »), in the three languages. */
const EMPTY_WORDS = new Set((
  'comment je j tu vous un une le la les l d des du de en et ou a au aux mon ma mes ce cet cette ces que qui quoi ne n pas '
  + 'faire fait fais mettre met pour veux voudrais peux puis dois faut il on est c moi me m montre montrez montrer aide aidez svp stp '
  + 'sur dans avec mes nos notre votre vos son sa ses leur leurs y ou est-ce quel quelle quels quelles '
  + 'how do does i can want need to the an my me show help please where is are what which with on in of for a it this that put '
  + 'كيف انا اريد ممكن من في على الى عن هل ماذا اين لي ل ب و ان التي الذي هذا هذه ساعدني ارني'
).split(' '));

/** The words of a question that count. */
export function searchWords(question: string): string[] {
  return plain(question).split(' ').filter((w) => w.length >= 2 && !EMPTY_WORDS.has(w));
}

/** Two words meet when they share their beginning (« invitation » finds « inviter », « clients » finds « client »). */
export function wordsMeet(asked: string, known: string): boolean {
  if (known.startsWith(asked) && asked.length >= 2) return true;
  const shorter = Math.min(asked.length, known.length);
  if (shorter < 3) return false;
  let same = 0;
  while (same < shorter && asked[same] === known[same]) same++;
  return same >= Math.min(5, shorter);
}

/**
 * The guides that answer a question, best first (at most `max`). A word of the title in the screen's language counts
 * 3, another known word 1; most of the asked words must be found.
 */
export function searchGuides(guides: ShowMeGuide[], question: string, lang: ShowMeLang, max = 4): ShowMeGuide[] {
  const asked = searchWords(question);
  if (!asked.length || plain(question).length < 3) return [];
  const needed = asked.length <= 2 ? asked.length : Math.ceil(asked.length * 0.6);
  return guides
    .map((guide, order) => {
      const title = plain(textIn(guide.title, lang)).split(' ');
      const other = plain([guide.words, guide.title.fr, guide.title.en, guide.title.ar].join(' ')).split(' ');
      const scores = asked.map((w) => (title.some((t) => wordsMeet(w, t)) ? 3 : other.some((t) => wordsMeet(w, t)) ? 1 : 0));
      const found = scores.filter((s) => s > 0).length;
      const score = scores.reduce((sum, s) => sum + s, 0);
      return { guide, order, score: found >= needed ? score : 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, max)
    .map((x) => x.guide);
}

// ------------------------------------------------------------------ the steps of a tour

/** The page's path, without its query (« /clients?x=1 » → « /clients »). */
export function pathOf(url: string): string {
  return (url || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/**
 * The steps shown on screen. Through the left menu first when the coach is elsewhere; for one client, the client's
 * page opens directly and the steps that choose the client are left out.
 */
export function tourSteps(guide: ShowMeGuide, options: { url: string; clientId?: string | null }): ShowMeTourStep[] {
  const forClient = !!options.clientId && !!guide.clientTab;
  const steps: ShowMeTourStep[] = guide.steps.filter((s) => !(forClient && s.pickClient));
  if (forClient || guide.noMenu || guide.anywhere || pathOf(options.url) === pathOf(guide.route)) return steps;
  const menu: ShowMeTourStep = {
    target: `menu:${guide.route}`,
    text: { fr: '', en: '', ar: '' },
    menu: true,
    waitFor: guide.route,
  };
  return [menu, ...steps];
}

/**
 * The page the step waits for is open: the same path, or, when it ends with « / », any page under it
 * (« /clients/profil-client/ » is reached by « /clients/profil-client/42 »).
 */
export function reached(url: string, waitFor: string | undefined): boolean {
  if (!waitFor) return false;
  const path = pathOf(url);
  if (waitFor.endsWith('/')) return `${path}/`.startsWith(waitFor);
  return path === pathOf(waitFor);
}

// ------------------------------------------------------------------ the guides of the page (2026-12-30)

/** The client's page (« /clients/profil-client/42?tab=workouts »): the client's id, else null. */
export function clientOfPage(url: string): string | null {
  const m = /^\/clients\/profil-client\/([^/]+)$/.exec(pathOf(url));
  return m ? decodeURIComponent(m[1]) : null;
}

/** The `tab` of the page's address (« ?tab=plan »), else null. */
export function tabOfPage(url: string): string | null {
  const query = (url || '').split('#')[0].split('?')[1] ?? '';
  for (const part of query.split('&')) {
    const [name, value] = part.split('=');
    if (name === 'tab' && value) return decodeURIComponent(value);
  }
  return null;
}

/**
 * The guides of the page the coach is on (« Sur cette page »), in the order of the list: those that start here, then
 * those that help here (`pages`). On a client's page: the guides for one client, the open tab's first. A page with tabs
 * (« Paramètres ») keeps the guides of the open tab, or all of them when no tab is in the address.
 */
export function guidesOfPage(guides: ShowMeGuide[], url: string): ShowMeGuide[] {
  const tab = tabOfPage(url);
  if (clientOfPage(url)) {
    const forClient = guides.filter((g) => g.clientTab);
    return [...forClient.filter((g) => g.clientTab === tab), ...forClient.filter((g) => g.clientTab !== tab)];
  }
  const path = pathOf(url);
  const starts = guides.filter((g) => pathOf(g.route) === path && (!tab || !g.query?.['tab'] || g.query['tab'] === tab));
  const helps = guides.filter((g) => !starts.includes(g) && (g.pages ?? []).some((p) => pathOf(p) === path));
  return [...starts, ...helps];
}

/** « 2–8 », « 2, 5 », « 3 »: the numbers of the guides that share one button of the page. */
export function numbersLabel(numbers: number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.length > 2 && sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1)) return `${sorted[0]}–${sorted[sorted.length - 1]}`;
  return sorted.join(', ');
}

/** A menu entry: its path and the titles of the menu, its group first. */
export interface ShowMeMenuItem {
  path: string;
  title: string;
  submenu?: ShowMeMenuItem[];
}

/** The titles to click in the left menu to reach a page (« Entraînement », « Programmes »), or [] if it is not there. */
export function menuTitles(items: ShowMeMenuItem[], route: string): string[] {
  for (const item of items) {
    if (item.submenu?.length) {
      const sub = item.submenu.find((s) => pathOf(s.path) === pathOf(route));
      if (sub) return [item.title, sub.title];
    } else if (item.path && pathOf(item.path) === pathOf(route)) {
      return [item.title];
    }
  }
  return [];
}

/**
 * 2026-12-30: the page sent with a search that found no guide, without what names a person or a thing: a part of the
 * address with a digit (an id) becomes « - » (« /clients/profil-client/- »).
 */
export function pageOfSearch(url: string): string {
  const parts = pathOf(url).split('/').map((part) => (/\d/.test(part) ? '-' : part));
  return parts.join('/').slice(0, 80) || '/';
}
