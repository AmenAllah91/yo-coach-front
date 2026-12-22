import { TranslateService } from '@ngx-translate/core';
import { LeadAnswer } from 'app/service/website.service';

/** An answer as the coach reads it: « Oui », « 8/10 », choices joined by commas. */
export function formatLeadAnswer(answer: LeadAnswer, translate: TranslateService): string {
  const first = answer.values?.[0] ?? '';
  switch (answer.type) {
    case 'YES_NO': return translate.instant(first === 'YES' ? 'YES' : 'NO');
    case 'SCALE': return `${first}/${answer.scaleMax || 10}`;
    default: return (answer.values || []).join(', ');
  }
}
