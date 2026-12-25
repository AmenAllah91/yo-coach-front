import { PageLanguage } from './page-language';

/**
 * Website assistant (2026-12-20): the texts of the site, written from the coach's answers with ready-made sentences
 * (no AI). Several sentences exist for each part, drawn at random, so two coaches with the same answers do not get
 * the same words. Numbers, prices and links are only the ones the coach typed: nothing is invented.
 */
export type WizardSpecialty = 'WEIGHT_LOSS' | 'MUSCLE' | 'FITNESS' | 'SPORT' | 'NUTRITION' | 'YOGA_PILATES' | 'OTHER';
export type WizardAudience = 'WOMEN' | 'MEN' | 'EVERYONE' | 'BEGINNERS' | 'ATHLETES';
export type WizardLocation = 'ONLINE' | 'GYM' | 'BOTH';
export type WizardTone = 'SERIOUS' | 'FRIENDLY' | 'MOTIVATING' | 'PREMIUM';

export interface WizardOffer { title: string; price: string; description: string; }

export interface WizardAnswers {
  language: PageLanguage;
  fullName: string;
  specialty: WizardSpecialty | '';
  specialtyOther: string;
  audience: WizardAudience[];
  location: WizardLocation | '';
  city: string;
  tone: WizardTone | '';
  years: string;
  clients: string;
  offers: WizardOffer[];
  instagram: string;
  facebook: string;
  tiktok: string;
  whatsapp: string;
}

export interface WizardTexts {
  title: string;
  slogan: string;
  bio: string;
  blocks: string[];
  services: { title: string; description: string; price: string }[];
  ctaLabel: string;
  faq: { question: string; answer: string }[];
  stats: { value: string; label: string }[];
}

type Random = () => number;

interface Lang {
  title: Record<WizardSpecialty, string>;
  goal: Record<WizardSpecialty, string>;
  audienceTitle: Partial<Record<WizardAudience, string>>;
  audienceWho: Record<WizardAudience, string>;
  where: (location: WizardLocation, city: string) => string;
  slogans: Record<WizardTone, string[]>;
  bios: string[];
  years: (years: string) => string;
  method: string[];
  offers: Record<WizardSpecialty, WizardOffer[]>;
  offerFallback: string;
  cta: Record<WizardTone, string[]>;
  faq: (a: WizardAnswers, where: string) => { question: string; answer: string }[];
  statYears: (years: string) => { value: string; label: string };
  statClients: (clients: string) => { value: string; label: string };
}

