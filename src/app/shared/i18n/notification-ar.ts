/**
 * The server (coach-empire) writes its notifications in French. In Arabic the notification panel shows them in
 * Arabic: a title by its exact text, a message by its pattern (names, titles of programmes / check-ins and amounts
 * inside are kept, dates are written in Arabic). A text with no known pattern stays as the server wrote it.
 * Wording follows the rest of the Arabic interface (حصة تدريبية, متابعة, عميل محتمل, الإحالة…).
 */

const TITLES: Record<string, string> = {
  'Nouveau message': 'رسالة جديدة',
  'Appel vocal': 'مكالمة صوتية',
  'Appel vidéo': 'مكالمة فيديو',
  'Nouvelle progression enregistrée': 'تقدّم جديد',
  'Nouveau lead': 'عميل محتمل جديد',
  'Nouvelles mensurations': 'قياسات جديدة',
  'Workout terminé': 'حصة تدريبية مكتملة',
  'Workout manqué': 'حصة تدريبية فائتة',
  'Nouveau check-in': 'متابعة جديدة',
  'Nouveau questionnaire': 'متابعة جديدة',
  'Programme à compléter': 'برنامج يحتاج إلى استكمال',
  'Programme bientôt terminé': 'برنامج يقترب من نهايته',
  'Nouveau programme assigné': 'برنامج جديد',
  'Programme modifié': 'تم تعديل البرنامج',
  'Check-in à remplir': 'متابعة للتعبئة',
  'Questionnaire à remplir': 'متابعة للتعبئة',
  'Habitude en retard': 'عادة متأخرة',
  'Tâche en retard': 'مهمة متأخرة',
  'Rappel d’habitude': 'تذكير بعادة',
  'Rappel de tâche': 'تذكير بمهمة',
  'Nouvelle tâche assignée': 'مهمة جديدة',
  'Nouvelle habitude assignée': 'عادة جديدة',
  'Tâche modifiée': 'تم تعديل المهمة',
  'Habitude modifiée': 'تم تعديل العادة',
  'Tâche retirée': 'تمت إزالة المهمة',
  'Habitude retirée': 'تمت إزالة العادة',
  'Tâche terminée': 'مهمة مكتملة',
  'Habitude terminée': 'عادة مكتملة',
  'Tâche rouverte': 'أُعيد فتح المهمة',
  'Habitude rouverte': 'أُعيد فتح العادة',
  'Nouveau commentaire': 'تعليق جديد',
  'Séance prévue aujourd’hui': 'حصة مبرمجة اليوم',
  'Séance en retard': 'حصة متأخرة',
  'Journée nutrition non terminée': 'يوم تغذية غير مكتمل',
  'Votre coach attend votre check-in': 'مدربك ينتظر متابعتك',
  'Votre coach attend votre questionnaire': 'مدربك ينتظر متابعتك',
  'Check-in en retard': 'متابعة متأخرة',
  'Questionnaire en retard': 'متابعة متأخرة',
  'Nouveau filleul': 'مدرب جديد عبر الإحالة',
  'Filleul devenu client': 'مدرب مُحال أصبح مشتركًا',
  'Récompense validée': 'تم تأكيد المكافأة',
  'Récompense annulée': 'تم إلغاء المكافأة',
  'Crédit utilisé': 'تم استخدام الرصيد',
  'Crédit bientôt expiré': 'رصيد يقترب من انتهاء صلاحيته',
  'Règlement du parrainage modifié': 'تم تعديل شروط الإحالة',
  'Parrainage suspendu': 'تم تعليق الإحالة',
  'Client inactif': 'عميل غير نشط',
  'Nouvelles dates de programme': 'مواعيد جديدة للبرنامج',
  'Programme décalé': 'تم تأجيل البرنامج',
  'Nouveau client': 'عميل جديد',
  'Client archived automatically': 'تمت أرشفة العميل تلقائيًا',
  'Demande acceptée': 'تم قبول الطلب',
  "Une place s'est libérée": 'أصبح هناك مكان شاغر',
  "Nouvelle demande d'adhésion": 'طلب انضمام جديد',
};

