import { CommonModule, registerLocaleData } from '@angular/common';
import localeAr from '@angular/common/locales/ar';
import localeFr from '@angular/common/locales/fr';
import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpClientModule,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import { APP_INITIALIZER, importProvidersFrom, LOCALE_ID, NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatDialogModule } from '@angular/material/dialog';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule, provideAnimations } from '@angular/platform-browser/animations';
import { provideRouter, RouterModule, withPreloading } from '@angular/router';
import { AuthInterceptor, sendsTokenTo } from '@config/AuthInterceptor';
import { ImageMetadataInterceptor } from '@config/image-metadata.interceptor';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { sidebarIcons } from './template/layout/sidebar/sidebar-icons';
import { taskIcons } from './components/clients/profil-client/client-tasks-tab/task-icons';
import { KeycloakAngularModule, KeycloakService } from 'keycloak-angular';
import { InfiniteScrollModule } from 'ngx-infinite-scroll';
import { NgxSpinnerModule } from 'ngx-spinner';
import { provideToastr, ToastrModule } from 'ngx-toastr';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { AccountUnavailableComponent } from './components/account-unavailable/account-unavailable.component';
import { SessionExpiredComponent } from './components/session-expired/session-expired.component';
import { ConnectionBannerComponent } from './components/connection-banner/connection-banner.component';
import { CoachingUnavailableComponent } from './components/clients/coaching-unavailable.component';
import { CallHostComponent } from './components/chat/video-call/call-host.component';
import { createTranslateLoader } from './app.config';
import { APP_ROUTE } from './app.routes';
import { LanguageService } from './template/core';
import { PageLoaderComponent } from './template/layout/page-loader/page-loader.component';
import {firstValueFrom} from "rxjs";
import {AuthService} from "@config/auth.service";
import { UserLanguageSyncService } from './service/user-language-sync.service';
import { FeatureSwitchService } from './service/feature-switch.service';
import { SessionExpiryService } from './service/session-expiry.service';
import { ConnectionStatusService } from './service/connection-status.service';
import {environment} from "@env/environment";
import { TeamSpaceService } from './service/team-space.service';
import { isPublicCoachHostname } from './config/public-coach-host';
import { PublicPagesPreloading } from './config/public-pages-preloading';
import { skipsSignInCheck } from './config/keycloak-config';
import { keepSignupSession, readSignupSession } from './config/signup-session';
import { storedLang } from './shared/i18n/app-lang';
import { AppDirectionality } from './shared/i18n/app-directionality';
import { Directionality } from '@angular/cdk/bidi';

// Date / number pipes: Arabic month and day names in Arabic (digits stay 0-9, Angular never changes them).
registerLocaleData(localeFr);
registerLocaleData(localeAr);

/** Locale of the date / number pipes: Arabic when chosen, otherwise the former default (en-US). */
export function appLocaleId(): string {
  return storedLang() === 'ar' ? 'ar' : 'en-US';
}

export function HttpLoaderFactory(http: HttpClient) {
  return createTranslateLoader(http);
}

