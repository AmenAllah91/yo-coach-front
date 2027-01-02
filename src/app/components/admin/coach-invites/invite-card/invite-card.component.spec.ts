import { SimpleChange } from '@angular/core';

import { InviteCardComponent } from './invite-card.component';
import { CoachInvite } from 'app/service/coach-invites.service';

describe('InviteCardComponent (2027-01-01: card of a code already used)', () => {
  const translate = { instant: (key: string) => key, currentLang: 'fr' } as any;
  const toast = jasmine.createSpyObj('ToastService', ['show']);

  const invite = (over: Partial<CoachInvite> = {}): CoachInvite => ({
    id: 'inv-1', code: 'YO-7KD3-QF2M', name: 'Sami Ben Ali, salle X', email: null, note: null, planId: 9, planName: 'Illimite',
    duration: 'DATE', amount: null, endDate: '2027-03-31', status: 'PENDING', createdBy: 'admin',
    createdAt: '2026-12-13T10:00:00Z', usedByUserId: null, usedByLogin: null, usedAt: null, grantStatus: null,
    cancelledAt: null, ...over,
  });

  const open = (i: CoachInvite): InviteCardComponent => {
    const card = new InviteCardComponent(translate, toast);
    card.invite = i;
    card.ngOnChanges({ invite: new SimpleChange(undefined, i, true) });
    return card;
  };

  it('shows the code of a code not used yet, the admin may hide it', () => {
    const card = open(invite());
    expect(card.used).toBeFalse();
    expect(card.hideCode).toBeFalse();
    expect(card.name).toBe('Sami Ben Ali');
  });

  it('always hides the code of a code already used', () => {
    const card = open(invite({ status: 'USED', usedByUserId: 'u-1' }));
    expect(card.used).toBeTrue();
    expect(card.hideCode).toBeTrue();
  });

  it('keeps a name being typed when the badge arrives', () => {
    const card = open(invite({ status: 'USED', usedByUserId: 'u-1' }));
    card.name = 'Sami B.';
    card.founding = true;
    card.ngOnChanges({ founding: new SimpleChange(null, true, false) });
    expect(card.name).toBe('Sami B.');
  });
});
