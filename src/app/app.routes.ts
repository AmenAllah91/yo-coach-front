import { accountAccessGuard } from './config/guard/account-access.guard';
import { coachingAccessGuard } from './config/guard/coaching-access.guard';
// app.routes.ts

import { CanActivateFn, Route } from '@angular/router';
import { adminGuard, coachDiagnosticsGuard, staffGuard } from './config/guard/admin.guard';
import { openSupportGuard } from './config/guard/support.guard';
import { homeRedirectGuard } from './config/guard/default-redirect.guard';
import { MainLayoutComponent } from './template/layout/app-layout/main-layout/main-layout.component';

import { inject } from '@angular/core';
import { AuthGuard } from '@config/guard/auth.guard';
import { coachOnboardingChildGuard, coachOnboardingEntryGuard, coachOnboardingGuard } from './config/guard/coach-onboarding.guard';
import { unsavedChangesGuard } from './config/guard/unsaved-changes.guard';
import { clientOnboardingEntryGuard, clientOnboardingGuard } from './config/guard/client-onboarding.guard';
import { ownerOnlyChildGuard, teamAccountGuard, teamSpaceGuard } from './config/guard/team-space.guard';
import { toSubscriptionPage } from './components/my-subscription/subscription-page';
import { featureOnGuard } from '@shared/feature-switch/feature-on.guard';
import { clientPagesChildGuard, coachPageGuard } from './config/guard/client-pages.guard';

const isAuthenticated: CanActivateFn = (route, state) =>
  inject(AuthGuard).isAccessAllowed(route, state);

