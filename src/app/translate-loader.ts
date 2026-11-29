import { HttpClient } from '@angular/common/http';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';

// assets/i18n/*.json are not content-hashed by the build, so a browser can keep an
// older copy while the new bundle already uses new keys (raw keys in the UI).
// Versioning the URL per app load always fetches the translations shipped with the bundle.
const TRANSLATIONS_VERSION = Date.now();

/** In its own file so a component can use it without importing the app config (and its routes). */
export function createTranslateLoader(http: HttpClient): TranslateHttpLoader {
    return new TranslateHttpLoader(http, './assets/i18n/', `.json?v=${TRANSLATIONS_VERSION}`);
}
