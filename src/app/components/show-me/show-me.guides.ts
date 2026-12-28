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
];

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

export const SHOW_ME_GUIDES: ShowMeGuide[] = [
  // ------------------------------------------------------------------ clients and messages
  {
    id: 'invite-client',
    theme: 'clients',
    route: '/clients',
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
    note: {
      fr: 'Pas d’e-mail ? Dans la même fenêtre, {JOIN.MODE_LINK} donne un lien à envoyer sur WhatsApp.',
      en: 'No email? In the same window, {JOIN.MODE_LINK} gives a link to send on WhatsApp.',
      ar: 'لا يوجد بريد إلكتروني؟ في النافذة نفسها، يمنحك {JOIN.MODE_LINK} رابطًا لإرساله عبر واتساب.',
    },
    done: {
      fr: 'Votre client attend dans l’onglet des invitations jusqu’à ce qu’il rejoigne.',
      en: 'Your client waits in the invitations tab until they join.',
      ar: 'يبقى عميلك في تبويب الدعوات إلى أن ينضم.',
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
          fr: 'Cliquez sur {VIEW_CLIENT} : vous voyez son application comme lui.',
          en: 'Click {VIEW_CLIENT}: you see their app as they do.',
          ar: 'انقر على {VIEW_CLIENT}: سترى تطبيقه كما يراه.',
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

  // ------------------------------------------------------------------ workout
  {
    id: 'create-program',
    theme: 'workout',
    route: '/workout/program-library',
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
          fr: 'Choisissez {CREATE_NORMAL_WORKOUT}.',
          en: 'Choose {CREATE_NORMAL_WORKOUT}.',
          ar: 'اختر {CREATE_NORMAL_WORKOUT}.',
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
  {
    id: 'create-exercise',
    theme: 'workout',
    route: '/workout/exercise-library',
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

  // ------------------------------------------------------------------ nutrition
  {
    id: 'create-meal-plan',
    theme: 'nutrition',
    route: '/nutrition/plans',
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
      },
      ...ASSIGN_WHEN_AND_CONFIRM,
    ],
    done: {
      fr: 'Votre client voit son plan dans son application à partir de la date choisie.',
      en: 'Your client sees the plan in their app from the chosen date.',
      ar: 'يرى عميلك الخطة في تطبيقه ابتداءً من التاريخ المختار.',
    },
  },

  // ------------------------------------------------------------------ questionnaires
  {
    id: 'create-questionnaire',
    theme: 'questionnaires',
    route: '/forms',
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
];
