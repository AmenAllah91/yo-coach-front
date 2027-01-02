import { RouteInfo } from '../sidebar.metadata';

// Admin menu (2027-01-02): the home on top, then titled sections (like the client menu) in place of one « Administrator »
// drawer of 15 pages. Support and Finance see only their pages; a section left without a page is dropped by the sidebar.
const ADMINS = ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN'];
const SUPPORT = [...ADMINS, 'ROLE_SUPPORT'];
const FINANCE = [...ADMINS, 'ROLE_FINANCE'];
const STAFF = [...ADMINS, 'ROLE_SUPPORT', 'ROLE_FINANCE'];

const adminSection = (title: string, roles: string[]): RouteInfo => ({
  path: '', title, iconType: '', icon: '', class: '', groupTitle: true, badge: '', badgeClass: '', submenu: [], roles,
});

const adminPage = (path: string, title: string, icon: string, roles: string[], more: Partial<RouteInfo> = {}): RouteInfo => ({
  path, title, iconType: 'feather', icon, class: '', groupTitle: false, badge: '', badgeClass: '', submenu: [], roles, ...more,
});

// The shared library (programs, exercises, meal plans, foods): a coach who is also an administrator already has it in
// his own menu.
const library = { hideForRoles: ['ROLE_COACH'] };

const adminItems: RouteInfo[] = [
  adminPage('/admin/dashboard', 'ADMIN_DASHBOARD', 'home', ADMINS),
  adminSection('ADMIN_MENU_COACHES', STAFF),
  adminPage('/admin/coaches', 'COACH_MANAGEMENT', 'users', STAFF),
  adminPage('/admin/invitations', 'ADMIN_COACH_INVITES', 'gift', SUPPORT),
  adminPage('/users', 'USERS_MANAGEMENT', 'list', ADMINS),
  adminSection('ADMIN_MENU_TO_HANDLE', SUPPORT),
  // « Support YoCoach » (2027-01-02): its badge counts the requests nobody took yet.
  adminPage('/admin/support', 'ADMIN_SUPPORT.MENU', 'life-buoy', SUPPORT),
  adminPage('/admin/chat-reports', 'ADMIN_CHAT_REPORTS', 'flag', SUPPORT),
  adminPage('/admin/feedback', 'ADMIN_APP_FEEDBACK', 'message-circle', SUPPORT),
  adminPage('/admin/emails', 'ADMIN_MENU_EMAILS', 'mail', ADMINS),
  adminSection('ADMIN_MENU_MONEY', FINANCE),
  adminPage('/admin/subscriptions', 'SUBSCRIPTIONS', 'credit-card', FINANCE),
  adminPage('/admin/payments', 'ADMIN_PAYMENTS', 'dollar-sign', FINANCE),
  adminPage('/admin/plans', 'BILLING_PLANS', 'layers', ADMINS),
  adminSection('ADMIN_MENU_COMMUNICATE', ADMINS),
  adminPage('/admin/announcements', 'ADMIN_MENU_ANNOUNCEMENTS', 'volume-2', ADMINS),
  adminPage('/admin/launch', 'ADMIN_LAUNCH', 'zap', ADMINS),
  adminSection('ADMIN_MENU_CONTENT', ADMINS),
  // The ready-made programs and meal plans of YoCoach are a tab of these pages (2026-11-20).
  adminPage('/workout/program-library', 'SIDEBAR_PROGRAMS', 'folder', ['ROLE_ADMIN'],
    { ...library, activeOn: ['/workout/public-templates'] }),
  adminPage('/workout/exercise-library', 'SIDEBAR_EXERCISES', 'target', ['ROLE_ADMIN'], library),
  adminPage('/nutrition/plans', 'SIDEBAR_MEAL_PLANS', 'book-open', ['ROLE_ADMIN'],
    { ...library, activeOn: ['/nutrition/public-templates'] }),
  adminPage('/nutrition/custom-foods', 'SIDEBAR_FOODS', 'carrot', ['ROLE_ADMIN'], library),
  adminPage('/admin/guides', 'ADMIN_SHOW_ME', 'compass', ADMINS),
  adminSection('ADMIN_MENU_SETTINGS', ADMINS),
  adminPage('/admin/features', 'ADMIN_MENU_FEATURES', 'power', ADMINS),
  adminPage('/admin/history', 'ADMIN_MENU_HISTORY', 'clock', ADMINS),
];