const FRENCH_MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

type Rule = [RegExp, (...groups: string[]) => string];

const TITLE_RULES: Rule[] = [
  [/^(.+) a répondu à votre (?:check-in|questionnaire)$/, (name) => `${name} ردّ على متابعتك`],
];

const MESSAGE_RULES: Rule[] = [
  [/^(.+) vous a envoyé un message\.$/, (name) => `${name} أرسل لك رسالة.`],
  [/^(.+) vous appelle en vidéo\.$/, (name) => `${name} يتصل بك بالفيديو.`],
  [/^(.+) vous appelle\.$/, (name) => `${name} يتصل بك.`],
  [/^(.+) a enregistré une nouvelle progression(?: : (.+))?\.$/, (name, value) =>
    `${name} سجّل تقدّمًا جديدًا${value ? `: ${decimalPoint(value)}` : ''}.`],
  [/^(.+) a envoyé une demande depuis votre site web\.$/, (name) => `${name} أرسل طلبًا من موقعك الإلكتروني.`],
  [/^(.+) a envoyé une demande depuis votre formulaire de contact\.$/, (name) => `${name} أرسل طلبًا من نموذج التواصل.`],
  [/^(.+) a ajouté ou mis à jour ses mensurations\.$/, (name) => `${name} أضاف قياسات جديدة أو حدّثها.`],
  [/^(.+) a terminé « (.+) »\.$/, (name, workout) => `${name} أكمل الحصة التدريبية «${workout}».`],
  [/^(.+) n’a pas réalisé le workout prévu aujourd’hui\.$/, (name) => `${name} لم يُنجز الحصة المبرمجة اليوم.`],
  [/^(.+) a envoyé son (?:check-in|questionnaire) « (.+) »\.$/, (name, form) => `${name} أرسل متابعته «${form}».`],
  [/^(.+) a envoyé son (?:check-in|questionnaire)\.$/, (name) => `${name} أرسل متابعته.`],
  [/^Le programme (nutritionnel )?de (.+) n'a plus que (\d+) jours remplis : il reste (\d+) jours? à remplir\.$/,
    (nutrition, name, filled, left) =>
      `${programOf(nutrition, name)} لم يعد فيه سوى ${days(+filled)} معبّأة: بقي ${days(+left)} للتعبئة.`],
  [/^Le programme de (.+) se termine dans (\d+) jours\.$/, (name, left) =>
    `${programOf('', name)} ينتهي بعد ${days(+left)}.`],
  [/^Votre coach vous a assigné le programme (nutritionnel )?« (.+) »\.$/, (nutrition, title) =>
    `أسند إليك مدربك ${nutrition ? 'البرنامج الغذائي' : 'البرنامج'} «${title}».`],
  [/^Votre coach a modifié le programme (nutritionnel )?« (.+) »\.$/, (nutrition, title) =>
    `عدّل مدربك ${nutrition ? 'البرنامج الغذائي' : 'البرنامج'} «${title}».`],
  [/^Votre coach vous a envoyé le (?:check-in|questionnaire) « (.+) »(?: avant le (.+?))?\.$/, (form, due) =>
    `أرسل لك مدربك المتابعة «${form}»${due ? ` لتعبئتها قبل ${arabicDate(due)}` : ''}.`],
  [/^« (.+) » prévu\(e\) le (.+) reste à compléter\.$/, (title, date) =>
    `«${title}» المبرمج يوم ${arabicDate(date)} لم يكتمل بعد.`],
  [/^Votre coach : « (.+) » \((.+)\)\.$/, (title, date) => `مدربك: «${title}» (${arabicDate(date)}).`],
  [/^(.+) : « (.+) » \((\d{4}-\d{2}-\d{2})\)\.$/, (name, title, date) => `${name}: «${title}» (${arabicDate(date)}).`],
  [/^Votre séance « (.+) » est prévue aujourd’hui\.$/, (workout) => `حصتك «${workout}» مبرمجة اليوم.`],
  [/^Votre séance « (.+) » prévue le (.+) n’a pas été faite\. Mettez à jour son statut\.$/, (workout, date) =>
    `حصتك «${workout}» المبرمجة يوم ${arabicDate(date)} لم تُنجز. حدّث حالتها.`],
  [/^Votre journée nutrition du (.+) n’est pas terminée\. Vérifiez vos repas et mettez la journée à jour\.$/, (date) =>
    `يوم التغذية ${arabicDate(date)} غير مكتمل. راجع وجباتك وحدّث اليوم.`],
  [/^N’oubliez pas de compléter votre (?:check-in|questionnaire)\.$/, () => 'لا تنسَ إكمال متابعتك.'],
  [/^Pensez à remplir votre (?:check-in|questionnaire) « (.+) »\.$/, (form) => `تذكّر تعبئة متابعتك «${form}».`],
  [/^Votre (?:check-in|questionnaire) « (.+) » était à rendre le (.+)\. Remplissez-le pour que votre coach suive vos progrès\.$/,
    (form, date) => `كان موعد متابعتك «${form}» يوم ${arabicDate(date)}. املأها ليتابع مدربك تقدّمك.`],
  [/^(.+) s’est inscrit grâce à vous\.$/, (name) => `${referred(name)} سجّل عبر رابط الإحالة الخاص بك.`],
  [/^(.+) est devenu client : ses paiements vous rapportent maintenant\.$/, (name) =>
    `${referred(name)} أصبح مشتركًا: مدفوعاته تعود عليك الآن بمكافآت.`],
  [/^(.+?)(?: pour (.+))? : c’est validé\.$/, (amount, name) => `${amount}${name ? ` مقابل ${name}` : ''}: تم التأكيد.`],
  [/^Une récompense de (.+) a été annulée \(paiement remboursé ou annulé\)\.$/, (amount) =>
    `تم إلغاء مكافأة بقيمة ${amount} (دفعة مستردة أو ملغاة).`],
  [/^Votre crédit parrainage a payé (.+) de votre facture\.$/, (amount) => `رصيد الإحالة دفع ${amount} من فاتورتك.`],
  [/^Votre crédit parrainage de (.+) expire le (.+)\.$/, (amount, date) =>
    `رصيد الإحالة (${amount}) تنتهي صلاحيته في ${arabicDate(date)}.`],
  [/^(.+) n'a encore rien fait depuis son arrivée\. Un petit message pour le relancer \?$/, (name) =>
    `${who(name)} لم يقم بأي نشاط منذ انضمامه. ما رأيك في رسالة قصيرة لتحفيزه؟`],
  [/^(.+) n'a rien fait depuis (\d+) jours\. Un petit message pour le relancer \?$/, (name, count) =>
    `${who(name)} لم يقم بأي نشاط منذ ${days(+count)}. ما رأيك في رسالة قصيرة لتحفيزه؟`],
  [/^(.+) a soumis son (?:check-in|questionnaire) hebdomadaire\.?$/, (name) => `${name} أرسل متابعته الأسبوعية.`],
  [/^Votre coach a déplacé le programme (nutritionnel )?« (.+) » : du (.+) au (.+)\.$/, (nutrition, title, from, to) =>
    `نقل مدربك ${nutrition ? 'البرنامج الغذائي' : 'البرنامج'} «${title}»: من ${arabicDate(from)} إلى ${arabicDate(to)}.`],
  [/^Votre coach a décalé la suite (?:de le|du) programme (nutritionnel )?« (.+) » : reprise le (.+)\.$/,
    (nutrition, title, resume) =>
      `أجّل مدربك بقية ${nutrition ? 'البرنامج الغذائي' : 'البرنامج'} «${title}»: الاستئناف يوم ${arabicDate(resume)}.`],
  [/^(.+) a terminé son accueil et rempli votre questionnaire(?: « (.+) »)?\.$/, (name, form) =>
    `${name} أنهى التسجيل وملأ استبيانك${form ? ` «${form}»` : ''}.`],
  [/^(.+) is no longer an active client and has been moved to Archived\.$/, (name) =>
    `${name} لم يعد عميلًا نشطًا ونُقل إلى الأرشيف.`],
  [/^(.+) a accepté votre demande\. Bienvenue !$/, (name) => `${name} قبل طلبك. مرحبًا بك!`],
  [/^(\d+) demandes attendent votre réponse sur la liste d'attente\.$/, (count) =>
    `${count} طلبات تنتظر ردّك في قائمة الانتظار.`],
  [/^(.+) attend votre réponse sur la liste d'attente\.$/, (name) => `${name} ينتظر ردّك في قائمة الانتظار.`],
  [/^(.+) souhaite vous rejoindre\. Votre offre est complète : libérez une place ou passez au plan supérieur pour l'accepter\.$/,
    (name) => `${who(name)} يرغب في الانضمام إليك. باقتك ممتلئة: حرّر مكانًا أو انتقل إلى باقة أعلى لقبوله.`],
  [/^(.+) souhaite devenir votre client\. Acceptez ou refusez sa demande\.$/, (name) =>
    `${who(name)} يرغب في أن يصبح عميلك. اقبل طلبه أو ارفضه.`],
  [/^Acceptez la nouvelle version pour continuer à inviter des coachs\.$/, () => 'اقبل النسخة الجديدة لمواصلة دعوة المدربين.'],
  [/^Votre parrainage est suspendu pendant une vérification\. Contactez le support\.$/, () =>
    'تم تعليق الإحالة الخاصة بك أثناء التحقق. تواصل مع الدعم.'],
];

/** Title of a notification in Arabic (unchanged when unknown). */
export function arabicNotificationTitle(title: string | null | undefined): string {
  const text = (title || '').trim();
  return TITLES[text] ?? applyRules(TITLE_RULES, text) ?? title ?? '';
}

/** Message of a notification in Arabic (unchanged when unknown). */
export function arabicNotificationMessage(message: string | null | undefined): string {
  const text = (message || '').trim();
  return applyRules(MESSAGE_RULES, text) ?? message ?? '';
}

function applyRules(rules: Rule[], text: string): string | null {
  for (const [pattern, write] of rules) {
    const match = pattern.exec(text);
    if (match) return write(...match.slice(1).map((group) => group ?? ''));
  }
  return null;
}

function programOf(nutrition: string, name: string): string {
  return nutrition ? `برنامج ${name} الغذائي` : `برنامج ${name} التدريبي`;
}

function referred(name: string): string {
  if (name === 'Un coach') return 'مدرب';
  if (name === 'Votre filleul') return 'المدرب المُحال';
  return name;
}

function who(name: string): string {
  return name === 'Un client' ? 'عميل' : name;
}

/** 1 يوم واحد, 2 يومان, 3-10 أيام, 11+ يومًا. */
function days(count: number): string {
  if (count === 1) return 'يوم واحد';
  if (count === 2) return 'يومان';
  return count >= 3 && count <= 10 ? `${count} أيام` : `${count} يومًا`;
}

/** "72,5 kg" → "72.5 kg" (digits 0-9 with a point in Arabic). */
function decimalPoint(text: string): string {
  return text.replace(/(\d),(\d)/g, '$1.$2');
}

/**
 * "2026-11-30", "30 novembre 2026" or "lun. 30 nov." → "30 نوفمبر 2026" / "30 نوفمبر" (the year only when the
 * server gave one); anything else unchanged.
 */
function arabicDate(text: string): string {
  const value = text.trim();
  let date: Date | null = null;
  let withYear = true;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) date = new Date(+iso[1], +iso[2] - 1, +iso[3]);
  const french = /^(?:[a-zéû]+\.? )?(\d{1,2}) ([a-zéû]+)\.?(?: (\d{4}))?$/i.exec(value);
  if (french) {
    const name = french[2].toLowerCase();
    const month = FRENCH_MONTHS.findIndex((full) => full === name || (name.length >= 3 && full.startsWith(name)));
    withYear = !!french[3];
    if (month >= 0) date = new Date(french[3] ? +french[3] : new Date().getFullYear(), month, +french[1]);
  }
  if (!date || Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) });
}
