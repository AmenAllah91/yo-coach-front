import type { ShowMeGuide, ShowMeThemeInfo } from './show-me.model';

/**
 * « Montre-moi » (2026-12-28): the guides of the coach website, in French, English and Arabic.
 *
 * - `target` is a `data-guide` marker put on the button of the page; tests/show-me.test.cjs fails when a marker is on
 *   no screen, when a marker of a screen is used by no guide, or when a `{KEY}` has no text in a language.
 * - `{KEY}` puts the button's label in bold, as the screen shows it (a changed label changes the guide).
 * - The first step through the left menu is added by itself (show-me.rules.ts, tourSteps).
 * - « vous », « Assigner », « Questionnaire » (in French), as everywhere on the site.
 */

export const SHOW_ME_THEMES: ShowMeThemeInfo[] = [
  { id: 'clients', title: { fr: 'Clients et messages', en: 'Clients and messages', ar: 'العملاء والرسائل' } },
  { id: 'workout', title: { fr: 'Entraînement', en: 'Workout', ar: 'التدريب' } },
  { id: 'nutrition', title: { fr: 'Nutrition', en: 'Nutrition', ar: 'التغذية' } },
  { id: 'questionnaires', title: { fr: 'Questionnaires', en: 'Check-ins', ar: 'المتابعات' } },
  { id: 'business', title: { fr: 'Mon profil et mon activité', en: 'My profile and business', ar: 'ملفي ونشاطي' } },
  { id: 'account', title: { fr: 'Mon abonnement et Fenko', en: 'My subscription and Fenko', ar: 'اشتراكي وFenko' } },
];

/** 2026-12-30: said when the page has no client yet (its empty list), with the guide to invite one. */
const NO_CLIENT = {
  fr: 'Vous n’avez pas encore de client. Commencez par en inviter un.',
  en: 'You have no client yet. Start by inviting one.',
  ar: 'ليس لديك أي عميل بعد. ابدأ بدعوة عميل.',
};

/** 2026-12-30: a list of questionnaires still empty. */
const NO_QUESTIONNAIRE = {
  fr: 'Vous n’avez pas encore de questionnaire. Créez-en un d’abord.',
  en: 'You have no check-in yet. Create one first.',
  ar: 'ليس لديك أي استبيان بعد. أنشئ استبيانًا أولًا.',
};

/** 2026-12-30: a client without a workout program yet (the tab shows its empty block). */
const NO_CLIENT_PROGRAM = {
  fr: 'Ce client n’a pas encore de programme d’entraînement. Assignez-lui-en un d’abord.',
  en: 'This client has no workout program yet. Assign one first.',
  ar: 'ليس لدى هذا العميل برنامج تدريبي بعد. أسند إليه برنامجًا أولًا.',
};

/** Choosing the client on the list: left out when the guide is shown for one client. */
const PICK_CLIENT = {
  target: 'clients.row',
  waitFor: '/clients/profil-client/',
  pickClient: true,
  text: {
    fr: 'Cliquez sur la ligne du client.',
    en: 'Click the client’s row.',
    ar: 'انقر على سطر العميل.',
  },
  empty: { text: NO_CLIENT, guide: 'invite-client' },
};

/** The end of « Assigner » in the window shared by programs and nutrition plans. */
const ASSIGN_WHEN_AND_CONFIRM = [
  {
    target: 'assign.when',
    text: {
      fr: 'Choisissez quand il commence ({ASSIGN_FLOW.WHEN}).',
      en: 'Choose when it starts ({ASSIGN_FLOW.WHEN}).',
      ar: 'اختر موعد البدء ({ASSIGN_FLOW.WHEN}).',
    },
  },
  {
    target: 'assign.confirm',
    click: true,
    text: {
      fr: 'Cliquez sur {ASSIGN_FLOW.ASSIGN}.',
      en: 'Click {ASSIGN_FLOW.ASSIGN}.',
      ar: 'انقر على {ASSIGN_FLOW.ASSIGN}.',
    },
  },
  {
    target: 'assign.moved',
    click: true,
    optional: true,
    text: {
      fr: 'D’autres dates bougent : relisez, puis cliquez sur {ASSIGN_FLOW.CONFIRM_BUTTON}.',
      en: 'Other dates move: check them, then click {ASSIGN_FLOW.CONFIRM_BUTTON}.',
      ar: 'تتغير تواريخ أخرى: راجعها ثم انقر على {ASSIGN_FLOW.CONFIRM_BUTTON}.',
    },
  },
];

/** The same window of « Assigner », when the calendar opens it (2026-12-29): each part left out when it does not come. */
const ASSIGN_IF_IT_OPENS = [
  {
    target: 'assign.program',
    click: true,
    optional: true,
    text: {
      fr: 'Choisissez le programme dans la liste.',
      en: 'Choose the program in the list.',
      ar: 'اختر البرنامج من القائمة.',
    },
  },
  ...ASSIGN_WHEN_AND_CONFIRM.map((step) => ({ ...step, optional: true })),
];

/** « Enregistrer » of the settings page: its bar shows once something changed, else the guide ends without it. */
const SAVE_SETTINGS = {
  target: 'profile.save',
  click: true,
  optional: true,
  text: {
    fr: 'Cliquez sur {SAVE} en bas de la page.',
    en: 'Click {SAVE} at the bottom of the page.',
    ar: 'انقر على {SAVE} أسفل الصفحة.',
  },
};