const FR: Lang = {
  title: {
    WEIGHT_LOSS: 'Coach perte de poids', MUSCLE: 'Coach musculation', FITNESS: 'Coach remise en forme',
    SPORT: 'Préparateur physique', NUTRITION: 'Coach nutrition', YOGA_PILATES: 'Coach yoga et pilates', OTHER: 'Coach sportif',
  },
  goal: {
    WEIGHT_LOSS: 'perdre du poids durablement', MUSCLE: 'prendre du muscle et de la force',
    FITNESS: 'retrouver la forme et l\'énergie', SPORT: 'progresser dans votre sport',
    NUTRITION: 'mieux manger sans frustration', YOGA_PILATES: 'gagner en souplesse et en sérénité',
    OTHER: 'atteindre vos objectifs',
  },
  audienceTitle: { WOMEN: 'pour femmes', MEN: 'pour hommes', BEGINNERS: 'pour débutants', ATHLETES: 'pour sportifs' },
  audienceWho: {
    WOMEN: 'les femmes', MEN: 'les hommes', EVERYONE: 'chacun', BEGINNERS: 'les débutants', ATHLETES: 'les sportifs',
  },
  where: (l, city) => l === 'ONLINE' ? 'en ligne' : l === 'GYM' ? (city ? `à ${city}` : 'en salle')
    : (city ? `à ${city} et en ligne` : 'en salle et en ligne'),
  slogans: {
    SERIOUS: ['Un accompagnement sérieux pour {goal}.', 'Une méthode claire et un suivi régulier pour {goal}.'],
    FRIENDLY: ['{Goal}, à votre rythme et sans pression.', 'On avance ensemble, pas à pas, pour {goal}.'],
    MOTIVATING: ['{Goal} : c\'est maintenant que ça commence.', 'Un plan clair et un vrai suivi pour {goal}.'],
    PREMIUM: ['Un suivi sur mesure pour {goal}.', 'Un accompagnement exclusif pour {goal}, en toute sérénité.'],
  },
  bios: [
    'Je suis {name}, {title} {where}. {years}J\'aide {who} à {goal}. Chaque programme est fait pour vous : vos objectifs, votre niveau et votre emploi du temps. Je vous suis chaque semaine dans l\'app YoCoach : séances, repas et questionnaire.',
    'Bonjour, je m\'appelle {name}. {years}Mon métier : aider {who} à {goal}, {where}. Pas de programme tout fait : je pars de votre quotidien pour construire un plan simple, que vous pouvez tenir. Vous me retrouvez chaque semaine dans l\'app YoCoach.',
  ],
  years: (y) => `J'accompagne des clients depuis ${y} ans. `,
  method: [
    'Comment ça marche ? D\'abord, nous faisons le point sur vos objectifs et votre niveau. Ensuite, je prépare votre programme dans l\'app YoCoach. Puis nous avançons ensemble : chaque semaine, un questionnaire pour ajuster ce qu\'il faut.',
    'Ma méthode tient en trois étapes : un bilan pour bien vous connaître, un programme fait pour vous dans l\'app YoCoach, et un suivi chaque semaine pour garder le cap.',
  ],
  offers: {
    WEIGHT_LOSS: [
      { title: 'Bilan découverte', price: '', description: 'Un premier échange pour faire le point sur vos objectifs.' },
      { title: 'Suivi perte de poids', price: '', description: 'Programme, repas et questionnaire chaque semaine dans l\'app.' },
      { title: 'Transformation 3 mois', price: '', description: 'Le suivi complet sur 3 mois, avec un point chaque semaine.' },
    ],
    MUSCLE: [
      { title: 'Bilan découverte', price: '', description: 'Votre niveau, vos objectifs et un premier plan.' },
      { title: 'Programme musculation', price: '', description: 'Vos séances détaillées, mises à jour selon vos progrès.' },
      { title: 'Suivi complet', price: '', description: 'Séances, nutrition et questionnaire chaque semaine.' },
    ],
    FITNESS: [
      { title: 'Séance découverte', price: '', description: 'Un premier rendez-vous pour faire connaissance.' },
      { title: 'Suivi en ligne', price: '', description: 'Programme et questionnaire chaque semaine dans l\'app.' },
      { title: 'Coaching 3 mois', price: '', description: 'Trois mois pour retrouver la forme, avec un suivi régulier.' },
    ],
    SPORT: [
      { title: 'Bilan physique', price: '', description: 'Tests et objectifs pour construire votre préparation.' },
      { title: 'Préparation physique', price: '', description: 'Un programme adapté à votre sport et à votre saison.' },
      { title: 'Suivi de saison', price: '', description: 'Le suivi complet, ajusté chaque semaine.' },
    ],
    NUTRITION: [
      { title: 'Bilan nutrition', price: '', description: 'Vos habitudes, vos goûts et vos objectifs.' },
      { title: 'Plan de repas', price: '', description: 'Des repas simples, adaptés à votre quotidien.' },
      { title: 'Suivi nutrition', price: '', description: 'Plan de repas et questionnaire chaque semaine.' },
    ],
    YOGA_PILATES: [
      { title: 'Cours découverte', price: '', description: 'Une première séance pour découvrir la méthode.' },
      { title: 'Programme en ligne', price: '', description: 'Vos séances guidées, à faire chez vous.' },
      { title: 'Suivi personnalisé', price: '', description: 'Un programme fait pour vous et un point chaque semaine.' },
    ],
    OTHER: [
      { title: 'Séance découverte', price: '', description: 'Un premier échange pour faire le point.' },
      { title: 'Suivi en ligne', price: '', description: 'Programme et questionnaire chaque semaine dans l\'app.' },
      { title: 'Accompagnement 3 mois', price: '', description: 'Trois mois de suivi pour atteindre vos objectifs.' },
    ],
  },
  offerFallback: 'Un accompagnement adapté à vos objectifs.',
  cta: {
    SERIOUS: ['Prendre rendez-vous', 'Demander un bilan'],
    FRIENDLY: ['On commence ?', 'Je me lance'],
    MOTIVATING: ['Je commence maintenant', 'Je relève le défi'],
    PREMIUM: ['Réserver mon bilan', 'Demander mon programme'],
  },
  faq: (a, where) => [
    { question: 'Comment se passe le suivi ?', answer: `Tout se passe ${where}. Votre programme est dans l'app YoCoach, et nous faisons le point chaque semaine avec un questionnaire.` },
    { question: 'Et si je débute complètement ?', answer: 'Aucun problème : le programme part de votre niveau et avance avec vous.' },
    { question: 'Comment je vous contacte pendant le programme ?', answer: 'Par la messagerie de l\'app YoCoach, directement depuis votre téléphone.' },
    { question: 'Puis-je arrêter quand je veux ?', answer: 'Parlons-en lors du premier échange : je vous explique tout avant de commencer.' },
  ],
  statYears: (y) => ({ value: `${y} ans`, label: 'd\'expérience' }),
  statClients: (c) => ({ value: `+${c}`, label: 'clients accompagnés' }),
};

