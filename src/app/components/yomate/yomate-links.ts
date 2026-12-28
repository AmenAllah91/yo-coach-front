/**
 * Fenko's answers made easy to read (2026-12-28, « organiser les réponses… un lien bleu qui mène vers l'endroit ») :
 * short paragraphs, lists "- ", steps "1. ", **bold**, and blue links [label](yocoach:<page>) to YoCoach pages.
 *
 * Nothing here becomes HTML: the text is cut into parts that the template shows with interpolation only. A link is
 * kept only for the pages below (the same list as YoMateGuide.LINKS on the server and fenko_links.dart in the app:
 * keep the three in step); a web address or an unknown page shows its label as plain text.
 */

export interface FenkoPageLink {
  path: string[];
  query?: Record<string, string>;
}

export interface FenkoPart {
  text: string;
  bold?: boolean;
  link?: FenkoPageLink;
}

export type FenkoLine = FenkoPart[];

export interface FenkoBlock {
  kind: 'p' | 'ul' | 'ol';
  lines: FenkoLine[];
  /** The number of the first step of a list "1. ". */
  start?: number;
}

const PAGES: Record<string, string[]> = {
  home: ['/coach-dashboard'],
  clients: ['/clients'],
  calendar: ['/calendar'],
  messages: ['/chat'],
  programs: ['/workout/program-library'],
  exercises: ['/workout/exercise-library'],
  'meal-plans': ['/nutrition/plans'],
  foods: ['/nutrition/custom-foods'],
  meals: ['/nutrition/meals'],
  replacements: ['/nutrition/food-replacement-groups'],
  questionnaires: ['/forms'],
  'questionnaire-answers': ['/forms/manage-checkins'],
  website: ['/websites/create'],
  'website-leads': ['/websites/leads'],
  'contact-form': ['/grow/contact-form'],
  branding: ['/theme'],
  settings: ['/configuration'],
  payments: ['/payments'],
  team: ['/team'],
  subscription: ['/subscription'],
  referral: ['/referral'],
  tasks: ['/tasks'],
};

/** The tabs of a client's page Fenko may open (profil-client ?tab=). */
const CLIENT_TABS = ['workouts', 'nutrition', 'progress', 'checkins', 'tasks'];

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The page of a link "yocoach:<page>", or null (unknown page, web address, bad id): then no link. */
export function fenkoPage(target: string): FenkoPageLink | null {
  if (!target.startsWith('yocoach:')) return null;
  const parts = target.slice('yocoach:'.length).replace(/^\/+|\/+$/g, '').split('/');
  const [page, id, tab] = parts;
  if (parts.length === 1 && Object.prototype.hasOwnProperty.call(PAGES, page)) return { path: PAGES[page] };
  if (!id || !ID.test(id)) return null;
  if (page === 'client' && parts.length === 2) return { path: ['/clients/profil-client', id] };
  if (page === 'client' && parts.length === 3 && CLIENT_TABS.includes(tab)) {
    return { path: ['/clients/profil-client', id], query: { tab } };
  }
  if (parts.length !== 2) return null;
  if (page === 'program') return { path: ['/workout/edit-workout', id] };
  if (page === 'meal-plan') return { path: ['/nutrition/create-full-plan', id] };
  if (page === 'questionnaire') return { path: ['/forms', id, 'edit'] };
  return null;
}

const INLINE = /\[([^\]\n]{1,160})\]\(([^)\s]{1,200})\)|\*\*([^*\n]{1,240})\*\*/g;

/** One line cut into plain text, bold words and links. */
export function fenkoLine(line: string): FenkoLine {
  const parts: FenkoLine = [];
  const push = (part: FenkoPart) => {
    if (!part.text) return;
    const last = parts[parts.length - 1];
    if (last && !last.bold && !last.link && !part.bold && !part.link) last.text += part.text;
    else parts.push(part);
  };
  let at = 0;
  for (const m of line.matchAll(INLINE)) {
    push({ text: line.slice(at, m.index) });
    if (m[1] !== undefined) {
      const label = m[1].replace(/\*\*/g, '');
      const link = fenkoPage(m[2]);
      push(link ? { text: label, link } : { text: label });
    } else {
      push({ text: m[3], bold: true });
    }
    at = (m.index ?? 0) + m[0].length;
  }
  push({ text: line.slice(at) });
  return parts;
}

const BULLET = /^\s*[-•*]\s+/;
const STEP = /^\s*(\d{1,2})[.)]\s+/;

/** The whole answer cut into paragraphs, lists and steps. */
export function fenkoBlocks(text: string): FenkoBlock[] {
  const blocks: FenkoBlock[] = [];
  let current: FenkoBlock | null = null;
  for (const raw of (text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      current = null;
      continue;
    }
    const step = STEP.exec(line);
    const kind: FenkoBlock['kind'] = BULLET.test(line) ? 'ul' : step ? 'ol' : 'p';
    const content = kind === 'ul' ? line.replace(BULLET, '') : kind === 'ol' ? line.replace(STEP, '') : line;
    if (!current || current.kind !== kind) {
      current = { kind, lines: [] };
      if (kind === 'ol') current.start = Number(step![1]);
      blocks.push(current);
    }
    current.lines.push(fenkoLine(content));
  }
  return blocks;
}