/** Exported for its test (2026-12-25): the token rule given to Keycloak's own interceptor. */
export function initializeKeycloakAndSync(
  keycloak: KeycloakService,
  authService: AuthService,
  http: HttpClient,
  userLanguage: UserLanguageSyncService,
  featureSwitches?: FeatureSwitchService,
  sessionExpiry?: SessionExpiryService,
  connectionStatus?: ConnectionStatusService,
) {
  return async () => {
    const host = window.location.hostname;
    const path = window.location.pathname;

    const publicPaths = [
      '/video-viewer',
      '/terms',
    ];

    const isPublicPath = publicPaths.some((publicPath) =>
      path.startsWith(publicPath)
    );

    if (isPublicPath || skipsSignInCheck(path)) {
      console.log('Public page detected, skipping Keycloak init:', path);
      return true;
    }

    const isPublicHost = isPublicCoachHostname(host);

    if (isPublicHost) {
      console.log('Public coach website detected, skipping Keycloak init');
      return true;
    }

    console.log('Initializing Keycloak...');

    // 2027-01-01: signed in by the sign-up page (signup-session.ts): that sign-in has no Keycloak cookie, so it is
    // given here. Still valid: signed in without leaving the page; over: the usual check below.
    const signedUp = readSignupSession();
    const authenticated = await keycloak.init({
      config: {
        url: 'https://login-int.yo-coach.app',
        realm: 'yo-coach',
        clientId: 'front-app',
      },
      initOptions: {
        onLoad: 'check-sso',
        checkLoginIframe: false,
        ...(signedUp ? { token: signedUp.token, refreshToken: signedUp.refreshToken, idToken: signedUp.idToken } : {}),
      },
      // 2026-12-25: Keycloak's own interceptor (KeycloakAngularModule) added the token to every request, whatever the
      // site; like ours (AuthInterceptor), it now adds it only for this site and the YoCoach servers.
      shouldAddToken: (request) => sendsTokenTo(request.url),
    }).catch(err => {
      console.error('Keycloak initialization failed:', err);
      return false;
    });

    if (signedUp) keepSignupSession(keycloak, authenticated);

    if (authenticated) {
      // 2026-12-27: from now on the end of the session is shown in one clear window (session-expiry.service.ts).
      sessionExpiry?.start();
      // 2026-12-27: no Internet or YoCoach away is said in one banner (connection-status.service.ts).
      connectionStatus?.start();
      await authService.storeUserInfo();
      console.log('Keycloak initialized. Authenticated:', authenticated);
      // 2026-12-25: the admin's on / off switches are asked for now, alongside the sync and the account checks,
      // instead of after them: the pages behind featureOnGuard (coach site, contact form, preview…) opened ~0.35 s later.
      featureSwitches?.start();

      try {
        const user = await firstValueFrom(
          http.post<any>(`${environment.baseApiUrl}/public/sync`, {})
        );

        // Team of coaches (TEAM-10): in a head coach's space the screens keep working as that coach (userId set
        // by storeUserInfo); the synced account is the person who acts.
        if (user && user.id && !TeamSpaceService.storedOwnerId()) {
          sessionStorage.setItem('userId', user.id);
          console.log('User synced with backend:', user);
        }
      } catch (err) {
        console.error('Error syncing user with backend:', err);
      }
      // E-mails and notifications in the app's language (2026-12-22).
      userLanguage.start();
    }

    return authenticated;
  };
}


@NgModule({
  declarations: [
    AppComponent,
  ],
  imports: [
    AccountUnavailableComponent,
    SessionExpiredComponent,
    ConnectionBannerComponent,
    CoachingUnavailableComponent,
    CallHostComponent,
    BrowserAnimationsModule,
    CommonModule,
    RouterModule,
    PageLoaderComponent,
    KeycloakAngularModule,
    BrowserModule,
    AppRoutingModule,
    BrowserAnimationsModule,
    KeycloakAngularModule,
    HttpClientModule,
    InfiniteScrollModule,
    NgxSpinnerModule,
    FormsModule,
    ReactiveFormsModule,
    NgxDatatableModule,
    MatDialogModule,
    ToastrModule.forRoot({
      positionClass: 'toast-top-right',
      preventDuplicates: true,
    }),
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: HttpLoaderFactory,
        deps: [HttpClient]
      }
    })
  ],
  providers: [
    KeycloakService,
    provideHttpClient(withInterceptorsFromDi()),
    provideRouter(APP_ROUTE, withPreloading(PublicPagesPreloading)),
    provideToastr(),
    provideAnimations(),
    // {provide: LocationStrategy, useClass: HashLocationStrategy},
    // Photos leave without their GPS position and other metadata (2026-12-25), before AuthInterceptor sends them.
    {provide: HTTP_INTERCEPTORS, useClass: ImageMetadataInterceptor, multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true},
    LanguageService,
    // Arabic: the CDK components (ng-scrollbar of the sidebar, menus) follow <html dir> when the language changes.
    { provide: Directionality, useClass: AppDirectionality },
    importProvidersFrom(
      TranslateModule.forRoot({
        defaultLanguage: 'fr',
        loader: {
          provide: TranslateLoader,
          useFactory: createTranslateLoader,
          deps: [HttpClient],
        },
      })
    ),
    importProvidersFrom(FeatherModule.pick({ ...allIcons, ...sidebarIcons, ...taskIcons })),
    { provide: LOCALE_ID, useFactory: appLocaleId },
    {



      provide: APP_INITIALIZER,
      useFactory: initializeKeycloakAndSync,
      multi: true,
      deps: [KeycloakService, AuthService, HttpClient, UserLanguageSyncService, FeatureSwitchService, SessionExpiryService, ConnectionStatusService]
    }
  ],
  bootstrap: [AppComponent]
})
export class AppModule {
}