const EN: Lang = {
  title: {
    WEIGHT_LOSS: 'Weight loss coach', MUSCLE: 'Strength coach', FITNESS: 'Fitness coach', SPORT: 'Performance coach',
    NUTRITION: 'Nutrition coach', YOGA_PILATES: 'Yoga and pilates coach', OTHER: 'Personal coach',
  },
  goal: {
    WEIGHT_LOSS: 'lose weight for good', MUSCLE: 'build muscle and strength', FITNESS: 'get fit and full of energy',
    SPORT: 'improve in your sport', NUTRITION: 'eat better without frustration', YOGA_PILATES: 'gain flexibility and calm',
    OTHER: 'reach your goals',
  },
  audienceTitle: { WOMEN: 'for women', MEN: 'for men', BEGINNERS: 'for beginners', ATHLETES: 'for athletes' },
  audienceWho: { WOMEN: 'women', MEN: 'men', EVERYONE: 'everyone', BEGINNERS: 'beginners', ATHLETES: 'athletes' },
  where: (l, city) => l === 'ONLINE' ? 'online' : l === 'GYM' ? (city ? `in ${city}` : 'at the gym')
    : (city ? `in ${city} and online` : 'at the gym and online'),
  slogans: {
    SERIOUS: ['Serious coaching to {goal}.', 'A clear method and regular follow-up to {goal}.'],
    FRIENDLY: ['{Goal}, at your own pace, no pressure.', 'Step by step, together, to {goal}.'],
    MOTIVATING: ['Ready to {goal}? It starts now.', 'A clear plan and real support to {goal}.'],
    PREMIUM: ['Tailor-made coaching to {goal}.', 'Exclusive coaching to {goal}, with peace of mind.'],
  },
  bios: [
    'I am {name}, {title} {where}. {years}I help {who} {goal}. Every program is made for you: your goals, your level and your schedule. I follow you every week in the YoCoach app: workouts, meals and check-ins.',
    'Hello, my name is {name}. {years}My job: helping {who} {goal}, {where}. No ready-made program: I start from your daily life to build a simple plan you can keep. You find me every week in the YoCoach app.',
  ],
  years: (y) => `I have been coaching for ${y} years. `,
  method: [
    'How does it work? First, we look at your goals and your level. Then I prepare your program in the YoCoach app. Then we move forward together: every week, a check-in to adjust what is needed.',
    'My method has three steps: an assessment to get to know you, a program made for you in the YoCoach app, and a weekly follow-up to stay on track.',
  ],
  offers: {
    WEIGHT_LOSS: [
      { title: 'Discovery call', price: '', description: 'A first talk about your goals.' },
      { title: 'Weight loss coaching', price: '', description: 'Program, meals and a check-in every week in the app.' },
      { title: '3-month transformation', price: '', description: 'Full coaching for 3 months, with a weekly review.' },
    ],
    MUSCLE: [
      { title: 'Discovery call', price: '', description: 'Your level, your goals and a first plan.' },
      { title: 'Strength program', price: '', description: 'Detailed workouts, updated as you progress.' },
      { title: 'Full coaching', price: '', description: 'Workouts, nutrition and a weekly check-in.' },
    ],
    FITNESS: [
      { title: 'Discovery session', price: '', description: 'A first meeting to get to know each other.' },
      { title: 'Online coaching', price: '', description: 'Program and weekly check-in in the app.' },
      { title: '3-month coaching', price: '', description: 'Three months to get fit, with regular follow-up.' },
    ],
    SPORT: [
      { title: 'Physical assessment', price: '', description: 'Tests and goals to build your preparation.' },
      { title: 'Performance program', price: '', description: 'A program made for your sport and your season.' },
      { title: 'Season follow-up', price: '', description: 'Full coaching, adjusted every week.' },
    ],
    NUTRITION: [
      { title: 'Nutrition assessment', price: '', description: 'Your habits, your tastes and your goals.' },
      { title: 'Meal plan', price: '', description: 'Simple meals that fit your daily life.' },
      { title: 'Nutrition coaching', price: '', description: 'Meal plan and a weekly check-in.' },
    ],
    YOGA_PILATES: [
      { title: 'Discovery class', price: '', description: 'A first session to discover the method.' },
      { title: 'Online program', price: '', description: 'Guided sessions to do at home.' },
      { title: 'Personal coaching', price: '', description: 'A program made for you and a weekly review.' },
    ],
    OTHER: [
      { title: 'Discovery session', price: '', description: 'A first talk about your goals.' },
      { title: 'Online coaching', price: '', description: 'Program and weekly check-in in the app.' },
      { title: '3-month coaching', price: '', description: 'Three months of coaching to reach your goals.' },
    ],
  },
  offerFallback: 'Coaching that fits your goals.',
  cta: {
    SERIOUS: ['Book a call', 'Ask for an assessment'],
    FRIENDLY: ['Shall we start?', 'Let\'s go'],
    MOTIVATING: ['Start now', 'Take the challenge'],
    PREMIUM: ['Book my assessment', 'Get my program'],
  },
  faq: (a, where) => [
    { question: 'How does the coaching work?', answer: `Everything happens ${where}. Your program is in the YoCoach app, and we review it every week with a check-in.` },
    { question: 'What if I am a complete beginner?', answer: 'No problem: the program starts from your level and grows with you.' },
    { question: 'How do I reach you during the program?', answer: 'Through the YoCoach app messages, right from your phone.' },
    { question: 'Can I stop whenever I want?', answer: 'Let\'s talk about it in our first call: I explain everything before we start.' },
  ],
  statYears: (y) => ({ value: `${y} years`, label: 'of experience' }),
  statClients: (c) => ({ value: `+${c}`, label: 'clients coached' }),
};

