/**
 * « Montre-moi » (2026-12-28): written guides of the coach website. Each step frames a real button of the page (its
 * `data-guide` marker) and says what to do; the step goes on when the coach does it. No AI, no credit.
 */

import type { FeatureSwitchCode } from 'app/service/feature-switch.service';
import type { TeamModule } from 'app/service/team-space.service';

export type ShowMeLang = 'fr' | 'en' | 'ar';

/** A text in the three languages of the website. `{KEY}` puts the label of a button in bold, as the screen shows it. */
export type ShowMeText = Record<ShowMeLang, string>;

export type ShowMeTheme = 'clients' | 'workout' | 'nutrition' | 'questionnaires' | 'business' | 'account';

/**
 * What else a guide needs to be offered (2026-12-29): its own subscription page (not a coach invited by YoCoach, an
 * account with a subscription), the referral program open, a place for an assistant in the offer, Fenko there; the
 * programs in PDF / Excel on in the coach's settings (2026-12-30).
 */
export type ShowMeNeed = 'billing' | 'referral' | 'team-seats' | 'fenko' | 'workout-files';

/**
 * Where a guide was opened (2026-12-29, for the admin's figures): the list of guides (« ? »), Fenko, « Premiers pas »,
 * the link of an empty page (« Montre-moi comment »), or « Sur cette page » (2026-12-30: its list or a numbered dot on
 * the page).
 */
export type ShowMeSource = 'list' | 'fenko' | 'first-steps' | 'page' | 'here';

export interface ShowMeStep {
  /** The marker of the element to frame: a token of its `data-guide` attribute. */
  target: string;
  text: ShowMeText;
  /** The step goes on by itself when the coach clicks the framed element. */
  click?: boolean;
  /** The step goes on by itself once the page's address starts with this (a click that opens another page). */
  waitFor?: string;
  /** Skipped when it is not on the screen (a window that does not always open). */
  optional?: boolean;
  /** Skipped when the guide is shown for one client: the client is already chosen. */
  pickClient?: boolean;
  /**
   * 2026-12-30: what is missing when the page shows its empty list instead of the button (an element marked
   * `data-guide-empty="<target>"`): no client, no program, no questionnaire... The bubble says it, and offers the guide
   * that makes it first.
   */
  empty?: { text: ShowMeText; guide?: string };
}

export interface ShowMeGuide {
  id: string;
  theme: ShowMeTheme;
  /** The page where the guide starts (the path of its entry in the left menu, when it has one). */
  route: string;
  query?: Record<string, string>;
  /** For one client: the guide starts on the client's page, on this tab (profil-client ?tab=). */
  clientTab?: string;
  /** Not in a team space: a page of the account owner only. */
  ownerOnly?: boolean;
  /** The page is not in the left menu (« Paramètres » is in the account menu): it opens directly. */
  noMenu?: boolean;
  /** Offered only while this switch of the admin is on (a page outside the menu that the switch closes). */
  feature?: FeatureSwitchCode;
  /**
   * Offered only while the coach's offer includes it (a plan feature: feature.checkins, feature.tasks...). The menu keeps
   * such a page with a padlock, and the server refuses what the guide makes.
   */
  plan?: string;
  /** In an assistant's team space: the part of the account it needs, to change it (`read`: to look only). */
  team?: { module: TeamModule; read?: boolean };
  needs?: ShowMeNeed;
  /** Starts where the coach is (Fenko's round is on every page): no menu first, no page opened. */
  anywhere?: boolean;
  /**
   * Other pages where the guide helps (2026-12-30, « Sur cette page »): listed there too, after the guides that start
   * there (« Envoyer un questionnaire » starts on a client's page, and helps on the page of the questionnaires).
   */
  pages?: string[];
  /** Search words, any language, without accents. */
  words: string;
  title: ShowMeText;
  steps: ShowMeStep[];
  /** Something to know, shown with the steps. */
  note?: ShowMeText;
  /** Said at the end: how to check it worked. */
  done?: ShowMeText;
  /** What the coach can ask Fenko instead (« Fenko le fait »), when Fenko can do it. */
  fenko?: ShowMeText;
}

export interface ShowMeThemeInfo {
  id: ShowMeTheme;
  title: ShowMeText;
}

/** One step of a tour on screen: a written step, or the first step that goes through the left menu. */
export interface ShowMeTourStep extends ShowMeStep {
  menu?: boolean;
}

export interface ShowMeTour {
  guide: ShowMeGuide;
  steps: ShowMeTourStep[];
  index: number;
  finished: boolean;
  /** The guide shown for one client (Fenko's link names the client). */
  clientId?: string;
  /** This showing, for the admin's figures (each step says it); none: nothing is sent. */
  run?: string;
  source?: ShowMeSource;
  /** The page it was started from (its steps depend on it): kept to take the guide back after a reload. */
  from?: string;
}
