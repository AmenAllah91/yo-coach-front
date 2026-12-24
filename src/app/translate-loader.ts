import { HttpClient } from '@angular/common/http';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';
import { TRANSLATIONS_BUILD_VERSION } from './translations-version';

// assets/i18n/*.json are not content-hashed by the build, so a browser can keep an
// older copy while the new bundle already uses new keys (raw keys in the UI).
// The URL carries a version of their content, written at build time (scripts/translations-version.js): the browser
// keeps them between visits and fetches them again only when a text changed. While developing: one per app load.
const TRANSLATIONS_VERSION = TRANSLATIONS_BUILD_VERSION || String(Date.now());

/** In its own file so a component can use it without importing the app config (and its routes). */
export function createTranslateLoader(http: HttpClient): TranslateHttpLoader {
    return new TranslateHttpLoader(http, './assets/i18n/', `.json?v=${TRANSLATIONS_VERSION}`);
}