const AR: Lang = {
  title: {
    WEIGHT_LOSS: 'مدرب إنقاص الوزن', MUSCLE: 'مدرب كمال الأجسام', FITNESS: 'مدرب لياقة بدنية', SPORT: 'مُعدّ بدني',
    NUTRITION: 'مدرب تغذية', YOGA_PILATES: 'مدرب يوغا وبيلاتس', OTHER: 'مدرب رياضي',
  },
  goal: {
    WEIGHT_LOSS: 'إنقاص الوزن بشكل دائم', MUSCLE: 'بناء العضلات والقوة', FITNESS: 'استعادة اللياقة والطاقة',
    SPORT: 'التقدم في رياضتك', NUTRITION: 'الأكل بشكل أفضل دون حرمان', YOGA_PILATES: 'اكتساب المرونة والهدوء',
    OTHER: 'تحقيق أهدافك',
  },
  audienceTitle: { WOMEN: 'للنساء', MEN: 'للرجال', BEGINNERS: 'للمبتدئين', ATHLETES: 'للرياضيين' },
  audienceWho: { WOMEN: 'النساء', MEN: 'الرجال', EVERYONE: 'الجميع', BEGINNERS: 'المبتدئين', ATHLETES: 'الرياضيين' },
  where: (l, city) => l === 'ONLINE' ? 'عن بُعد' : l === 'GYM' ? (city ? `في ${city}` : 'في القاعة')
    : (city ? `في ${city} وعن بُعد` : 'في القاعة وعن بُعد'),
  slogans: {
    SERIOUS: ['متابعة جادة من أجل {goal}.', 'طريقة واضحة ومتابعة منتظمة من أجل {goal}.'],
    FRIENDLY: ['{Goal} على راحتك ودون ضغط.', 'خطوة بخطوة، معًا، من أجل {goal}.'],
    MOTIVATING: ['{Goal}: البداية الآن.', 'خطة واضحة ومتابعة حقيقية من أجل {goal}.'],
    PREMIUM: ['متابعة على المقاس من أجل {goal}.', 'مرافقة حصرية من أجل {goal} بكل راحة.'],
  },
  bios: [
    'أنا {name}، {title} {where}. {years}أساعد {who} على {goal}. كل برنامج مُعدّ لك: أهدافك ومستواك ووقتك. أتابعك كل أسبوع في تطبيق YoCoach: الحصص والوجبات والمتابعة.',
    'مرحبًا، اسمي {name}. {years}عملي هو مساعدة {who} على {goal}، {where}. لا برامج جاهزة: أنطلق من حياتك اليومية لأبني خطة بسيطة يمكنك الالتزام بها. تجدني كل أسبوع في تطبيق YoCoach.',
  ],
  years: (y) => `أدرّب منذ ${y} سنوات. `,
  method: [
    'كيف تسير الأمور؟ أولًا نقيّم أهدافك ومستواك. ثم أُعدّ برنامجك في تطبيق YoCoach. بعدها نتقدم معًا: متابعة كل أسبوع لتعديل ما يلزم.',
    'طريقتي في ثلاث خطوات: تقييم لأتعرف عليك، برنامج مُعدّ لك في تطبيق YoCoach، ومتابعة أسبوعية للحفاظ على المسار.',
  ],
  offers: {
    WEIGHT_LOSS: [
      { title: 'جلسة تعارف', price: '', description: 'حديث أول حول أهدافك.' },
      { title: 'متابعة إنقاص الوزن', price: '', description: 'برنامج ووجبات ومتابعة كل أسبوع في التطبيق.' },
      { title: 'تحوّل في 3 أشهر', price: '', description: 'متابعة كاملة لمدة 3 أشهر مع تقييم أسبوعي.' },
    ],
    MUSCLE: [
      { title: 'جلسة تعارف', price: '', description: 'مستواك وأهدافك وخطة أولى.' },
      { title: 'برنامج تقوية', price: '', description: 'حصص مفصلة تُحدَّث حسب تقدمك.' },
      { title: 'متابعة كاملة', price: '', description: 'حصص وتغذية ومتابعة أسبوعية.' },
    ],
    FITNESS: [
      { title: 'حصة تعارف', price: '', description: 'لقاء أول لنتعرف على بعضنا.' },
      { title: 'متابعة عن بُعد', price: '', description: 'برنامج ومتابعة أسبوعية في التطبيق.' },
      { title: 'تدريب 3 أشهر', price: '', description: 'ثلاثة أشهر لاستعادة لياقتك مع متابعة منتظمة.' },
    ],
    SPORT: [
      { title: 'تقييم بدني', price: '', description: 'اختبارات وأهداف لبناء إعدادك.' },
      { title: 'إعداد بدني', price: '', description: 'برنامج مناسب لرياضتك وموسمك.' },
      { title: 'متابعة الموسم', price: '', description: 'متابعة كاملة تُعدَّل كل أسبوع.' },
    ],
    NUTRITION: [
      { title: 'تقييم غذائي', price: '', description: 'عاداتك وأذواقك وأهدافك.' },
      { title: 'خطة وجبات', price: '', description: 'وجبات بسيطة تناسب حياتك اليومية.' },
      { title: 'متابعة غذائية', price: '', description: 'خطة وجبات ومتابعة أسبوعية.' },
    ],
    YOGA_PILATES: [
      { title: 'حصة تعارف', price: '', description: 'حصة أولى لاكتشاف الطريقة.' },
      { title: 'برنامج عن بُعد', price: '', description: 'حصص موجّهة تقوم بها في بيتك.' },
      { title: 'متابعة شخصية', price: '', description: 'برنامج مُعدّ لك وتقييم كل أسبوع.' },
    ],
    OTHER: [
      { title: 'جلسة تعارف', price: '', description: 'حديث أول حول أهدافك.' },
      { title: 'متابعة عن بُعد', price: '', description: 'برنامج ومتابعة أسبوعية في التطبيق.' },
      { title: 'مرافقة 3 أشهر', price: '', description: 'ثلاثة أشهر من المتابعة لتحقيق أهدافك.' },
    ],
  },
  offerFallback: 'مرافقة مناسبة لأهدافك.',
  cta: {
    SERIOUS: ['احجز موعدًا', 'اطلب تقييمًا'],
    FRIENDLY: ['هل نبدأ؟', 'أنا مستعد'],
    MOTIVATING: ['أبدأ الآن', 'أقبل التحدي'],
    PREMIUM: ['احجز تقييمي', 'اطلب برنامجي'],
  },
  faq: (a, where) => [
    { question: 'كيف تتم المتابعة؟', answer: `كل شيء يتم ${where}. برنامجك في تطبيق YoCoach، ونراجعه كل أسبوع.` },
    { question: 'وإذا كنت مبتدئًا تمامًا؟', answer: 'لا مشكلة: البرنامج ينطلق من مستواك ويتقدم معك.' },
    { question: 'كيف أتواصل معك أثناء البرنامج؟', answer: 'عبر رسائل تطبيق YoCoach مباشرة من هاتفك.' },
    { question: 'هل يمكنني التوقف متى شئت؟', answer: 'نتحدث عن ذلك في اللقاء الأول: أشرح لك كل شيء قبل البدء.' },
  ],
  statYears: (y) => ({ value: `${y}`, label: 'سنوات خبرة' }),
  statClients: (c) => ({ value: `+${c}`, label: 'متدرّب' }),
};

