// app.config.ts

import {HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';
import { ApplicationConfig, importProvidersFrom } from '@angular/core';
import { APP_ROUTE } from './app.routes';
import { provideRouter } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';
import { HashLocationStrategy, LocationStrategy } from '@angular/common';
import {LanguageService } from 'app/template/core';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { sidebarIcons } from './template/layout/sidebar/sidebar-icons';
import { taskIcons } from './components/clients/profil-client/client-tasks-tab/task-icons';
import { provideToastr } from 'ngx-toastr';
import {AuthInterceptor} from "@config/AuthInterceptor";
import { ImageMetadataInterceptor } from "@config/image-metadata.interceptor";
import {KeycloakService} from "keycloak-angular";

import { createTranslateLoader } from './translate-loader';

export { createTranslateLoader };

export const appConfig: ApplicationConfig = {
    providers: [
        KeycloakService,
        provideHttpClient( withInterceptorsFromDi()),
        provideRouter(APP_ROUTE),
        provideToastr(),
        provideAnimations(),
        { provide: LocationStrategy, useClass: HashLocationStrategy },
        { provide: HTTP_INTERCEPTORS, useClass: ImageMetadataInterceptor, multi: true },
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        LanguageService,
        importProvidersFrom(
            TranslateModule.forRoot({
                defaultLanguage: 'en',
                loader: {
                    provide: TranslateLoader,
                    useFactory: createTranslateLoader,
                    deps: [HttpClient],
                },
            })
        ),
        importProvidersFrom(FeatherModule.pick({ ...allIcons, ...sidebarIcons, ...taskIcons }))
    ],

};
