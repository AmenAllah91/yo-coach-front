import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';
import { applyDocumentLang, storedLang } from './app/shared/i18n/app-lang';

// Right to left from the first paint when Arabic was chosen (before Angular starts).
applyDocumentLang(storedLang());

platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch(err => console.error(err));