export const items: RouteInfo[] = [
  {
    path: '/coach-dashboard',
    title: 'OVERVIEW',
    iconType: 'feather',
    icon: 'layout-dashboard',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_COACH'],
  },
  {
    path: '/clients',
    title: 'CLIENTS',
    iconType: 'feather',
    icon: 'users',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_COACH'],
  },
  {
    path: '/calendar',
    title: 'CALENDAR_CLIENT_MENU',
    iconType: 'feather',
    icon: 'calendar-days',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_COACH'],
  },
  {
    path: '/chat',
    title: 'CHAT',
    iconType: 'feather',
    icon: 'message-square',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_COACH'],
    module: 'CHAT',
  },
  // « Team » (TEAM-09) left the side menu on 2026-12-11: it is in the account menu, under « Settings ».
  // Client menu (2026-11-17): « My plan » then « My tracking »; chat in the header, settings in the account menu.
  {
    path: '', title: 'SIDEBAR_GROUP_MY_PLAN', iconType: '', icon: '', class: '', groupTitle: true,
    badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
  },
  {
    // The client home: today's plan, coach, check-in of the day.
    path: '/client-dashboard', title: 'SIDEBAR_TODAY', iconType: 'feather', icon: 'home',
    class: '', groupTitle: false, badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
  },
  {
    path: '/clients/client-workouts',
    title: 'WORKOUTS',
    iconType: 'feather',
    icon: 'dumbbell',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_CLIENT'],
  },
  {
    path: '/clients/client-nutrition',
    title: 'NUTRITION',
    iconType: 'feather',
    icon: 'apple',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_CLIENT'],
  },
  {
    path: '/tasks', title: 'TASKS', iconType: 'feather', icon: 'check-square',
    class: '', groupTitle: false, badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
  },
  {
    path: '', title: 'SIDEBAR_GROUP_MY_TRACKING', iconType: '', icon: '', class: '', groupTitle: true,
    badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
  },
  {
    path: 'assignments/me', title: 'SIDEBAR_CLIENT_CHECK_INS', iconType: 'feather', icon: 'clipboard-list',
    class: '', groupTitle: false, badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
  },
  {
    // Measurements and progress pictures: one entry, two tabs (ProgressTabsComponent).
    path: 'body-measurements', title: 'SIDEBAR_PROGRESS', iconType: 'feather', icon: 'trending-up',
    class: '', groupTitle: false, badge: '', badgeClass: '', submenu: [], roles: ['ROLE_CLIENT'],
    activeOn: ['/progress-pictures'],
  },
  // Coach menu (2026-11-17): day-to-day entries on top (above), then the library, then Business.
  // « My subscription » is in the account menu (bottom), like the settings.
  {
    path: '',
    title: 'WORKOUT',
    iconType: 'feather',
    icon: 'dumbbell',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    roles: ['ROLE_COACH'],
    submenu: [
      {
        path: '/workout/program-library',
        title: 'SIDEBAR_PROGRAMS',
        // The ready-made programs of YoCoach are a tab of this page (2026-11-20).
        activeOn: ['/workout/public-templates'],
        iconType: 'feather',
        icon: 'folder',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/workout/exercise-library',
        title: 'SIDEBAR_EXERCISES',
        iconType: 'feather',
        icon: 'target',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
    ],
  },
  {
    path: '',
    title: 'NUTRITION',
    iconType: 'feather',
    icon: 'apple',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    roles: ['ROLE_COACH'],
    submenu: [
      {
        path: '/nutrition/plans',
        title: 'SIDEBAR_MEAL_PLANS',
        // The YoCoach templates are a tab of this page (2026-11-20).
        activeOn: ['/nutrition/public-templates'],
        iconType: 'feather',
        // « book-open » (2026-12-09): « clipboard-list » is the « Check-ins » icon.
        icon: 'book-open',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/nutrition/custom-foods',
        title: 'SIDEBAR_FOODS',
        iconType: 'feather',
        icon: 'carrot',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/nutrition/food-replacement-groups',
        title: 'SIDEBAR_FOOD_REPLACEMENTS',
        iconType: 'feather',
        icon: 'arrow-left-right',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/nutrition/meals',
        title: 'MEALS',
        iconType: 'feather',
        icon: 'utensils',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
    ],
  },
  {
    // A group like Workout and Nutrition (2026-12-05): the answers to read, then the templates. Replaces the
    // « Templates | Client check-ins » switch that was on top of both pages.
    path: '',
    title: 'SIDEBAR_CHECK_INS',
    iconType: 'feather',
    icon: 'clipboard-list',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    roles: ['ROLE_COACH'],
    submenu: [
      {
        path: '/forms/manage-checkins',
        title: 'SIDEBAR_CHECKIN_ANSWERS',
        iconType: 'feather',
        icon: 'inbox',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        // Also lit on /forms/create-form and /forms/:id/edit (the longest matching link wins).
        path: '/forms',
        title: 'SIDEBAR_CHECKIN_TEMPLATES',
        iconType: 'feather',
        icon: 'file-text',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
    ],
  },
  {
    path: '/configuration',
    title: 'SETTINGS',
    iconType: 'feather',
    icon: 'settings',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    submenu: [],
    roles: ['ROLE_COACH', 'ROLE_CLIENT', 'ROLE_ADMIN'],
  },
  {
    path: '',
    title: 'SIDEBAR_BUSINESS',
    iconType: 'feather',
    icon: 'trending-up',
    class: '',
    groupTitle: false,
    badge: '',
    badgeClass: '',
    roles: ['ROLE_COACH'],
    submenu: [
      // « Payments » left this menu on 2026-12-15: it is in the account menu, above « Team ».
      {
        path: '/grow/contact-form',
        title: 'CONTACT_FORM',
        iconType: 'feather',
        icon: 'mail',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/websites/create',
        title: 'COACH_WEBSITE',
        iconType: 'feather',
        icon: 'globe',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/websites/leads',
        title: 'LEADS',
        iconType: 'feather',
        icon: 'user-plus',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      {
        path: '/theme',
        title: 'SIDEBAR_BRANDING',
        iconType: 'feather',
        icon: 'palette',
        class: '',
        groupTitle: false,
        badge: '',
        badgeClass: '',
        submenu: [],
      },
      // 2026-11-30: "Referral" left this menu, the "Refer a coach" card above the account opens it.
    ],
  },
  ...adminItems,
];