export const APP_ROUTE: Route[] = [
  // Team of coaches (TEAM-09): the invitation link (public) and the page of an assistant without team.
  { path: 'team/join', loadComponent: () => import('./components/team/team-join.component').then((m) => m.TeamJoinComponent) },
  { path: 'team/none', canActivate: [isAuthenticated], loadComponent: () => import('./components/team/team-none.component').then((m) => m.TeamNoneComponent) },
  { path: 'account-unavailable', canActivate: [isAuthenticated], loadComponent: () => import('./components/account-unavailable/account-unavailable.component').then(m=>m.AccountUnavailableComponent) },
  { path: 'coaching-unavailable', loadComponent: () => import('./components/clients/coaching-unavailable.component').then((m) => m.CoachingUnavailableComponent), canActivate: [isAuthenticated] },
  {
    path: 'invitation/:token',
    loadComponent: () => import('./components/clients/invitation/invitation.component').then((m) => m.InvitationComponent),
  },
  {
    // The same invitation, at an address the Android app does not open (2026-12-21, see client-invitation-link.ts).
    path: 'accept-invitation/:token',
    loadComponent: () => import('./components/clients/invitation/invitation.component').then((m) => m.InvitationComponent),
  },
  {
    // The coach's sign-up link (no email): the client asks to join, the coach accepts or declines.
    path: 'join/:token',
    loadComponent: () => import('./components/clients/join/join.component').then((m) => m.JoinComponent),
  },
  {
    // A client without a coach yet: their request waiting for the coach's answer.
    path: 'join-pending',
    loadComponent: () => import('./components/clients/join/join-pending.component').then((m) => m.JoinPendingComponent),
    canActivate: [isAuthenticated],
  },
  {
    path: 'coach-onboarding',
    loadComponent: () => import('./components/coach-onboarding/coach-onboarding.component').then((m) => m.CoachOnboardingComponent),
    canActivate: [isAuthenticated, accountAccessGuard, coachingAccessGuard, coachOnboardingEntryGuard],
  },
  {
    // Seen once after the onboarding questionnaire: how the coach wants to start (example client or from scratch).
    path: 'coach-welcome',
    loadComponent: () => import('./components/coach-welcome/coach-welcome.component').then((m) => m.CoachWelcomeComponent),
    // 2026-12-25: a coach page: a client goes to their own home.
    canActivate: [isAuthenticated, accountAccessGuard, coachingAccessGuard, coachOnboardingGuard, coachPageGuard],
  },
  {
    path: 'client-onboarding',
    loadComponent: () => import('./components/client-onboarding/client-onboarding.component').then((m) => m.ClientOnboardingComponent),
    canActivate: [isAuthenticated, accountAccessGuard, coachingAccessGuard, clientOnboardingEntryGuard],
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [isAuthenticated, teamSpaceGuard, accountAccessGuard, coachingAccessGuard, coachOnboardingGuard, clientOnboardingGuard],
    // 2026-12-25: clientPagesChildGuard sends a client who opens a coach or administration page to their own home.
    canActivateChild: [clientPagesChildGuard, ownerOnlyChildGuard, accountAccessGuard, coachingAccessGuard, coachOnboardingChildGuard],
    children: [
      // "/" has no page: each role goes to its home (the sign-in and the registration send the user back here).
      { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
      // Team of coaches (TEAM-09): the head coach's team page.
      { path: 'team', loadComponent: () => import('./components/team/team.component').then((m) => m.TeamComponent) },
      // « Mon compte » of an assistant in a head coach's space (audit équipe 2026-12-28): password, e-mail, delete his
      // account. Not under an owner-only address (Réglages are the head coach's there).
      { path: 'my-account', canActivate: [teamAccountGuard], loadComponent: () => import('./components/team/team-account.component').then((m) => m.TeamAccountComponent) },
      {path:'admin/subscriptions',canActivate:[staffGuard('ROLE_FINANCE')],data:{mode:'subscriptions'},loadComponent:()=>import('./components/admin/billing/admin-billing.component').then(m=>m.AdminBillingComponent)},
      {path:'admin/plans',canActivate:[adminGuard],data:{mode:'plans'},loadComponent:()=>import('./components/admin/billing/admin-billing.component').then(m=>m.AdminBillingComponent)},
      {path:'admin/payments',canActivate:[staffGuard('ROLE_FINANCE')],loadComponent:()=>import('./components/admin/payments/admin-payments.component').then(m=>m.AdminPaymentsComponent)},
      {path:'admin/foods',redirectTo:'nutrition/custom-foods',pathMatch:'full'},
      {path:'admin/history',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/history/admin-history.component').then(m=>m.AdminHistoryComponent)},
      // 2026-12-09: accounts whose profile address is not their sign-in address (admin repair, one at a time).
      {path:'admin/emails',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/email-mismatches/admin-email-mismatches.component').then(m=>m.AdminEmailMismatchesComponent)},
      {path:'admin/announcements',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/announcements/admin-announcements.component').then(m=>m.AdminAnnouncementsComponent)},
      // 2026-12-11: turn a feature off for every coach (AI, referral, video calls), then on again.
      {path:'admin/features',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/feature-switches/admin-feature-switches.component').then(m=>m.AdminFeatureSwitchesComponent)},
      // 2026-12-29: the official launch (the day, the invited coaches, the celebration window), administrators only.
      {path:'admin/launch',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/launch/admin-launch.component').then(m=>m.AdminLaunchComponent)},
      {path:'admin/invitations',canActivate:[staffGuard('ROLE_SUPPORT')],loadComponent:()=>import('./components/admin/coach-invites/admin-coach-invites.component').then(m=>m.AdminCoachInvitesComponent)},
      // 2026-12-14: « Ton avis » sent by the users, read by administrators and Support.
      // Messages audit 2026-12-25 (G5): « Signaler » from the apps, handled within 24 hours.
      {path:'admin/chat-reports',canActivate:[staffGuard('ROLE_SUPPORT')],loadComponent:()=>import('./components/admin/chat-reports/admin-chat-reports.component').then(m=>m.AdminChatReportsComponent)},
      {path:'admin/feedback',canActivate:[staffGuard('ROLE_SUPPORT')],loadComponent:()=>import('./components/admin/app-feedback/admin-app-feedback.component').then(m=>m.AdminAppFeedbackComponent)},
      // « Support YoCoach » (2027-01-02): the coaches' requests, taken and answered live by administrators and Support.
      {path:'admin/support',canActivate:[staffGuard('ROLE_SUPPORT')],loadComponent:()=>import('./components/admin/support-desk/admin-support-desk.component').then(m=>m.AdminSupportDeskComponent)},
      // The link of the e-mail « L'équipe YoCoach vous a répondu »: the support window opens (no page of its own).
      { path: 'support', canActivate: [openSupportGuard], children: [] },
      // « Montre-moi » (2026-12-29): the figures of the guides, administrators only (as the server).
      {path:'admin/guides',canActivate:[adminGuard],loadComponent:()=>import('./components/admin/show-me/admin-show-me.component').then(m=>m.AdminShowMeComponent)},
      {
        path: 'admin/coaches', canActivate: [coachDiagnosticsGuard],
        loadComponent: () => import('./components/admin/coaches/admin-coaches.component').then(m => m.AdminCoachesComponent),
      },
      {
        path: 'admin/coaches/:id', canActivate: [coachDiagnosticsGuard],
        loadComponent: () => import('./components/admin/coaches/admin-coaches.component').then(m => m.AdminCoachesComponent),
      },
      {
        path: 'admin/dashboard',
        canActivate: [adminGuard],
        loadComponent: () => import('./components/admin/dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
      },
      {
        path: 'forms/create-form',
        loadComponent: () => import('./components/forms/create-form/create-form.component').then((m) => m.CreateFormComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      { path: 'assignments/me', loadComponent: () => import('./components/forms/my-assignments-component/my-assignments.component').then((m) => m.MyAssignmentsComponent) },
      { path: 'assignments/:id/fill', loadComponent: () => import('./components/forms/assignment-fill-component/assignment-fill.component').then((m) => m.AssignmentFillComponent) },
      {
        path: 'forms/:id/edit',
        loadComponent: () => import('./components/forms/create-form/create-form.component').then((m) => m.CreateFormComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      { path: 'forms', loadComponent: () => import('./components/forms/forms-list/forms-list.component').then((m) => m.FormsListComponent) },
      {
        path: 'workout/exercise-library',
        loadComponent: () => import('./components/exercise-library/exercise-library.component').then((m) => m.ExerciseLibraryComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients',
        loadComponent: () => import('./template/clients.component').then((m) => m.ClientsComponent),
      },
      {
        path: 'clients/profil-client/:id',
        loadComponent: () => import('./components/clients/profil-client/profil-client.component').then((m) => m.ProfilClientComponent),
      },
      {
        path: 'clients/client-workouts',
        loadComponent: () => import('./components/clients/client-workouts/client-workouts.component').then((m) => m.ClientWorkoutsComponent),
      },
      {
        path: 'clients/client-nutrition',
        loadComponent: () => import('./components/clients/client-nutrition/client-nutrition.component').then((m) => m.ClientNutritionComponent),
      },
      // A day of a client's program edited over the client's profile (the « day » outlet of the layout, day-outlet.ts).
      {
        path: 'workout/:idClient/:id/:day',
        outlet: 'day',
        loadComponent: () => import('./components/program-library/create-workout/create-workout.component').then((m) => m.CreateWorkoutComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'full-plan/:idClient/:id/:day',
        outlet: 'day',
        loadComponent: () => import('./components/nutrition/create-full-plan/create-full-plan.component').then((m) => m.CreateFullPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'macro-plan/:idClient/:id/:day',
        outlet: 'day',
        loadComponent: () => import('./components/nutrition/create-macro-plan/create-macro-plan.component').then((m) => m.CreateMacroPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'macro-day/:idClient/:id/:day',
        outlet: 'day',
        loadComponent: () => import('./components/nutrition/create-macro-plan-total-day/create-macro-plan-total-day.component').then((m) => m.CreateMacroPlanTotalDayComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'workout/program-library',
        loadComponent: () => import('./components/program-library/program-library.component').then((m) => m.ProgramLibraryComponent),
      },
      {
        // Public templates (2026-11-18): ready-made programs of the admin, shown to every coach, who copies them.
        path: 'workout/public-templates',
        loadComponent: () => import('./components/program-library/program-library.component').then((m) => m.ProgramLibraryComponent),
        data: { tab: 'templates' },
      },
      {
        path: 'workout/create-workout',
        loadComponent: () => import('./components/program-library/create-workout/create-workout.component').then((m) => m.CreateWorkoutComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-workout/:idClient',
        loadComponent: () => import('./components/program-library/create-workout/create-workout.component').then((m) => m.CreateWorkoutComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-workout/:idClient/edit/:id',
        loadComponent: () => import('./components/program-library/create-workout/create-workout.component').then((m) => m.CreateWorkoutComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'workout/edit-workout/:id',
        loadComponent: () => import('./components/program-library/create-workout/create-workout.component').then((m) => m.CreateWorkoutComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'calendar',
        loadComponent: () => import('./components/calendar/calendar-clients/calendar-clients.component').then((m) => m.CalendarClientsComponent),
      },
      {
        path: 'nutrition/foods',
        loadComponent: () => import('./components/nutrition/foods/foods.component').then((m) => m.FoodsComponent),
      },
      {
        path: 'nutrition/custom-foods',
        loadComponent: () => import('./components/nutrition/custom-foods/custom-foods.component').then((m) => m.CustomFoodsComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/meals',
        loadComponent: () => import('./components/nutrition/meals/meals-list.component').then(m => m.MealsListComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/meals/create',
        loadComponent: () => import('./components/nutrition/meals/meal-editor.component').then(m => m.MealEditorComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/meals/:id',
        loadComponent: () => import('./components/nutrition/meals/meal-editor.component').then(m => m.MealEditorComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/food-replacement-groups',
        loadComponent: () => import('./components/nutrition/food-replacement-groups/food-replacement-groups.component').then((m) => m.FoodReplacementGroupsComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/plans',
        loadComponent: () => import('./components/nutrition/nutrition-plans/nutrition-plans.component').then((m) => m.NutritionPlansComponent),
      },
      {
        // YoCoach templates (2026-11-20): ready-made meal plans of the admin, a tab of the meal plans page.
        path: 'nutrition/public-templates',
        loadComponent: () => import('./components/nutrition/nutrition-plans/nutrition-plans.component').then((m) => m.NutritionPlansComponent),
        data: { tab: 'templates' },
      },
      {
        path: 'nutrition/create-macro-plan',
        loadComponent: () => import('./components/nutrition/create-macro-plan/create-macro-plan.component').then((m) => m.CreateMacroPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/create-macro-plan/:id',
        loadComponent: () => import('./components/nutrition/create-macro-plan/create-macro-plan.component').then((m) => m.CreateMacroPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/create-macro-plan-total-day',
        loadComponent: () => import('./components/nutrition/create-macro-plan-total-day/create-macro-plan-total-day.component').then((m) => m.CreateMacroPlanTotalDayComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-macro-plan/:idClient',
        loadComponent: () => import('./components/nutrition/create-macro-plan/create-macro-plan.component').then((m) => m.CreateMacroPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-macro-plan/:idClient/edit/:id',
        loadComponent: () => import('./components/nutrition/create-macro-plan/create-macro-plan.component').then((m) => m.CreateMacroPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-macro-plan-total-day/:idClient',
        loadComponent: () => import('./components/nutrition/create-macro-plan-total-day/create-macro-plan-total-day.component').then((m) => m.CreateMacroPlanTotalDayComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-macro-plan-total-day/:idClient/edit/:id',
        loadComponent: () => import('./components/nutrition/create-macro-plan-total-day/create-macro-plan-total-day.component').then((m) => m.CreateMacroPlanTotalDayComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-full-plan/:idClient',
        loadComponent: () => import('./components/nutrition/create-full-plan/create-full-plan.component').then((m) => m.CreateFullPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'clients/create-full-plan/:idClient/edit/:id',
        loadComponent: () => import('./components/nutrition/create-full-plan/create-full-plan.component').then((m) => m.CreateFullPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/create-macro-plan-total-day/:id',
        loadComponent: () => import('./components/nutrition/create-macro-plan-total-day/create-macro-plan-total-day.component').then((m) => m.CreateMacroPlanTotalDayComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/create-full-plan',
        loadComponent: () => import('./components/nutrition/create-full-plan/create-full-plan.component').then((m) => m.CreateFullPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'nutrition/create-full-plan/:id',
        loadComponent: () => import('./components/nutrition/create-full-plan/create-full-plan.component').then((m) => m.CreateFullPlanComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'grow/contact-form', canActivate: [featureOnGuard('feature.contact_form')],
        loadComponent: () => import('./components/website/contact-form-manager/contact-form-manager.component').then((m) => m.ContactFormManagerComponent),
      },
      {
        path: 'websites/create', canActivate: [featureOnGuard('feature.website')],
        loadComponent: () => import('./components/website/website-builder/website-builder.component').then((m) => m.WebsiteBuilderComponent),
      },
      {
        path: 'websites/leads',
        loadComponent: () => import('./components/website/website-leads/website-leads.component').then((m) => m.WebsiteLeadsComponent)
      },
      {
        // A client's payments to their coach (2026-11-30): paid until when, the one waiting, the history.
        path: 'my-payments', canActivate: [featureOnGuard('feature.client_payments', '/client-dashboard')],
        loadComponent: () => import('./components/payments/my-payments/my-payments.component').then((m) => m.MyPaymentsComponent)
      },
      {
        // Clients pay their coach (2026-11-30): Stripe / PayPal of the coach, offers, payments asked.
        path: 'payments', canActivate: [featureOnGuard('feature.client_payments')],
        loadComponent: () => import('./components/payments/coach-payments/coach-payments.component').then((m) => m.CoachPaymentsComponent)
      },
      {
        path: 'coach-dashboard',
        loadComponent: () => import('./components/coach-dashboard/coach-dashboard.component').then((m) => m.CoachDashboardComponent),
      },
      {
        path: 'coach-dashboard/activities',
        loadComponent: () => import('./components/coach-dashboard/all-activities/all-activities.component').then((m) => m.AllActivitiesComponent),
      },
      {
        // SUB-37: "My subscription". Since 2026-12-09 the one « Abonnement » page is Réglages › Abonnement: this
        // address (e-mails, Stripe card return ?card=) opens it with the same query.
        path: 'subscription',
        canActivate: [toSubscriptionPage],
        children: [],
      },
      {
        // AFF-22 to AFF-27: referral page of the coach.
        path: 'referral', canActivate: [featureOnGuard('feature.referral')],
        loadComponent: () => import('./components/referral/referral.component').then(m => m.ReferralComponent),
      },
      {
        // SUB-36: "Pay my invoice" link of the billing emails.
        path: 'billing/pay',
        loadComponent: () => import('./components/pay-invoice/pay-invoice.component').then(m => m.PayInvoiceComponent),
      },
      {
        // SUB-23: return from Flouci (the payment service redirects here).
        path: 'payment/success',
        data: { outcome: 'success' },
        loadComponent: () => import('./components/payment-return/payment-return.component').then(m => m.PaymentReturnComponent),
      },
      {
        path: 'payment/failed',
        data: { outcome: 'failed' },
        loadComponent: () => import('./components/payment-return/payment-return.component').then(m => m.PaymentReturnComponent),
      },
      {
        // SUB-46: plan change. Since 2026-12-09 shown in Réglages › Abonnement (?planId= kept).
        path: 'subscription/change-plan',
        canActivate: [toSubscriptionPage],
        children: [],
      },
      {
        // Test 15 (2026-12-19): on the free plan with too many active clients, choose the ones kept.
        path: 'subscription/keep-clients',
        loadComponent: () => import('./components/free-plan-keep-clients/free-plan-keep-clients.component').then(m => m.FreePlanKeepClientsComponent),
      },
      {
        // SUB-22: payment screen. Since 2026-12-09 shown in Réglages › Abonnement (trial and billing e-mails link here).
        path: 'subscription/checkout',
        canActivate: [toSubscriptionPage],
        children: [],
      },
      {
        path: 'tasks',
        loadComponent: () => import('./components/clients/my-tasks/my-tasks.component').then(m => m.MyTasksComponent),
      },
      {
        path: 'client-dashboard',
        loadComponent: () => import('./components/clients/client-dashboard/client-dashboard.component').then((m) => m.ClientDashboardComponent),
      },{
        // The old client check-ins page (removed 2026-12-03): an old bookmark opens the page clients use.
        path: 'forms/my-checkins',
        pathMatch: 'full',
        redirectTo: 'assignments/me',
      },{
        path: 'forms/manage-checkins',
        loadComponent: () => import('./components/forms/manage-checkins/manage-checkins.component').then((m) => m.ManageCheckinsComponent),
      },{
        path: 'chat',
        loadComponent: () => import('./components/chat/chat/chat.component').then((m) => m.ChatComponent),
      },{
        path: 'edit-profile/:id',
        loadComponent: () => import('./components/profile/edit-profile/edit-profile.component').then((m) => m.EditProfileComponent),
      },{
        path: 'subscriptions',
        redirectTo: 'admin/subscriptions', pathMatch: 'full',
      },{
        // 2026-12-25: administrators only, like its menu entry and the server (/api/users/admin, /admin/stats); a
        // coach went in and saw an empty page.
        path: 'users', canActivate: [adminGuard],
        loadComponent: () => import('./components/admin/users/users.component').then((m) => m.UsersComponent),
      },
      {
        // Client page (the coach sees the pictures inside the client profile).
        path: 'progress-pictures',
        loadComponent: () => import('./components/clients/client-progress/client-progress.component').then((m) => m.ClientProgressComponent),
      },
      {
        // Client page (the coach sees the measurements inside the client profile).
        path: 'body-measurements',
        loadComponent: () => import('./components/clients/client-measurements/client-measurements.component').then((m) => m.ClientMeasurementsComponent),
      },
      {
        path: 'configuration',
        loadComponent: () => import('./components/configuration-coachng/configuration-coachng.component').then((m) => m.ConfigurationCoachngComponent),
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: 'theme', canActivate: [featureOnGuard('feature.branding')],
        loadComponent: () => import('./components/theme/theme-colors/theme-colors.component').then((m) => m.ThemeColorsComponent),
        canDeactivate: [unsavedChangesGuard],
      },
    ],
  },
  {
    path: 'register',
    loadComponent: () => import('./template/layout/register/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'landing-page',
    loadComponent: () => import('./components/website/landing-page/landing-page.component').then((m) => m.LandingPageComponent),
  },
  {
    // The closed door while YoCoach is on invitation (switch « signup.open » off, 2026-12-13).
    path: 'invitation',
    loadComponent: () => import('./components/website/invite-gate/invite-gate.component').then((m) => m.InviteGateComponent),
  },
  {
    path: 'plans-landing',
    loadComponent: () => import('./components/website/plans-landing-page/plans-landing-page.component').then((m) => m.PlansLandingPageComponent),
  },
  {
    path: 'yosoft-landing-page',
    loadComponent: () => import('./components/website/yosoft-landing-page/yosoft-landing-page.component').then((m) => m.YosoftLandingPageComponent),
  },
  {
    // 2026-12-25: the coach's own draft (handed over by the editor in this tab); signed in, like the editor, so the
    // Back button of a shared computer does not show it again after sign-out.
    path: 'websites/preview', canActivate: [isAuthenticated, featureOnGuard('feature.website')],
    loadComponent: () => import('./components/website/coach-landing-preview-page/coach-landing-preview-page.component').then((m) => m.CoachLandingPreviewPageComponent)
  },
  {
    path: 'site',
    loadComponent: () => import('./components/website/public-website/public-website.component').then((m) => m.PublicWebsiteComponent)
  },
  {
    // The public buying link of a coach's offer (no sign-in): a new client pays, then joins the coach.
    path: 'buy/:token',
    loadComponent: () => import('./components/payments/buy-page/buy-page.component').then((m) => m.BuyPageComponent),
  },
  {
    // A payment link sent by a coach (public, no sign-in): the client pays by card or PayPal.
    path: 'pay/:token',
    loadComponent: () => import('./components/payments/pay-page/pay-page.component').then((m) => m.PayPageComponent),
  },
  {
    path: 'contact/:slug',
    loadComponent: () => import('./components/website/public-contact-form/public-contact-form.component').then((m) => m.PublicContactFormComponent),
  },
  {
    // Terms accepted by a visitor of a coach's contact form or website (public, no sign-in).
    path: 'terms',
    loadComponent: () => import('./components/website/public-terms/public-terms.component').then((m) => m.PublicTermsComponent),
  },
  {
    path: 'video-viewer',
    loadComponent: () => import('./components/video-viewer/video-viewer.component').then((m) => m.VideoViewerComponent),
  },

];