export const SHOW_ME_GUIDES: ShowMeGuide[] = [
  // ------------------------------------------------------------------ clients and messages
  {
    id: 'invite-client',
    theme: 'clients',
    route: '/clients',
    pages: ['/coach-dashboard', '/calendar'],
    ownerOnly: true,
    words: 'inviter invitation ajouter nouveau client inscrire inscription email lien rejoindre application '
      + 'invite add new client sign up join email link app دعوه دعوة ادعو اضافه اضيف عميل جديد تسجيل رابط بريد',
    title: { fr: 'Inviter un client', en: 'Invite a client', ar: 'دعوة عميل' },
    steps: [
      {
        target: 'clients.invite',
        click: true,
        text: { fr: 'Cliquez sur {ADD_CLIENT}.', en: 'Click {ADD_CLIENT}.', ar: 'انقر على {ADD_CLIENT}.' },
      },
      {
        target: 'invite.email',
        text: {
          fr: 'Écrivez l’e-mail de votre client. Son prénom, juste au-dessus, est facultatif.',
          en: 'Type your client’s email. The first name, just above, is optional.',
          ar: 'اكتب البريد الإلكتروني لعميلك. الاسم الأول، في الأعلى، اختياري.',
        },
      },
      {
        target: 'invite.send',
        click: true,
        text: {
          fr: 'Cliquez sur {SEND_INVITATION}. Votre client reçoit un e-mail pour rejoindre votre application.',
          en: 'Click {SEND_INVITATION}. Your client gets an email to join your app.',
          ar: 'انقر على {SEND_INVITATION}. يتلقى عميلك بريدًا إلكترونيًا للانضمام إلى تطبيقك.',
        },
      },
    ],
    // 2027-01-01: the e-mail brings the client in at once; the link (and its QR code) makes a request to accept.
    note: {
      fr: 'Pas d’e-mail ? Dans la même fenêtre, {JOIN.MODE_LINK} donne un lien et un QR code à partager : là, vous acceptez chaque personne.',
      en: 'No email? In the same window, {JOIN.MODE_LINK} gives a link and a QR code to share: there, you accept each person.',
      ar: 'لا يوجد بريد إلكتروني؟ في النافذة نفسها، يمنحك {JOIN.MODE_LINK} رابطًا ورمز QR لمشاركتهما: وهنا تقبل كل شخص بنفسك.',
    },
    done: {
      fr: 'Dès que votre client accepte l’e-mail, il arrive directement dans vos clients actifs. En attendant, il est dans {WAITING_TAB}.',
      en: 'As soon as your client accepts the email, they go straight to your active clients. Until then, they are in {WAITING_TAB}.',
      ar: 'بمجرد أن يقبل عميلك البريد الإلكتروني، ينضم مباشرة إلى عملائك النشطين. وإلى ذلك الحين، يبقى في {WAITING_TAB}.',
    },
  },
  // 2027-01-01: the sign-up link and its QR code (for a coach in a gym), then answering the requests it brings.
  {
    id: 'share-join-link',
    theme: 'clients',
    route: '/clients',
    pages: ['/coach-dashboard'],
    ownerOnly: true,
    plan: 'feature.join_link',
    words: 'lien inscription partager qr code qrcode scanner scan salle sport whatsapp instagram sms imprimer affiche '
      + 'sign up link share qr code scan gym print poster رابط التسجيل مشاركه رمز qr مسح صاله رياضه طباعه',
    title: {
      fr: 'Partager mon lien d’inscription ou mon QR code',
      en: 'Share my sign-up link or QR code',
      ar: 'مشاركة رابط التسجيل أو رمز QR',
    },
    steps: [
      {
        target: 'clients.invite',
        click: true,
        text: { fr: 'Cliquez sur {ADD_CLIENT}.', en: 'Click {ADD_CLIENT}.', ar: 'انقر على {ADD_CLIENT}.' },
      },
      {
        target: 'invite.mode-link',
        click: true,
        text: {
          fr: 'Cliquez sur {JOIN.MODE_LINK} : un seul lien pour tout le monde.',
          en: 'Click {JOIN.MODE_LINK}: one link for everyone.',
          ar: 'انقر على {JOIN.MODE_LINK}: رابط واحد للجميع.',
        },
      },
      {
        target: 'invite.turn-on',
        click: true,
        optional: true,
        text: {
          fr: 'Votre lien est éteint : cliquez sur {JOIN.TURN_ON}.',
          en: 'Your link is off: click {JOIN.TURN_ON}.',
          ar: 'رابطك متوقف: انقر على {JOIN.TURN_ON}.',
        },
      },
      {
        target: 'invite.share-link',
        text: {
          fr: 'Cliquez sur {JOIN.SHARE_LINK} pour l’envoyer sur WhatsApp, Instagram ou par SMS.',
          en: 'Click {JOIN.SHARE_LINK} to send it on WhatsApp, Instagram or by text.',
          ar: 'انقر على {JOIN.SHARE_LINK} لإرساله عبر واتساب أو إنستغرام أو رسالة نصية.',
        },
      },
      {
        target: 'invite.qr',
        click: true,
        optional: true,
        text: {
          fr: 'En salle ? Cliquez sur {JOIN.QR_SHOW} : votre client le scanne avec son téléphone. Vous pouvez aussi l’imprimer.',
          en: 'In a gym? Click {JOIN.QR_SHOW}: your client scans it with their phone. You can also print it.',
          ar: 'في الصالة؟ انقر على {JOIN.QR_SHOW}: يمسحه عميلك بهاتفه. ويمكنك أيضًا طباعته.',
        },
      },
    ],
    done: {
      fr: 'Chaque personne qui s’inscrit avec votre lien vous envoie une demande : vous l’acceptez ou la refusez sur l’Accueil, ou dans {WAITING_TAB}.',
      en: 'Each person who signs up with your link sends you a request: you accept or decline it on your Home page, or in {WAITING_TAB}.',
      ar: 'كل شخص يسجّل عبر رابطك يرسل إليك طلبًا: تقبله أو ترفضه من الصفحة الرئيسية، أو من {WAITING_TAB}.',
    },
  },
  {
    id: 'accept-join-request',
    theme: 'clients',
    route: '/clients',
    pages: ['/coach-dashboard'],
    ownerOnly: true,
    words: 'accepter refuser demande demandes inscription attente valider approuver lien liste attente '
      + 'accept decline request requests waiting join approve sign up قبول رفض طلب طلبات انتظار تسجيل موافقه',
    title: {
      fr: 'Accepter une demande d’inscription',
      en: 'Accept a join request',
      ar: 'قبول طلب تسجيل',
    },
    steps: [
      {
        target: 'clients.waiting',
        click: true,
        text: { fr: 'Cliquez sur l’onglet {WAITING_TAB}.', en: 'Click the {WAITING_TAB} tab.', ar: 'انقر على تبويب {WAITING_TAB}.' },
      },
      {
        target: 'clients.requests',
        click: true,
        text: {
          fr: 'Cliquez sur {WAITING_FILTER_RECEIVED}.',
          en: 'Click {WAITING_FILTER_RECEIVED}.',
          ar: 'انقر على {WAITING_FILTER_RECEIVED}.',
        },
      },
      {
        target: 'requests.accept',
        click: true,
        text: {
          fr: 'Cliquez sur {JOIN.ACCEPT} : la personne devient votre client tout de suite. {JOIN.DECLINE} la prévient par e-mail.',
          en: 'Click {JOIN.ACCEPT}: the person becomes your client at once. {JOIN.DECLINE} tells them by email.',
          ar: 'انقر على {JOIN.ACCEPT}: يصبح الشخص عميلك فورًا. أما {JOIN.DECLINE} فيُعلمه بالبريد الإلكتروني.',
        },
        empty: {
          text: {
            fr: 'Personne n’attend votre réponse pour le moment. Les demandes arrivent quand quelqu’un s’inscrit avec votre lien.',
            en: 'Nobody is waiting for your answer right now. Requests come when someone signs up with your link.',
            ar: 'لا أحد ينتظر ردّك حاليًا. تصل الطلبات عندما يسجّل شخص ما عبر رابطك.',
          },
          guide: 'share-join-link',
        },
      },
    ],
    note: {
      fr: 'Plus rapide : quand quelqu’un attend, l’Accueil le montre en haut avec {JOIN.ACCEPT} et {JOIN.DECLINE}.',
      en: 'Faster: when someone is waiting, your Home page shows them at the top with {JOIN.ACCEPT} and {JOIN.DECLINE}.',
      ar: 'أسرع: عندما ينتظر شخص ما، تعرضه الصفحة الرئيسية في الأعلى مع {JOIN.ACCEPT} و{JOIN.DECLINE}.',
    },
    done: {
      fr: 'Votre nouveau client est dans vos clients actifs. Sans réponse, une demande se ferme toute seule après 30 jours.',
      en: 'Your new client is in your active clients. Without an answer, a request closes by itself after 30 days.',
      ar: 'عميلك الجديد الآن ضمن عملائك النشطين. وبدون ردّ، يُغلق الطلب تلقائيًا بعد 30 يومًا.',
    },
  },
  {
    id: 'view-as-client',
    theme: 'clients',
    route: '/clients',
    clientTab: 'dashboard',
    words: 'voir comme client apercu application telephone ecran ce que voit mon client view see as client preview app phone '
      + 'screen عرض مثل العميل معاينه تطبيق هاتف شاشه',
    title: { fr: 'Voir l’application comme mon client', en: 'See the app as my client', ar: 'رؤية التطبيق كما يراه عميلي' },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.view-as',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_APP_PREVIEW.LIST_BUTTON} : vous voyez son application comme lui.',
          en: 'Click {CLIENT_APP_PREVIEW.LIST_BUTTON}: you see their app as they do.',
          ar: 'انقر على {CLIENT_APP_PREVIEW.LIST_BUTTON}: سترى تطبيقه كما يراه.',
        },
      },
    ],
    done: {
      fr: 'Ce n’est qu’un aperçu : rien ne change chez votre client.',
      en: 'It is only a preview: nothing changes for your client.',
      ar: 'إنها مجرد معاينة: لا شيء يتغير لدى عميلك.',
    },
  },
  {
    id: 'send-message',
    theme: 'clients',
    route: '/chat',
    team: { module: 'CHAT' },
    words: 'envoyer message ecrire parler discuter conversation repondre client chat send message write talk reply '
      + 'ارسال رساله كتابه محادثه رد عميل',
    title: { fr: 'Écrire à un client', en: 'Write to a client', ar: 'مراسلة عميل' },
    steps: [
      {
        target: 'chat.conversation',
        click: true,
        text: {
          fr: 'Cliquez sur la conversation du client.',
          en: 'Click the client’s conversation.',
          ar: 'انقر على محادثة العميل.',
        },
      },
      {
        target: 'chat.input',
        text: { fr: 'Écrivez votre message.', en: 'Type your message.', ar: 'اكتب رسالتك.' },
      },
      {
        target: 'chat.send',
        click: true,
        text: {
          fr: 'Cliquez sur la flèche pour l’envoyer.',
          en: 'Click the arrow to send it.',
          ar: 'انقر على السهم لإرسالها.',
        },
      },
    ],
  },
  {
    id: 'message-all',
    theme: 'clients',
    route: '/chat',
    ownerOnly: true,
    words: 'message tous mes clients annonce envoyer tout le monde groupe diffusion all clients everyone broadcast announce '
      + 'رساله جميع العملاء الكل اعلان',
    title: { fr: 'Écrire à tous mes clients', en: 'Message all my clients', ar: 'مراسلة كل عملائي' },
    steps: [
      {
        target: 'chat.new',
        click: true,
        text: {
          fr: 'Cliquez sur le crayon {NEW_CHAT}.',
          en: 'Click the pencil {NEW_CHAT}.',
          ar: 'انقر على القلم {NEW_CHAT}.',
        },
      },
      {
        target: 'chat.broadcast',
        click: true,
        text: { fr: 'Choisissez {BROADCAST_CHAT}.', en: 'Choose {BROADCAST_CHAT}.', ar: 'اختر {BROADCAST_CHAT}.' },
      },
      {
        target: 'broadcast.text',
        text: {
          fr: 'Écrivez votre message. {prénom} met le prénom de chaque client.',
          en: 'Type your message. {prenom} puts each client’s first name.',
          ar: 'اكتب رسالتك. {prenom} يضع الاسم الأول لكل عميل.',
        },
      },
      {
        target: 'broadcast.send',
        click: true,
        text: {
          fr: 'Cliquez sur {BROADCAST_SEND}.',
          en: 'Click {BROADCAST_SEND}.',
          ar: 'انقر على {BROADCAST_SEND}.',
        },
      },
    ],
    done: {
      fr: 'Chaque client reçoit le message dans sa propre conversation, sans voir les autres.',
      en: 'Each client gets the message in their own conversation, without seeing the others.',
      ar: 'يتلقى كل عميل الرسالة في محادثته الخاصة دون أن يرى الآخرين.',
    },
  },
  {
    id: 'group-chat',
    theme: 'clients',
    route: '/chat',
    ownerOnly: true,
    words: 'groupe discussion conversation de groupe plusieurs clients ensemble communaute '
      + 'group chat conversation several clients together community '
      + 'مجموعه محادثه جماعيه عده عملاء',
    title: { fr: 'Créer un groupe de discussion', en: 'Create a group chat', ar: 'إنشاء محادثة جماعية' },
    steps: [
      {
        target: 'chat.new',
        click: true,
        text: {
          fr: 'Cliquez sur le crayon {NEW_CHAT}.',
          en: 'Click the pencil {NEW_CHAT}.',
          ar: 'انقر على القلم {NEW_CHAT}.',
        },
      },
      { target: 'chat.group', click: true, text: { fr: 'Cliquez sur {GROUP_CHAT}.', en: 'Click {GROUP_CHAT}.', ar: 'انقر على {GROUP_CHAT}.' } },
      { target: 'group.name', text: { fr: 'Donnez un nom au groupe.', en: 'Name the group.', ar: 'أعطِ المجموعة اسمًا.' } },
      {
        target: 'group.members',
        text: { fr: 'Cochez au moins 2 clients.', en: 'Tick at least 2 clients.', ar: 'حدد عميلين على الأقل.' },
        empty: { text: NO_CLIENT, guide: 'invite-client' },
      },
      { target: 'group.create', click: true, text: { fr: 'Cliquez sur {CREATE_GROUP}.', en: 'Click {CREATE_GROUP}.', ar: 'انقر على {CREATE_GROUP}.' } },
    ],
    done: {
      fr: 'Le groupe s’ouvre : chaque message va à tous ses membres.',
      en: 'The group opens: each message goes to all its members.',
      ar: 'تُفتح المجموعة: تصل كل رسالة إلى جميع أعضائها.',
    },
  },
  {
    id: 'video-call',
    theme: 'clients',
    route: '/chat',
    team: { module: 'CHAT' },
    feature: 'feature.video_call',
    plan: 'feature.video_call',
    words: 'appel video appeler visio visioconference telephone camera audio vocal '
      + 'call video phone camera voice audio meeting '
      + 'اتصال مكالمه فيديو صوت هاتف كاميرا',
    title: { fr: 'Appeler un client en vidéo', en: 'Video call a client', ar: 'الاتصال بعميل بالفيديو' },
    steps: [
      {
        target: 'chat.conversation',
        click: true,
        text: {
          fr: 'Cliquez sur la conversation du client.',
          en: 'Click the client’s conversation.',
          ar: 'انقر على محادثة العميل.',
        },
      },
      {
        target: 'chat.video-call',
        click: true,
        text: {
          fr: 'Cliquez sur la caméra ({VIDEO_CALL}) en haut. Le téléphone à côté lance un appel vocal.',
          en: 'Click the camera ({VIDEO_CALL}) at the top. The phone next to it starts a voice call.',
          ar: 'انقر على الكاميرا ({VIDEO_CALL}) في الأعلى. الهاتف بجانبها يبدأ مكالمة صوتية.',
        },
      },
    ],
    done: {
      fr: 'L’appel sonne chez votre client. Il peut aussi le rejoindre avec {VIDEO_CALL_JOIN} dans la conversation.',
      en: 'The call rings on your client’s phone. They can also join with {VIDEO_CALL_JOIN} in the conversation.',
      ar: 'ترن المكالمة لدى عميلك. ويمكنه أيضًا الانضمام عبر {VIDEO_CALL_JOIN} في المحادثة.',
    },
  },

  {
    id: 'client-task',
    theme: 'clients',
    route: '/clients',
    plan: 'feature.tasks',
    team: { module: 'TRACKING' },
    clientTab: 'tasks',
    words: 'tache taches donner ajouter faire a faire rappel consigne devoir todo task tasks give add to do '
      + 'reminder homework مهمه مهام اعطاء اضافه تذكير واجب',
    title: { fr: 'Donner une tâche à un client', en: 'Give a task to a client', ar: 'إعطاء مهمة لعميل' },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-tasks',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {TASKS}.',
          en: 'Open the {TASKS} tab.',
          ar: 'افتح تبويب {TASKS}.',
        },
      },
      {
        target: 'tasks.add',
        click: true,
        text: {
          fr: 'Cliquez sur {TASKS_ADD_TASK_ONLY}.',
          en: 'Click {TASKS_ADD_TASK_ONLY}.',
          ar: 'انقر على {TASKS_ADD_TASK_ONLY}.',
        },
      },
      {
        target: 'task.type-general',
        click: true,
        text: {
          fr: 'Choisissez {TASKS_TYPE_GENERAL}.',
          en: 'Choose {TASKS_TYPE_GENERAL}.',
          ar: 'اختر {TASKS_TYPE_GENERAL}.',
        },
      },
      {
        target: 'task.title',
        text: {
          fr: 'Écrivez ce que votre client doit faire. Les instructions et la date, en dessous, sont facultatives.',
          en: 'Write what your client has to do. The instructions and the date, below, are optional.',
          ar: 'اكتب ما يجب على عميلك فعله. التعليمات والتاريخ، في الأسفل، اختيارية.',
        },
      },
      {
        target: 'task.create',
        click: true,
        text: {
          fr: 'Cliquez sur {TASKS_CREATE_TASK}.',
          en: 'Click {TASKS_CREATE_TASK}.',
          ar: 'انقر على {TASKS_CREATE_TASK}.',
        },
      },
    ],
    done: {
      fr: 'Votre client voit la tâche dans son application, le jour choisi.',
      en: 'Your client sees the task in their app, on the chosen day.',
      ar: 'يرى عميلك المهمة في تطبيقه، في اليوم المختار.',
    },
  },
  {
    id: 'client-habit',
    theme: 'clients',
    route: '/clients',
    plan: 'feature.tasks',
    team: { module: 'TRACKING' },
    clientTab: 'tasks',
    words: 'habitude habitudes ajouter donner quotidienne chaque jour eau sommeil pas marche boire routine habit habits add give daily water sleep '
      + 'steps walk drink routine عاده عادات يومي يوميه ماء نوم خطوات مشي روتين',
    title: { fr: 'Donner une habitude à un client', en: 'Give a habit to a client', ar: 'إعطاء عادة لعميل' },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-tasks',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {TASKS}.',
          en: 'Open the {TASKS} tab.',
          ar: 'افتح تبويب {TASKS}.',
        },
      },
      {
        target: 'tasks.add-habit',
        click: true,
        text: {
          fr: 'Cliquez sur {TASKS_ADD_HABIT_ONLY}.',
          en: 'Click {TASKS_ADD_HABIT_ONLY}.',
          ar: 'انقر على {TASKS_ADD_HABIT_ONLY}.',
        },
      },
      {
        target: 'habit.new',
        click: true,
        text: {
          fr: 'Choisissez une habitude prête, ou cliquez sur {TASKS_CREATE_CUSTOM_HABIT}.',
          en: 'Choose a ready-made habit, or click {TASKS_CREATE_CUSTOM_HABIT}.',
          ar: 'اختر عادة جاهزة، أو انقر على {TASKS_CREATE_CUSTOM_HABIT}.',
        },
      },
      {
        target: 'habit.name',
        text: {
          fr: 'Vérifiez le {TASKS_HABIT_NAME}, l’{TASKS_GOAL_VALUE} et les jours ({TASKS_REPEAT}).',
          en: 'Check the {TASKS_HABIT_NAME}, the {TASKS_GOAL_VALUE} and the days ({TASKS_REPEAT}).',
          ar: 'تحقّق من {TASKS_HABIT_NAME} و{TASKS_GOAL_VALUE} والأيام ({TASKS_REPEAT}).',
        },
      },
      {
        target: 'habit.save',
        click: true,
        text: {
          fr: 'Cliquez sur {TASKS_SAVE_HABIT}.',
          en: 'Click {TASKS_SAVE_HABIT}.',
          ar: 'انقر على {TASKS_SAVE_HABIT}.',
        },
      },
    ],
    done: {
      fr: 'Chaque jour prévu, votre client coche son habitude dans son application.',
      en: 'On each planned day, your client ticks the habit in their app.',
      ar: 'في كل يوم مخطط، يضع عميلك علامة على عادته في تطبيقه.',
    },
  },
  {
    id: 'client-progress',
    theme: 'clients',
    route: '/clients',
    team: { module: 'TRACKING', read: true },
    clientTab: 'measurements',
    words: 'progression progres suivre evolution mensurations mesures poids taille photos avant apres comparer courbe '
      + 'progress track measurements weight waist photos before after compare chart تقدم متابعه قياسات وزن صور قبل بعد مقارنه',
    title: { fr: 'Suivre la progression d’un client', en: 'Follow a client’s progress', ar: 'متابعة تقدم عميل' },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-progress',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {PROFILE_PROGRESS_TAB}.',
          en: 'Open the {PROFILE_PROGRESS_TAB} tab.',
          ar: 'افتح تبويب {PROFILE_PROGRESS_TAB}.',
        },
      },
      {
        target: 'measure.types',
        text: {
          fr: 'Choisissez une mesure dans la liste, par exemple {BODYWEIGHT} : la courbe montre son évolution.',
          en: 'Choose a measurement in the list, for example {BODYWEIGHT}: the chart shows how it changes.',
          ar: 'اختر قياسًا من القائمة، مثل {BODYWEIGHT}: يُظهر المنحنى تطوّره.',
        },
      },
      {
        target: 'measure.period',
        text: {
          fr: 'Pour une période, choisissez {MEASUREMENTS_PERIOD_FROM} et {MEASUREMENTS_PERIOD_TO}.',
          en: 'For a period, choose {MEASUREMENTS_PERIOD_FROM} and {MEASUREMENTS_PERIOD_TO}.',
          ar: 'لفترة محددة، اختر {MEASUREMENTS_PERIOD_FROM} و{MEASUREMENTS_PERIOD_TO}.',
        },
      },
      {
        target: 'progress.pictures',
        click: true,
        optional: true,
        text: {
          fr: 'Pour les photos, cliquez sur {PROGRESS_PICTURES}.',
          en: 'For the photos, click {PROGRESS_PICTURES}.',
          ar: 'للصور، انقر على {PROGRESS_PICTURES}.',
        },
      },
      {
        target: 'pictures.compare',
        optional: true,
        text: {
          fr: '{COMPARE} met deux photos côte à côte.',
          en: '{COMPARE} puts two photos side by side.',
          ar: '{COMPARE} يضع صورتين جنبًا إلى جنب.',
        },
      },
    ],
    note: {
      fr: 'Vous pouvez aussi noter une mesure pour votre client avec {ADD_MEASUREMENT}.',
      en: 'You can also write down a measurement for your client with {ADD_MEASUREMENT}.',
      ar: 'يمكنك أيضًا تسجيل قياس لعميلك عبر {ADD_MEASUREMENT}.',
    },
  },
  // 2026-12-30
  {
    id: 'client-note',
    theme: 'clients',
    route: '/clients',
    clientTab: 'dashboard',
    team: { module: 'NOTES' },
    words: 'note notes noter ecrire memo prive client remarque retenir information '
      + 'note notes write private memo client remark remember information '
      + 'ملاحظه ملاحظات كتابه خاص عميل معلومه',
    title: {
      fr: 'Écrire une note sur un client',
      en: 'Write a note about a client',
      ar: 'كتابة ملاحظة عن عميل',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.note',
        text: {
          fr: 'Écrivez votre note ici. Vous seul la voyez, jamais le client.',
          en: 'Write your note here. Only you see it, never the client.',
          ar: 'اكتب ملاحظتك هنا. أنت وحدك تراها، ولا يراها العميل أبدًا.',
        },
      },
      { target: 'client.note-add', click: true, text: { fr: 'Cliquez sur {CLIENT_NOTES_ADD}.', en: 'Click {CLIENT_NOTES_ADD}.', ar: 'انقر على {CLIENT_NOTES_ADD}.' } },
    ],
    done: {
      fr: 'Votre note est dans {CLIENT_NOTES_TITLE}, sur sa fiche. Épinglez-la pour la garder en haut.',
      en: 'Your note is in {CLIENT_NOTES_TITLE}, on their page. Pin it to keep it at the top.',
      ar: 'ملاحظتك موجودة في {CLIENT_NOTES_TITLE} في صفحته. ثبّتها لتبقى في الأعلى.',
    },
  },
  {
    id: 'archive-client',
    theme: 'clients',
    route: '/clients',
    clientTab: 'dashboard',
    ownerOnly: true,
    words: 'archiver client ancien fini arrete ne suit plus desactiver reactiver retrouver archives '
      + 'archive client former finished stopped inactive deactivate reactivate find archived '
      + 'ارشفه ارشيف عميل سابق ايقاف اعاده تفعيل',
    title: { fr: 'Archiver un client', en: 'Archive a client', ar: 'أرشفة عميل' },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.more',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_FILE_MORE_ACTIONS} (les trois points en haut).',
          en: 'Click {CLIENT_FILE_MORE_ACTIONS} (the three dots at the top).',
          ar: 'انقر على {CLIENT_FILE_MORE_ACTIONS} (النقاط الثلاث في الأعلى).',
        },
      },
      { target: 'client.archive', click: true, text: { fr: 'Cliquez sur {ARCHIVE_CLIENT}.', en: 'Click {ARCHIVE_CLIENT}.', ar: 'انقر على {ARCHIVE_CLIENT}.' } },
      {
        target: 'client.archive-confirm',
        click: true,
        text: {
          fr: 'Lisez ce qui change, puis cliquez sur {ARCHIVE}.',
          en: 'Read what changes, then click {ARCHIVE}.',
          ar: 'اقرأ ما سيتغير، ثم انقر على {ARCHIVE}.',
        },
      },
    ],
    done: {
      fr: 'Rien n’est effacé. Il est dans {ARCHIVED} sur la page {CLIENTS} ; pour le reprendre : {REACTIVATE_CLIENT} sur sa fiche.',
      en: 'Nothing is deleted. They are in {ARCHIVED} on the {CLIENTS} page; to take them back: {REACTIVATE_CLIENT} on their page.',
      ar: 'لا يُحذف أي شيء. ستجده في {ARCHIVED} في صفحة {CLIENTS}؛ لاستعادته: {REACTIVATE_CLIENT} في صفحته.',
    },
  },
  {
    id: 'auto-messages',
    theme: 'clients',
    route: '/configuration',
    query: { tab: 'automaticMessages' },
    noMenu: true,
    ownerOnly: true,
    words: 'messages automatiques bienvenue accueil nouveaux rappels rappel relance oubli automatic welcome reminder '
      + 'reminders رسائل تلقائيه ترحيب تذكير تذكيرات',
    title: { fr: 'Régler les messages automatiques', en: 'Set the automatic messages', ar: 'ضبط الرسائل التلقائية' },
    steps: [
      {
        target: 'auto.welcome',
        text: {
          fr: 'Si le {WELCOME_MESSAGE} est éteint, allumez-le : chaque nouveau client le reçoit.',
          en: 'If the {WELCOME_MESSAGE} is off, switch it on: each new client gets it.',
          ar: 'إذا كانت {WELCOME_MESSAGE} متوقفة، فعّلها: يتلقاها كل عميل جديد.',
        },
      },
      {
        target: 'auto.welcome-text',
        optional: true,
        text: {
          fr: 'Écrivez votre message. {WELCOME_INSERT_FIRST_NAME} met le prénom de chaque client.',
          en: 'Write your message. {WELCOME_INSERT_FIRST_NAME} puts in each client’s first name.',
          ar: 'اكتب رسالتك. {WELCOME_INSERT_FIRST_NAME} يضع اسم كل عميل.',
        },
      },
      {
        target: 'auto.reminders',
        text: {
          fr: 'Plus bas, choisissez les {CLIENT_REMINDERS_TITLE}.',
          en: 'Further down, choose the {CLIENT_REMINDERS_TITLE}.',
          ar: 'في الأسفل، اختر {CLIENT_REMINDERS_TITLE}.',
        },
      },
      SAVE_SETTINGS,
    ],
    note: {
      fr: 'Plus tard, cette page s’ouvre en cliquant sur votre nom en bas du menu, puis {SETTINGS} › {AUTO_MESSAGES}.',
      en: 'Later, open this page by clicking your name at the bottom of the menu, then {SETTINGS} › {AUTO_MESSAGES}.',
      ar: 'لاحقًا، تُفتح هذه الصفحة بالنقر على اسمك أسفل القائمة، ثم {SETTINGS} › {AUTO_MESSAGES}.',
    },
  },
  // ------------------------------------------------------------------ workout
  {
    id: 'create-program',
    theme: 'workout',
    route: '/workout/program-library',
    team: { module: 'TRAINING' },
    words: 'creer nouveau programme entrainement seance musculation plan sport faire create new workout program training '
      + 'plan انشاء برنامج تدريب جديد حصه',
    title: { fr: 'Créer un programme d’entraînement', en: 'Create a workout program', ar: 'إنشاء برنامج تدريبي' },
    steps: [
      {
        target: 'programs.create',
        click: true,
        text: { fr: 'Cliquez sur {CREATE_PROGRAM}.', en: 'Click {CREATE_PROGRAM}.', ar: 'انقر على {CREATE_PROGRAM}.' },
      },
      {
        target: 'programs.normal',
        click: true,
        optional: true,
        text: {
          fr: 'Choisissez {PROGRAM_CREATE_CHOICE.MYSELF}.',
          en: 'Choose {PROGRAM_CREATE_CHOICE.MYSELF}.',
          ar: 'اختر {PROGRAM_CREATE_CHOICE.MYSELF}.',
        },
      },
      {
        target: 'programs.name',
        text: {
          fr: 'Donnez un nom au programme et choisissez sa durée.',
          en: 'Name the program and choose how long it lasts.',
          ar: 'أعط البرنامج اسمًا واختر مدته.',
        },
      },
      {
        target: 'programs.create-confirm',
        waitFor: '/workout/create-workout',
        text: { fr: 'Cliquez sur {CREATE_PROGRAM}.', en: 'Click {CREATE_PROGRAM}.', ar: 'انقر على {CREATE_PROGRAM}.' },
      },
      {
        target: 'program.add-exercise',
        click: true,
        text: {
          fr: 'Choisissez un jour, puis cliquez sur {ADD_EXERCISE}.',
          en: 'Pick a day, then click {ADD_EXERCISE}.',
          ar: 'اختر يومًا ثم انقر على {ADD_EXERCISE}.',
        },
      },
      {
        target: 'program.exercise-add',
        click: true,
        text: {
          fr: 'Cherchez un exercice et cliquez sur ＋ pour l’ajouter. Ajoutez-en autant que vous voulez.',
          en: 'Search for an exercise and click ＋ to add it. Add as many as you want.',
          ar: 'ابحث عن تمرين وانقر على ＋ لإضافته. أضف ما تشاء من التمارين.',
        },
      },
      {
        target: 'program.save',
        click: true,
        text: {
          fr: 'Quand le programme est prêt, cliquez sur {SAVE}. Rien n’est gardé avant ce clic.',
          en: 'When the program is ready, click {SAVE}. Nothing is kept before that click.',
          ar: 'عندما يصبح البرنامج جاهزًا، انقر على {SAVE}. لا يُحفظ شيء قبل هذه النقرة.',
        },
      },
    ],
    done: {
      fr: 'Votre programme est dans {SIDEBAR_PROGRAMS}. Il reste à l’assigner à un client.',
      en: 'Your program is in {SIDEBAR_PROGRAMS}. Now assign it to a client.',
      ar: 'برنامجك موجود في {SIDEBAR_PROGRAMS}. يبقى إسناده إلى عميل.',
    },
    fenko: {
      fr: 'Crée-moi un programme d’entraînement de 4 semaines, 3 séances par semaine, pour ',
      en: 'Create a 4-week workout program, 3 workouts a week, for ',
      ar: 'أنشئ لي برنامجًا تدريبيًا لمدة 4 أسابيع، 3 حصص في الأسبوع، لـ ',
    },
  },
  {
    id: 'assign-program',
    theme: 'workout',
    route: '/clients',
    pages: ['/workout/program-library'],
    team: { module: 'TRAINING' },
    clientTab: 'workouts',
    words: 'assigner donner attribuer affecter programme entrainement client commencer date assign give workout program '
      + 'client start اسناد تعيين اعطاء برنامج تدريب عميل',
    title: {
      fr: 'Assigner un programme à un client',
      en: 'Assign a program to a client',
      ar: 'إسناد برنامج إلى عميل',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-workouts',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {PROFILE_WORKOUTS_TAB}.',
          en: 'Open the {PROFILE_WORKOUTS_TAB} tab.',
          ar: 'افتح تبويب {PROFILE_WORKOUTS_TAB}.',
        },
      },
      {
        target: 'client.assign-workout',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
          en: 'Click {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
          ar: 'انقر على {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
        },
      },
      {
        target: 'assign.program',
        click: true,
        text: {
          fr: 'Choisissez le programme dans la liste.',
          en: 'Choose the program in the list.',
          ar: 'اختر البرنامج من القائمة.',
        },
        empty: {
          text: {
            fr: 'Vous n’avez pas encore de programme d’entraînement. Créez-en un d’abord, puis revenez l’assigner.',
            en: 'You have no workout program yet. Create one first, then come back to assign it.',
            ar: 'ليس لديك أي برنامج تدريبي بعد. أنشئ برنامجًا أولًا، ثم عد لإسناده.',
          },
          guide: 'create-program',
        },
      },
      ...ASSIGN_WHEN_AND_CONFIRM,
    ],
    note: {
      fr: 'Votre client reçoit sa propre copie : changer le programme de la bibliothèque plus tard ne change pas la sienne.',
      en: 'Your client gets their own copy: changing the library program later does not change theirs.',
      ar: 'يحصل عميلك على نسخته الخاصة: تعديل البرنامج في المكتبة لاحقًا لا يغيّر نسخته.',
    },
    done: {
      fr: 'Votre client voit son programme dans son application à partir de la date choisie.',
      en: 'Your client sees the program in their app from the chosen date.',
      ar: 'يرى عميلك البرنامج في تطبيقه ابتداءً من التاريخ المختار.',
    },
  },
  // 2026-12-30: one client's own program (the copy assigned to the client), changed or taken away.
  {
    id: 'change-client-program',
    theme: 'workout',
    route: '/clients',
    clientTab: 'workouts',
    team: { module: 'TRAINING' },
    words: 'changer modifier adapter personnaliser programme entrainement un seul client sa copie exercice seance blessure '
      + 'change edit adapt customize workout program one client only own copy exercise session injury '
      + 'تغيير تعديل تكييف برنامج تدريب عميل واحد تمرين اصابه',
    title: {
      fr: 'Changer le programme d’un seul client',
      en: 'Change the program of one client only',
      ar: 'تغيير برنامج عميل واحد فقط',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-workouts',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {PROFILE_WORKOUTS_TAB}.',
          en: 'Open the {PROFILE_WORKOUTS_TAB} tab.',
          ar: 'افتح تبويب {PROFILE_WORKOUTS_TAB}.',
        },
      },
      {
        target: 'client.program-edit',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_PROGRAMS.EDIT} sur son programme.',
          en: 'Click {CLIENT_PROGRAMS.EDIT} on their program.',
          ar: 'انقر على {CLIENT_PROGRAMS.EDIT} في برنامجه.',
        },
        empty: { text: NO_CLIENT_PROGRAM, guide: 'assign-program' },
      },
      {
        target: 'program.add-exercise',
        text: {
          fr: 'Choisissez le jour, puis changez ses exercices ou ajoutez-en avec {ADD_EXERCISE}.',
          en: 'Choose the day, then change its exercises or add some with {ADD_EXERCISE}.',
          ar: 'اختر اليوم، ثم غيّر تمارينه أو أضف تمارين عبر {ADD_EXERCISE}.',
        },
      },
      { target: 'program.save', click: true, text: { fr: 'Cliquez sur {SAVE}.', en: 'Click {SAVE}.', ar: 'انقر على {SAVE}.' } },
    ],
    done: {
      fr: 'Seul ce client voit ce changement : votre programme de la bibliothèque ne change pas.',
      en: 'Only this client sees the change: your program in the library stays the same.',
      ar: 'هذا العميل وحده يرى التغيير: برنامجك في المكتبة لا يتغير.',
    },
  },
  {
    id: 'stop-client-program',
    theme: 'workout',
    route: '/clients',
    clientTab: 'workouts',
    team: { module: 'TRAINING' },
    words: 'retirer arreter stopper enlever supprimer annuler programme client fin plus de programme '
      + 'remove stop end delete cancel program client '
      + 'ازاله ايقاف حذف الغاء برنامج عميل',
    title: {
      fr: 'Retirer ou arrêter le programme d’un client',
      en: 'Remove or stop a client’s program',
      ar: 'إزالة برنامج عميل أو إيقافه',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-workouts',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {PROFILE_WORKOUTS_TAB}.',
          en: 'Open the {PROFILE_WORKOUTS_TAB} tab.',
          ar: 'افتح تبويب {PROFILE_WORKOUTS_TAB}.',
        },
      },
      {
        target: 'client.program-more',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_PROGRAMS.MORE} (les trois points) à côté du programme.',
          en: 'Click {CLIENT_PROGRAMS.MORE} (the three dots) next to the program.',
          ar: 'انقر على {CLIENT_PROGRAMS.MORE} (النقاط الثلاث) بجانب البرنامج.',
        },
        empty: {
          text: {
            fr: 'Ce client n’a pas de programme d’entraînement à retirer.',
            en: 'This client has no workout program to remove.',
            ar: 'ليس لدى هذا العميل برنامج تدريبي لإزالته.',
          },
        },
      },
      { target: 'client.program-remove', click: true, text: { fr: 'Cliquez sur {CLIENT_PROGRAMS.REMOVE_PROGRAM}.', en: 'Click {CLIENT_PROGRAMS.REMOVE_PROGRAM}.', ar: 'انقر على {CLIENT_PROGRAMS.REMOVE_PROGRAM}.' } },
      {
        target: 'program.remove-confirm',
        click: true,
        text: {
          fr: 'Pas encore commencé : cliquez sur {CLIENT_PROGRAMS.REMOVE_CONFIRM}. Déjà commencé : cliquez sur {CLIENT_PROGRAMS.STOP_CONFIRM}, ses séances faites restent.',
          en: 'Not started yet: click {CLIENT_PROGRAMS.REMOVE_CONFIRM}. Already started: click {CLIENT_PROGRAMS.STOP_CONFIRM}, the sessions done stay.',
          ar: 'لم يبدأ بعد: انقر على {CLIENT_PROGRAMS.REMOVE_CONFIRM}. بدأ بالفعل: انقر على {CLIENT_PROGRAMS.STOP_CONFIRM}، وتبقى الحصص المنجزة.',
        },
      },
    ],
    done: {
      fr: 'C’est fait. Votre programme reste dans la bibliothèque.',
      en: 'Done. Your program stays in the library.',
      ar: 'تم. يبقى برنامجك في المكتبة.',
    },
  },
  {
    id: 'duplicate-program',
    theme: 'workout',
    route: '/workout/program-library',
    team: { module: 'TRAINING' },
    words: 'dupliquer copier copie double variante programme entrainement modele '
      + 'duplicate copy variant workout program template '
      + 'نسخ تكرار برنامج تدريب',
    title: { fr: 'Dupliquer un programme', en: 'Duplicate a program', ar: 'نسخ برنامج' },
    steps: [
      {
        target: 'programs.actions',
        click: true,
        text: {
          fr: 'Cliquez sur {ACTIONS} à côté du programme à copier.',
          en: 'Click {ACTIONS} next to the program to copy.',
          ar: 'انقر على {ACTIONS} بجانب البرنامج الذي تريد نسخه.',
        },
        empty: {
          text: {
            fr: 'Vous n’avez pas encore de programme. Créez-en un d’abord.',
            en: 'You have no program yet. Create one first.',
            ar: 'ليس لديك أي برنامج بعد. أنشئ برنامجًا أولًا.',
          },
          guide: 'create-program',
        },
      },
      { target: 'programs.duplicate', click: true, text: { fr: 'Cliquez sur {DUPLICATE}.', en: 'Click {DUPLICATE}.', ar: 'انقر على {DUPLICATE}.' } },
    ],
    done: {
      fr: 'La copie est en haut de la liste : changez-la sans toucher à l’original.',
      en: 'The copy is at the top of the list: change it without touching the original.',
      ar: 'النسخة في أعلى القائمة: غيّرها دون المساس بالأصل.',
    },
  },
  {
    id: 'import-program-file',
    theme: 'workout',
    route: '/workout/program-library',
    team: { module: 'TRAINING' },
    needs: 'workout-files',
    words: 'importer pdf excel xlsx fichier document televerser envoyer programme entrainement '
      + 'import pdf excel xlsx file document upload workout program '
      + 'استيراد ملف مستند رفع برنامج تدريب',
    title: {
      fr: 'Importer un programme PDF ou Excel',
      en: 'Import a PDF or Excel program',
      ar: 'استيراد برنامج PDF أو Excel',
    },
    steps: [
      { target: 'programs.create', click: true, text: { fr: 'Cliquez sur {CREATE_PROGRAM}.', en: 'Click {CREATE_PROGRAM}.', ar: 'انقر على {CREATE_PROGRAM}.' } },
      { target: 'programs.file', click: true, text: { fr: 'Cliquez sur {IMPORT_PDF_EXCEL}.', en: 'Click {IMPORT_PDF_EXCEL}.', ar: 'انقر على {IMPORT_PDF_EXCEL}.' } },
      {
        target: 'file.drop',
        text: {
          fr: 'Déposez votre fichier ici, ou cliquez pour le choisir (PDF ou Excel).',
          en: 'Drop your file here, or click to choose it (PDF or Excel).',
          ar: 'أفلت ملفك هنا، أو انقر لاختياره (PDF أو Excel).',
        },
      },
      {
        target: 'file.save',
        click: true,
        text: {
          fr: 'Vérifiez le nom, puis cliquez sur {SAVE_PROGRAM}.',
          en: 'Check the name, then click {SAVE_PROGRAM}.',
          ar: 'تحقق من الاسم، ثم انقر على {SAVE_PROGRAM}.',
        },
      },
    ],
    done: {
      fr: 'Votre fichier est dans vos programmes. Assignez-le à vos clients comme un autre programme.',
      en: 'Your file is in your programs. Assign it to your clients like any other program.',
      ar: 'ملفك موجود في برامجك. أسنده إلى عملائك مثل أي برنامج آخر.',
    },
  },
  {
    id: 'create-exercise',
    theme: 'workout',
    route: '/workout/exercise-library',
    team: { module: 'TRAINING' },
    words: 'creer ajouter nouvel exercice video mouvement bibliotheque create add new exercise video movement library '
      + 'انشاء اضافه تمرين جديد فيديو مكتبه',
    title: { fr: 'Créer un exercice', en: 'Create an exercise', ar: 'إنشاء تمرين' },
    steps: [
      {
        target: 'exercises.create',
        click: true,
        text: {
          fr: 'Cliquez sur {EXERCISE_CREATE_BUTTON}.',
          en: 'Click {EXERCISE_CREATE_BUTTON}.',
          ar: 'انقر على {EXERCISE_CREATE_BUTTON}.',
        },
      },
      {
        target: 'exercise.name',
        text: {
          fr: 'Écrivez le nom de l’exercice, puis choisissez le type, le matériel et le muscle principal.',
          en: 'Type the exercise name, then choose the type, the equipment and the main muscle.',
          ar: 'اكتب اسم التمرين، ثم اختر النوع والمعدات والعضلة الرئيسية.',
        },
      },
      {
        target: 'exercise.video',
        text: {
          fr: 'Ajoutez une vidéo, ou collez un lien YouTube (facultatif).',
          en: 'Add a video, or paste a YouTube link (optional).',
          ar: 'أضف فيديو أو الصق رابط يوتيوب (اختياري).',
        },
      },
      {
        target: 'exercise.save',
        click: true,
        text: { fr: 'Cliquez sur {CREATE_EXERCISE}.', en: 'Click {CREATE_EXERCISE}.', ar: 'انقر على {CREATE_EXERCISE}.' },
      },
    ],
    done: {
      fr: 'Votre exercice est dans {SIDEBAR_EXERCISES} : ajoutez-le à vos programmes.',
      en: 'Your exercise is in {SIDEBAR_EXERCISES}: add it to your programs.',
      ar: 'تمرينك موجود في {SIDEBAR_EXERCISES}: أضفه إلى برامجك.',
    },
  },

  {
    id: 'plan-session',
    theme: 'workout',
    route: '/calendar',
    team: { module: 'TRAINING' },
    words: 'planifier programmer ajouter seance calendrier jour date planning agenda plan schedule add workout session '
      + 'calendar day date جدوله تخطيط اضافه حصه تقويم يوم موعد',
    title: { fr: 'Planifier une séance dans le calendrier', en: 'Plan a workout in the calendar', ar: 'تخطيط حصة تدريبية في التقويم' },
    steps: [
      {
        target: 'cal.client',
        click: true,
        optional: true,
        text: {
          fr: 'Choisissez le client.',
          en: 'Choose the client.',
          ar: 'اختر العميل.',
        },
        empty: { text: NO_CLIENT, guide: 'invite-client' },
      },
      {
        target: 'cal.day',
        click: true,
        text: {
          fr: 'Cliquez sur un jour sans séance, en haut de sa colonne.',
          en: 'Click a day with no workout, at the top of its column.',
          ar: 'انقر على يوم بلا حصة، أعلى عموده.',
        },
      },
      {
        target: 'cal.add-workout',
        click: true,
        text: {
          fr: 'Cliquez sur {CALENDAR_ADD_WORKOUT}.',
          en: 'Click {CALENDAR_ADD_WORKOUT}.',
          ar: 'انقر على {CALENDAR_ADD_WORKOUT}.',
        },
      },
      {
        target: 'cal.from-library',
        click: true,
        optional: true,
        text: {
          fr: 'Ce jour n’a pas encore de programme : cliquez sur {CALENDAR_ADD_FROM_LIBRARY}.',
          en: 'This day has no program yet: click {CALENDAR_ADD_FROM_LIBRARY}.',
          ar: 'لا يوجد برنامج في هذا اليوم بعد: انقر على {CALENDAR_ADD_FROM_LIBRARY}.',
        },
      },
      ...ASSIGN_IF_IT_OPENS,
      {
        target: 'program.add-exercise',
        click: true,
        optional: true,
        text: {
          fr: 'Le jour s’ouvre : cliquez sur {ADD_EXERCISE}.',
          en: 'The day opens: click {ADD_EXERCISE}.',
          ar: 'يُفتح اليوم: انقر على {ADD_EXERCISE}.',
        },
      },
      {
        target: 'program.save',
        click: true,
        optional: true,
        text: {
          fr: 'Ajoutez les exercices, puis cliquez sur {SAVE}.',
          en: 'Add the exercises, then click {SAVE}.',
          ar: 'أضف التمارين، ثم انقر على {SAVE}.',
        },
      },
    ],
    note: {
      fr: 'Pour changer une séance déjà prévue : cliquez sur son jour, puis sur {CALENDAR_OPEN_EDITOR}.',
      en: 'To change a workout already planned: click its day, then {CALENDAR_OPEN_EDITOR}.',
      ar: 'لتغيير حصة مخططة من قبل: انقر على يومها، ثم على {CALENDAR_OPEN_EDITOR}.',
    },
    done: {
      fr: 'La séance est dans le calendrier de votre client et dans son application.',
      en: 'The workout is in your client’s calendar and in their app.',
      ar: 'الحصة موجودة في تقويم عميلك وفي تطبيقه.',
    },
  },
  // ------------------------------------------------------------------ nutrition
  {
    id: 'create-meal-plan',
    theme: 'nutrition',
    route: '/nutrition/plans',
    team: { module: 'NUTRITION' },
    words: 'creer nouveau plan nutrition alimentaire repas regime diete menu aliments calories create new meal plan diet '
      + 'nutrition food calories انشاء خطه غذائيه وجبات حميه نظام غذائي اكل',
    title: { fr: 'Créer un plan nutrition', en: 'Create a nutrition plan', ar: 'إنشاء خطة غذائية' },
    steps: [
      {
        target: 'mealplans.create',
        click: true,
        text: {
          fr: 'Cliquez sur {CREATE_NUTRITION_PLAN}.',
          en: 'Click {CREATE_NUTRITION_PLAN}.',
          ar: 'انقر على {CREATE_NUTRITION_PLAN}.',
        },
      },
      {
        target: 'mealplans.type',
        click: true,
        optional: true,
        text: {
          fr: 'Choisissez le type de plan. {FULL_MEAL_PLAN} : des repas avec des aliments.',
          en: 'Choose the type of plan. {FULL_MEAL_PLAN}: meals with foods.',
          ar: 'اختر نوع الخطة. {FULL_MEAL_PLAN}: وجبات مع أطعمة.',
        },
      },
      {
        target: 'mealplans.name',
        text: {
          fr: 'Donnez un nom au plan et choisissez sa durée.',
          en: 'Name the plan and choose how long it lasts.',
          ar: 'أعط الخطة اسمًا واختر مدتها.',
        },
      },
      {
        target: 'mealplans.create-confirm',
        click: true,
        text: { fr: 'Cliquez sur {CREATE_PLAN}.', en: 'Click {CREATE_PLAN}.', ar: 'انقر على {CREATE_PLAN}.' },
      },
      {
        target: 'mealplan.add-food',
        click: true,
        optional: true,
        text: {
          fr: 'Dans un repas, cliquez sur {ADD_FOOD}.',
          en: 'In a meal, click {ADD_FOOD}.',
          ar: 'في وجبة، انقر على {ADD_FOOD}.',
        },
      },
      {
        target: 'food.done',
        click: true,
        optional: true,
        text: {
          fr: 'Cherchez les aliments, choisissez la quantité, puis cliquez sur {DONE}.',
          en: 'Search for the foods, choose the amount, then click {DONE}.',
          ar: 'ابحث عن الأطعمة، اختر الكمية، ثم انقر على {DONE}.',
        },
      },
      {
        target: 'mealplan.save',
        click: true,
        text: {
          fr: 'Quand le plan est prêt, cliquez sur {SAVE}.',
          en: 'When the plan is ready, click {SAVE}.',
          ar: 'عندما تصبح الخطة جاهزة، انقر على {SAVE}.',
        },
      },
    ],
    done: {
      fr: 'Votre plan est dans {SIDEBAR_MEAL_PLANS}. Il reste à l’assigner à un client.',
      en: 'Your plan is in {SIDEBAR_MEAL_PLANS}. Now assign it to a client.',
      ar: 'خطتك موجودة في {SIDEBAR_MEAL_PLANS}. يبقى إسنادها إلى عميل.',
    },
    fenko: {
      fr: 'Crée-moi un plan nutrition de 4 semaines pour ',
      en: 'Create a 4-week nutrition plan for ',
      ar: 'أنشئ لي خطة غذائية لمدة 4 أسابيع لـ ',
    },
  },
  {
    id: 'assign-meal-plan',
    theme: 'nutrition',
    route: '/clients',
    pages: ['/nutrition/plans'],
    team: { module: 'NUTRITION' },
    clientTab: 'nutrition',
    words: 'assigner donner attribuer plan nutrition alimentaire repas client assign give meal nutrition plan client diet '
      + 'اسناد تعيين خطه غذائيه عميل',
    title: {
      fr: 'Assigner un plan nutrition à un client',
      en: 'Assign a nutrition plan to a client',
      ar: 'إسناد خطة غذائية إلى عميل',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-nutrition',
        click: true,
        pickClient: true,
        text: {
          fr: 'Ouvrez l’onglet {NUTRITION}.',
          en: 'Open the {NUTRITION} tab.',
          ar: 'افتح تبويب {NUTRITION}.',
        },
      },
      {
        target: 'client.assign-nutrition',
        click: true,
        text: {
          fr: 'Cliquez sur {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
          en: 'Click {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
          ar: 'انقر على {CLIENT_PROGRAMS.ASSIGN_PROGRAM}.',
        },
      },
      {
        target: 'assign.program',
        click: true,
        text: {
          fr: 'Choisissez le plan dans la liste.',
          en: 'Choose the plan in the list.',
          ar: 'اختر الخطة من القائمة.',
        },
        empty: {
          text: {
            fr: 'Vous n’avez pas encore de plan nutrition. Créez-en un d’abord, puis revenez l’assigner.',
            en: 'You have no nutrition plan yet. Create one first, then come back to assign it.',
            ar: 'ليس لديك أي خطة غذائية بعد. أنشئ خطة أولًا، ثم عد لإسنادها.',
          },
          guide: 'create-meal-plan',
        },
      },
      ...ASSIGN_WHEN_AND_CONFIRM,
    ],
    done: {
      fr: 'Votre client voit son plan dans son application à partir de la date choisie.',
      en: 'Your client sees the plan in their app from the chosen date.',
      ar: 'يرى عميلك الخطة في تطبيقه ابتداءً من التاريخ المختار.',
    },
  },

  {
    id: 'create-meal',
    theme: 'nutrition',
    route: '/nutrition/meals',
    team: { module: 'NUTRITION' },
    words: 'creer repas nouveau petit dejeuner diner collation ingredients recette create meal new breakfast lunch '
      + 'dinner snack ingredients recipe انشاء وجبه فطور غداء عشاء مكونات وصفه',
    title: { fr: 'Créer un repas', en: 'Create a meal', ar: 'إنشاء وجبة' },
    steps: [
      {
        target: 'meals.create',
        click: true,
        text: {
          fr: 'Cliquez sur {CREATE_MEAL}.',
          en: 'Click {CREATE_MEAL}.',
          ar: 'انقر على {CREATE_MEAL}.',
        },
      },
      {
        target: 'meal.kind-foods',
        click: true,
        optional: true,
        text: {
          fr: 'Dans la carte {MEAL_KIND_FOODS}, cliquez sur {CREATE_MEALS_WITH_FOODS}.',
          en: 'In the {MEAL_KIND_FOODS} card, click {CREATE_MEALS_WITH_FOODS}.',
          ar: 'في بطاقة {MEAL_KIND_FOODS}، انقر على {CREATE_MEALS_WITH_FOODS}.',
        },
      },
      {
        target: 'meal.name',
        text: {
          fr: 'Écrivez le {MEAL_TITLE} et choisissez le type de repas.',
          en: 'Write the {MEAL_TITLE} and choose the type of meal.',
          ar: 'اكتب {MEAL_TITLE} واختر نوع الوجبة.',
        },
      },
      {
        target: 'meal.add-food',
        click: true,
        text: {
          fr: 'Cliquez sur {MEAL_ADD_FROM_DATABASE}.',
          en: 'Click {MEAL_ADD_FROM_DATABASE}.',
          ar: 'انقر على {MEAL_ADD_FROM_DATABASE}.',
        },
      },
      {
        target: 'food.pick',
        click: true,
        text: {
          fr: 'Cherchez un aliment et cliquez dessus.',
          en: 'Search for a food and click it.',
          ar: 'ابحث عن طعام وانقر عليه.',
        },
      },
      {
        target: 'food.add',
        click: true,
        text: {
          fr: 'Choisissez la quantité, puis cliquez sur {ADD_FOOD}.',
          en: 'Choose the amount, then click {ADD_FOOD}.',
          ar: 'اختر الكمية، ثم انقر على {ADD_FOOD}.',
        },
      },
      {
        target: 'meal.save',
        click: true,
        text: {
          fr: 'Ajoutez les autres aliments de la même façon, puis cliquez sur {SAVE_MEAL}.',
          en: 'Add the other foods the same way, then click {SAVE_MEAL}.',
          ar: 'أضف الأطعمة الأخرى بالطريقة نفسها، ثم انقر على {SAVE_MEAL}.',
        },
      },
    ],
    done: {
      fr: 'Votre repas est dans {MEALS}. Vous pouvez le mettre dans vos plans nutrition.',
      en: 'Your meal is in {MEALS}. You can put it in your nutrition plans.',
      ar: 'وجبتك موجودة في {MEALS}. يمكنك إضافتها إلى خططك الغذائية.',
    },
  },
  {
    id: 'create-food',
    theme: 'nutrition',
    route: '/nutrition/custom-foods',
    team: { module: 'NUTRITION' },
    words: 'creer aliment produit ingredient calories macros proteines glucides lipides valeurs nutritionnelles create food '
      + 'product ingredient calories macros protein carbs fat انشاء طعام منتج سعرات بروتين كربوهيدرات دهون',
    title: { fr: 'Créer un aliment', en: 'Create a food', ar: 'إنشاء طعام' },
    steps: [
      {
        target: 'foods.create',
        click: true,
        text: {
          fr: 'Cliquez sur {CREATE_FOOD}.',
          en: 'Click {CREATE_FOOD}.',
          ar: 'انقر على {CREATE_FOOD}.',
        },
      },
      {
        target: 'food.name',
        text: {
          fr: 'Écrivez le {NAME} de l’aliment.',
          en: 'Write the {NAME} of the food.',
          ar: 'اكتب {NAME} الطعام.',
        },
      },
      {
        target: 'food.macros',
        text: {
          fr: 'Écrivez les {CALORIES}, {PROTEIN}, {CARBS} et {FAT} pour 100 g (l’unité se change juste au-dessus).',
          en: 'Write the {CALORIES}, {PROTEIN}, {CARBS} and {FAT} for 100 g (the unit changes just above).',
          ar: 'اكتب {CALORIES} و{PROTEIN} و{CARBS} و{FAT} لكل 100 غ (تتغير الوحدة في الأعلى).',
        },
      },
      {
        target: 'food.save',
        click: true,
        text: {
          fr: 'Cliquez sur {ADD_CUSTOM_FOOD_ACTION}.',
          en: 'Click {ADD_CUSTOM_FOOD_ACTION}.',
          ar: 'انقر على {ADD_CUSTOM_FOOD_ACTION}.',
        },
      },
    ],
    done: {
      fr: 'Votre aliment est dans {SIDEBAR_FOODS} : vous le retrouvez dans vos repas et vos plans nutrition.',
      en: 'Your food is in {SIDEBAR_FOODS}: you find it in your meals and nutrition plans.',
      ar: 'طعامك موجود في {SIDEBAR_FOODS}: تجده في وجباتك وخططك الغذائية.',
    },
  },
  {
    id: 'create-replacement',
    theme: 'nutrition',
    route: '/nutrition/food-replacement-groups',
    team: { module: 'NUTRITION' },
    words: 'remplacement remplacer aliment equivalent echanger alternative substitut groupe interchangeable '
      + 'replacement replace food swap alternative substitute group interchangeable '
      + 'بديل بدائل استبدال طعام اطعمه',
    title: {
      fr: 'Créer un remplacement d’aliments',
      en: 'Create a food replacement',
      ar: 'إنشاء بديل للأطعمة',
    },
    steps: [
      { target: 'replacements.create', click: true, text: { fr: 'Cliquez sur {CREATE_GROUP}.', en: 'Click {CREATE_GROUP}.', ar: 'انقر على {CREATE_GROUP}.' } },
      {
        target: 'replacement.name',
        text: {
          fr: 'Donnez-lui un nom, par exemple « Protéines du midi ».',
          en: 'Give it a name, for example “Lunch proteins”.',
          ar: 'أعطه اسمًا، مثل «بروتينات الغداء».',
        },
      },
      { target: 'replacement.add-foods', click: true, text: { fr: 'Cliquez sur {RGE_ADD_FOODS}.', en: 'Click {RGE_ADD_FOODS}.', ar: 'انقر على {RGE_ADD_FOODS}.' } },
      {
        target: 'replacement.foods',
        text: {
          fr: 'Cochez les aliments qui se remplacent (au moins 2).',
          en: 'Tick the foods that replace each other (at least 2).',
          ar: 'حدد الأطعمة التي يحل بعضها محل بعض (2 على الأقل).',
        },
      },
      {
        target: 'replacement.foods-add',
        click: true,
        text: {
          fr: 'Réglez la portion de chacun, puis cliquez sur ce bouton pour les ajouter.',
          en: 'Set each one’s serving, then click this button to add them.',
          ar: 'اضبط حصة كل منها، ثم انقر على هذا الزر لإضافتها.',
        },
      },
      { target: 'replacement.save', click: true, text: { fr: 'Cliquez sur {SAVE}.', en: 'Click {SAVE}.', ar: 'انقر على {SAVE}.' } },
    ],
    done: {
      fr: 'Votre client pourra remplacer l’un de ces aliments par un autre dans son plan, à portion équivalente.',
      en: 'Your client can swap one of these foods for another in their plan, at an equivalent serving.',
      ar: 'يمكن لعميلك استبدال أحد هذه الأطعمة بآخر في خطته، بحصة مكافئة.',
    },
  },
  // ------------------------------------------------------------------ questionnaires
  {
    id: 'create-questionnaire',
    theme: 'questionnaires',
    route: '/forms',
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    words: 'creer nouveau questionnaire check in bilan suivi questions formulaire hebdomadaire create new check in form '
      + 'questions weekly survey انشاء استبيان متابعه اسئله جديد',
    title: { fr: 'Créer un questionnaire', en: 'Create a check-in', ar: 'إنشاء استبيان' },
    steps: [
      {
        target: 'forms.create',
        waitFor: '/forms/create-form',
        text: { fr: 'Cliquez sur {CREATE_FORM}.', en: 'Click {CREATE_FORM}.', ar: 'انقر على {CREATE_FORM}.' },
      },
      {
        target: 'form.title',
        text: {
          fr: 'Donnez un titre au questionnaire.',
          en: 'Give the check-in a title.',
          ar: 'أعط الاستبيان عنوانًا.',
        },
      },
      {
        target: 'form.ready',
        click: true,
        optional: true,
        text: {
          fr: 'Le plus simple : {CHECKIN_STARTER_OPEN}.',
          en: 'The easiest: {CHECKIN_STARTER_OPEN}.',
          ar: 'الأسهل: {CHECKIN_STARTER_OPEN}.',
        },
      },
      {
        target: 'form.ready-add',
        click: true,
        optional: true,
        text: {
          fr: 'Cochez les questions qui vous plaisent, puis cliquez sur ce bouton pour les ajouter.',
          en: 'Tick the questions you like, then click this button to add them.',
          ar: 'حدد الأسئلة التي تعجبك، ثم انقر على هذا الزر لإضافتها.',
        },
      },
      {
        target: 'form.add-question',
        text: {
          fr: 'Pour une question à vous, cliquez sur {ADD_QUESTION} et choisissez son type.',
          en: 'For a question of your own, click {ADD_QUESTION} and choose its type.',
          ar: 'لسؤال خاص بك، انقر على {ADD_QUESTION} واختر نوعه.',
        },
      },
      {
        target: 'form.save',
        click: true,
        text: { fr: 'Cliquez sur {SAVE}.', en: 'Click {SAVE}.', ar: 'انقر على {SAVE}.' },
      },
    ],
    done: {
      fr: 'Votre questionnaire est dans {SIDEBAR_CHECKIN_TEMPLATES}. Envoyez-le à un client depuis sa fiche.',
      en: 'Your check-in is in {SIDEBAR_CHECKIN_TEMPLATES}. Send it to a client from their page.',
      ar: 'استبيانك موجود في {SIDEBAR_CHECKIN_TEMPLATES}. أرسله إلى عميل من صفحته.',
    },
    fenko: {
      fr: 'Crée-moi un questionnaire de suivi chaque semaine pour mes clients, sur ',
      en: 'Create a weekly check-in for my clients about ',
      ar: 'أنشئ لي استبيان متابعة أسبوعي لعملائي حول ',
    },
  },
  {
    id: 'send-questionnaire',
    theme: 'questionnaires',
    route: '/clients',
    pages: ['/forms', '/forms/manage-checkins'],
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    clientTab: 'checkins',
    words: 'envoyer assigner questionnaire check in bilan client chaque semaine recevoir send assign check in client weekly '
      + 'ارسال استبيان متابعه عميل كل اسبوع',
    title: {
      fr: 'Envoyer un questionnaire à un client',
      en: 'Send a check-in to a client',
      ar: 'إرسال استبيان إلى عميل',
    },
    steps: [
      PICK_CLIENT,
      {
        target: 'client.tab-checkins',
        click: true,
        pickClient: true,
        text: { fr: 'Ouvrez l’onglet {CHECK_INS}.', en: 'Open the {CHECK_INS} tab.', ar: 'افتح تبويب {CHECK_INS}.' },
      },
      {
        target: 'client.send-checkin',
        click: true,
        text: {
          fr: 'Cliquez sur {PROFILE_CHECKINS.SEND_CHECKIN}.',
          en: 'Click {PROFILE_CHECKINS.SEND_CHECKIN}.',
          ar: 'انقر على {PROFILE_CHECKINS.SEND_CHECKIN}.',
        },
      },
      {
        target: 'checkin.pick',
        click: true,
        text: {
          fr: 'Choisissez le questionnaire.',
          en: 'Choose the check-in.',
          ar: 'اختر الاستبيان.',
        },
        empty: {
          text: {
            fr: 'Vous n’avez pas encore de questionnaire. Créez-en un d’abord, puis revenez l’envoyer.',
            en: 'You have no check-in yet. Create one first, then come back to send it.',
            ar: 'ليس لديك أي استبيان بعد. أنشئ استبيانًا أولًا، ثم عد لإرساله.',
          },
          guide: 'create-questionnaire',
        },
      },
      {
        target: 'checkin.when',
        text: {
          fr: 'Choisissez {CIWHEN.TITLE} : une fois, ou chaque semaine.',
          en: 'Choose {CIWHEN.TITLE}: once, or every week.',
          ar: 'اختر {CIWHEN.TITLE}: مرة واحدة أو كل أسبوع.',
        },
      },
      {
        target: 'checkin.assign',
        click: true,
        text: { fr: 'Cliquez sur {CIWHEN.ASSIGN}.', en: 'Click {CIWHEN.ASSIGN}.', ar: 'انقر على {CIWHEN.ASSIGN}.' },
      },
    ],
    done: {
      fr: 'Votre client le reçoit dans son application. Ses réponses arrivent dans {SIDEBAR_CHECKIN_ANSWERS}.',
      en: 'Your client gets it in their app. The answers arrive in {SIDEBAR_CHECKIN_ANSWERS}.',
      ar: 'يتلقاه عميلك في تطبيقه. تصل الإجابات إلى {SIDEBAR_CHECKIN_ANSWERS}.',
    },
  },
  {
    id: 'review-answers',
    theme: 'questionnaires',
    route: '/forms/manage-checkins',
    pages: ['/forms'],
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    words: 'relire reponses questionnaire check in bilan commentaire feedback lire repondre review answers read comment '
      + 'مراجعه اجابات ردود استبيان تعليق قراءه',
    title: {
      fr: 'Relire les réponses d’un client',
      en: 'Review a client’s answers',
      ar: 'مراجعة إجابات عميل',
    },
    steps: [
      {
        target: 'answers.to-review',
        click: true,
        text: {
          fr: 'Ouvrez l’onglet {CHK_TAB_TO_REVIEW}.',
          en: 'Open the {CHK_TAB_TO_REVIEW} tab.',
          ar: 'افتح تبويب {CHK_TAB_TO_REVIEW}.',
        },
      },
      {
        target: 'answers.review',
        click: true,
        text: {
          fr: 'Cliquez sur {CHK_REVIEW} à côté d’une réponse.',
          en: 'Click {CHK_REVIEW} next to an answer.',
          ar: 'انقر على {CHK_REVIEW} بجانب إجابة.',
        },
        empty: {
          text: {
            fr: 'Rien à relire pour l’instant : les réponses arrivent ici quand un client remplit un questionnaire.',
            en: 'Nothing to review for now: answers arrive here when a client fills in a check-in.',
            ar: 'لا شيء للمراجعة الآن: تصل الإجابات هنا عندما يملأ عميل استبيانًا.',
          },
          guide: 'send-questionnaire',
        },
      },
      {
        target: 'answer.comment',
        optional: true,
        text: {
          fr: 'Lisez les réponses et écrivez un commentaire à votre client (facultatif).',
          en: 'Read the answers and write a comment to your client (optional).',
          ar: 'اقرأ الإجابات واكتب تعليقًا لعميلك (اختياري).',
        },
      },
      {
        target: 'answer.reviewed',
        click: true,
        text: {
          fr: 'Cliquez sur {CHK_MARK_REVIEWED} (ou {CHK_REVIEW_AND_NEXT} quand une autre réponse attend).',
          en: 'Click {CHK_MARK_REVIEWED} (or {CHK_REVIEW_AND_NEXT} when another answer is waiting).',
          ar: 'انقر على {CHK_MARK_REVIEWED} (أو {CHK_REVIEW_AND_NEXT} عندما تنتظر إجابة أخرى).',
        },
      },
    ],
    done: {
      fr: 'La réponse quitte {CHK_TAB_TO_REVIEW}.',
      en: 'The answer leaves {CHK_TAB_TO_REVIEW}.',
      ar: 'تخرج الإجابة من {CHK_TAB_TO_REVIEW}.',
    },
  },

  // 2026-12-30: what the coach does from the list of the questionnaires (« Actions ▾ » of a row).
  {
    id: 'assign-questionnaire',
    theme: 'questionnaires',
    route: '/forms',
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    words: 'envoyer assigner questionnaire check in plusieurs clients tous tout le monde groupe a la fois liste '
      + 'send assign check in several many clients everyone all at once '
      + 'ارسال استبيان عده عملاء الجميع كل العملاء',
    title: {
      fr: 'Envoyer un questionnaire à plusieurs clients',
      en: 'Send a check-in to several clients',
      ar: 'إرسال استبيان إلى عدة عملاء',
    },
    steps: [
      {
        target: 'forms.actions',
        click: true,
        text: {
          fr: 'Cliquez sur {ACTIONS} à côté du questionnaire à envoyer.',
          en: 'Click {ACTIONS} next to the check-in to send.',
          ar: 'انقر على {ACTIONS} بجانب الاستبيان الذي تريد إرساله.',
        },
        empty: { text: NO_QUESTIONNAIRE, guide: 'create-questionnaire' },
      },
      { target: 'forms.assign', click: true, text: { fr: 'Cliquez sur {ASSIGN}.', en: 'Click {ASSIGN}.', ar: 'انقر على {ASSIGN}.' } },
      {
        target: 'forms.assign-clients',
        text: {
          fr: 'Cochez les clients qui le recevront, ou cliquez sur {SELECT_ALL_CLIENTS}.',
          en: 'Tick the clients who will get it, or click {SELECT_ALL_CLIENTS}.',
          ar: 'حدد العملاء الذين سيستلمونه، أو انقر على {SELECT_ALL_CLIENTS}.',
        },
        empty: { text: NO_CLIENT, guide: 'invite-client' },
      },
      {
        target: 'checkin.when',
        text: {
          fr: 'Choisissez {CIWHEN.TITLE} : une fois, ou chaque semaine.',
          en: 'Choose {CIWHEN.TITLE}: once, or every week.',
          ar: 'اختر {CIWHEN.TITLE}: مرة واحدة أو كل أسبوع.',
        },
      },
      {
        target: 'forms.assign-send',
        click: true,
        text: { fr: 'Cliquez sur {CIWHEN.ASSIGN}.', en: 'Click {CIWHEN.ASSIGN}.', ar: 'انقر على {CIWHEN.ASSIGN}.' },
      },
    ],
    done: {
      fr: 'Chaque client le reçoit dans son application. Les réponses arrivent dans {SIDEBAR_CHECKIN_ANSWERS}.',
      en: 'Each client gets it in their app. The answers arrive in {SIDEBAR_CHECKIN_ANSWERS}.',
      ar: 'يتلقاه كل عميل في تطبيقه. تصل الإجابات إلى {SIDEBAR_CHECKIN_ANSWERS}.',
    },
  },
  {
    id: 'edit-questionnaire',
    theme: 'questionnaires',
    route: '/forms',
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    words: 'modifier changer corriger terminer finir questionnaire check in question a terminer brouillon ajouter question '
      + 'edit change fix finish check in question draft to finish add question '
      + 'تعديل تغيير اكمال انهاء استبيان سؤال مسوده',
    title: {
      fr: 'Modifier ou terminer un questionnaire',
      en: 'Edit or finish a check-in',
      ar: 'تعديل استبيان أو إكماله',
    },
    steps: [
      {
        target: 'forms.row',
        click: true,
        text: {
          fr: 'Cliquez sur le questionnaire à changer. Marqué {CHECKIN_TO_FINISH}, il n’est pas encore enregistré : ouvrez-le pour le terminer.',
          en: 'Click the check-in to change. Marked {CHECKIN_TO_FINISH}, it is not saved yet: open it to finish it.',
          ar: 'انقر على الاستبيان الذي تريد تغييره. إذا كان عليه {CHECKIN_TO_FINISH} فهو لم يُحفظ بعد: افتحه لإكماله.',
        },
        empty: { text: NO_QUESTIONNAIRE, guide: 'create-questionnaire' },
      },
      {
        target: 'form.add-question',
        text: {
          fr: 'Changez ce qu’il faut : cliquez sur une question pour la modifier, ou ajoutez-en une avec {ADD_QUESTION}.',
          en: 'Change what you need: click a question to edit it, or add one with {ADD_QUESTION}.',
          ar: 'غيّر ما تحتاجه: انقر على سؤال لتعديله، أو أضف سؤالًا عبر {ADD_QUESTION}.',
        },
      },
      { target: 'form.save', click: true, text: { fr: 'Cliquez sur {SAVE}.', en: 'Click {SAVE}.', ar: 'انقر على {SAVE}.' } },
    ],
    done: {
      fr: 'C’est enregistré. Les réponses déjà reçues gardent les questions d’avant.',
      en: 'Saved. The answers already received keep the earlier questions.',
      ar: 'تم الحفظ. تحتفظ الإجابات التي وصلت من قبل بالأسئلة القديمة.',
    },
  },
  {
    id: 'archive-questionnaire',
    theme: 'questionnaires',
    route: '/forms',
    plan: 'feature.checkins',
    team: { module: 'TRACKING' },
    words: 'archiver ranger arreter questionnaire check in plus utilise desarchiver ressortir retrouver archives '
      + 'archive stop check in no longer used unarchive bring back find archived '
      + 'ارشفه ارشيف ايقاف استبيان الغاء الارشفه استرجاع',
    title: {
      fr: 'Archiver un questionnaire',
      en: 'Archive a check-in',
      ar: 'أرشفة استبيان',
    },
    steps: [
      {
        target: 'forms.actions',
        click: true,
        text: {
          fr: 'Cliquez sur {ACTIONS} à côté du questionnaire que vous n’utilisez plus.',
          en: 'Click {ACTIONS} next to the check-in you no longer use.',
          ar: 'انقر على {ACTIONS} بجانب الاستبيان الذي لم تعد تستخدمه.',
        },
        empty: { text: NO_QUESTIONNAIRE, guide: 'create-questionnaire' },
      },
      { target: 'forms.archive', click: true, text: { fr: 'Cliquez sur {ARCHIVE}.', en: 'Click {ARCHIVE}.', ar: 'انقر على {ARCHIVE}.' } },
      {
        target: 'forms.archive-confirm',
        click: true,
        text: {
          fr: 'Lisez ce qui s’arrête, puis cliquez sur {ARCHIVE}.',
          en: 'Read what stops, then click {ARCHIVE}.',
          ar: 'اقرأ ما سيتوقف، ثم انقر على {ARCHIVE}.',
        },
      },
    ],
    done: {
      fr: 'Il est rangé dans {ARCHIVED_STATUS}. Pour le ressortir : ouvrez cet onglet, puis {ACTIONS} › {UNARCHIVE}.',
      en: 'It is kept in {ARCHIVED_STATUS}. To bring it back: open that tab, then {ACTIONS} › {UNARCHIVE}.',
      ar: 'تم حفظه في {ARCHIVED_STATUS}. لإعادته: افتح هذا التبويب، ثم {ACTIONS} › {UNARCHIVE}.',
    },
  },

  // ------------------------------------------------------------------ profile and business
  {
    id: 'profile-photo',
    theme: 'business',
    route: '/configuration',
    query: { tab: 'publicProfile' },
    noMenu: true,
    ownerOnly: true,
    words: 'ajouter changer modifier photo presentation profil biographie bio image coach description public add change picture profile about '
      + 'صوره ملف تعريف نبذه',
    title: {
      fr: 'Ajouter ma photo et ma présentation',
      en: 'Add my photo and bio',
      ar: 'إضافة صورتي ونبذة عني',
    },
    steps: [
      {
        target: 'profile.photo',
        text: {
          fr: 'Cliquez sur {ADD_PHOTO} et choisissez une photo de vous.',
          en: 'Click {ADD_PHOTO} and choose a photo of you.',
          ar: 'انقر على {ADD_PHOTO} واختر صورة لك.',
        },
      },
      {
        target: 'profile.bio',
        text: {
          fr: 'Présentez-vous en quelques phrases : vos clients le lisent.',
          en: 'Introduce yourself in a few sentences: your clients read it.',
          ar: 'عرّف بنفسك في بضع جمل: يقرؤها عملاؤك.',
        },
      },
      {
        target: 'profile.save',
        click: true,
        text: { fr: 'Cliquez sur {SAVE}.', en: 'Click {SAVE}.', ar: 'انقر على {SAVE}.' },
      },
    ],
    note: {
      fr: 'Plus tard, cette page s’ouvre en cliquant sur votre nom en bas du menu, puis {SETTINGS} › {PUBLIC_PROFILE}.',
      en: 'Later, open this page by clicking your name at the bottom of the menu, then {SETTINGS} › {PUBLIC_PROFILE}.',
      ar: 'لاحقًا، تُفتح هذه الصفحة بالنقر على اسمك أسفل القائمة، ثم {SETTINGS} › {PUBLIC_PROFILE}.',
    },
  },
  {
    id: 'branding',
    theme: 'business',
    route: '/theme',
    ownerOnly: true,
    words: 'couleurs logo marque image de marque branding application clients personnaliser couleur colors logo brand app '
      + 'customize color الوان شعار علامه تطبيق تخصيص لون',
    title: {
      fr: 'Mettre mon logo et ma couleur dans l’application',
      en: 'Put my logo and color in the app',
      ar: 'وضع شعاري ولوني في التطبيق',
    },
    steps: [
      {
        target: 'brand.logo',
        text: {
          fr: 'Ajoutez votre logo : glissez-le ici, ou cliquez pour le choisir.',
          en: 'Add your logo: drop it here, or click to choose it.',
          ar: 'أضف شعارك: اسحبه إلى هنا أو انقر لاختياره.',
        },
      },
      {
        target: 'brand.color',
        text: {
          fr: 'Choisissez votre couleur : celle de votre logo, ou une autre.',
          en: 'Choose your color: your logo’s, or another one.',
          ar: 'اختر لونك: لون شعارك أو لونًا آخر.',
        },
      },
      {
        target: 'brand.publish',
        click: true,
        text: {
          fr: 'Cliquez sur {BRAND_PUBLISH} : l’application de vos clients prend votre logo et votre couleur.',
          en: 'Click {BRAND_PUBLISH}: your clients’ app takes your logo and color.',
          ar: 'انقر على {BRAND_PUBLISH}: يأخذ تطبيق عملائك شعارك ولونك.',
        },
      },
    ],
    fenko: {
      fr: 'Prépare les couleurs de l’application de mes clients à partir de mon logo.',
      en: 'Prepare the colors of my clients’ app from my logo.',
      ar: 'جهّز ألوان تطبيق عملائي انطلاقًا من شعاري.',
    },
  },
  {
    id: 'contact-form',
    theme: 'business',
    route: '/grow/contact-form',
    plan: 'feature.contact_form',
    ownerOnly: true,
    words: 'formulaire contact demande prospect candidature lien instagram partager nouveaux clients trouver contact form '
      + 'lead application link share find new clients نموذج تواصل طلب رابط مشاركه عملاء جدد',
    title: {
      fr: 'Partager mon formulaire de contact',
      en: 'Share my contact form',
      ar: 'مشاركة نموذج التواصل الخاص بي',
    },
    steps: [
      {
        target: 'contact.type',
        text: {
          fr: 'Choisissez ce que le formulaire demande.',
          en: 'Choose what the form asks.',
          ar: 'اختر ما يطلبه النموذج.',
        },
      },
      {
        target: 'contact.save',
        click: true,
        text: { fr: 'Cliquez sur {SAVE_CHANGES}.', en: 'Click {SAVE_CHANGES}.', ar: 'انقر على {SAVE_CHANGES}.' },
      },
      {
        target: 'contact.copy',
        click: true,
        text: {
          fr: 'Cliquez sur {COPY_LINK}, puis collez-le sur Instagram ou WhatsApp.',
          en: 'Click {COPY_LINK}, then paste it on Instagram or WhatsApp.',
          ar: 'انقر على {COPY_LINK}، ثم الصقه على إنستغرام أو واتساب.',
        },
      },
    ],
    done: {
      fr: 'Les demandes arrivent dans {LEADS}.',
      en: 'Requests arrive in {LEADS}.',
      ar: 'تصل الطلبات إلى {LEADS}.',
    },
    fenko: {
      fr: 'Prépare mon formulaire de contact pour recevoir des demandes de coaching.',
      en: 'Prepare my contact form to receive coaching requests.',
      ar: 'جهّز نموذج التواصل الخاص بي لاستقبال طلبات التدريب.',
    },
  },
  {
    id: 'invite-lead',
    theme: 'business',
    route: '/websites/leads',
    ownerOnly: true,
    words: 'prospect prospects demande contact formulaire site visiteur inviter devenir client candidature repondre '
      + 'lead leads request contact form website visitor invite become client application reply '
      + 'عميل محتمل طلب تواصل نموذج موقع زائر دعوه',
    title: {
      fr: 'Inviter un prospect comme client',
      en: 'Invite a lead as a client',
      ar: 'دعوة عميل محتمل كعميل',
    },
    steps: [
      {
        target: 'leads.invite',
        click: true,
        text: {
          fr: 'Lisez sa demande, puis cliquez sur {LEAD_INVITE_AS_CLIENT} : il reçoit l’invitation par e-mail.',
          en: 'Read their request, then click {LEAD_INVITE_AS_CLIENT}: they get the invitation by e-mail.',
          ar: 'اقرأ طلبه، ثم انقر على {LEAD_INVITE_AS_CLIENT}: سيتلقى الدعوة عبر البريد الإلكتروني.',
        },
        empty: {
          text: {
            fr: 'Pas encore de prospect : ils arrivent ici quand un visiteur remplit votre formulaire de contact.',
            en: 'No lead yet: they arrive here when a visitor fills in your contact form.',
            ar: 'لا يوجد عملاء محتملون بعد: يصلون إلى هنا عندما يملأ زائر نموذج التواصل الخاص بك.',
          },
          guide: 'contact-form',
        },
      },
    ],
    done: {
      fr: 'Il apparaît dans {CLIENTS} dès qu’il accepte l’invitation.',
      en: 'They appear in {CLIENTS} as soon as they accept the invitation.',
      ar: 'سيظهر في {CLIENTS} بمجرد قبوله الدعوة.',
    },
  },
  {
    id: 'coach-website',
    theme: 'business',
    route: '/websites/create',
    ownerOnly: true,
    words: 'site web internet page publier creer mon site vitrine adresse lien partager instagram website web site '
      + 'page publish create link share online موقع انترنت صفحه نشر رابط مشاركه',
    title: { fr: 'Créer et publier mon site', en: 'Create and publish my website', ar: 'إنشاء موقعي ونشره' },
    steps: [
      {
        target: 'site.next-photos',
        click: true,
        optional: true,
        text: {
          fr: 'Ajoutez votre photo et votre logo si vous voulez, puis cliquez sur {WIZ_SKIP_PHOTOS} ou {WIZ_NEXT}.',
          en: 'Add your photo and logo if you want, then click {WIZ_SKIP_PHOTOS} or {WIZ_NEXT}.',
          ar: 'أضف صورتك وشعارك إن أردت، ثم انقر على {WIZ_SKIP_PHOTOS} أو {WIZ_NEXT}.',
        },
      },
      {
        target: 'site.next-about',
        click: true,
        optional: true,
        text: {
          fr: 'Répondez aux questions sur vous et vos clients, puis cliquez sur {WIZ_NEXT}.',
          en: 'Answer the questions about you and your clients, then click {WIZ_NEXT}.',
          ar: 'أجب عن الأسئلة حولك وحول عملائك، ثم انقر على {WIZ_NEXT}.',
        },
      },
      {
        target: 'site.next-choose',
        click: true,
        optional: true,
        text: {
          fr: 'Choisissez le style de votre site, puis cliquez sur {WIZ_NEXT}.',
          en: 'Choose the style of your site, then click {WIZ_NEXT}.',
          ar: 'اختر شكل موقعك، ثم انقر على {WIZ_NEXT}.',
        },
      },
      {
        target: 'site.publish',
        click: true,
        optional: true,
        text: {
          fr: 'Cliquez sur {WIZ_PUBLISH}.',
          en: 'Click {WIZ_PUBLISH}.',
          ar: 'انقر على {WIZ_PUBLISH}.',
        },
      },
      {
        target: 'site.copy',
        click: true,
        text: {
          fr: 'Cliquez sur {COPY_LINK} et partagez l’adresse de votre site (Instagram, WhatsApp…).',
          en: 'Click {COPY_LINK} and share your site’s address (Instagram, WhatsApp…).',
          ar: 'انقر على {COPY_LINK} وشارك عنوان موقعك (إنستغرام، واتساب…).',
        },
      },
    ],
    note: {
      fr: '{WIZ_TITLE} s’ouvre tout seul la première fois. Ensuite, vous changez chaque partie du site sur cette page, puis vous l’enregistrez.',
      en: '{WIZ_TITLE} opens by itself the first time. Then you change each part of the site on this page, and save it.',
      ar: 'يُفتح {WIZ_TITLE} تلقائيًا في المرة الأولى. بعد ذلك تغيّر كل جزء من الموقع في هذه الصفحة ثم تحفظه.',
    },
    fenko: {
      fr: 'Crée mon site de coach',
      en: 'Create my coach website',
      ar: 'أنشئ موقعي كمدرب',
    },
  },
  {
    id: 'add-team-member',
    theme: 'business',
    route: '/team',
    needs: 'team-seats',
    noMenu: true,
    ownerOnly: true,
    words: 'equipe assistant assistante collegue ajouter membre nutritionniste preparateur droits acces team assistant '
      + 'colleague add member staff rights access فريق مساعد زميل اضافه عضو صلاحيات',
    title: { fr: 'Ajouter un assistant à mon équipe', en: 'Add an assistant to my team', ar: 'إضافة مساعد إلى فريقي' },
    steps: [
      {
        target: 'team.invite',
        click: true,
        text: {
          fr: 'Cliquez sur {COACH_TEAM_INVITE}.',
          en: 'Click {COACH_TEAM_INVITE}.',
          ar: 'انقر على {COACH_TEAM_INVITE}.',
        },
      },
      {
        target: 'team.email',
        text: {
          fr: 'Écrivez son e-mail. Le prénom et le nom sont facultatifs.',
          en: 'Write their email. The first and last names are optional.',
          ar: 'اكتب بريده الإلكتروني. الاسم واللقب اختياريان.',
        },
      },
      {
        target: 'team.clients',
        text: {
          fr: 'Choisissez ses clients : {COACH_TEAM_FIELD_CLIENTS} (cochez-les en dessous) ou {COACH_TEAM_SCOPE_ALL}.',
          en: 'Choose their clients: {COACH_TEAM_FIELD_CLIENTS} (tick them below) or {COACH_TEAM_SCOPE_ALL}.',
          ar: 'اختر عملاءه: {COACH_TEAM_FIELD_CLIENTS} (حدّدهم في الأسفل) أو {COACH_TEAM_SCOPE_ALL}.',
        },
      },
      {
        target: 'team.rights',
        text: {
          fr: 'Choisissez ce qu’il peut faire : {COACH_TEAM_PROFILE_FULL}, {COACH_TEAM_PROFILE_NUTRITION} ou {COACH_TEAM_PROFILE_TRAINER}. Chaque partie se règle aussi une par une.',
          en: 'Choose what they can do: {COACH_TEAM_PROFILE_FULL}, {COACH_TEAM_PROFILE_NUTRITION} or {COACH_TEAM_PROFILE_TRAINER}. Each part can also be set one by one.',
          ar: 'اختر ما يمكنه فعله: {COACH_TEAM_PROFILE_FULL} أو {COACH_TEAM_PROFILE_NUTRITION} أو {COACH_TEAM_PROFILE_TRAINER}. ويمكن ضبط كل قسم على حدة.',
        },
      },
      {
        target: 'team.send',
        click: true,
        text: {
          fr: 'Cliquez sur {COACH_TEAM_SEND_INVITE}.',
          en: 'Click {COACH_TEAM_SEND_INVITE}.',
          ar: 'انقر على {COACH_TEAM_SEND_INVITE}.',
        },
      },
    ],
    note: {
      fr: 'Si {COACH_TEAM_INVITE} est grisé, toutes les places de votre abonnement sont prises. Plus tard, cette page s’ouvre en cliquant sur votre nom en bas du menu, puis {COACH_TEAM_MENU}.',
      en: 'If {COACH_TEAM_INVITE} is greyed out, all the seats of your subscription are taken. Later, open this page by clicking your name at the bottom of the menu, then {COACH_TEAM_MENU}.',
      ar: 'إذا كان {COACH_TEAM_INVITE} رماديًا، فكل مقاعد اشتراكك مشغولة. لاحقًا، تُفتح هذه الصفحة بالنقر على اسمك أسفل القائمة، ثم {COACH_TEAM_MENU}.',
    },
    done: {
      fr: 'Votre assistant reçoit un e-mail. Il apparaît comme {COACH_TEAM_STATUS_INVITED} jusqu’à ce qu’il accepte.',
      en: 'Your assistant gets an email. They show as {COACH_TEAM_STATUS_INVITED} until they accept.',
      ar: 'يتلقى مساعدك بريدًا إلكترونيًا. يظهر كـ {COACH_TEAM_STATUS_INVITED} حتى يقبل.',
    },
  },
  {
    id: 'client-payments',
    theme: 'business',
    route: '/payments',
    noMenu: true,
    ownerOnly: true,
    feature: 'feature.client_payments',
    words: 'paiement paiements payer recevoir argent encaisser stripe paypal carte bancaire vendre payment payments pay '
      + 'receive money card sell دفع مدفوعات استلام مال بطاقه بنكيه بيع',
    title: { fr: 'Recevoir les paiements de mes clients', en: 'Receive my clients’ payments', ar: 'استلام مدفوعات عملائي' },
    steps: [
      {
        target: 'pay.stripe-open',
        click: true,
        text: {
          fr: 'Pour les cartes bancaires, cliquez sur {PAY_STRIPE_OPEN}. Stripe s’ouvre dans un nouvel onglet : créez la clé comme expliqué sur la page.',
          en: 'For cards, click {PAY_STRIPE_OPEN}. Stripe opens in a new tab: create the key as the page explains.',
          ar: 'للبطاقات البنكية، انقر على {PAY_STRIPE_OPEN}. يُفتح Stripe في تبويب جديد: أنشئ المفتاح كما تشرح الصفحة.',
        },
      },
      {
        target: 'pay.stripe-key',
        optional: true,
        text: {
          fr: 'Revenez ici et collez la clé dans {PAY_STRIPE_KEY} ({PAY_PASTE}).',
          en: 'Come back here and paste the key in {PAY_STRIPE_KEY} ({PAY_PASTE}).',
          ar: 'عد إلى هنا والصق المفتاح في {PAY_STRIPE_KEY} ({PAY_PASTE}).',
        },
      },
      {
        target: 'pay.stripe-link',
        click: true,
        optional: true,
        text: {
          fr: 'Cliquez sur {PAY_LINK}.',
          en: 'Click {PAY_LINK}.',
          ar: 'انقر على {PAY_LINK}.',
        },
      },
    ],
    note: {
      fr: 'PayPal se relie de la même façon, juste en dessous : {PAY_PAYPAL_OPEN}, puis {PAY_PAYPAL_CLIENT_ID} et {PAY_PAYPAL_SECRET}. Plus tard, cette page s’ouvre en cliquant sur votre nom en bas du menu, puis {PAY_PAGE_TITLE}.',
      en: 'PayPal links the same way, just below: {PAY_PAYPAL_OPEN}, then {PAY_PAYPAL_CLIENT_ID} and {PAY_PAYPAL_SECRET}. Later, open this page by clicking your name at the bottom of the menu, then {PAY_PAGE_TITLE}.',
      ar: 'يُربط PayPal بالطريقة نفسها، في الأسفل: {PAY_PAYPAL_OPEN}، ثم {PAY_PAYPAL_CLIENT_ID} و{PAY_PAYPAL_SECRET}. لاحقًا، تُفتح هذه الصفحة بالنقر على اسمك أسفل القائمة، ثم {PAY_PAGE_TITLE}.',
    },
  },
  {
    id: 'create-offer',
    theme: 'business',
    route: '/payments',
    noMenu: true,
    ownerOnly: true,
    feature: 'feature.client_payments',
    words: 'offre pack forfait abonnement prix vendre lien achat paiement payer tarif nouvelle offre '
      + 'offer pack package subscription plan price sell buying link payment pay '
      + 'عرض باقه اشتراك سعر بيع رابط شراء دفع',
    title: {
      fr: 'Créer une offre et partager son lien d’achat',
      en: 'Create a plan and share its buying link',
      ar: 'إنشاء عرض ومشاركة رابط الشراء',
    },
    steps: [
      { target: 'pay.new-offer', click: true, text: { fr: 'Cliquez sur {PAY_NEW_OFFER}.', en: 'Click {PAY_NEW_OFFER}.', ar: 'انقر على {PAY_NEW_OFFER}.' } },
      {
        target: 'offer.name',
        text: {
          fr: 'Donnez un nom à votre offre, par exemple « 3 mois de suivi ».',
          en: 'Name your plan, for example “3 months of coaching”.',
          ar: 'أعطِ عرضك اسمًا، مثل «3 أشهر من المتابعة».',
        },
      },
      { target: 'offer.price', text: { fr: 'Indiquez le prix et la monnaie.', en: 'Enter the price and the currency.', ar: 'أدخل السعر والعملة.' } },
      {
        target: 'offer.duration',
        text: {
          fr: 'Choisissez sa durée : ce que le client reçoit pour ce prix.',
          en: 'Choose its duration: what the client gets for this price.',
          ar: 'اختر مدته: ما يحصل عليه العميل مقابل هذا السعر.',
        },
      },
      { target: 'offer.save', click: true, text: { fr: 'Cliquez sur {PAY_SAVE}.', en: 'Click {PAY_SAVE}.', ar: 'انقر على {PAY_SAVE}.' } },
      {
        target: 'pay.copy-link',
        click: true,
        optional: true,
        text: {
          fr: 'Cliquez sur {PAY_COPY_BUY_LINK} et envoyez ce lien à vos clients.',
          en: 'Click {PAY_COPY_BUY_LINK} and send this link to your clients.',
          ar: 'انقر على {PAY_COPY_BUY_LINK} وأرسل هذا الرابط إلى عملائك.',
        },
      },
    ],
    done: {
      fr: 'Votre offre est prête. Son lien d’achat se copie depuis sa carte, quand vous voulez.',
      en: 'Your plan is ready. Its buying link can be copied from its card whenever you want.',
      ar: 'عرضك جاهز. يمكنك نسخ رابط الشراء من بطاقته متى شئت.',
    },
  },
  {
    id: 'working-hours',
    theme: 'business',
    route: '/configuration',
    query: { tab: 'automaticMessages' },
    noMenu: true,
    ownerOnly: true,
    words: 'horaires heures travail disponibilite disponible jours ouverture vacances soir week-end working hours '
      + 'availability available days opening time ساعات عمل اوقات ايام توفر',
    title: { fr: 'Afficher mes horaires', en: 'Show my working hours', ar: 'عرض ساعات عملي' },
    steps: [
      {
        target: 'hours.show',
        text: {
          fr: 'Si ce n’est pas déjà fait, allumez {WORKING_HOURS_SHOW_TO_CLIENTS}.',
          en: 'If it is not on yet, switch on {WORKING_HOURS_SHOW_TO_CLIENTS}.',
          ar: 'إن لم يكن مفعّلًا، فعّل {WORKING_HOURS_SHOW_TO_CLIENTS}.',
        },
      },
      {
        target: 'hours.days',
        text: {
          fr: 'Cochez vos jours de travail et choisissez l’heure de {WORKING_HOURS_START} et de {WORKING_HOURS_END}.',
          en: 'Tick your working days and choose the {WORKING_HOURS_START} and {WORKING_HOURS_END} times.',
          ar: 'حدّد أيام عملك واختر وقت {WORKING_HOURS_START} و{WORKING_HOURS_END}.',
        },
      },
      SAVE_SETTINGS,
    ],
    note: {
      fr: 'Rien n’est bloqué : vos clients peuvent toujours vous écrire, ils voient seulement vos horaires. Vous pouvez aussi allumer {WORKING_HOURS_QUIET_NOTIFICATIONS}. Plus tard : votre nom en bas du menu, puis {SETTINGS} › {AUTO_MESSAGES}.',
      en: 'Nothing is blocked: your clients can still write to you, they only see your hours. You can also switch on {WORKING_HOURS_QUIET_NOTIFICATIONS}. Later: your name at the bottom of the menu, then {SETTINGS} › {AUTO_MESSAGES}.',
      ar: 'لا شيء يُمنع: يمكن لعملائك مراسلتك دائمًا، هم يرون ساعاتك فقط. يمكنك أيضًا تفعيل {WORKING_HOURS_QUIET_NOTIFICATIONS}. لاحقًا: اسمك أسفل القائمة، ثم {SETTINGS} › {AUTO_MESSAGES}.',
    },
  },
  // ------------------------------------------------------------------ my subscription and Fenko (2026-12-29)
  {
    id: 'choose-plan',
    theme: 'account',
    route: '/configuration',
    query: { tab: 'plan' },
    noMenu: true,
    ownerOnly: true,
    needs: 'billing',
    words: 'abonnement abonnements offre offres forfait formule changer choisir passer payant prix tarif tarifs upgrade '
      + 'starter pro elite plan plans subscription change choose price pricing اشتراك الاشتراك باقه الباقه تغيير اختيار سعر ترقيه',
    title: { fr: 'Choisir ou changer mon abonnement', en: 'Choose or change my plan', ar: 'اختيار باقتي أو تغييرها' },
    steps: [
      {
        target: 'plan.current',
        text: {
          fr: 'Voici votre abonnement : son nom, son prix et la date du prochain paiement.',
          en: 'Here is your plan: its name, its price and the date of the next payment.',
          ar: 'هذه باقتك: اسمها وسعرها وتاريخ الدفع القادم.',
        },
      },
      {
        target: 'plan.choose',
        optional: true,
        text: {
          fr: 'Comparez les offres ici. Choisissez celle que vous voulez, puis suivez les étapes du paiement.',
          en: 'Compare the plans here. Choose the one you want, then follow the payment steps.',
          ar: 'قارن الباقات هنا. اختر الباقة التي تريدها، ثم اتبع خطوات الدفع.',
        },
      },
    ],
    note: {
      fr: 'Plus tard, cette page s’ouvre en cliquant sur votre nom en bas du menu, puis {SETTINGS} › {PLAN_AND_BILLING}.',
      en: 'Later, open this page by clicking your name at the bottom of the menu, then {SETTINGS} › {PLAN_AND_BILLING}.',
      ar: 'لاحقًا، تُفتح هذه الصفحة بالنقر على اسمك أسفل القائمة، ثم {SETTINGS} › {PLAN_AND_BILLING}.',
    },
  },
  {
    id: 'pay-invoice',
    theme: 'account',
    route: '/configuration',
    query: { tab: 'plan' },
    noMenu: true,
    ownerOnly: true,
    needs: 'billing',
    words: 'facture factures payer paiement regler reglement impaye retard historique facturation recu invoice invoices '
      + 'pay bill billing receipt unpaid فاتوره الفاتوره فواتير الفواتير دفع سداد',
    title: { fr: 'Payer une facture', en: 'Pay an invoice', ar: 'دفع فاتورة' },
    steps: [
      {
        target: 'billing.invoices',
        text: {
          fr: 'Toutes vos factures sont ici, la plus récente en haut.',
          en: 'All your invoices are here, the latest at the top.',
          ar: 'كل فواتيرك هنا، والأحدث في الأعلى.',
        },
      },
      {
        target: 'billing.details',
        click: true,
        optional: true,
        text: {
          fr: 'Cliquez sur {BILLING_DETAILS} pour voir ce qu’une facture contient.',
          en: 'Click {BILLING_DETAILS} to see what an invoice is made of.',
          ar: 'انقر على {BILLING_DETAILS} لترى ما تحتويه الفاتورة.',
        },
      },
      {
        target: 'billing.pay',
        click: true,
        optional: true,
        text: {
          fr: 'Si elle est à payer, cliquez sur {BANNER_PAY} : la page de paiement s’ouvre.',
          en: 'If it is to be paid, click {BANNER_PAY}: the payment page opens.',
          ar: 'إذا كانت مستحقة الدفع، انقر على {BANNER_PAY}: تُفتح صفحة الدفع.',
        },
      },
    ],
    note: {
      fr: 'Plus tard, vos factures sont dans votre nom en bas du menu, puis {SETTINGS} › {PLAN_AND_BILLING}.',
      en: 'Later, your invoices are under your name at the bottom of the menu, then {SETTINGS} › {PLAN_AND_BILLING}.',
      ar: 'لاحقًا، تجد فواتيرك بالنقر على اسمك أسفل القائمة، ثم {SETTINGS} › {PLAN_AND_BILLING}.',
    },
  },
  {
    id: 'refer-coach',
    theme: 'account',
    route: '/referral',
    noMenu: true,
    ownerOnly: true,
    feature: 'feature.referral',
    plan: 'feature.referral',
    needs: 'referral',
    words: 'parrainage parrainer parrain filleul filleuls recommander coach coachs ami lien code gagner gain referral refer '
      + 'referrals coach friend link code earn reward احاله الاحاله دعوه مدرب صديق رابط رمز ربح',
    title: { fr: 'Parrainer un coach', en: 'Refer a coach', ar: 'إحالة مدرب' },
    steps: [
      {
        target: 'referral.activate',
        click: true,
        optional: true,
        text: {
          fr: 'La première fois : cochez la case des règles, puis cliquez sur {REFERRAL_PAGE.ACTIVATE}.',
          en: 'The first time: tick the box of the rules, then click {REFERRAL_PAGE.ACTIVATE}.',
          ar: 'في المرة الأولى: حدّد خانة القواعد، ثم انقر على {REFERRAL_PAGE.ACTIVATE}.',
        },
      },
      {
        target: 'referral.copy-link',
        click: true,
        text: {
          fr: 'Cliquez sur {REFERRAL_PAGE.COPY_LINK}, puis envoyez ce lien au coach (WhatsApp, e-mail…).',
          en: 'Click {REFERRAL_PAGE.COPY_LINK}, then send this link to the coach (WhatsApp, email…).',
          ar: 'انقر على {REFERRAL_PAGE.COPY_LINK}، ثم أرسل هذا الرابط إلى المدرب (واتساب، بريد إلكتروني…).',
        },
      },
    ],
    note: {
      fr: 'Vous pouvez aussi cliquer sur {REFERRAL_PAGE.SHARE} ou montrer le {REFERRAL_PAGE.QR}.',
      en: 'You can also click {REFERRAL_PAGE.SHARE} or show the {REFERRAL_PAGE.QR}.',
      ar: 'يمكنك أيضًا النقر على {REFERRAL_PAGE.SHARE} أو عرض {REFERRAL_PAGE.QR}.',
    },
    done: {
      fr: 'Quand un coach s’inscrit avec votre lien, il apparaît dans {REFERRAL_PAGE.TAB_REFERRALS}.',
      en: 'When a coach signs up with your link, they show in {REFERRAL_PAGE.TAB_REFERRALS}.',
      ar: 'عندما يسجّل مدرب برابطك، يظهر في {REFERRAL_PAGE.TAB_REFERRALS}.',
    },
  },
  {
    id: 'ask-fenko',
    theme: 'account',
    route: '/coach-dashboard',
    anywhere: true,
    ownerOnly: true,
    needs: 'fenko',
    words: 'fenko assistant assistante ia intelligence artificielle demander ecrire question credits credit acheter '
      + 'ai artificial intelligence ask write credits buy فينكو مساعد ذكاء اصطناعي سؤال رصيد ارصده الارصده شراء',
    title: { fr: 'Demander à Fenko', en: 'Ask Fenko', ar: 'اسأل Fenko' },
    steps: [
      {
        target: 'fenko.open',
        click: true,
        text: {
          fr: 'Cliquez sur le rond de Fenko, en haut à droite.',
          en: 'Click Fenko’s round, at the top right.',
          ar: 'انقر على دائرة Fenko، أعلى اليمين.',
        },
      },
      {
        target: 'fenko.credits',
        optional: true,
        text: {
          fr: 'Ici, vos crédits. Pour en ajouter, cliquez sur {YOMATE.PACKS_OPEN}.',
          en: 'Here are your credits. To add some, click {YOMATE.PACKS_OPEN}.',
          ar: 'هنا أرصدتك. لإضافة المزيد، انقر على {YOMATE.PACKS_OPEN}.',
        },
      },
      {
        target: 'fenko.box',
        text: {
          fr: 'Écrivez ce que vous voulez, par exemple « Créez un programme de 4 semaines pour Sami », puis envoyez.',
          en: 'Write what you want, for example “Create a 4-week program for Sami”, then send it.',
          ar: 'اكتب ما تريد، مثلًا «أنشئ برنامجًا لمدة 4 أسابيع لسامي»، ثم أرسله.',
        },
      },
    ],
    note: {
      fr: 'Les guides « Montre-moi » restent gratuits : seules les demandes à Fenko utilisent des crédits.',
      en: 'The “Show me” guides stay free: only the requests to Fenko use credits.',
      ar: 'أدلة «أرني» تبقى مجانية: طلبات Fenko وحدها تستهلك الأرصدة.',
    },
    done: {
      fr: 'La réponse de Fenko arrive dans la même fenêtre.',
      en: 'Fenko’s answer comes in the same window.',
      ar: 'يصل رد Fenko في النافذة نفسها.',
    },
  },
];