const LANGS: Record<PageLanguage, Lang> = { fr: FR, en: EN, ar: AR };

/** Ready offers for a job, in the page's language (the coach changes names and adds prices). */
export function suggestedOffers(language: PageLanguage, specialty: WizardSpecialty | ''): WizardOffer[] {
  const lang = LANGS[language] || FR;
  return (lang.offers[specialty || 'OTHER'] || lang.offers.OTHER).map((o) => ({ ...o }));
}

function pick<T>(list: T[], random: Random): T {
  return list[Math.floor(random() * list.length) % list.length];
}

function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => {
    const lower = key.charAt(0).toLowerCase() + key.slice(1);
    const value = values[lower] ?? '';
    return key !== lower ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  }).replace(/\s+/g, ' ').trim();
}

/** Only figures: « 8 », « 120 ». Anything else the coach typed is not shown as a figure. */
function figure(value: string): string {
  const v = (value || '').trim();
  return /^\d{1,5}$/.test(v) && Number(v) > 0 ? v : '';
}

export function buildWizardTexts(a: WizardAnswers, random: Random = Math.random): WizardTexts {
  const lang = LANGS[a.language] || FR;
  const specialty = (a.specialty || 'OTHER') as WizardSpecialty;
  const other = specialty === 'OTHER' && a.specialtyOther.trim();
  const audiences = a.audience.filter((x) => x !== 'EVERYONE');
  const baseTitle = other ? a.specialtyOther.trim() : lang.title[specialty];
  const forWhom = audiences.length === 1 ? lang.audienceTitle[audiences[0]] : '';
  const title = `${baseTitle}${forWhom ? ' ' + forWhom : ''}`.slice(0, 80);
  const where = lang.where((a.location || 'ONLINE') as WizardLocation, a.city.trim());
  const who = audiences.length === 1 ? lang.audienceWho[audiences[0]] : lang.audienceWho.EVERYONE;
  const years = figure(a.years);
  const clients = figure(a.clients);
  const tone = (a.tone || 'FRIENDLY') as WizardTone;
  const firstName = a.fullName.trim().split(/\s+/)[0] || a.fullName.trim();
  const values = { goal: lang.goal[specialty], name: firstName, title: baseTitle.toLowerCase(), where, who,
    years: years ? lang.years(years) : '' };

  const suggestions = suggestedOffers(a.language, specialty);
  const services = a.offers.filter((o) => o.title.trim()).slice(0, 6).map((o) => {
    const known = suggestions.find((s) => s.title === o.title.trim());
    return {
      title: o.title.trim().slice(0, 60),
      price: o.price.trim().slice(0, 60),
      description: (o.description?.trim() || known?.description || lang.offerFallback).slice(0, 300),
    };
  });

  const stats: { value: string; label: string }[] = [];
  if (years) stats.push(lang.statYears(years));
  if (clients) stats.push(lang.statClients(clients));

  return {
    title,
    slogan: fill(pick(lang.slogans[tone], random), values).slice(0, 140),
    bio: fill(pick(lang.bios, random), values),
    blocks: [pick(lang.method, random)],
    services,
    ctaLabel: pick(lang.cta[tone], random),
    faq: lang.faq(a, where),
    stats,
  };
}
